/**
 * Detect an enum member used in a demonstrably different closed domain.
 *
 * Value equality is not evidence that two distinct contracts are compatible.
 * The domain comes from typed literal unions or a recognized platform API,
 * never from the enum's name or from another coincidentally equal string.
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

// Non-abstract WAI-ARIA role vocabulary, including document structure roles.
// This adapter is intentionally conservative: unknown-only enum vocabularies
// are left to other validators rather than being classified on a guess.
// https://www.w3.org/TR/wai-aria-1.3/#role_definitions
const ariaRoles = new Set([
  "alert",
  "alertdialog",
  "application",
  "article",
  "banner",
  "blockquote",
  "button",
  "caption",
  "cell",
  "checkbox",
  "code",
  "columnheader",
  "combobox",
  "comment",
  "complementary",
  "contentinfo",
  "definition",
  "deletion",
  "dialog",
  "directory",
  "document",
  "emphasis",
  "feed",
  "figure",
  "form",
  "generic",
  "grid",
  "gridcell",
  "group",
  "heading",
  "img",
  "insertion",
  "link",
  "list",
  "listbox",
  "listitem",
  "log",
  "main",
  "mark",
  "marquee",
  "math",
  "menu",
  "menubar",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "meter",
  "navigation",
  "none",
  "note",
  "option",
  "paragraph",
  "presentation",
  "progressbar",
  "radio",
  "radiogroup",
  "region",
  "row",
  "rowgroup",
  "rowheader",
  "scrollbar",
  "search",
  "searchbox",
  "separator",
  "slider",
  "spinbutton",
  "status",
  "strong",
  "subscript",
  "superscript",
  "switch",
  "tab",
  "table",
  "tablist",
  "tabpanel",
  "term",
  "textbox",
  "time",
  "timer",
  "toolbar",
  "tooltip",
  "tree",
  "treegrid",
  "treeitem",
]);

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
  for (const source of program.getSourceFiles()) {
    if (!isProjectSourceFile(source, root)) continue;
    const imports = importBindings(source, checker);

    function visit(node: ts.Node): void {
      if (ts.isPropertyAccessExpression(node) || ts.isIdentifier(node)) {
        const role = roleContext(checker, imports, node);
        const target = role ? ariaRoles : closedDomain(checker.getContextualType(node));
        const sourceEnum = target ? origin(checker, node, root) : undefined;
        if (sourceEnum) {
          const { declaration } = sourceEnum;
          let values = domains.get(declaration);
          if (!domains.has(declaration)) {
            values = enumValues(checker, declaration);
            domains.set(declaration, values);
          }
          if (values) {
            // WAI-ARIA is open to new role tokens: require a verified overlap
            // before classifying a project enum's vocabulary as conflicting.
            const selectedValue = memberValue(checker, declaration, sourceEnum.member);
            if (
              target &&
              (role || (selectedValue !== undefined && target.has(selectedValue))) &&
              differsFrom(values, target)
            ) {
              const position = source.getLineAndCharacterOfPosition(node.getStart(source));
              const entries = findings.get(path.resolve(source.fileName)) ?? [];
              entries.push({
                line: position.line + 1,
                column: position.character,
                message: role
                  ? `Enum ${declaration.name.text} contains non-ARIA values and must not represent an ARIA role. ${DOC}`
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
