/**
 * ESLint rule: pasika/prefer-enum
 *
 * Require enums for explicit fixed-value contracts and for local function
 * parameters whose exhaustively traced local calls use only static values.
 * Never infer a domain from similar names alone.
 *
 * @see docs/next-codebase-guide/rules/constants-rule.md
 * @see docs/next-codebase-guide/rules/types-and-schemas-rule.md
 */
import path from "node:path";
import type { Rule } from "eslint";
import type * as ESTree from "estree";
import ts from "typescript";
import type {
  CallExpressionNode,
  TsAsExpressionNode,
  TsIndexedAccessTypeNode,
  TsPropertySignatureNode,
  TsTypeAliasDeclarationNode,
  TsTypeNode,
  VariableDeclaratorNode,
} from "../ast-types";
import { closedComparisonConstants } from "../project/closed-comparison-constants";
import { ownedClosedValueSlots } from "../project/owned-value-slots";
import { semanticEnumDomains } from "../project/semantic-enum-domain";
import { typedParserServices } from "./contract-ownership";
import { semanticZodEnumMembers } from "./prefer-enum-zod";
import { sourceRootOf } from "./project-root";

function isConstAssertion(node: TsAsExpressionNode): boolean {
  const typeAnnotation = node.typeAnnotation;
  return (
    typeAnnotation?.type === "TSTypeReference" &&
    typeAnnotation.typeName?.type === "Identifier" &&
    typeAnnotation.typeName.name === "const"
  );
}

/** True when a property's value is exactly what an enum member's initializer allows. */
function isEnumConvertibleProperty(property: ESTree.Property | ESTree.SpreadElement): boolean {
  if (property.type !== "Property" || property.computed) return false;
  const { value } = property;
  return value.type === "Literal" && (typeof value.value === "string" || typeof value.value === "number");
}

function isEnumLiteralType(node: TsTypeNode): boolean {
  if (node.type !== "TSLiteralType") return false;
  const value = node.literal?.value;
  return typeof value === "string" || typeof value === "number";
}

function isEnumLiteralUnion(node: TsTypeNode | undefined): boolean {
  return node?.type === "TSUnionType" && (node.types?.length ?? 0) >= 2 && (node.types ?? []).every(isEnumLiteralType);
}

/** Reject the pseudo-enum pattern: type Values = (typeof object)[keyof typeof object]. */
function isObjectValueUnionAlias(node: TsTypeNode | undefined): boolean {
  if (node?.type !== "TSIndexedAccessType") return false;

  type QueryNode = TsTypeNode & {
    exprName?: { type?: string; name?: string };
    typeAnnotation?: QueryNode;
  };
  type KeyofNode = QueryNode & { operator?: string };
  function hasIndexTypes(value: TsTypeNode): value is TsTypeNode & { objectType?: QueryNode; indexType?: KeyofNode } {
    return value.type === "TSIndexedAccessType";
  }
  if (!hasIndexTypes(node)) return false;

  function queryIdentifier(type: QueryNode | undefined): string | undefined {
    let current = type;
    while (current?.type === "TSParenthesizedType") current = current.typeAnnotation;
    if (current?.type !== "TSTypeQuery" || current.exprName?.type !== "Identifier") return undefined;
    return current.exprName.name;
  }

  const key = node.indexType;
  if (key?.type !== "TSTypeOperator" || key.operator !== "keyof") return false;
  const objectName = queryIdentifier(node.objectType);
  return objectName !== undefined && objectName === queryIdentifier(key.typeAnnotation);
}

function isZodCall(node: Pick<ESTree.CallExpression, "callee"> | CallExpressionNode, method: string): boolean {
  const { callee } = node;
  return (
    callee?.type === "MemberExpression" &&
    !callee.computed &&
    callee.object.type === "Identifier" &&
    callee.object.name === "z" &&
    callee.property.type === "Identifier" &&
    callee.property.name === method
  );
}

