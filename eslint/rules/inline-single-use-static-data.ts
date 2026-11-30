/**
 * Static, single-use data is independent of test/production file naming.
 * Only prove redundancy where the initializer is side-effect-free and
 * the reference does not change the object's lifetime or its type contract.
 */
import path from "node:path";
import type { Rule } from "eslint";
import type { Node } from "estree";
import ts from "typescript";
import { typedParserServices } from "./contract-ownership";
import { sourceRootOf } from "./project-root";

const DOC = "See docs/next-codebase-guide/rules/constants-rule.md";

export function staticData(
  node: Node | null | undefined,
  context: Rule.RuleContext,
  seen = new Set<object>(),
): boolean {
  if (!node) return false;
  if (node.type === "Literal") {
    return node.value === null || ["string", "number", "bigint", "boolean"].includes(typeof node.value);
  }
  if (node.type === "Identifier") {
    if (!isRuleNode(node)) return false;
    let scope = context.sourceCode.getScope(node);
    for (;;) {
      const variable = scope.set.get(node.name);
      if (variable) {
        const [definition] = variable.defs;
        if (
          variable.defs.length !== 1 ||
          definition?.type !== "Variable" ||
          definition.parent.kind !== "const" ||
          definition.node.id.type !== "Identifier" ||
          !definition.node.init ||
          seen.has(variable) ||
          variable.references.some((reference) => reference.isWrite() && reference.identifier !== definition.node.id)
        ) {
          return false;
        }
        seen.add(variable);
        return staticData(definition.node.init, context, seen);
      }
      if (!scope.upper) return false;
      scope = scope.upper;
    }
  }
  if (node.type === "TemplateLiteral") return node.expressions.length === 0;
  if (node.type === "UnaryExpression") {
    return (
      ["+", "-"].includes(node.operator) &&
      node.argument.type === "Literal" &&
      (typeof node.argument.value === "number" || (node.operator === "-" && typeof node.argument.value === "bigint"))
    );
  }
  if (node.type === "CallExpression") {
    // The string literal is the receiver, so this is a bounded, deterministic
    // standard-library computation rather than a user-supplied callback.
    const { callee, arguments: args } = node;
    return (
      callee.type === "MemberExpression" &&
      !callee.computed &&
      callee.object.type === "Literal" &&
      typeof callee.object.value === "string" &&
      callee.property.type === "Identifier" &&
      callee.property.name === "repeat" &&
      args.length === 1 &&
      args[0]?.type === "Literal" &&
      typeof args[0].value === "number" &&
      Number.isInteger(args[0].value) &&
      args[0].value >= 0
    );
  }
  if (node.type === "ArrayExpression") {
    return node.elements.every(
      (item) => item !== null && item.type !== "SpreadElement" && staticData(item, context, new Set(seen)),
    );
  }
  if (node.type === "ObjectExpression") {
    return node.properties.every(
      (item) =>
        item.type === "Property" &&
        item.kind === "init" &&
        !item.method &&
        !item.computed &&
        !item.shorthand &&
        staticData(item.value, context, new Set(seen)),
    );
  }
  return false;
}

interface ParentNode {
  type: string;
  parent?: ParentNode | null;
  left?: unknown;
  operator?: unknown;
  shorthand?: unknown;
  callee?: unknown;
  arguments?: unknown;
  object?: unknown;
  property?: unknown;
  computed?: unknown;
  name?: unknown;
  value?: unknown;
  init?: unknown;
}

function isParentNode(node: unknown): node is ParentNode {
  return typeof node === "object" && node !== null && "type" in node && typeof node.type === "string";
}

function isRuleNode(node: unknown): node is Rule.Node {
  return isParentNode(node) && "parent" in node;
}

function parentOf(node: unknown): ParentNode | undefined {
  if (!node || typeof node !== "object" || !("parent" in node)) return undefined;
  const parent: unknown = node.parent;
  if (!isParentNode(parent)) {
    return undefined;
  }
  return parent;
}

