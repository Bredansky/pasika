/** Detect a standalone constant mixed with a proven enum domain in the same call argument slot. */
import path from "node:path";
import ts from "typescript";
import { isProjectSourceFile } from "./source-file-scope";

interface LiteralDeclaration {
  file: string;
  name: string;
  value: string | number;
}
interface CallSlot {
  enumMembers: Map<ts.EnumDeclaration, Set<string>>;
  constants: Set<ts.Symbol>;
}

const cache = new WeakMap<ts.Program, ReadonlySet<string>>();
const domainKinds = new Set([
  "category",
  "direction",
  "format",
  "key",
  "kind",
  "level",
  "mode",
  "outcome",
  "phase",
  "reason",
  "state",
  "status",
  "type",
  "variant",
]);

function literalValue(expression: ts.Expression): string | number | undefined {
  let current = expression;
  while (ts.isParenthesizedExpression(current) || ts.isAsExpression(current) || ts.isSatisfiesExpression(current)) {
    current = current.expression;
  }
  if (ts.isStringLiteral(current) || ts.isNoSubstitutionTemplateLiteral(current)) return current.text;
  if (ts.isNumericLiteral(current)) return Number(current.text);
  return undefined;
}

function nameWords(name: string): string[] {
  return (name.match(/[A-Z]?[a-z]+|[A-Z]+(?![a-z])|[0-9]+/g) ?? []).map((word) => word.toLowerCase());
}

function matchesDomainName(enumName: string, candidateName: string): boolean {
  const base = enumName.endsWith("Enum") ? enumName.slice(0, -4) : enumName;
  const camel = base.charAt(0).toLowerCase() + base.slice(1);
  if (candidateName.startsWith(camel) && /^[A-Z]/.test(candidateName.slice(camel.length))) return true;

  // Allow a sub-domain that shares an owner and an explicit kind:
  // AdminAuthEnvKey / adminGoogleEmailKey.
  const ownerWords = nameWords(base);
  const candidateWords = nameWords(candidateName);
  return (
    ownerWords.length >= 3 &&
    candidateWords.length >= 3 &&
    ownerWords[0] === candidateWords[0] &&
    ownerWords.at(-1) === candidateWords.at(-1) &&
    domainKinds.has(ownerWords.at(-1) ?? "")
  );
}

function valuesShareShape(values: readonly (string | number)[], candidate: string | number): boolean {
  if (typeof candidate === "number") return values.every((value) => typeof value === "number");
  if (values.some((value) => typeof value !== "string")) return false;
  const shapes = [/^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/, /^[a-z][a-z0-9_-]*$/];
  return shapes.some((shape) => values.every((value) => shape.test(String(value))) && shape.test(candidate));
}

function originalSymbol(checker: ts.TypeChecker, identifier: ts.Identifier): ts.Symbol | undefined {
  const symbol = checker.getSymbolAtLocation(identifier);
  return symbol?.flags === ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
}

/**
 * Require two distinct enum members used in the SAME call argument position,
 * plus a similarly named literal constant with compatible values. Reusing an
 * API accepting strings, or using only one member, does not prove a domain.
 */
export function mixedEnumConstantMembers(program: ts.Program, sourceRoot: string): ReadonlySet<string> {
  const cached = cache.get(program);
  if (cached) return cached;
  const checker = program.getTypeChecker();
  const declarations = new Map<ts.Symbol, LiteralDeclaration>();
  const sources = program.getSourceFiles().filter((source) => isProjectSourceFile(source, sourceRoot));

  for (const source of sources) {
    for (const statement of source.statements) {
      if (!ts.isVariableStatement(statement) || statement.declarationList.flags !== ts.NodeFlags.Const) continue;
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name) || !declaration.initializer) continue;
        const value = literalValue(declaration.initializer);
        if (value === undefined) continue;
        const symbol = checker.getSymbolAtLocation(declaration.name);
        if (symbol) {
          declarations.set(symbol, { file: path.resolve(source.fileName), name: declaration.name.text, value });
        }
      }
    }
  }

  const matched = new Set<string>();
  for (const source of sources) {
    const slots = new Map<string, CallSlot>();
    function visit(node: ts.Node): void {
      if (ts.isCallExpression(node)) {
        node.arguments.forEach((argument, position) => {
          if (!ts.isIdentifier(argument) && !ts.isPropertyAccessExpression(argument)) return;
          const slotKey = `${node.expression.getText(source)}:${String(position)}`;
          const slot: CallSlot = slots.get(slotKey) ?? {
            enumMembers: new Map<ts.EnumDeclaration, Set<string>>(),
            constants: new Set<ts.Symbol>(),
          };
          if (ts.isIdentifier(argument)) {
            const symbol = originalSymbol(checker, argument);
            if (symbol && declarations.has(symbol)) slot.constants.add(symbol);
          } else {
            const member = checker.getSymbolAtLocation(argument.name)?.declarations?.find(ts.isEnumMember);
            if (
              member &&
              ts.isEnumDeclaration(member.parent) &&
              isProjectSourceFile(member.getSourceFile(), sourceRoot)
            ) {
              const owner = member.parent;
              const members = slot.enumMembers.get(owner) ?? new Set<string>();
              members.add(member.name.getText());
              slot.enumMembers.set(owner, members);
            }
          }
          slots.set(slotKey, slot);
        });
      }
      ts.forEachChild(node, visit);
    }

    visit(source);
    for (const slot of slots.values()) {
      if (slot.constants.size === 0) continue;
      for (const [owner, usedMembers] of slot.enumMembers) {
        if (usedMembers.size < 2 || owner.members.length < 2) continue;
        const values = owner.members.flatMap((member) => {
          const value = checker.getConstantValue(member);
          return value === undefined ? [] : [value];
        });
        if (values.length !== owner.members.length) continue;
        for (const symbol of slot.constants) {
          const declaration = declarations.get(symbol);
          if (!declaration || !matchesDomainName(owner.name.text, declaration.name)) continue;
          if (!valuesShareShape(values, declaration.value)) continue;
          if (values.includes(declaration.value)) continue;
          matched.add(`${declaration.file}:${declaration.name}`);
        }
      }
    }
  }
  cache.set(program, matched);
  return matched;
}
