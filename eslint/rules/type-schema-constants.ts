/**
 * ESLint rule: pasika/type-schema-constants
 *
 * Module-level constants in schemas/ must be Zod schemas; types/ files
 * may contain only TypeScript type declarations and type-only imports/exports.
 *
 * @see docs/next-codebase-guide/rules/types-and-schemas-rule.md
 */
import path from "node:path";
import type { Rule } from "eslint";
import ts from "typescript";
import { sourceRootOf } from "./project-root";

const ZOD_FACTORIES = new Set([
  "any",
  "array",
  "bigint",
  "boolean",
  "codec",
  "custom",
  "date",
  "datetime",
  "discriminatedUnion",
  "duration",
  "email",
  "enum",
  "file",
  "function",
  "instanceof",
  "intersection",
  "lazy",
  "literal",
  "looseObject",
  "map",
  "nan",
  "never",
  "null",
  "number",
  "object",
  "optional",
  "partialRecord",
  "promise",
  "record",
  "set",
  "strictObject",
  "string",
  "symbol",
  "templateLiteral",
  "time",
  "tuple",
  "undefined",
  "union",
  "unknown",
  "url",
  "uuid",
  "void",
]);

const ZOD_SCHEMA_METHODS = new Set([
  "and",
  "array",
  "brand",
  "catch",
  "check",
  "cuid",
  "default",
  "describe",
  "datetime",
  "email",
  "extend",
  "finite",
  "gte",
  "gt",
  "guid",
  "int",
  "ipv4",
  "ipv6",
  "length",
  "lte",
  "lt",
  "lowercase",
  "max",
  "merge",
  "meta",
  "min",
  "nonnegative",
  "nonpositive",
  "nonoptional",
  "nullable",
  "nullish",
  "omit",
  "optional",
  "or",
  "partial",
  "passthrough",
  "pick",
  "pipe",
  "positive",
  "prefault",
  "readonly",
  "refine",
  "regex",
  "required",
  "safe",
  "safeExtend",
  "strict",
  "toLowerCase",
  "toUpperCase",
  "superRefine",
  "transform",
  "trim",
  "ulid",
  "uppercase",
  "url",
  "uuid",
]);

/** Remove wrappers without changing whether the underlying value is a schema. */
function unwrap(expression: ts.Expression): ts.Expression {
  if (
    ts.isParenthesizedExpression(expression) ||
    ts.isAsExpression(expression) ||
    ts.isSatisfiesExpression(expression) ||
    ts.isTypeAssertionExpression(expression) ||
    ts.isNonNullExpression(expression)
  ) {
    return unwrap(expression.expression);
  }
  return expression;
}

function zodSchemaExpression(
  expression: ts.Expression,
  namespaces: ReadonlySet<string>,
  factories: ReadonlySet<string>,
  importedSchemas: ReadonlySet<string>,
  declarations: ReadonlyMap<string, ts.Expression | undefined>,
  visiting = new Set<string>(),
): boolean {
  const value = unwrap(expression);
  if (ts.isIdentifier(value)) {
    if (importedSchemas.has(value.text)) return true;
    const declaration = declarations.get(value.text);
    if (!declaration || visiting.has(value.text)) return false;
    visiting.add(value.text);
    const result = zodSchemaExpression(declaration, namespaces, factories, importedSchemas, declarations, visiting);
    visiting.delete(value.text);
    return result;
  }
  if (!ts.isCallExpression(value)) return false;
  const callee = unwrap(value.expression);
  if (ts.isIdentifier(callee)) return factories.has(callee.text);
  if (!ts.isPropertyAccessExpression(callee)) return false;

  const receiver = unwrap(callee.expression);
  if (ts.isIdentifier(receiver) && namespaces.has(receiver.text) && ZOD_FACTORIES.has(callee.name.text)) {
    return true;
  }
  if (
    ts.isPropertyAccessExpression(receiver) &&
    ts.isIdentifier(receiver.expression) &&
    namespaces.has(receiver.expression.text) &&
    (receiver.name.text === "coerce" || receiver.name.text === "iso") &&
    ZOD_FACTORIES.has(callee.name.text)
  ) {
    return true;
  }
  return (
    ZOD_SCHEMA_METHODS.has(callee.name.text) &&
    zodSchemaExpression(receiver, namespaces, factories, importedSchemas, declarations, visiting)
  );
}

/** Module-scope const lists, not `let` or `var` bindings. */
function isConstStatement(statement: ts.Statement, source: ts.SourceFile): statement is ts.VariableStatement {
  return ts.isVariableStatement(statement) && /^const\s/u.test(statement.declarationList.getText(source));
}

