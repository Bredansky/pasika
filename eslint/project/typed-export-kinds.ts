/**
 * Overrides syntactic export kinds with TypeScript type information where it
 * matters most: an exported constant is a schema only when its value really is
 * a Zod schema, not because its name ends in "Schema".
 */
import ts from "typescript";
import { classifyValueSyntax, type ExportKind, type ModuleExport } from "./parse-module";
import { isZodSchemaType } from "./zod-schema-type";
import type { ProjectIndex } from "./index";

const refinedIndexCache = new WeakMap<ts.Program, WeakMap<ProjectIndex, ProjectIndex>>();

function bindingIdentifiers(name: ts.BindingName): ts.Identifier[] {
  if (ts.isIdentifier(name)) return [name];
  const identifiers: ts.Identifier[] = [];
  for (const element of name.elements) {
    if (ts.isOmittedExpression(element)) continue;
    identifiers.push(...bindingIdentifiers(element.name));
  }
  return identifiers;
}

function enclosingVariableDeclaration(identifier: ts.Identifier): ts.VariableDeclaration | undefined {
  let current: ts.Node = identifier.parent;
  while (!ts.isVariableDeclaration(current)) {
    if (ts.isSourceFile(current)) return undefined;
    current = current.parent;
  }
  return current;
}

/** Literals and function values cannot be a Zod schema instance. */
function mayHoldSchemaValue(initializer: ts.Expression | undefined): boolean {
  if (initializer === undefined) return false;
  return (
    ts.isCallExpression(initializer) ||
    ts.isNewExpression(initializer) ||
    ts.isIdentifier(initializer) ||
    ts.isPropertyAccessExpression(initializer) ||
    ts.isElementAccessExpression(initializer) ||
    ts.isParenthesizedExpression(initializer) ||
    ts.isAsExpression(initializer) ||
    ts.isSatisfiesExpression(initializer) ||
    ts.isNonNullExpression(initializer) ||
    ts.isConditionalExpression(initializer)
  );
}

function refinedKind(
  entry: ModuleExport,
  localName: string,
  declaration: ts.VariableDeclaration | undefined,
  checker: ts.TypeChecker,
  isTsx: boolean,
): ExportKind {
  const initializer = declaration?.initializer;
  if (declaration !== undefined && initializer !== undefined && mayHoldSchemaValue(initializer)) {
    const typeNode = ts.isIdentifier(declaration.name) ? declaration : declaration.name;
    if (isZodSchemaType(checker.getTypeAtLocation(typeNode), checker)) return "schema";
  }
  if (entry.kind === "schema") return classifyValueSyntax(localName, initializer, isTsx);
  return entry.kind;
}

function refineModuleExports(
  file: string,
  exports: readonly ModuleExport[],
  sourceFile: ts.SourceFile,
  checker: ts.TypeChecker,
): readonly ModuleExport[] {
  const isTsx = file.endsWith(".tsx") || file.endsWith(".jsx");
  const bindings = new Map<string, ts.Identifier>();
  const aliases = new Map<string, string>();
  for (const statement of sourceFile.statements) {
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        for (const identifier of bindingIdentifiers(declaration.name)) bindings.set(identifier.text, identifier);
      }
    } else if (
      ts.isExportDeclaration(statement) &&
      !statement.moduleSpecifier &&
      statement.exportClause &&
      ts.isNamedExports(statement.exportClause)
    ) {
      for (const element of statement.exportClause.elements) {
        const local = element.propertyName ?? element.name;
        if (ts.isIdentifier(local)) aliases.set(element.name.text, local.text);
      }
    }
  }

  let changed = false;
  const refined: ModuleExport[] = [];
  for (const entry of exports) {
    if (entry.kind !== "schema" && entry.kind !== "constant") {
      refined.push(entry);
      continue;
    }
    const localName = aliases.get(entry.name) ?? entry.name;
    const identifier = bindings.get(localName);
    if (identifier === undefined) {
      refined.push(entry);
      continue;
    }
    const declaration = enclosingVariableDeclaration(identifier);
    const kind = refinedKind(entry, localName, declaration, checker, isTsx);
    if (kind === entry.kind) {
      refined.push(entry);
      continue;
    }
    changed = true;
    refined.push({ ...entry, kind });
  }
  return changed ? refined : exports;
}

/**
 * Returns an index whose schema/constant export kinds were checked against the
 * program's real types. Files missing or stale in the program keep their
 * syntactic kinds. Cached per program and index.
 */
export function refineProjectIndexWithTypes(index: ProjectIndex, program: ts.Program): ProjectIndex {
  const cached = refinedIndexCache.get(program)?.get(index);
  if (cached !== undefined) return cached;

  const checker = program.getTypeChecker();
  const modules = new Map(index.modules);
  let changed = false;
  for (const [file, module] of index.modules) {
    if (!module.exports.some((entry) => entry.kind === "schema" || entry.kind === "constant")) continue;
    const sourceFile = program.getSourceFile(file);
    const indexedText = index.sources.get(file);
    if (sourceFile === undefined || (indexedText !== undefined && sourceFile.text !== indexedText)) continue;
    const exports = refineModuleExports(file, module.exports, sourceFile, checker);
    if (exports === module.exports) continue;
    modules.set(file, { ...module, exports: [...exports] });
    changed = true;
  }

  const result = changed ? { ...index, modules } : index;
  const byIndex = refinedIndexCache.get(program) ?? new WeakMap<ProjectIndex, ProjectIndex>();
  byIndex.set(index, result);
  refinedIndexCache.set(program, byIndex);
  return result;
}