function boundary(node: unknown): unknown {
  let current = node;
  for (;;) {
    const parent = parentOf(current);
    if (!parent) return current;
    if (
      parent.type === "FunctionDeclaration" ||
      parent.type === "FunctionExpression" ||
      parent.type === "ArrowFunctionExpression" ||
      parent.type === "Program"
    ) {
      return parent;
    }
    current = parent;
  }
}

function safeReference(node: unknown): boolean {
  const parent = parentOf(node);
  if (!parent) return false;
  if (parent.type === "ExportSpecifier" || parent.type === "ExportDefaultDeclaration") return false;
  if (parent.type.startsWith("TS") && parent.type !== "TSAsExpression" && parent.type !== "TSSatisfiesExpression") {
    return false;
  }
  if (parent.type === "MemberExpression" && parent.object === node) return false;
  if (parent.type === "AssignmentExpression" && parent.left === node) return false;
  if (parent.type === "UpdateExpression" || (parent.type === "UnaryExpression" && parent.operator === "delete")) {
    return false;
  }
  if (parent.type === "Property" && parent.shorthand === true) return false;
  return true;
}

/**
 * A named primitive can encode an independent runtime setting (thresholds,
 * logger scopes, timeouts). Only diagnose it when its consumer demonstrably
 * treats it as data to be copied into another literal or assertion.
 */
function transparentPrimitiveUse(node: unknown): boolean {
  const parent = parentOf(node);
  if (!parent) return false;
  if (parent.type !== "CallExpression") return false;
  const callee: unknown = parent.callee;
  if (
    !callee ||
    typeof callee !== "object" ||
    !("type" in callee) ||
    callee.type !== "MemberExpression" ||
    !("object" in callee) ||
    !("property" in callee)
  ) {
    return false;
  }
  const property: unknown = callee.property;
  if (
    !property ||
    typeof property !== "object" ||
    !("type" in property) ||
    property.type !== "Identifier" ||
    !("name" in property) ||
    !["toBe", "toEqual", "toStrictEqual", "toMatchObject", "toContain"].includes(String(property.name))
  ) {
    return false;
  }
  const receiver: unknown = callee.object;
  if (
    !receiver ||
    typeof receiver !== "object" ||
    !("type" in receiver) ||
    receiver.type !== "CallExpression" ||
    !("callee" in receiver)
  ) {
    return false;
  }
  const base: unknown = receiver.callee;
  return Boolean(
    base &&
    typeof base === "object" &&
    "type" in base &&
    base.type === "Identifier" &&
    "name" in base &&
    base.name === "expect",
  );
}

/** Object.entries extracts static key/value pairs without preserving container identity. */
function flattenedByObjectEntries(node: unknown, context: Rule.RuleContext): boolean {
  const call = parentOf(node);
  if (call?.type !== "CallExpression" || !Array.isArray(call.arguments) || call.arguments[0] !== node) return false;
  const callee: unknown = call.callee;
  if (
    !callee ||
    typeof callee !== "object" ||
    !("type" in callee) ||
    callee.type !== "MemberExpression" ||
    !("computed" in callee) ||
    callee.computed
  ) {
    return false;
  }
  const object: unknown = "object" in callee ? callee.object : undefined;
  const property: unknown = "property" in callee ? callee.property : undefined;
  if (
    !object ||
    typeof object !== "object" ||
    !("type" in object) ||
    object.type !== "Identifier" ||
    !("name" in object) ||
    object.name !== "Object" ||
    !property ||
    typeof property !== "object" ||
    !("type" in property) ||
    property.type !== "Identifier" ||
    !("name" in property) ||
    property.name !== "entries"
  ) {
    return false;
  }
  if (!isRuleNode(call)) return false;
  const scope = context.sourceCode.getScope(call);
  for (let current: typeof scope | null = scope; current; current = current.upper) {
    const variable = current.set.get("Object");
    if (variable) return variable.defs.length === 0;
  }
  return true;
}

