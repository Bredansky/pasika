/**
 * Detect canonical environment enum members copied into Vitest fixture object keys.
 *
 * Only a fixture passed through Object.entries() to vi.stubEnv is an environment
 * contract. Identical keys in arbitrary payloads, schemas, and ordinary objects
 * do not establish that contract.
 *
 * No autofix: importing config/index.ts can eagerly validate process.env.
 */
import path from "node:path";
import type { Rule } from "eslint";
import ts from "typescript";
import { typedParserServices } from "./contract-ownership";

interface EnumValue {
  member: string;
  value: string;
}

interface CanonicalEnum {
  name: string;
  values: Map<string, EnumValue>;
}

function isObjectEntries(node: ts.Node, checker: ts.TypeChecker): node is ts.CallExpression {
  if (
    !ts.isCallExpression(node) ||
    !ts.isPropertyAccessExpression(node.expression) ||
    !ts.isIdentifier(node.expression.expression) ||
    node.expression.expression.text !== "Object" ||
    node.expression.name.text !== "entries" ||
    node.arguments.length !== 1
  ) {
    return false;
  }
  // An application-local Object binding is not JavaScript's built-in Object.
  const objectSymbol = checker.getSymbolAtLocation(node.expression.expression);
  return !objectSymbol?.declarations?.some((declaration) => !declaration.getSourceFile().isDeclarationFile);
}

function isVitestIdentifier(node: ts.Identifier, checker: ts.TypeChecker): boolean {
  if (node.text !== "vi") return false;
  const symbol = checker.getSymbolAtLocation(node);
  if (!symbol?.declarations?.length) return true; // Vitest can also provide vi as a global.
  return symbol.declarations.some((declaration) => {
    if (declaration.getSourceFile().isDeclarationFile) {
      return declaration.getSourceFile().fileName.replaceAll("\\", "/").includes("vitest");
    }
    for (let ancestor: ts.Node = declaration; !ts.isSourceFile(ancestor); ancestor = ancestor.parent) {
      if (ts.isImportDeclaration(ancestor)) {
        return ts.isStringLiteral(ancestor.moduleSpecifier) && ancestor.moduleSpecifier.text === "vitest";
      }
    }
    return false;
  });
}

function isViStubEnvCall(node: ts.Node, checker: ts.TypeChecker): boolean {
  if (!ts.isCallExpression(node)) return false;
  const callee = node.expression;
  if (ts.isPropertyAccessExpression(callee)) {
    return (
      ts.isIdentifier(callee.expression) &&
      isVitestIdentifier(callee.expression, checker) &&
      callee.name.text === "stubEnv"
    );
  }
  if (!ts.isIdentifier(callee) || callee.text !== "stubEnv") return false;
  const symbol = checker.getSymbolAtLocation(callee);
  return Boolean(
    symbol?.declarations?.some((declaration) => {
      if (
        !ts.isBindingElement(declaration) ||
        !ts.isObjectBindingPattern(declaration.parent) ||
        !ts.isVariableDeclaration(declaration.parent.parent)
      ) {
        return false;
      }
      const initializer = declaration.parent.parent.initializer;
      return initializer !== undefined && ts.isIdentifier(initializer) && isVitestIdentifier(initializer, checker);
    }),
  );
}

function containsStubEnv(node: ts.Node, checker: ts.TypeChecker): boolean {
  if (isViStubEnvCall(node, checker)) return true;
  return ts.forEachChild(node, (child) => (containsStubEnv(child, checker) ? true : undefined)) ?? false;
}

function isVitestEach(node: ts.Node): node is ts.CallExpression {
  if (!ts.isCallExpression(node) || !ts.isCallExpression(node.expression)) return false;
  const each = node.expression.expression;
  return (
    ts.isPropertyAccessExpression(each) &&
    ts.isIdentifier(each.expression) &&
    (each.expression.text === "it" || each.expression.text === "test") &&
    each.name.text === "each"
  );
}

function unwrap(node: ts.Expression): ts.Expression {
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) {
    return unwrap(node.expression);
  }
  return node;
}

