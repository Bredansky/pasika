/**
 * Detect an enum member used in a demonstrably different closed domain.
 *
 * Value equality is not evidence that two distinct contracts are compatible.
 * Closed literal unions identify typed destinations. Known ARIA APIs identify
 * role destinations, but require independent evidence of visual-variant
 * ownership before reporting a conflict. Names and matching strings are not proof.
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

const roleQueries = new Set([
  "getByRole",
  "getAllByRole",
  "queryByRole",
  "queryAllByRole",
  "findByRole",
  "findAllByRole",
]);
const testingLibrary = /^@testing-library\/(?:dom|react|vue|angular|svelte|preact|solid)$/u;

function resolvedSymbol(checker: ts.TypeChecker, identifier: ts.Identifier): ts.Symbol | undefined {
  const symbol = checker.getSymbolAtLocation(identifier);
  return symbol?.flags === ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
}

function origin(
  checker: ts.TypeChecker,
  node: ts.Expression,
  root: string,
  seen = new Set<ts.Node>(),
): { declaration: ts.EnumDeclaration; member: string } | undefined {
  if (seen.has(node) || seen.size > 8) return undefined;
  seen.add(node);
  if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression)) {
    const declaration = resolvedSymbol(checker, node.expression)?.declarations?.find(ts.isEnumDeclaration);
    return declaration && isProjectSourceFile(declaration.getSourceFile(), root)
      ? { declaration, member: node.name.text }
      : undefined;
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
  return values.size > 1 ? values : undefined;
}

function closedDomain(type: ts.Type | undefined): Domain | undefined {
  if (!type?.isUnion() || type.types.length < 2) return undefined;
  const values = new Set<DomainValue>();
  for (const member of type.types) {
    if (member.isStringLiteral() || member.isNumberLiteral()) values.add(member.value);
    else return undefined;
  }
  return values.size > 1 ? values : undefined;
}

function appearanceEnums(program: ts.Program, root: string): Set<ts.EnumDeclaration> {
  const checker = program.getTypeChecker();
  const declarations = new Set<ts.EnumDeclaration>();

  for (const source of program.getSourceFiles()) {
    if (!isProjectSourceFile(source, root)) continue;
    const factories = new Set<ts.Symbol>();
    for (const statement of source.statements) {
      if (
        !ts.isImportDeclaration(statement) ||
        !ts.isStringLiteral(statement.moduleSpecifier) ||
        statement.moduleSpecifier.text !== "class-variance-authority" ||
        !statement.importClause?.namedBindings ||
        !ts.isNamedImports(statement.importClause.namedBindings)
      ) {
        continue;
      }
      for (const element of statement.importClause.namedBindings.elements) {
        if ((element.propertyName?.text ?? element.name.text) !== "cva") continue;
        const symbol = checker.getSymbolAtLocation(element.name);
        if (symbol) factories.add(symbol);
      }
    }
    if (factories.size === 0) continue;

    function visit(node: ts.Node): void {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
        const factory = checker.getSymbolAtLocation(node.expression);
        const options = node.arguments[1];
        if (factory && factories.has(factory) && options && ts.isObjectLiteralExpression(options)) {
          const variants = options.properties.find(
            (property) =>
              ts.isPropertyAssignment(property) &&
              (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) &&
              property.name.text === "variants",
          );
          if (variants && ts.isPropertyAssignment(variants) && ts.isObjectLiteralExpression(variants.initializer)) {
            for (const variant of variants.initializer.properties) {
              if (!ts.isPropertyAssignment(variant) || !ts.isObjectLiteralExpression(variant.initializer)) continue;
              for (const entry of variant.initializer.properties) {
                if (!ts.isPropertyAssignment(entry) || !ts.isComputedPropertyName(entry.name)) continue;
                const declaration = origin(checker, entry.name.expression, root)?.declaration;
                if (declaration) declarations.add(declaration);
              }
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  return declarations;
}

function differsFrom(source: Domain, target: Domain): boolean {
  return [...source].some((value) => target.has(value)) && [...source].some((value) => !target.has(value));
}

function memberValue(checker: ts.TypeChecker, declaration: ts.EnumDeclaration, name: string): DomainValue | undefined {
  const member = declaration.members.find(
    (candidate) =>
      (ts.isIdentifier(candidate.name) || ts.isStringLiteral(candidate.name)) && candidate.name.text === name,
  );
  return member ? checker.getConstantValue(member) : undefined;
}

function importBindings(source: ts.SourceFile, checker: ts.TypeChecker): Map<ts.Symbol, string> {
  const bindings = new Map<ts.Symbol, string>();
  for (const statement of source.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      !testingLibrary.test(statement.moduleSpecifier.text) ||
      !statement.importClause?.namedBindings ||
      !ts.isNamedImports(statement.importClause.namedBindings)
    ) {
      continue;
    }
    for (const element of statement.importClause.namedBindings.elements) {
      const symbol = checker.getSymbolAtLocation(element.name);
      if (symbol) bindings.set(symbol, element.propertyName?.text ?? element.name.text);
    }
  }
  return bindings;
}

function imported(checker: ts.TypeChecker, bindings: Map<ts.Symbol, string>, node: ts.Identifier): string | undefined {
  const symbol = checker.getSymbolAtLocation(node);
  return symbol ? bindings.get(symbol) : undefined;
}

function isRoleQuery(
  checker: ts.TypeChecker,
  bindings: Map<ts.Symbol, string>,
  call: ts.CallExpression,
  argument: ts.Expression,
): boolean {
  if (ts.isIdentifier(call.expression)) {
    return roleQueries.has(imported(checker, bindings, call.expression) ?? "") && call.arguments[1] === argument;
  }
  if (!ts.isPropertyAccessExpression(call.expression) || !roleQueries.has(call.expression.name.text)) return false;
  if (call.arguments[0] !== argument) return false;
  const receiver = call.expression.expression;
  if (ts.isIdentifier(receiver)) return imported(checker, bindings, receiver) === "screen";
  if (ts.isCallExpression(receiver) && ts.isIdentifier(receiver.expression)) {
    return imported(checker, bindings, receiver.expression) === "within";
  }
  // For destructured render queries, provenance must come from the resolved
  // Testing Library declaration; identical user methods are not sufficient.
  const declaration = checker.getResolvedSignature(call)?.declaration;
  return declaration?.getSourceFile().fileName.replaceAll("\\", "/").includes("/@testing-library/dom/") ?? false;
}

function roleContext(checker: ts.TypeChecker, bindings: Map<ts.Symbol, string>, expression: ts.Expression): boolean {
  const parent = expression.parent;
  if (
    ts.isJsxExpression(parent) &&
    ts.isJsxAttribute(parent.parent) &&
    ts.isIdentifier(parent.parent.name) &&
    parent.parent.name.text === "role"
  ) {
    const opening = parent.parent.parent.parent;
    return (
      (ts.isJsxOpeningElement(opening) || ts.isJsxSelfClosingElement(opening)) &&
      ts.isIdentifier(opening.tagName) &&
      /^[a-z]/u.test(opening.tagName.text)
    );
  }
  if (ts.isCallExpression(parent)) {
    if (isRoleQuery(checker, bindings, parent, expression)) return true;
    const attribute = parent.arguments[0];
    if (
      ts.isPropertyAccessExpression(parent.expression) &&
      parent.expression.name.text === "setAttribute" &&
      parent.arguments[1] === expression &&
      attribute &&
      ts.isStringLiteral(attribute) &&
      attribute.text === "role"
    ) {
      const declaration = checker.getResolvedSignature(parent)?.declaration;
      return declaration?.getSourceFile().fileName.endsWith("lib.dom.d.ts") ?? false;
    }
  }
  return false;
}

function build(program: ts.Program, root: string): Map<string, Finding[]> {
  const checker = program.getTypeChecker();
  const findings = new Map<string, Finding[]>();
  const domains = new Map<ts.EnumDeclaration, Domain | undefined>();
  const visualEnums = appearanceEnums(program, root);
  for (const source of program.getSourceFiles()) {
    if (!isProjectSourceFile(source, root)) continue;
    const imports = importBindings(source, checker);

    function visit(node: ts.Node): void {
      if (ts.isPropertyAccessExpression(node) || ts.isIdentifier(node)) {
        const role = roleContext(checker, imports, node);
        const target = closedDomain(checker.getContextualType(node));
        const sourceEnum = role || target ? origin(checker, node, root) : undefined;
        if (sourceEnum) {
          const { declaration } = sourceEnum;
          let values = domains.get(declaration);
          if (!domains.has(declaration)) {
            values = enumValues(checker, declaration);
            domains.set(declaration, values);
          }
          if (values) {
            const selectedValue = memberValue(checker, declaration, sourceEnum.member);
            const wrongRole = role && visualEnums.has(declaration);
            const wrongTypedDomain =
              target && selectedValue !== undefined && target.has(selectedValue) && differsFrom(values, target);
            if (wrongRole || wrongTypedDomain) {
              const position = source.getLineAndCharacterOfPosition(node.getStart(source));
              const entries = findings.get(path.resolve(source.fileName)) ?? [];
              entries.push({
                line: position.line + 1,
                column: position.character,
                message: wrongRole
                  ? `Enum ${declaration.name.text} defines visual variants and must not represent an ARIA role. ${DOC}`
                  : `Enum ${declaration.name.text} mixes values outside this closed typed contract; equal literals do not establish the same semantic domain. ${DOC}`,
              });
              findings.set(path.resolve(source.fileName), entries);
            }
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