/** Imports and re-exports of types do not declare runtime values. */
function isTypeOnlyStatement(statement: ts.Statement): boolean {
  if (ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)) return true;
  if (ts.isModuleDeclaration(statement)) {
    return (
      Boolean(statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.DeclareKeyword)) &&
      statement.body !== undefined &&
      ts.isModuleBlock(statement.body) &&
      statement.body.statements.every(isTypeOnlyStatement)
    );
  }
  if (ts.isImportDeclaration(statement)) {
    const clause = statement.importClause;
    if (!clause) return false;
    if (clause.phaseModifier === ts.SyntaxKind.TypeKeyword) return true;
    const named = clause.namedBindings;
    return (
      !clause.name &&
      named !== undefined &&
      ts.isNamedImports(named) &&
      named.elements.length > 0 &&
      named.elements.every((element) => element.isTypeOnly)
    );
  }
  if (ts.isExportDeclaration(statement)) {
    if (statement.isTypeOnly) return true;
    return (
      statement.exportClause !== undefined &&
      ts.isNamedExports(statement.exportClause) &&
      statement.exportClause.elements.every((element) => element.isTypeOnly)
    );
  }
  return ts.isEmptyStatement(statement);
}

export const typeSchemaConstantsRule: Rule.RuleModule = {
  meta: {
    schema: [],
    type: "problem",
    docs: { description: "Require Zod-valued constants in schemas/ and TypeScript type declarations in types/." },
  },
  create(context) {
    const filename = path.resolve(context.filename);
    const relative = path.relative(sourceRootOf(context), filename);
    if (relative.startsWith("..") || path.isAbsolute(relative)) return {};
    const segments = relative.split(path.sep);
    const supportFolder = segments
      .slice(0, -1)
      .reverse()
      .find((segment) => segment === "schemas" || segment === "types");
    if (!supportFolder || /\.(?:test|spec)\.[cm]?[jt]sx?$/u.test(filename)) return {};

    return {
      Program() {
        const source = ts.createSourceFile(
          filename,
          context.sourceCode.text,
          ts.ScriptTarget.Latest,
          true,
          filename.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
        );
        if (supportFolder === "types") {
          for (const statement of source.statements) {
            if (isTypeOnlyStatement(statement)) continue;
            const start = source.getLineAndCharacterOfPosition(statement.getStart(source));
            context.report({
              loc: { line: start.line + 1, column: start.character },
              message:
                "types/ files must contain only TypeScript type declarations and type-only imports or exports. " +
                "See docs/next-codebase-guide/rules/types-and-schemas-rule.md",
            });
          }
          return;
        }
        const namespaces = new Set<string>();
        const factories = new Set<string>();
        const importedSchemas = new Set<string>();
        const declarations = new Map<string, ts.Expression | undefined>();

        for (const statement of source.statements) {
          if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
            const bindings = statement.importClause?.namedBindings;
            if (statement.moduleSpecifier.text === "zod") {
              if (bindings && ts.isNamespaceImport(bindings)) namespaces.add(bindings.name.text);
              if (bindings && ts.isNamedImports(bindings)) {
                for (const element of bindings.elements) {
                  const original = element.propertyName?.text ?? element.name.text;
                  if (original === "z") namespaces.add(element.name.text);
                  if (ZOD_FACTORIES.has(original)) factories.add(element.name.text);
                }
              }
            } else if (
              bindings &&
              ts.isNamedImports(bindings) &&
              /(?:^|\/)schemas?(?:\/|$)/u.test(statement.moduleSpecifier.text)
            ) {
              for (const element of bindings.elements) importedSchemas.add(element.name.text);
            }
          }
          if (isConstStatement(statement, source)) {
            for (const declaration of statement.declarationList.declarations) {
              if (ts.isIdentifier(declaration.name)) declarations.set(declaration.name.text, declaration.initializer);
            }
          }
        }

        for (const statement of source.statements) {
          if (!isConstStatement(statement, source)) continue;
          for (const declaration of statement.declarationList.declarations) {
            if (
              declaration.initializer &&
              zodSchemaExpression(declaration.initializer, namespaces, factories, importedSchemas, declarations)
            ) {
              continue;
            }
            const start = source.getLineAndCharacterOfPosition(declaration.getStart(source));
            const name = declaration.name.getText(source);
            const message =
              `${name} is not a Zod schema. schemas/ files must contain only Zod-valued module-level constants; ` +
              "move supporting values into their owning config or constants module. " +
              "See docs/next-codebase-guide/rules/types-and-schemas-rule.md";
            context.report({
              loc: { line: start.line + 1, column: start.character },
              message,
            });
          }
        }
      },
    };
  },
};
