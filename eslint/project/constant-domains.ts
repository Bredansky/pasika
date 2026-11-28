/**
 * Infer bounded semantic domains from resolved consumer sites, not constant
 * spelling or literal equality. Unknown or untyped usages provide no evidence.
 */
import path from "node:path";
import ts from "typescript";
import { comparisonDomain, intrinsicAttributeDomain, mimePrefix, propertyDomain } from "./constant-domain-fallbacks";
import { isRuntimeSource } from "./semantic-literals";
import { createTypedDomainResolver } from "./typed-constant-domains";

interface DomainEvidence {
  declaration: ts.VariableDeclaration | ts.EnumMember;
  owner: ts.VariableDeclaration | ts.EnumDeclaration;
  domains: Set<string>;
}

interface ConstantDomains {
  byFile: Map<string, DomainEvidence[]>;
  repeatedValues: Map<string, LiteralEvidence[][]>;
}

export interface LiteralEvidence {
  file: string;
  line: number;
  column: number;
  value: string | number;
  name?: string;
  canonical: boolean;
}

const cache = new WeakMap<ts.Program, Map<string, ConstantDomains>>();

function inSource(root: string, file: string): boolean {
  const relative = path.relative(root, file);
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

function literalValue(node: ts.Expression | undefined): string | number | undefined {
  if (!node) return undefined;
  if (
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isParenthesizedExpression(node) ||
    ts.isTypeAssertionExpression(node)
  ) {
    return literalValue(node.expression);
  }
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text.replaceAll("_", ""));
  if (
    ts.isPrefixUnaryExpression(node) &&
    node.operator === ts.SyntaxKind.MinusToken &&
    ts.isNumericLiteral(node.operand)
  ) {
    return -Number(node.operand.text.replaceAll("_", ""));
  }
  return undefined;
}

function constDeclaration(symbol: ts.Symbol | undefined): DomainEvidence["declaration"] | undefined {
  const declaration = symbol?.valueDeclaration;
  if (!declaration) return undefined;
  if (
    ts.isVariableDeclaration(declaration) &&
    ts.isIdentifier(declaration.name) &&
    ts.isVariableDeclarationList(declaration.parent) &&
    // eslint-disable-next-line no-bitwise -- TypeScript declaration flags are a bitmask.
    (declaration.parent.flags & ts.NodeFlags.Const) !== 0 &&
    literalValue(declaration.initializer) !== undefined
  ) {
    return declaration;
  }
  if (ts.isEnumMember(declaration) && literalValue(declaration.initializer) !== undefined) return declaration;
  return undefined;
}

function resolvedDeclaration(checker: ts.TypeChecker, node: ts.Expression): DomainEvidence["declaration"] | undefined {
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node)
  ) {
    return resolvedDeclaration(checker, node.expression);
  }
  const target = ts.isPropertyAccessExpression(node) ? node.name : node;
  if (!ts.isIdentifier(target)) return undefined;
  const symbol = checker.getSymbolAtLocation(target);
  return constDeclaration(symbol?.flags === ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol);
}

