/**
 * Infer enum member domains from resolved consumer contracts. A shared role
 * or an explicit use of the enum as a set of alternatives connects members;
 * disconnected proven roles are evidence of an artificial enum.
 */
import path from "node:path";
import ts from "typescript";
import { comparisonDomain, intrinsicAttributeDomain, mimePrefix } from "./constant-domain-fallbacks";

export interface EnumRoleConflict {
  owner: ts.EnumDeclaration;
  groups: string[][];
}

const keyRole = "property or attribute key";
const textRole = "text token";
const radixRole = "numeric radix";
const precisionRole = "numeric precision";
const cache = new WeakMap<ts.Program, Map<string, Map<ts.SourceFile, EnumRoleConflict[]>>>();

/** Standard-library interface, method, argument index, and semantic role.
 * Similar string operations share a role: a separator can also be searched for.
 */
const librarySlots = new Map<string, string>([
  ["Array.join:0", textRole],
  ["ReadonlyArray.join:0", textRole],
  ["String.split:0", textRole],
  ["String.startsWith:0", textRole],
  ["String.endsWith:0", textRole],
  ["String.includes:0", textRole],
  ["String.indexOf:0", textRole],
  ["String.lastIndexOf:0", textRole],
  ["String.replace:0", textRole],
  ["String.replace:1", textRole],
  ["String.replaceAll:0", textRole],
  ["String.replaceAll:1", textRole],
  ["String.padStart:1", textRole],
  ["String.padEnd:1", textRole],
  ["Element.getAttribute:0", keyRole],
  ["Element.setAttribute:0", keyRole],
  ["Element.hasAttribute:0", keyRole],
  ["Element.removeAttribute:0", keyRole],
  ["Element.toggleAttribute:0", keyRole],
  ["Storage.getItem:0", keyRole],
  ["Storage.setItem:0", keyRole],
  ["Storage.removeItem:0", keyRole],
  ["URLSearchParams.get:0", keyRole],
  ["URLSearchParams.getAll:0", keyRole],
  ["URLSearchParams.has:0", keyRole],
  ["URLSearchParams.set:0", keyRole],
  ["URLSearchParams.append:0", keyRole],
  ["URLSearchParams.delete:0", keyRole],
  ["Headers.get:0", keyRole],
  ["Headers.has:0", keyRole],
  ["Headers.set:0", keyRole],
  ["Headers.append:0", keyRole],
  ["Headers.delete:0", keyRole],
  ["Number.toString:0", radixRole],
  ["Number.toFixed:0", precisionRole],
  ["Number.toPrecision:0", precisionRole],
  ["Number.toExponential:0", precisionRole],
]);
const libraryMethods = new Set([...librarySlots.keys()].map((slot) => slot.split(".")[1]?.split(":")[0]));