/**
 * A type annotation is not automatically an excuse to retain a single-use
 * object: when the directly receiving parameter has the same resolved type,
 * contextual checking can be retained at the call site. Unknown/generic
 * consumers intentionally do not establish this proof.
 */
function equivalentDirectParameterContract(
  declarationNode: Node,
  referenceNode: Node,
  context: Rule.RuleContext,
): boolean {
  const services = typedParserServices(context.sourceCode.parserServices);
  if (!services) return false;
  const declaration = services.esTreeNodeToTSNodeMap.get(declarationNode);
  const reference = services.esTreeNodeToTSNodeMap.get(referenceNode);
  if (
    !declaration ||
    !reference ||
    !ts.isVariableDeclaration(declaration) ||
    !declaration.type ||
    !ts.isIdentifier(reference) ||
    !declaration.initializer ||
    (!ts.isObjectLiteralExpression(declaration.initializer) && !ts.isArrayLiteralExpression(declaration.initializer)) ||
    !ts.isCallExpression(reference.parent)
  ) {
    return false;
  }
  const call = reference.parent;
  if (!call.arguments.includes(reference)) return false;
  const signature = services.program.getTypeChecker().getResolvedSignature(call);
  if (
    !signature ||
    (signature.declaration && "typeParameters" in signature.declaration && signature.declaration.typeParameters?.length)
  ) {
    return false;
  }
  const checker = services.program.getTypeChecker();
  const declared = checker.getTypeFromTypeNode(declaration.type);
  const contextual = checker.getContextualType(reference);
  if (!contextual) return false;
  // Mutual structural assignability is not identity: optional properties and
  // different contracts can be assignable both ways. Require the exact type.
  return declared === contextual;
}

export function requireInlineSingleUseStaticData(context: Rule.RuleContext): Rule.RuleListener {
  return {
    VariableDeclarator(node) {
      if (node.parent.type !== "VariableDeclaration" || node.parent.kind !== "const") return;
      if (node.id.type !== "Identifier" || !staticData(node.init, context)) return;

      if (node.parent.parent.type === "ExportNamedDeclaration") return;
      const variable = context.sourceCode.getDeclaredVariables(node)[0];
      if (!variable) return;
      const reads = variable.references.filter((reference) => reference.isRead());
      if (
        reads.length !== 1 ||
        variable.references.some((reference) => reference.isWrite() && reference.identifier !== node.id)
      ) {
        return;
      }
      const reference = reads[0];
      if (!reference || !safeReference(reference.identifier)) return;
      if (
        "typeAnnotation" in node.id &&
        node.id.typeAnnotation &&
        (reference.identifier.type !== "Identifier" ||
          !equivalentDirectParameterContract(node, reference.identifier, context))
      ) {
        return;
      }
      if (
        node.init?.type !== "ObjectExpression" &&
        node.init?.type !== "ArrayExpression" &&
        !transparentPrimitiveUse(reference.identifier)
      ) {
        return;
      }
      if ("isTypeReference" in reference && reference.isTypeReference) return;
      if (
        boundary(node) !== boundary(reference.identifier) &&
        !(node.init?.type === "ObjectExpression" && flattenedByObjectEntries(reference.identifier, context))
      ) {
        return;
      }
      context.report({
        node: node.id,
        message: `Inline the single-use static data ${node.id.name} at its value reference, or reuse a proven semantic constant. ${DOC}`,
      });
    },
  };
}

export const inlineSingleUseStaticDataRule: Rule.RuleModule = {
  meta: {
    schema: [],
    type: "problem",
    docs: { description: "Inline redundant static data regardless of the file's purpose." },
  },
  create(context) {
    const root = sourceRootOf(context);
    const file = path.resolve(context.filename);
    const testRoot = path.resolve(context.cwd, "tests");
    const inScope = file.startsWith(root + path.sep) || file.startsWith(testRoot + path.sep);
    return inScope ? requireInlineSingleUseStaticData(context) : {};
  },
};
