/**
 * Check every enum member against the destination's proven closed contract.
 *
 * The TypeScript type checker defines the destination domain. Open types do
 * not prove a semantic mismatch, and neither API names nor matching literals
 * establish ownership.
 *
 * @see docs/next-codebase-guide/rules/constants-rule.md
 */
import path from "node:path";
import ts from "typescript";
import { isProjectSourceFile } from "./source-file-scope";

type DomainValue = string | number;
type Domain = ReadonlySet<DomainValue>;

interface Finding {
  line: number;
  column: number;
  message: string;
}

const DOC = "See docs/next-codebase-guide/rules/constants-rule.md";
const cache = new WeakMap<ts.Program, Map<string, Map<string, Finding[]>>>();

function resolvedSymbol(checker: ts.TypeChecker, identifier: ts.Identifier): ts.Symbol | undefined {
  const symbol = checker.getSymbolAtLocation(identifier);
  return symbol?.flags === ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
}

function origin(
  checker: ts.TypeChecker,
  node: ts.Expression,
  root: string,
  seen = new Set<ts.Node>(),
): ts.EnumDeclaration | undefined {
  if (seen.has(node) || seen.size > 8) return undefined;
  seen.add(node);
  if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression)) {
    const declaration = resolvedSymbol(checker, node.expression)?.declarations?.find(ts.isEnumDeclaration);
    return declaration && isProjectSourceFile(declaration.getSourceFile(), root) ? declaration : undefined;
  }
  if (!ts.isIdentifier(node)) return undefined;
  const symbol = resolvedSymbol(checker, node);
  const declaration = symbol?.valueDeclaration;
  if (
    !declaration ||
    !ts.isVariableDeclaration(declaration) ||
    !declaration.initializer ||
    !ts.isVariableDeclarationList(declaration.parent) ||
    declaration.parent.flags !== ts.NodeFlags.Const ||
    !isProjectSourceFile(declaration.getSourceFile(), root)
  ) {
    return undefined;
  }
  return origin(checker, declaration.initializer, root, seen);
}

function enumValues(checker: ts.TypeChecker, declaration: ts.EnumDeclaration): Domain | undefined {
  const values = new Set<DomainValue>();
  for (const member of declaration.members) {
    const value = checker.getConstantValue(member);
    if (typeof value !== "string" && typeof value !== "number") return undefined;
    values.add(value);
  }
  return values.size > 0 ? values : undefined;
}

function closedDomain(type: ts.Type | undefined): Domain | undefined {
  if (!type) return undefined;
  const values = new Set<DomainValue>();
  for (const member of type.isUnion() ? type.types : [type]) {
    // Optional nullable values do not change which enum member values fit.
    // eslint-disable-next-line no-bitwise -- TypeScript TypeFlags are a bitmask.
    if (member.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null)) continue;
    if (member.isStringLiteral() || member.isNumberLiteral()) values.add(member.value);
    else return undefined;
  }
  return values.size > 0 ? values : undefined;
}

function build(program: ts.Program, root: string): Map<string, Finding[]> {
  const checker = program.getTypeChecker();
  const findings = new Map<string, Finding[]>();
  const domains = new Map<ts.EnumDeclaration, Domain | undefined>();
  for (const source of program.getSourceFiles()) {
    if (!isProjectSourceFile(source, root)) continue;

    function visit(node: ts.Node): void {
      if (ts.isPropertyAccessExpression(node) || ts.isIdentifier(node)) {
        const destination = closedDomain(checker.getContextualType(node));
        const declaration = destination ? origin(checker, node, root) : undefined;
        if (declaration && destination) {
          let values = domains.get(declaration);
          if (!domains.has(declaration)) {
            values = enumValues(checker, declaration);
            domains.set(declaration, values);
          }
          if (values && ![...values].every((value) => destination.has(value))) {
            const position = source.getLineAndCharacterOfPosition(node.getStart(source));
            const entries = findings.get(path.resolve(source.fileName)) ?? [];
            entries.push({
              line: position.line + 1,
              column: position.character,
              message: `Not all members of enum ${declaration.name.text} fit the destination's closed type. ${DOC}`,
            });
            findings.set(path.resolve(source.fileName), entries);
          }
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  return findings;
}

export function semanticEnumDomains(program: ts.Program, root: string): Map<string, Finding[]> {
  let roots = cache.get(program);
  if (!roots) {
    roots = new Map();
    cache.set(program, roots);
  }
  let findings = roots.get(root);
  if (!findings) {
    findings = build(program, root);
    roots.set(root, findings);
  }
  return findings;
}