function propertyName(property: ESTree.Property): string | undefined {
  if (property.computed) return undefined;
  if (property.key.type === "Identifier") return property.key.name;
  if (property.key.type === "Literal" && typeof property.key.value === "string") return property.key.value;
  return undefined;
}

function rawZodDiscriminantLiteral(
  schemaCall: ESTree.CallExpression,
  discriminator: string,
): ESTree.Literal | undefined {
  if (!isZodCall(schemaCall, "object")) return undefined;

  const shape = schemaCall.arguments[0];
  if (shape?.type !== "ObjectExpression") return undefined;

  for (const property of shape.properties) {
    if (property.type !== "Property" || propertyName(property) !== discriminator) continue;
    if (property.value.type !== "CallExpression" || !isZodCall(property.value, "literal")) return undefined;

    const literal = property.value.arguments[0];
    if (literal?.type === "Literal" && (typeof literal.value === "string" || typeof literal.value === "number")) {
      return literal;
    }

    return undefined;
  }

  return undefined;
}

/**
 * A const tuple is a domain-enum substitute only when it is used to declare
 * a named Zod enum or a named indexed-access union. Ordinary tuples (ordering,
 * UI options, data rows) are intentionally not banned.
 */
function isLiteralTupleAssertion(node: TsAsExpressionNode): boolean {
  if (!isConstAssertion(node)) return false;
  const expression = node.expression;
  if (expression?.type !== "ArrayExpression" || expression.elements.length < 2) return false;
  const values = expression.elements.map((element) => {
    if (element?.type !== "Literal") return undefined;
    return typeof element.value === "string" || typeof element.value === "number" ? element.value : undefined;
  });
  return values.every((value) => value !== undefined) && new Set(values).size >= 2;
}

function isTsLiteralTupleDeclaration(declaration: ts.Declaration): boolean {
  if (!ts.isVariableDeclaration(declaration) || !declaration.initializer) return false;
  const init = declaration.initializer;
  if (
    !ts.isAsExpression(init) ||
    !ts.isTypeReferenceNode(init.type) ||
    !ts.isIdentifier(init.type.typeName) ||
    init.type.typeName.text !== "const" ||
    !ts.isArrayLiteralExpression(init.expression) ||
    init.expression.elements.length < 2
  ) {
    return false;
  }
  const values = init.expression.elements.map((element) =>
    ts.isStringLiteral(element) || ts.isNumericLiteral(element) ? element.text : undefined,
  );
  return values.every((value) => value !== undefined) && new Set(values).size >= 2;
}