function inProductionSource(root: string, file: string): boolean {
  const relative = path.relative(root, file);
  return (
    relative !== "" &&
    !relative.startsWith("..") &&
    !path.isAbsolute(relative) &&
    !/\.(?:test|spec|mock)\.[cm]?[jt]sx?$/u.test(file)
  );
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

function build(program: ts.Program, root: string): Map<ts.SourceFile, EnumRoleConflict[]> {
  const checker = program.getTypeChecker();
  const evidence = new Map<ts.EnumDeclaration, Map<ts.EnumMember, Set<string>>>();
  const alternatives = new Map<ts.EnumDeclaration, ts.EnumMember[][]>();
  const compositions = new Map<ts.EnumDeclaration, Map<ts.EnumMember, Set<ts.EnumMember>>>();

  function isLiteralMember(declaration: ts.EnumMember): boolean {
    const value = checker.getConstantValue(declaration);
    return typeof value === "string" || typeof value === "number";
  }

  function member(expression: ts.Expression, seen = new Set<ts.Node>()): ts.EnumMember | undefined {
    const node = unwrap(expression);
    if (seen.has(node) || seen.size >= 16) return undefined;
    seen.add(node);
    if (!ts.isIdentifier(node) && !ts.isPropertyAccessExpression(node) && !ts.isElementAccessExpression(node)) {
      return undefined;
    }
    const target = ts.isPropertyAccessExpression(node) ? node.name : node;
    const symbol =
      ts.isElementAccessExpression(node) && ts.isStringLiteral(node.argumentExpression)
        ? checker.getPropertyOfType(checker.getTypeAtLocation(node.expression), node.argumentExpression.text)
        : checker.getSymbolAtLocation(target);
    const resolved = symbol?.flags === ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
    const declaration = resolved?.valueDeclaration;
    if (!declaration || !inProductionSource(root, declaration.getSourceFile().fileName)) return undefined;
    if (ts.isEnumMember(declaration) && isLiteralMember(declaration)) return declaration;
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

  /** A typed enum-valued argument may represent several alternatives. */
  function typeMembers(type: ts.Type | undefined): ts.EnumMember[] {
    if (!type) return [];
    const result: ts.EnumMember[] = [];
    for (const part of type.isUnion() ? type.types : [type]) {
      if (part.flags === ts.TypeFlags.Undefined || part.flags === ts.TypeFlags.Null) continue;
      const declaration = part.getSymbol()?.valueDeclaration;
      if (
        !declaration ||
        !ts.isEnumMember(declaration) ||
        !isLiteralMember(declaration) ||
        !inProductionSource(root, declaration.getSourceFile().fileName)
      ) {
        return [];
      }
      result.push(declaration);
    }
    const owner = result[0]?.parent;
    return result.every((item) => item.parent === owner) ? result : [];
  }

  function record(expression: ts.Expression, role: string | undefined): void {
    if (!role) return;
    const direct = member(expression);
    const members = direct ? [direct] : typeMembers(checker.getTypeAtLocation(expression));
    for (const declaration of members) {
      const byMember = evidence.get(declaration.parent) ?? new Map<ts.EnumMember, Set<string>>();
      const roles = byMember.get(declaration) ?? new Set<string>();
      roles.add(role);
      byMember.set(declaration, roles);
      evidence.set(declaration.parent, byMember);
    }
  }

  // A declared consumer that actually accepts a finite set of this enum's
  // members is positive evidence of alternatives, rather than a name guess.
  // Limit this to direct argument/property/JSX value consumption; a mere
  // enum declaration or type alias is not proof of a shared domain.
  function recordAlternatives(expression: ts.Expression): void {
    const direct = member(expression);
    if (!direct) return;
    const expected = typeMembers(checker.getContextualType(expression));
    if (expected.length < 2 || !expected.includes(direct)) return;
    const groups = alternatives.get(direct.parent) ?? [];
    groups.push(expected);
    alternatives.set(direct.parent, groups);
  }

  function stringConcatenation(node: ts.Expression): node is ts.BinaryExpression {
    if (!ts.isBinaryExpression(node) || node.operatorToken.kind !== ts.SyntaxKind.PlusToken) return false;
    const type = checker.getTypeAtLocation(node);
    return type.flags === ts.TypeFlags.String || type.isStringLiteral();
  }

  /** Flatten only actual string composition, not nested function arguments,
   * arithmetic, or the mutually exclusive branches of a conditional.
   * Distinct fixed members enclosing a runtime slot are independent inputs
   * unless a resolved consumer provides evidence that they are alternatives.
   */
  function recordComposition(expression: ts.Expression): void {
    type Piece = ts.EnumMember | "runtime";
    const pieces: Piece[] = [];
    function flatten(input: ts.Expression): void {
      const node = unwrap(input);
      if (stringConcatenation(node)) {
        flatten(node.left);
        flatten(node.right);
        return;
      }
      if (ts.isTemplateExpression(node) && !ts.isTaggedTemplateExpression(node.parent)) {
        for (const span of node.templateSpans) flatten(span.expression);
        return;
      }
      const direct = member(node);
      if (direct) {
        if (typeof checker.getConstantValue(direct) === "string") pieces.push(direct);
        return;
      }
      const type = checker.getTypeAtLocation(node);
      if (type.flags === ts.TypeFlags.String || type.flags === ts.TypeFlags.Number) pieces.push("runtime");
    }
    flatten(expression);
    const preceding = new Set<ts.EnumMember>();
    const separated = new Set<ts.EnumMember>();
    for (const piece of pieces) {
      if (piece === "runtime") {
        for (const item of preceding) separated.add(item);
        continue;
      }
      for (const prior of separated) {
        if (prior === piece || prior.parent !== piece.parent) continue;
        const pairs = compositions.get(piece.parent) ?? new Map<ts.EnumMember, Set<ts.EnumMember>>();
        const peers = pairs.get(prior) ?? new Set<ts.EnumMember>();
        peers.add(piece);
        pairs.set(prior, peers);
        compositions.set(piece.parent, pairs);
      }
      preceding.add(piece);
    }
  }

  function libraryRole(node: ts.CallExpression, index: number): string | undefined {
    if (!ts.isPropertyAccessExpression(node.expression) || !libraryMethods.has(node.expression.name.text)) {
      return undefined;
    }
    const declaration = checker.getResolvedSignature(node)?.declaration;
    if (
      !declaration ||
      !program.isSourceFileDefaultLibrary(declaration.getSourceFile()) ||
      !ts.isInterfaceDeclaration(declaration.parent)
    ) {
      return undefined;
    }
    return librarySlots.get(`${declaration.parent.name.text}.${node.expression.name.text}:${String(index)}`);
  }

  function visit(node: ts.Node): void {
    if (
      (ts.isTemplateExpression(node) && !ts.isTaggedTemplateExpression(node.parent)) ||
      (ts.isBinaryExpression(node) && stringConcatenation(node))
    ) {
      // Only inspect maximal compositions: children are covered by flatten.
      const parent = node.parent;
      if (!(ts.isBinaryExpression(parent) && stringConcatenation(parent)) && !ts.isTemplateSpan(parent)) {
        recordComposition(node);
      }
    }
    if (
      ts.isComputedPropertyName(node) &&
      (ts.isPropertySignature(node.parent) ||
        ts.isPropertyDeclaration(node.parent) ||
        ts.isPropertyAssignment(node.parent))
    ) {
      record(node.expression, keyRole);
    }
    if (ts.isCallExpression(node)) {
      for (const [index, argument] of node.arguments.entries()) {
        record(argument, index === 0 && mimePrefix(program, checker, node) ? "media:mime" : libraryRole(node, index));
        recordAlternatives(argument);
      }
    }
    if (ts.isPropertyAssignment(node)) recordAlternatives(node.initializer);
    if (
      ts.isJsxAttribute(node) &&
      node.initializer &&
      ts.isJsxExpression(node.initializer) &&
      node.initializer.expression
    ) {
      record(node.initializer.expression, intrinsicAttributeDomain(node));
      recordAlternatives(node.initializer.expression);
    }
    if (
      ts.isBinaryExpression(node) &&
      [
        ts.SyntaxKind.EqualsEqualsEqualsToken,
        ts.SyntaxKind.ExclamationEqualsEqualsToken,
        ts.SyntaxKind.EqualsEqualsToken,
        ts.SyntaxKind.ExclamationEqualsToken,
      ].includes(node.operatorToken.kind)
    ) {
      record(node.left, comparisonDomain(program, checker, node.right));
      record(node.right, comparisonDomain(program, checker, node.left));
    }
    ts.forEachChild(node, visit);
  }

  for (const source of program.getSourceFiles()) {
    if (!source.isDeclarationFile && inProductionSource(root, source.fileName)) visit(source);
  }

  const result = new Map<ts.SourceFile, EnumRoleConflict[]>();
  for (const owner of new Set([...evidence.keys(), ...compositions.keys()])) {
    const members = evidence.get(owner) ?? new Map<ts.EnumMember, Set<string>>();
    // Merge connected roles and explicit alternative sets. A shared role
    // provides evidence of compatibility; lack of evidence alone is not a
    // violation. Unknown members cannot manufacture an unrelated domain.
    const components: { members: Set<ts.EnumMember>; roles: Set<string> }[] = [];
    function connect(group: Set<ts.EnumMember>, roles: Set<string>): void {
      const mergedMembers = new Set(group);
      const mergedRoles = new Set(roles);
      for (let index = components.length - 1; index >= 0; index--) {
        const candidate = components[index];
        if (!candidate) continue;
        if (
          ![...candidate.members].some((item) => mergedMembers.has(item)) &&
          ![...candidate.roles].some((role) => mergedRoles.has(role))
        ) {
          continue;
        }
        for (const item of candidate.members) mergedMembers.add(item);
        for (const role of candidate.roles) mergedRoles.add(role);
        components.splice(index, 1);
      }
      components.push({ members: mergedMembers, roles: mergedRoles });
    }
    for (const [item, roles] of members) connect(new Set([item]), roles);
    for (const group of alternatives.get(owner) ?? []) connect(new Set(group), new Set());
    const groups = components.filter((group) => group.roles.size > 0).map((group) => [...group.roles].sort());
    const compositionPairs = compositions.get(owner);
    const composedMembers = new Set<string>();
    for (const [left, peers] of compositionPairs ?? []) {
      for (const right of peers) {
        if (components.some((group) => group.members.has(left) && group.members.has(right))) continue;
        composedMembers.add(left.name.getText());
        composedMembers.add(right.name.getText());
      }
    }
    if (composedMembers.size > 0) {
      groups.push([`independent string composition: ${[...composedMembers].sort().join(", ")}`]);
    }
    if (groups.length < 2 && composedMembers.size === 0) continue;
    const source = owner.getSourceFile();
    const entries = result.get(source) ?? [];
    entries.push({ owner, groups });
    result.set(source, entries);
  }
  return result;
}

export function getEnumRoleConflicts(program: ts.Program, root: string): Map<ts.SourceFile, EnumRoleConflict[]> {
  const roots = cache.get(program) ?? new Map<string, Map<ts.SourceFile, EnumRoleConflict[]>>();
  const existing = roots.get(root);
  if (existing) return existing;
  const result = build(program, root);
  roots.set(root, result);
  cache.set(program, roots);
  return result;
}
