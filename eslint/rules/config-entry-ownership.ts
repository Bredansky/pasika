/**
 * ESLint rule: pasika/config-entry-ownership
 *
 * A configuration's public entry owns constant/enum definitions which it both
 * uses and exports. Pure forwarding exports remain legal.
 *
 * @see docs/next-codebase-guide/rules/configuration-rule.md
 */
import path from "node:path";
import type { Rule } from "eslint";
import ts from "typescript";
import { segmentsOf } from "../project/ccf";
import { getProjectIndex, resolveSpecifier } from "../project/index";
import { sourceRootOf } from "./project-root";

export const configEntryOwnershipRule: Rule.RuleModule = {
  meta: {
    schema: [],
    type: "problem",
    docs: {
      description: "Define config-owned constants and enums in their using public entry point.",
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
        const usedLocally = new Set(index.modules.get(filename)?.localValueReferences ?? []);
        if (usedLocally.size === 0) return;

        const source = ts.createSourceFile(filename, context.sourceCode.text, ts.ScriptTarget.Latest, true);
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
          if (!statement.exportClause || !ts.isNamedExports(statement.exportClause)) continue;

          const target =
            statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)
              ? resolveSpecifier(filename, statement.moduleSpecifier.text, sourceRoot)
              : undefined;
          for (const exported of statement.exportClause.elements) {
            if (exported.isTypeOnly) continue;
            const sourceName = exported.propertyName?.text ?? exported.name.text;
            const candidates = target
              ? (imports.get(target) ?? [])
                  .filter((entry) => entry.from === sourceName)
                  .map((entry) => ({ ...entry, file: target }))
              : [...imports.entries()].flatMap(([file, entries]) =>
                  entries.filter((entry) => entry.local === sourceName).map((entry) => ({ ...entry, file })),
                );

            for (const entry of candidates) {
              if (!usedLocally.has(entry.local)) continue;
              const definition = index.modules.get(entry.file)?.exports.find((item) => item.name === entry.from);
              if (definition?.kind !== "constant") continue;
              const line = source.getLineAndCharacterOfPosition(exported.getStart(source)).line + 1;
              context.report({
                node,
                loc: { line, column: 0 },
                message: `Define ${exported.name.text} directly in src/${segments.slice(0, 2).join("/")}/index.ts: this entry point both uses and exports the imported constant or enum. See the next-codebase-guide configuration rule.`,
              });
            }
          }
        }
      },
    };
  },
};
