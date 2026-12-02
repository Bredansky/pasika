/**
 * Prove finite value alternatives through an actual project-owned contract.
 *
 * A couple of calls with string arguments is NOT evidence that a parameter's
 * domain is closed. An exhaustive switch with a throwing default, on the
 * other hand, explicitly rejects unknown values. Only report declarations
 * owned by the project, never lib.dom or third-party parameters.
 *
 * @see docs/next-codebase-guide/rules/constants-rule.md
 */
import path from "node:path";
import ts from "typescript";
import { isProjectSourceFile } from "./source-file-scope";

export interface OwnedValueSlotFinding {
  line: number;
  column: number;
  message: string;
}

const cache = new WeakMap<ts.Program, Map<string, Map<string, OwnedValueSlotFinding[]>>>();

function originalSymbol(checker: ts.TypeChecker, node: ts.Node): ts.Symbol | undefined {
  const symbol = checker.getSymbolAtLocation(node);
  return symbol?.flags === ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
}

function unwrap(node: ts.Expression): ts.Expression {
  let value = node;
  while (ts.isParenthesizedExpression(value) || ts.isAsExpression(value) || ts.isSatisfiesExpression(value)) {
    value = value.expression;
  }
  return value;
}

function staticValue(
  expression: ts.Expression,
  checker: ts.TypeChecker,
  seen = new Set<ts.Symbol>(),
): string | number | undefined {
  const node = unwrap(expression);
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text.replaceAll("_", ""));
  if (ts.isPrefixUnaryExpression(node) && ts.isNumericLiteral(node.operand)) {
    if (node.operator === ts.SyntaxKind.MinusToken) return -Number(node.operand.text);
    if (node.operator === ts.SyntaxKind.PlusToken) return Number(node.operand.text);
  }
  if (!ts.isIdentifier(node) && !ts.isPropertyAccessExpression(node)) return undefined;
  const symbol = originalSymbol(checker, ts.isPropertyAccessExpression(node) ? node.name : node);
  if (!symbol || seen.has(symbol)) return undefined;
  seen.add(symbol);
  const declaration = symbol.valueDeclaration;
  if (declaration && ts.isEnumMember(declaration)) return checker.getConstantValue(declaration);
  if (
    declaration &&
    ts.isVariableDeclaration(declaration) &&
    ts.isVariableDeclarationList(declaration.parent) &&
    declaration.parent.flags === ts.NodeFlags.Const &&
    declaration.initializer
  ) {
    return staticValue(declaration.initializer, checker, seen);
  }
  return undefined;
}

function ownedPrimitiveSlot(
  expression: ts.Expression,
  checker: ts.TypeChecker,
  root: string,
): ts.ParameterDeclaration | ts.PropertySignature | ts.PropertyDeclaration | undefined {
  const node = unwrap(expression);
  const target = ts.isPropertyAccessExpression(node) ? node.name : node;
  if (!ts.isIdentifier(target)) return undefined;
  const declaration = originalSymbol(checker, target)?.valueDeclaration;
  if (
    !declaration ||
    !(ts.isParameter(declaration) || ts.isPropertySignature(declaration) || ts.isPropertyDeclaration(declaration)) ||
    !declaration.type ||
    (declaration.type.kind !== ts.SyntaxKind.StringKeyword && declaration.type.kind !== ts.SyntaxKind.NumberKeyword) ||
    !isProjectSourceFile(declaration.getSourceFile(), root)
  ) {
    return undefined;
  }
  return declaration;
}

function defaultThrows(statement: ts.SwitchStatement): boolean {
  const fallback = statement.caseBlock.clauses.find(ts.isDefaultClause);
  if (!fallback) return false;
  const first = fallback.statements[0];
  if (!first) return false;
  if (ts.isThrowStatement(first)) return true;
  if (!ts.isBlock(first) || first.statements.length !== 1) return false;
  const nested = first.statements[0];
  return nested !== undefined && ts.isThrowStatement(nested);
}

function build(program: ts.Program, root: string): Map<string, OwnedValueSlotFinding[]> {
  const checker = program.getTypeChecker();
  const findings = new Map<string, OwnedValueSlotFinding[]>();
  const reported = new Set<ts.Node>();

  function visit(node: ts.Node): void {
    // Only an unconditional, first-statement switch proves that no other
    // values can escape through earlier returns or conditional branches.
    if (ts.isSwitchStatement(node)) {
      const parentBlock = node.parent;
      if (ts.isBlock(parentBlock) && parentBlock.statements[0] === node) {
        const functionOwner = parentBlock.parent;
        const firstUnconditionalSwitch =
          (ts.isFunctionDeclaration(functionOwner) ||
            ts.isFunctionExpression(functionOwner) ||
            ts.isArrowFunction(functionOwner) ||
            ts.isMethodDeclaration(functionOwner)) &&
          functionOwner.body === parentBlock;
        if (firstUnconditionalSwitch && defaultThrows(node)) {
          const declaration = ownedPrimitiveSlot(node.expression, checker, root);
          if (declaration && !reported.has(declaration)) {
            const cases = node.caseBlock.clauses.filter(ts.isCaseClause);
            const values = cases.map((entry) => staticValue(entry.expression, checker));
            if (
              cases.length >= 2 &&
              values.every((value) => typeof value === "string" || typeof value === "number") &&
              new Set(values.map((value) => JSON.stringify([typeof value, value]))).size >= 2
            ) {
              reported.add(declaration);
              const source = declaration.getSourceFile();
              const name = declaration.name.getText(source);
              const at = declaration.type ?? declaration;
              const location = source.getLineAndCharacterOfPosition(at.getStart(source));
              const file = path.resolve(source.fileName);
              const entries = findings.get(file) ?? [];
              entries.push({
                line: location.line + 1,
                column: location.character,
                message: `Project-owned value slot ${name} rejects all but multiple fixed alternatives. Replace its broad string/number contract with an enum. See docs/next-codebase-guide/rules/constants-rule.md`,
              });
              findings.set(file, entries);
            }
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  }

  for (const source of program.getSourceFiles()) {
    if (isProjectSourceFile(source, root)) visit(source);
  }
  return findings;
}

export function ownedClosedValueSlots(program: ts.Program, sourceRoot: string): Map<string, OwnedValueSlotFinding[]> {
  const root = path.resolve(sourceRoot);
  const roots = cache.get(program) ?? new Map<string, Map<string, OwnedValueSlotFinding[]>>();
  const existing = roots.get(root);
  if (existing) return existing;
  const result = build(program, root);
  roots.set(root, result);
  cache.set(program, roots);
  return result;
}
