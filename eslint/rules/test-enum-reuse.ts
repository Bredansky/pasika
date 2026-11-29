/** Reuse enum values in positive test fixtures when the contract proves their identity. */
import path from "node:path";
import type { Rule } from "eslint";
import ts from "typescript";
import { isTestConsumer } from "../project/index";
import { typedParserServices } from "./contract-ownership";

type LiteralValue = string | number;

function propertyName(name: ts.PropertyName): string | undefined {
  return ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : undefined;
}

function property(node: ts.ObjectLiteralExpression, name: string): ts.Expression | undefined {
  for (const entry of node.properties) {
    if (ts.isPropertyAssignment(entry) && propertyName(entry.name) === name) return entry.initializer;
    if (ts.isShorthandPropertyAssignment(entry) && entry.name.text === name) return entry.name;
  }
  return undefined;
}

function literalValue(node: ts.Expression): LiteralValue | undefined {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text.replaceAll("_", ""));
  return undefined;
}

function fixtureValue(checker: ts.TypeChecker, node: ts.Expression, file: ts.SourceFile): LiteralValue | undefined {
  const raw = literalValue(node);
  if (raw !== undefined) return raw;
  if (!ts.isIdentifier(node)) return undefined;
  const symbol = ts.isShorthandPropertyAssignment(node.parent)
    ? checker.getShorthandAssignmentValueSymbol(node.parent)
    : checker.getSymbolAtLocation(node);
  const declaration = symbol?.valueDeclaration;
  if (
    !declaration ||
    !ts.isVariableDeclaration(declaration) ||
    declaration.getSourceFile() !== file ||
    !ts.isVariableDeclarationList(declaration.parent) ||
    // eslint-disable-next-line no-bitwise -- TypeScript declaration flags are a bitmask.
    (declaration.parent.flags & ts.NodeFlags.Const) === 0 ||
    !declaration.initializer
  ) {
    return undefined;
  }
  return literalValue(declaration.initializer);
}

function enumMember(
  checker: ts.TypeChecker,
  expected: ts.Type,
  value: LiteralValue,
  root: string,
): ts.EnumMember | undefined {
  const members = expected.isUnion() ? expected.types : [expected];
  const matching = members.filter(
    (member) => (member.isStringLiteral() || member.isNumberLiteral()) && member.value === value,
  );
  if (matching.length !== 1) return undefined;
  const declaration = matching[0]?.getSymbol()?.valueDeclaration;
  if (!declaration || !ts.isEnumMember(declaration)) return undefined;
  const relative = path.relative(root, declaration.getSourceFile().fileName);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return undefined;
  if (checker.getConstantValue(declaration) !== value) return undefined;
  return declaration;
}

function schemaInput(checker: ts.TypeChecker, schema: ts.Expression): ts.Type | undefined {
  const type = checker.getTypeAtLocation(schema);
  // Only a resolved Zod schema, not a property name or matching string, proves this contract.
  const marker = checker.getPropertyOfType(type, "_zod");
  const parse = checker.getPropertyOfType(type, "safeParse");
  const input = checker.getPropertyOfType(type, "_input");
  if (!marker || !parse || !input) return undefined;
  const isZod = marker.declarations?.some((declaration) =>
    declaration.getSourceFile().fileName.replaceAll("\\", "/").includes("/node_modules/zod/"),
  );
  return isZod ? checker.getTypeOfSymbolAtLocation(input, schema) : undefined;
}

export function reportTestEnumReuse(context: Rule.RuleContext, root: string): void {
  if (!isTestConsumer(context.filename)) return;
  const services = typedParserServices(context.sourceCode.parserServices);
  const source = services?.program.getSourceFile(path.resolve(context.filename));
  if (!services || source?.text !== context.sourceCode.text) return;
  const file = source;
  const checker = services.program.getTypeChecker();
  const reported = new Set<ts.Node>();

  function inspect(node: ts.Expression, expected: ts.Type): void {
    if (ts.isObjectLiteralExpression(node)) {
      for (const entry of node.properties) {
        if (!ts.isPropertyAssignment(entry) && !ts.isShorthandPropertyAssignment(entry)) continue;
        const name = propertyName(entry.name);
        if (name === undefined) continue;
        const field = checker.getPropertyOfType(expected, name);
        if (field) {
          inspect(
            ts.isPropertyAssignment(entry) ? entry.initializer : entry.name,
            checker.getTypeOfSymbolAtLocation(field, entry),
          );
        }
      }
      return;
    }
    if (ts.isArrayLiteralExpression(node)) {
      const element = checker.getIndexTypeOfType(expected, ts.IndexKind.Number);
      if (element) {
        for (const entry of node.elements) {
          if (!ts.isSpreadElement(entry) && !ts.isOmittedExpression(entry)) inspect(entry, element);
        }
      }
      return;
    }
    const value = fixtureValue(checker, node, file);
    if (value === undefined || reported.has(node)) return;
    const member = enumMember(checker, expected, value, root);
    if (!member) return;
    reported.add(node);
    const reference = `${member.parent.name.text}.${member.name.getText()}`;
    const relative = path.relative(root, member.getSourceFile().fileName).replaceAll(path.sep, "/");
    const position = file.getLineAndCharacterOfPosition(node.getStart(file));
    context.report({
      loc: { line: position.line + 1, column: position.character },
      message: `Reuse ${reference} from src/${relative} instead of redefining ${JSON.stringify(value)} in this fixture. See docs/next-codebase-guide/rules/constants-rule.md`,
    });
  }

  function visit(node: ts.Node): void {
    if (ts.isObjectLiteralExpression(node)) {
      const schema = property(node, "schema");
      const validRow = property(node, "validRow");
      if (schema && validRow) {
        const input = schemaInput(checker, schema);
        if (input) inspect(validRow, input);
      }
    }
    if (ts.isExpression(node)) {
      const expected = checker.getContextualType(node);
      if (expected) {
        inspect(node, expected);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
}
