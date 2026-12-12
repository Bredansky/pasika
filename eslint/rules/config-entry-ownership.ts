/**
 * ESLint rule: pasika/config-entry-ownership
 *
 * Configuration constants and enums exported by the entry point belong there.
 * Internal-only definitions may stay in siblings.
 *
 * @see docs/next-codebase-guide/rules/configuration-rule.md
 */
import path from "node:path";
import type { Rule } from "eslint";
import ts from "typescript";
import { segmentsOf } from "../project/ccf";
import { getProjectIndex, resolveFileSpecifier as resolveSpecifier } from "../project/load-project";
import { sourceRootOf } from "./project-root";

export const configEntryOwnershipRule: Rule.RuleModule = {
  meta: {
    schema: [],
    type: "problem",
    docs: {
      description: "Define exported configuration constants and enums in their public entry point.",
    },
  },
  create(context) {
    const sourceRoot = sourceRootOf(context);
    const filename = path.resolve(context.filename);
    const segments = segmentsOf(filename, sourceRoot);
    if (segments[0] !== "config" || segments.length !== 3 || path.basename(filename) !== "index.ts") {
      return {};
    }

    return {
      Program(node) {
        const index = getProjectIndex(sourceRoot);
        if (!index) return;
        const source = ts.createSourceFile(filename, context.sourceCode.text, ts.ScriptTarget.Latest, true);
        const isOwnedFile = (file: string): boolean => {
          const owner = segmentsOf(file, sourceRoot);
          return owner[0] === "config" && owner[1] === segments[1];
        };
        const imports = new Map<string, { from: string; local: string }[]>();
        for (const statement of source.statements) {
          if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
          if (statement.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword) continue;
          const bindings = statement.importClause?.namedBindings;
          if (!bindings || !ts.isNamedImports(bindings)) continue;
          const target = resolveSpecifier(filename, statement.moduleSpecifier.text, sourceRoot);
          if (!target) continue;
          const names = imports.get(target) ?? [];
          for (const element of bindings.elements) {
            if (element.isTypeOnly) continue;
            names.push({ from: element.propertyName?.text ?? element.name.text, local: element.name.text });
          }
          imports.set(target, names);
        }

        for (const statement of source.statements) {
          if (!ts.isExportDeclaration(statement) || statement.isTypeOnly) continue;
          const target =
            statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)
              ? resolveSpecifier(filename, statement.moduleSpecifier.text, sourceRoot)
              : undefined;
          if (target && isOwnedFile(target) && !statement.exportClause) {
            for (const definition of index.modules.get(target)?.exports ?? []) {
              if (definition.kind !== "constant") continue;
              const line = source.getLineAndCharacterOfPosition(statement.getStart(source)).line + 1;
              context.report({
                node,
                loc: { line, column: 0 },
                message: `Define ${definition.name} directly in src/${segments.slice(0, 2).join("/")}/index.ts: exported configuration constants and enums belong in the entry point. See the next-codebase-guide configuration rule.`,
              });
            }
          }
          if (!statement.exportClause || !ts.isNamedExports(statement.exportClause)) continue;
          for (const exported of statement.exportClause.elements) {
            if (exported.isTypeOnly) continue;
            const sourceName = exported.propertyName?.text ?? exported.name.text;
            const candidates = target
              ? [{ file: target, from: sourceName, local: sourceName }]
              : [...imports.entries()].flatMap(([file, entries]) =>
                  entries.filter((entry) => entry.local === sourceName).map((entry) => ({ ...entry, file })),
                );

            for (const entry of candidates) {
              if (!isOwnedFile(entry.file)) continue;
              const definition = index.modules.get(entry.file)?.exports.find((item) => item.name === entry.from);
              if (definition?.kind !== "constant") continue;
              const line = source.getLineAndCharacterOfPosition(exported.getStart(source)).line + 1;
              context.report({
                node,
                loc: { line, column: 0 },
                message: `Define ${exported.name.text} directly in src/${segments.slice(0, 2).join("/")}/index.ts: exported configuration constants and enums belong in the entry point. See the next-codebase-guide configuration rule.`,
              });
            }
          }
        }
      },
    };
  },
};