function build(program: ts.Program, root: string, scope: "production" | "all"): ConstantDomains {
  const checker = program.getTypeChecker();
  const inferDomain = createTypedDomainResolver(checker, root);
  const evidence = new Map<DomainEvidence["declaration"], DomainEvidence>();
  const inline = new Map<ts.Expression, Set<string>>();
  function record(node: ts.Expression, fallback: string | undefined): void {
    const declaration =
      resolvedDeclaration(checker, node) ??
      (ts.isVariableDeclaration(node.parent) && node.parent.initializer === node
        ? constDeclaration(checker.getSymbolAtLocation(node.parent.name))
        : undefined);
    const value = literalValue(node);
    if (!declaration && value === undefined) return;
    if (
      declaration &&
      (!inSource(root, declaration.getSourceFile().fileName) ||
        !isRuntimeSource(declaration.getSourceFile().fileName, root))
    ) {
      return;
    }
    const domain = inferDomain(node) ?? fallback;
    if (!domain) return;
    if (!declaration) {
      // Enum definitions and literal type syntax are not independent runtime uses.
      if (ts.isEnumMember(node.parent) || ts.isLiteralTypeNode(node.parent)) return;
      const domains = inline.get(node) ?? new Set<string>();
      domains.add(domain);
      inline.set(node, domains);
      return;
    }
    const owner = ts.isEnumMember(declaration) ? declaration.parent : declaration;
    const item = evidence.get(declaration) ?? { declaration, owner, domains: new Set<string>() };
    item.domains.add(domain);
    evidence.set(declaration, item);
  }
  function visit(node: ts.Node): void {
    if (
      ts.isJsxAttribute(node) &&
      node.initializer &&
      ts.isJsxExpression(node.initializer) &&
      node.initializer.expression
    ) {
      record(node.initializer.expression, intrinsicAttributeDomain(node));
    }
    if (ts.isPropertyAssignment(node)) record(node.initializer, propertyDomain(program, checker, node));
    if (
      ts.isBinaryExpression(node) &&
      (node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken ||
        node.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken ||
        node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsToken ||
        node.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsToken)
    ) {
      record(node.left, comparisonDomain(program, checker, node.right));
      record(node.right, comparisonDomain(program, checker, node.left));
    }
    if (ts.isCallExpression(node) && node.arguments[0] && mimePrefix(program, checker, node)) {
      record(node.arguments[0], "media:mime");
    }
    // Direct references in declared call, property, JSX and variable contracts.
    if (
      ts.isIdentifier(node) ||
      ts.isPropertyAccessExpression(node) ||
      ts.isStringLiteral(node) ||
      ts.isNumericLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isPrefixUnaryExpression(node)
    ) {
      record(node, undefined);
    }
    ts.forEachChild(node, visit);
  }
  for (const source of program.getSourceFiles()) {
    if (
      source.isDeclarationFile ||
      !inSource(root, source.fileName) ||
      (scope === "production" && !isRuntimeSource(source.fileName, root))
    ) {
      continue;
    }
    visit(source);
  }
  const byFile = new Map<string, DomainEvidence[]>();
  const groups = new Map<string, LiteralEvidence[]>();
  function add(node: ts.Expression, domains: ReadonlySet<string>, name?: string, canonical = false): void {
    // Unknown or multiply-owned values are not proof of interchangeable identity.
    if (domains.size !== 1) return;
    const value = literalValue(node);
    if (value === undefined) return;
    const source = node.getSourceFile();
    const file = path.resolve(source.fileName);
    const position = source.getLineAndCharacterOfPosition(node.getStart(source));
    const key = JSON.stringify([domains.values().next().value, value]);
    const entries = groups.get(key) ?? [];
    entries.push({ file, line: position.line + 1, column: position.character, value, name, canonical });
    groups.set(key, entries);
  }
  for (const item of evidence.values()) {
    const { declaration, owner, domains } = item;
    const file = path.resolve(declaration.getSourceFile().fileName);
    const items = byFile.get(file) ?? [];
    items.push(item);
    byFile.set(file, items);
    if (!declaration.initializer) continue;
    const name = ts.isEnumMember(declaration)
      ? `${owner.name.getText()}.${declaration.name.getText()}`
      : declaration.name.getText();
    add(
      declaration.initializer,
      domains,
      name,
      exportedConstantOwner(owner) &&
        (path.relative(root, file).split(path.sep).includes("constants") || ts.isEnumMember(declaration)),
    );
  }
  for (const [node, domains] of inline) add(node, domains);
  const repeatedValues = new Map<string, LiteralEvidence[][]>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    for (const file of new Set(group.map((entry) => entry.file))) {
      const entries = repeatedValues.get(file) ?? [];
      entries.push(group);
      repeatedValues.set(file, entries);
    }
  }
  return { byFile, repeatedValues };
}

export function getConstantDomains(
  program: ts.Program,
  root: string,
  scope: "production" | "all" = "production",
): ConstantDomains {
  const resolvedRoot = path.resolve(root);
  const roots = cache.get(program) ?? new Map<string, ConstantDomains>();
  const key = `${resolvedRoot}\u0000${scope}`;
  const existing = roots.get(key);
  if (existing) return existing;
  const result = build(program, resolvedRoot, scope);
  roots.set(key, result);
  cache.set(program, roots);
  return result;
}

export function exportedConstantOwner(owner: DomainEvidence["owner"]): boolean {
  const statement = ts.isVariableDeclaration(owner) ? owner.parent.parent : owner;
  return (
    ts.isSourceFile(statement.parent) &&
    ts.canHaveModifiers(statement) &&
    (ts.getModifiers(statement)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) ?? false)
  );
}