function fixtureObject(node: ts.Expression, checker: ts.TypeChecker): ts.ObjectLiteralExpression | undefined {
  const expression = unwrap(node);
  if (ts.isObjectLiteralExpression(expression)) return expression;
  if (!ts.isIdentifier(expression)) return undefined;
  const declaration = checker.getSymbolAtLocation(expression)?.valueDeclaration;
  if (!declaration || !ts.isVariableDeclaration(declaration) || !declaration.initializer) return undefined;
  if (!ts.isVariableDeclarationList(declaration.parent)) return undefined;
  // eslint-disable-next-line no-bitwise -- TypeScript declaration flags are a bitmask.
  if ((declaration.parent.flags & ts.NodeFlags.Const) === 0) return undefined;
  const initializer = unwrap(declaration.initializer);
  return ts.isObjectLiteralExpression(initializer) ? initializer : undefined;
}

function enumCandidates(index: ts.SourceFile): CanonicalEnum[] {
  const result: CanonicalEnum[] = [];
  for (const statement of index.statements) {
    if (!ts.isEnumDeclaration(statement)) continue;
    if (!statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) continue;
    const values = new Map<string, EnumValue>();
    for (const member of statement.members) {
      if (!member.initializer || !ts.isStringLiteral(member.initializer)) continue;
      if (!ts.isIdentifier(member.name) && !ts.isStringLiteral(member.name)) continue;
      const value = member.initializer.text;
      if (values.has(value)) {
        values.clear();
        break;
      }
      values.set(value, { member: member.name.text, value });
    }
    if (values.size >= 2 && values.size === statement.members.length) {
      result.push({ name: statement.name.text, values });
    }
  }
  return result;
}

function fixtureKeys(object: ts.ObjectLiteralExpression): ts.Identifier[] | undefined {
  const keys: ts.Identifier[] = [];
  for (const entry of object.properties) {
    if (!ts.isPropertyAssignment(entry) || !ts.isIdentifier(entry.name)) return undefined;
    keys.push(entry.name);
  }
  return keys.length >= 2 ? keys : undefined;
}

export function reportVitestEnvEnumObjectKeys(context: Rule.RuleContext, root: string): void {
  const filename = path.resolve(context.filename);
  if (!/\.test\.tsx?$/.test(filename)) return;
  const moduleDir = path.dirname(filename);
  const relative = path.relative(root, moduleDir).split(path.sep);
  const configName = relative[1];
  if (relative.length !== 2 || relative[0] !== "config" || !configName) return;

  const services = typedParserServices(context.sourceCode.parserServices);
  const source = services?.program.getSourceFile(filename);
  if (!services || source?.text !== context.sourceCode.text) return;

  const index = services.program.getSourceFile(path.join(moduleDir, "index.ts"));
  if (!index) return;
  const candidates = enumCandidates(index);
  if (!candidates.length) return;

  const checker = services.program.getTypeChecker();
  const used = new Set<ts.ObjectLiteralExpression>();
  const visit = (node: ts.Node): void => {
    if (
      ts.isForOfStatement(node) &&
      isObjectEntries(node.expression, checker) &&
      containsStubEnv(node.statement, checker)
    ) {
      const argument = node.expression.arguments[0];
      const fixture = argument ? fixtureObject(argument, checker) : undefined;
      if (fixture) used.add(fixture);
    }
    if (isVitestEach(node) && containsStubEnv(node, checker)) {
      const inner = node.expression;
      const entries = ts.isCallExpression(inner) ? inner.arguments[0] : undefined;
      if (entries && isObjectEntries(entries, checker)) {
        const argument = entries.arguments[0];
        const fixture = argument ? fixtureObject(argument, checker) : undefined;
        if (fixture) used.add(fixture);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);

  for (const object of used) {
    const keys = fixtureKeys(object);
    if (!keys) continue;
    // The full set of keys must belong to precisely one exported enum.
    // Key spelling alone in a partial or unrelated object is not proof.
    const matching = candidates.filter((candidate) => keys.every((key) => candidate.values.has(key.text)));
    if (matching.length !== 1) continue;
    const canonical = matching[0];
    if (!canonical) continue;
    for (const key of keys) {
      const member = canonical.values.get(key.text);
      if (!member) continue;
      const loc = source.getLineAndCharacterOfPosition(key.getStart(source));
      context.report({
        loc: { line: loc.line + 1, column: loc.character },
        message: `Environment fixture key ${JSON.stringify(member.value)} duplicates ${canonical.name}.${member.member} from config/${configName}/index.ts. Reuse the canonical enum when safe; importing the entry point may eagerly validate env, so check module initialization first. No automatic fix. See docs/next-codebase-guide/rules/constants-rule.md`,
      });
    }
  }
}