export const preferEnumRule: Rule.RuleModule = {
  meta: {
    schema: [],
    type: "problem",
    docs: {
      description:
        "Require TypeScript enums for explicit fixed-value contracts and complete static call-site alternatives, including named Zod enum tuples and discriminators.",
    },
  },
  create(context) {
    const filename = path.resolve(context.filename);
    const sourceRoot = sourceRootOf(context);
    if (!filename.startsWith(sourceRoot + path.sep)) return {};

    const objectSchemas = new Map<string, ESTree.CallExpression>();
    const literalTuples = new Set<string>();
    const enumTupleUses: { name: ESTree.Identifier; node: Rule.Node }[] = [];
    const discriminatedUnions: CallExpressionNode[] = [];
    const reportedDiscriminants = new Set<ESTree.Literal>();
    const literalConstants = new Map<string, VariableDeclaratorNode>();
    const services = typedParserServices(context.sourceCode.parserServices);

    function isTupleDomain(name: ESTree.Identifier): boolean {
      // The typed resolver follows imports and lexical shadowing. The local
      // name index is only a fallback for files linted without a TS program.
      if (!services) return literalTuples.has(name.name);

      const tsNode = services.esTreeNodeToTSNodeMap.get(name);
      if (!tsNode) return false;
      const checker = services.program.getTypeChecker();
      const symbol = checker.getSymbolAtLocation(tsNode);
      if (!symbol) return false;
      const original = symbol.flags === ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
      return (original.declarations ?? []).some(isTsLiteralTupleDeclaration);
    }

    return {
      VariableDeclarator(node: VariableDeclaratorNode) {
        const { id, init } = node;
        if (id?.type !== "Identifier" || !init) return;
        if (init.type === "Literal" && (typeof init.value === "string" || typeof init.value === "number")) {
          literalConstants.set(id.name, node);
        }
        if (init.type === "CallExpression" && isZodCall(init, "object")) {
          objectSchemas.set(id.name, init);
        }
      },
      CallExpression(node: CallExpressionNode) {
        if (isZodCall(node, "discriminatedUnion")) {
          discriminatedUnions.push(node);
        }
        const argument = node.arguments?.[0];
        if (isZodCall(node, "enum") && argument?.type === "Identifier") {
          enumTupleUses.push({ name: argument, node });
        }
        // CVA option values are a closed domain, unlike structural dimension
        // names (size/tone) or the built-in boolean true/false keys.
        if (node.callee?.type === "Identifier" && node.callee.name === "cva") {
          const config = node.arguments?.[1];
          if (config?.type !== "ObjectExpression") return;
          const variants = config.properties.find(
            (entry) => entry.type === "Property" && propertyName(entry) === "variants",
          );
          if (variants?.type !== "Property" || variants.value.type !== "ObjectExpression") return;
          for (const dimension of variants.value.properties) {
            if (dimension.type !== "Property" || dimension.value.type !== "ObjectExpression") continue;
            const choices = dimension.value.properties;
            if (choices.length < 2 || choices.some((choice) => choice.type !== "Property")) continue;
            // A dynamic computed key makes the domain unprovable. Computed
            // member keys (typically Enum.Member) are already named choices.
            if (
              choices.some(
                (choice) => choice.type === "Property" && choice.computed && choice.key.type !== "MemberExpression",
              )
            ) {
              continue;
            }
            const rawChoices = choices.filter(
              (choice): choice is ESTree.Property => choice.type === "Property" && !choice.computed,
            );
            const names = rawChoices.map(propertyName);
            if (choices.length === 2 && names.length === 2 && names.includes("true") && names.includes("false")) {
              continue;
            }
            for (const choice of rawChoices) {
              if (!propertyName(choice)) continue;
              context.report({
                node: choice.key,
                message:
                  "A named CVA choice in a fixed set must use a TypeScript enum member as its key. See docs/next-codebase-guide/rules/constants-rule.md",
              });
            }
          }
        }
      },
      TSIndexedAccessType(node: TsIndexedAccessTypeNode) {
        const { objectType, indexType } = node;
        if (
          objectType?.type === "TSTypeQuery" &&
          objectType.exprName?.type === "Identifier" &&
          indexType?.type === "TSNumberKeyword"
        ) {
          enumTupleUses.push({ name: objectType.exprName, node });
        }
      },
      "Program:exit"() {
        // A static contract or an exhaustively known, non-escaping local
        // call graph can justify enum extraction. Names are not evidence.
        if (services) {
          for (const finding of ownedClosedValueSlots(services.program, sourceRoot).get(filename) ?? []) {
            context.report({
              node: context.sourceCode.ast,
              loc: { line: finding.line, column: finding.column },
              message: finding.message,
            });
          }
          for (const finding of closedComparisonConstants(services.program, sourceRoot).get(filename) ?? []) {
            context.report({
              node: context.sourceCode.ast,
              loc: { line: finding.line, column: finding.column },
              message: finding.message,
            });
          }
          if (services.program.getSourceFile(filename)?.text === context.sourceCode.text) {
            for (const finding of semanticEnumDomains(services.program, sourceRoot).get(filename) ?? []) {
              context.report({
                node: context.sourceCode.ast,
                loc: { line: finding.line, column: finding.column },
                message: finding.message,
              });
            }
          }
        }
        if (services) {
          const members = semanticZodEnumMembers(services.program, sourceRoot);
          for (const [name, declaration] of literalConstants) {
            if (!members.has(`${filename}:${name}`)) continue;
            context.report({
              node: declaration,
              message:
                "Constants used as alternatives in a Zod enum must be members of one TypeScript enum. See docs/next-codebase-guide/rules/constants-rule.md",
            });
          }
        }

        const reportedTuples = new Set<string>();
        for (const use of enumTupleUses) {
          if (reportedTuples.has(use.name.name) || !isTupleDomain(use.name)) continue;
          reportedTuples.add(use.name.name);
          context.report({
            node: use.node,
            message:
              "A const tuple used as a named enum domain must be replaced with a TypeScript enum. See docs/next-codebase-guide/rules/constants-rule.md",
          });
        }

        for (const unionCall of discriminatedUnions) {
          const [discriminatorArg, optionsArg] = unionCall.arguments ?? [];
          if (
            discriminatorArg?.type !== "Literal" ||
            typeof discriminatorArg.value !== "string" ||
            optionsArg?.type !== "ArrayExpression" ||
            optionsArg.elements.length < 2
          ) {
            continue;
          }

          for (const option of optionsArg.elements) {
            if (!option || option.type === "SpreadElement") continue;

            let schemaCall: ESTree.CallExpression | undefined;
            if (option.type === "Identifier") {
              schemaCall = objectSchemas.get(option.name);
            } else if (option.type === "CallExpression" && isZodCall(option, "object")) {
              schemaCall = option;
            }
            if (!schemaCall) continue;

            const literal = rawZodDiscriminantLiteral(schemaCall, discriminatorArg.value);
            if (!literal || reportedDiscriminants.has(literal)) continue;

            reportedDiscriminants.add(literal);
            context.report({
              node: literal,
              message:
                "A Zod discriminated-union discriminator literal must use a TypeScript enum member. See docs/next-codebase-guide/rules/constants-rule.md",
            });
          }
        }
      },
      TSAsExpression(node: TsAsExpressionNode) {
        if (!isConstAssertion(node)) return;

        if (isLiteralTupleAssertion(node) && node.parent?.type === "VariableDeclarator") {
          const { id } = node.parent;
          if (id.type === "Identifier") literalTuples.add(id.name);
        }

        const expression = node.expression;
        if (!expression || expression.type !== "ObjectExpression") return;
        if (expression.properties.length < 2) return;
        if (!expression.properties.every(isEnumConvertibleProperty)) return;

        context.report({
          node,
          message:
            "A fixed set of named values must be a TypeScript enum, not an object literal marked as const. See docs/next-codebase-guide/rules/constants-rule.md",
        });
      },
      TSTypeAliasDeclaration(node: TsTypeAliasDeclarationNode) {
        if (node.typeParameters) return;
        if (isObjectValueUnionAlias(node.typeAnnotation)) {
          context.report({
            node,
            message:
              "Do not derive an object-value union via (typeof value)[keyof typeof value]; use the enum type or typeof a single constant. See docs/next-codebase-guide/rules/types-and-schemas-rule.md",
          });
          return;
        }
        if (!isEnumLiteralUnion(node.typeAnnotation)) return;

        context.report({
          node,
          message:
            "A named union made only of string or number literals must be a TypeScript enum. See docs/next-codebase-guide/rules/constants-rule.md",
        });
      },
      TSPropertySignature(node: TsPropertySignatureNode) {
        const typeAnnotation = node.typeAnnotation?.typeAnnotation;
        if (!isEnumLiteralUnion(typeAnnotation)) return;

        context.report({
          node,
          message:
            "A property whose type is a union made only of string or number literals must use a TypeScript enum. See docs/next-codebase-guide/rules/constants-rule.md",
        });
      },
    };
  },
};
