/**
 * Find project-owned const values that exhaust one statically typed property
 * domain in equality comparisons. The property type, not similar names,
 * establishes that the values are alternatives of the same contract.
 *
 * @see docs/next-codebase-guide/rules/constants-rule.md
 */
import path from "node:path";
import ts from "typescript";
import { isProjectSourceFile } from "./source-file-scope";

export interface ClosedComparisonFinding {
  line: number;
  column: number;
  message: string;
}

const cache = new WeakMap<ts.Program, Map<string, Map<string, ClosedComparisonFinding[]>>>();

function originalSymbol(checker: ts.TypeChecker, identifier: ts.Identifier): ts.Symbol | undefined {
  const symbol = checker.getSymbolAtLocation(identifier);
  return symbol?.flags === ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
}

function primitiveValue(expression: ts.Expression): string | number | undefined {
  if (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression)) return expression.text;
  if (ts.isNumericLiteral(expression)) return Number(expression.text.replaceAll("_", ""));
  if (ts.isPrefixUnaryExpression(expression) && ts.isNumericLiteral(expression.operand)) {
    if (expression.operator === ts.SyntaxKind.MinusToken) return -Number(expression.operand.text);
    if (expression.operator === ts.SyntaxKind.PlusToken) return Number(expression.operand.text);
  }
  return undefined;
}

function namedConstant(
  expression: ts.Expression,
  checker: ts.TypeChecker,
  sourceRoot: string,
): { declaration: ts.VariableDeclaration; value: string | number } | undefined {
  if (!ts.isIdentifier(expression)) return undefined;
  const declaration = originalSymbol(checker, expression)?.valueDeclaration;
  if (
    !declaration ||
    !ts.isVariableDeclaration(declaration) ||
    !ts.isVariableDeclarationList(declaration.parent) ||
    declaration.parent.flags !== ts.NodeFlags.Const ||
    !declaration.initializer ||
    !isProjectSourceFile(declaration.getSourceFile(), sourceRoot)
  ) {
    return undefined;
  }
  const value = primitiveValue(declaration.initializer);
  return value === undefined ? undefined : { declaration, value };
}

function propertyDomain(
  expression: ts.Expression,
  checker: ts.TypeChecker,
): { key: string; values: readonly (string | number)[] } | undefined {
  if (!ts.isPropertyAccessExpression(expression)) return undefined;
  const propertySymbol = checker.getSymbolAtLocation(expression.name);
  const declarations = propertySymbol?.declarations;
  if (!declarations?.length) return undefined;
  const type = checker.getTypeAtLocation(expression);
  if (!type.isUnion() || type.types.length < 2) return undefined;
  const values: (string | number)[] = [];
  for (const variant of type.types) {
    if (variant.getSymbol()?.declarations?.some(ts.isEnumMember)) return undefined;
    if (variant.isStringLiteral() || variant.isNumberLiteral()) {
      values.push(variant.value);
    } else {
      return undefined;
    }
  }
  const distinct = new Set(values.map((value) => JSON.stringify([typeof value, value])));
  if (distinct.size !== values.length) return undefined;
  const sorted = [...distinct].sort();
  const owners = declarations
    .map((declaration) => `${path.resolve(declaration.getSourceFile().fileName)}:${String(declaration.pos)}`)
    .sort();
  return { key: JSON.stringify([expression.name.text, owners, sorted]), values };
}

function valueKey(value: string | number): string {
  return JSON.stringify([typeof value, value]);
}

function build(program: ts.Program, sourceRoot: string): Map<string, ClosedComparisonFinding[]> {
  const checker = program.getTypeChecker();
  interface Group {
    property: string;
    expected: Set<string>;
    observed: Map<string, Set<ts.VariableDeclaration>>;
  }
  const groups = new Map<string, Group>();

  function compare(property: ts.Expression, constant: ts.Expression): void {
    const domain = propertyDomain(property, checker);
    if (!domain) return;
    const candidate = namedConstant(constant, checker, sourceRoot);
    if (
      !candidate ||
      !domain.values.some((value) => value === candidate.value && typeof value === typeof candidate.value)
    ) {
      return;
    }
    const name = ts.isPropertyAccessExpression(property) ? property.name.text : "";
    const group = groups.get(domain.key) ?? {
      property: name,
      expected: new Set(domain.values.map(valueKey)),
      observed: new Map<string, Set<ts.VariableDeclaration>>(),
    };
    const key = valueKey(candidate.value);
    const declarations = group.observed.get(key) ?? new Set<ts.VariableDeclaration>();
    declarations.add(candidate.declaration);
    group.observed.set(key, declarations);
    groups.set(domain.key, group);
  }

  function visit(node: ts.Node): void {
    if (
      ts.isBinaryExpression(node) &&
      (node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken ||
        node.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken)
    ) {
      compare(node.left, node.right);
      compare(node.right, node.left);
    }
    ts.forEachChild(node, visit);
  }

  for (const source of program.getSourceFiles()) {
    if (isProjectSourceFile(source, sourceRoot)) visit(source);
  }

  const findings = new Map<string, ClosedComparisonFinding[]>();
  const reported = new Set<ts.VariableDeclaration>();
  for (const group of groups.values()) {
    if (
      group.observed.size !== group.expected.size ||
      [...group.expected].some((value) => !group.observed.has(value))
    ) {
      continue;
    }
    const declarations = [...group.observed.values()].flatMap((values) => [...values]);
    if (declarations.length < 2) continue;
    for (const declaration of declarations) {
      if (reported.has(declaration)) continue;
      reported.add(declaration);
      const source = declaration.getSourceFile();
      const location = source.getLineAndCharacterOfPosition(declaration.name.getStart(source));
      const file = path.resolve(source.fileName);
      const entries = findings.get(file) ?? [];
      entries.push({
        line: location.line + 1,
        column: location.character,
        message: `Named constants exhaust the fixed alternatives of property ${group.property}. Consolidate them into one TypeScript enum. See docs/next-codebase-guide/rules/constants-rule.md`,
      });
      findings.set(file, entries);
    }
  }
  return findings;
}

export function closedComparisonConstants(
  program: ts.Program,
  sourceRoot: string,
): Map<string, ClosedComparisonFinding[]> {
  let byRoot = cache.get(program);
  if (!byRoot) {
    byRoot = new Map();
    cache.set(program, byRoot);
  }
  const cached = byRoot.get(sourceRoot);
  if (cached) return cached;
  const findings = build(program, sourceRoot);
  byRoot.set(sourceRoot, findings);
  return findings;
}
