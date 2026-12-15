/** Statically prove that a string constant reaches a JSX text sink before suggesting a locale. */
import path from "node:path";
import ts from "typescript";
import { resolveSpecifier, symbolKey, type ProjectIndex } from "../project/index";
import { analyzeLocaleDefinitions } from "./locale-definitions";

const DISPLAY_PROPERTY_NAMES = new Set(["name", "label", "text", "title"]);
const DISPLAY_ATTRIBUTE_NAMES = new Set(["alt", "aria-label", "placeholder", "title", "label"]);
const localeValuesByProject = new WeakMap<ProjectIndex, ReadonlyMap<string, string>>();

function parse(file: string, text: string): ts.SourceFile {
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}

function propertyName(name: ts.PropertyName): string | undefined {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name)) return name.text;
  return undefined;
}

function exportedBy(
  moduleFile: string,
  declarationFile: string,
  name: string,
  index: ProjectIndex,
  visited = new Set<string>(),
): boolean {
  if (moduleFile === declarationFile) return true;
  if (visited.has(moduleFile)) return false;
  visited.add(moduleFile);

  for (const entry of index.modules.get(moduleFile)?.reexports ?? []) {
    if (entry.names.length > 0 && !entry.names.includes(name)) continue;
    const target = resolveSpecifier(moduleFile, entry.specifier, index);
    if (target && exportedBy(target, declarationFile, name, index, visited)) return true;
  }
  return false;
}

function importedBindings(
  file: string,
  source: ts.SourceFile,
  owner: string,
  name: string,
  index: ProjectIndex,
): Set<string> {
  const bindings = new Set<string>();
  if (file === owner) bindings.add(name);

  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
    const clause = statement.importClause;
    if (
      !clause ||
      clause.phaseModifier === ts.SyntaxKind.TypeKeyword ||
      !clause.namedBindings ||
      !ts.isNamedImports(clause.namedBindings)
    ) {
      continue;
    }
    const target = resolveSpecifier(file, statement.moduleSpecifier.text, index);
    if (!target || !exportedBy(target, owner, name, index)) continue;
    for (const element of clause.namedBindings.elements) {
      if (!element.isTypeOnly && (element.propertyName?.text ?? element.name.text) === name) {
        bindings.add(element.name.text);
      }
    }
  }
  return bindings;
}

function isBinding(expression: ts.Expression | undefined, names: ReadonlySet<string>): boolean {
  if (!expression) return false;
  if (ts.isParenthesizedExpression(expression)) return isBinding(expression.expression, names);
  return ts.isIdentifier(expression) && names.has(expression.text);
}

function isDisplayProperty(node: ts.ObjectLiteralExpression, names: ReadonlySet<string>): boolean {
  return node.properties.some((property) => {
    if (ts.isShorthandPropertyAssignment(property)) {
      return DISPLAY_PROPERTY_NAMES.has(property.name.text) && names.has(property.name.text);
    }
    return (
      ts.isPropertyAssignment(property) &&
      DISPLAY_PROPERTY_NAMES.has(propertyName(property.name) ?? "") &&
      isBinding(property.initializer, names)
    );
  });
}

function visiblyUsed(source: ts.SourceFile, names: ReadonlySet<string>): boolean {
  let visible = false;
  const visit = (node: ts.Node): void => {
    if (visible) return;
    if (
      ts.isJsxExpression(node) &&
      (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent)) &&
      isBinding(node.expression, names)
    ) {
      visible = true;
      return;
    }
    if (ts.isJsxAttribute(node) && node.initializer && ts.isJsxExpression(node.initializer)) {
      const attribute = node.name.getText(source);
      const expression = node.initializer.expression;
      if (
        (DISPLAY_ATTRIBUTE_NAMES.has(attribute) || /(?:Label|Text|Title)$/u.test(attribute)) &&
        ((expression !== undefined && isBinding(expression, names)) ||
          (expression !== undefined &&
            ts.isObjectLiteralExpression(expression) &&
            isDisplayProperty(expression, names)))
      ) {
        visible = true;
        return;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return visible;
}

function reachesDisplay(index: ProjectIndex, owner: string, name: string): boolean {
  const consumers = new Set([owner, ...(index.symbolConsumers.get(symbolKey(owner, name)) ?? [])]);
  for (const file of consumers) {
    if (/\.(?:test|spec)\.[cm]?[jt]sx?$/u.test(file)) continue;
    const contents = index.sources.get(file);
    if (contents === undefined) continue;
    const source = parse(file, contents);
    const names = importedBindings(file, source, owner, name, index);
    if (names.size > 0 && visiblyUsed(source, names)) return true;
  }
  return false;
}

function localeValues(index: ProjectIndex, localesIndex: string): ReadonlyMap<string, string> {
  const cached = localeValuesByProject.get(index);
  if (cached) return cached;

  const values = new Map<string, string>();
  const { definitions, errors } = analyzeLocaleDefinitions(localesIndex, index);
  if (errors.length === 0) {
    for (const [namespace, definition] of definitions) {
      for (const [key, text] of definition.values) {
        const reference = namespace === "global" ? `locales.${key}` : `locales.${namespace}.${key}`;
        if (!values.has(text)) values.set(text, reference);
      }
    }
  }
  localeValuesByProject.set(index, values);
  return values;
}

/** Return a locale reference only if a matching literal also has a proven display consumer. */
export function reusedVisibleLocale(
  index: ProjectIndex | undefined,
  declarationFile: string,
  name: string,
  value: string,
): string | undefined {
  if (!index?.sources.has(declarationFile)) return undefined;
  const localesIndex = path.join(index.sourceRoot, "locales", "index.ts");
  if (!index.sources.has(localesIndex)) return undefined;
  const reference = localeValues(index, localesIndex).get(value);
  return reference && reachesDisplay(index, declarationFile, name) ? reference : undefined;
}
