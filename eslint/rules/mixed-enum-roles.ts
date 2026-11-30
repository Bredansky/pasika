/** Detect enums that combine proven structural property-key and string-delimiter roles. */
import path from "node:path";
import type { Rule } from "eslint";
import ts from "typescript";
import { isTestConsumer } from "../project/index";
import { typedParserServices } from "./contract-ownership";

type Role = "property key" | "join separator";
type MemberRoles = Map<ts.EnumMember, Set<Role>>;
const cache = new WeakMap<ts.Program, Map<string, Map<ts.SourceFile, ts.EnumDeclaration[]>>>();
const DOC = "See docs/next-codebase-guide/rules/constants-rule.md";

function inSource(root: string, file: string): boolean {
  const relative = path.relative(root, file);
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

function unwrap(expression: ts.Expression): ts.Expression {
  let result = expression;
  while (
    ts.isParenthesizedExpression(result) ||
    ts.isAsExpression(result) ||
    ts.isSatisfiesExpression(result) ||
    ts.isNonNullExpression(result)
  ) {
    result = result.expression;
  }
  return result;
}

function indexMixedEnums(program: ts.Program, root: string): Map<ts.SourceFile, ts.EnumDeclaration[]> {
  const checker = program.getTypeChecker();
  const evidence = new Map<ts.EnumDeclaration, MemberRoles>();

  function member(expression: ts.Expression, seen = new Set<ts.Node>()): ts.EnumMember | undefined {
    const node = unwrap(expression);
    if (seen.has(node) || seen.size >= 16) return undefined;
    seen.add(node);
    const target = ts.isPropertyAccessExpression(node) ? node.name : node;
    const symbol =
      ts.isElementAccessExpression(node) && ts.isStringLiteral(node.argumentExpression)
        ? checker.getPropertyOfType(checker.getTypeAtLocation(node.expression), node.argumentExpression.text)
        : checker.getSymbolAtLocation(target);
    const resolved = symbol?.flags === ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
    const declaration = resolved?.valueDeclaration;
    if (!declaration || !inSource(root, declaration.getSourceFile().fileName)) return undefined;
    if (ts.isEnumMember(declaration) && typeof checker.getConstantValue(declaration) === "string") return declaration;
    if (
      ts.isVariableDeclaration(declaration) &&
      declaration.initializer &&
      ts.isVariableDeclarationList(declaration.parent) &&
      declaration.parent.flags === ts.NodeFlags.Const
    ) {
      return member(declaration.initializer, seen);
    }
    return undefined;
  }

  function record(expression: ts.Expression, role: Role): void {
    const declaration = member(expression);
    if (!declaration) return;
    const members = evidence.get(declaration.parent) ?? new Map<ts.EnumMember, Set<Role>>();
    const roles = members.get(declaration) ?? new Set<Role>();
    roles.add(role);
    members.set(declaration, roles);
    evidence.set(declaration.parent, members);
  }

  function isArrayJoin(node: ts.CallExpression): boolean {
    if (!ts.isPropertyAccessExpression(node.expression) || node.expression.name.text !== "join") return false;
    const declaration = checker.getResolvedSignature(node)?.declaration;
    return Boolean(
      declaration &&
      program.isSourceFileDefaultLibrary(declaration.getSourceFile()) &&
      ts.isInterfaceDeclaration(declaration.parent) &&
      ["Array", "ReadonlyArray"].includes(declaration.parent.name.text),
    );
  }

  function visit(node: ts.Node): void {
    if (
      ts.isComputedPropertyName(node) &&
      (ts.isPropertySignature(node.parent) ||
        ts.isPropertyDeclaration(node.parent) ||
        ts.isPropertyAssignment(node.parent))
    ) {
      record(node.expression, "property key");
    }
    if (ts.isCallExpression(node) && node.arguments[0] && isArrayJoin(node)) {
      record(node.arguments[0], "join separator");
    }
    ts.forEachChild(node, visit);
  }

  for (const source of program.getSourceFiles()) {
    if (!source.isDeclarationFile && inSource(root, source.fileName) && !isTestConsumer(source.fileName)) visit(source);
  }

  const result = new Map<ts.SourceFile, ts.EnumDeclaration[]>();
  for (const [owner, members] of evidence) {
    // A member participating in both roles may be a genuine vocabulary used
    // as lookup keys and separators. Do not infer a conflict in that case.
    if ([...members.values()].some((roles) => roles.size > 1)) continue;
    const keys = [...members.values()].some((roles) => roles.has("property key"));
    const separators = [...members.values()].some((roles) => roles.has("join separator"));
    if (!keys || !separators) continue;
    const source = owner.getSourceFile();
    const entries = result.get(source) ?? [];
    entries.push(owner);
    result.set(source, entries);
  }
  return result;
}

export function reportMixedEnumRoles(context: Rule.RuleContext, root: string): void {
  if (isTestConsumer(context.filename)) return;
  const services = typedParserServices(context.sourceCode.parserServices);
  if (!services) return;
  const source = services.esTreeNodeToTSNodeMap.get(context.sourceCode.ast);
  if (!source || !ts.isSourceFile(source)) return;
  const roots = cache.get(services.program) ?? new Map<string, Map<ts.SourceFile, ts.EnumDeclaration[]>>();
  let index = roots.get(root);
  if (!index) {
    index = indexMixedEnums(services.program, root);
    roots.set(root, index);
    cache.set(services.program, roots);
  }
  for (const owner of index.get(source) ?? []) {
    const position = source.getLineAndCharacterOfPosition(owner.name.getStart(source));
    context.report({
      node: context.sourceCode.ast,
      loc: { line: position.line + 1, column: position.character },
      message: `Enum ${owner.name.text} combines distinct property keys and array join separators. Use separate named constants or enums for genuine closed domains. ${DOC}`,
    });
  }
}
