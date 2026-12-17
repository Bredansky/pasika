/**
 * ESLint rule: pasika/type-schema-constants
 *
 * Files in types/ must contain only TypeScript type declarations and type-only
 * imports or exports.
 *
 * @see docs/next-codebase-guide/rules/types-and-schemas-rule.md
 */
import path from "node:path";
import type { Rule } from "eslint";
import ts from "typescript";
import { typedParserServices } from "./contract-ownership";
import { sourceRootOf } from "./project-root";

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
    docs: {
      description: "Require files in types/ to contain only type declarations and type-only imports or exports.",
    },
  },
  create(context) {
    const filename = path.resolve(context.filename);
    const relative = path.relative(sourceRootOf(context), filename);
    if (relative.startsWith("..") || path.isAbsolute(relative)) return {};
    const segments = relative.split(path.sep);
    if (!segments.slice(0, -1).includes("types")) return {};
    if (/\.(?:test|spec)\.[cm]?[jt]sx?$/u.test(filename)) return {};

    return {
      Program() {
        const services = typedParserServices(context.sourceCode.parserServices);
        const source =
          services?.program.getSourceFile(filename) ??
          ts.createSourceFile(
            filename,
            context.sourceCode.text,
            ts.ScriptTarget.Latest,
            true,
            filename.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
          );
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
      },
    };
  },
};
