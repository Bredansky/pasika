/**
 * ESLint rule: pasika/feature-css-placement
 *
 * Like locale-placement, declaration ownership follows consumers, including
 * transitive CSS dependencies. Unknown usage and global foundations remain
 * untouched. The rule reports only; moving CSS can alter its cascade.
 *
 * @see docs/next-tailwind-guide/rules/global-stylesheet-rule.md
 */
import path from "node:path";
import type { StyleSheetPlain } from "@eslint/css-tree";
import { sourceRootOf } from "../project-root";
import { projectRule, type CssProjectRule } from "../project-rule";
import { buildCssDependencyGraph, cssProjectSources } from "./css-dependency-graph";
import { inferCssOwners, symbolId } from "./css-ownership";

const STYLES_DIR = path.join("app", "styles");
const GLOBALS = "globals.css";
const LABELS: Record<string, string> = {
  utility: "utility",
  "theme-token": "theme token",
  "root-variable": "root variable",
  keyframes: "keyframes",
  "font-face": "font face",
  selector: "selector",
};

export const featureCssPlacement: CssProjectRule = {
  meta: {
    schema: [],
    type: "problem",
    docs: {
      description: "Enforce ownership of CSS definitions and their transitive dependencies across feature scopes.",
    },
  },
  create(context, index) {
    const sourceRoot = index?.sourceRoot ?? sourceRootOf(context);
    const current = path.normalize(path.resolve(context.filename));
    const relative = path.relative(sourceRoot, current);
    const styles = path.join(sourceRoot, STYLES_DIR);
    if (!relative.startsWith(`${STYLES_DIR}${path.sep}`)) return {};
    const { css, modules } = cssProjectSources(index?.sources ?? new Map(), {
      path: current,
      content: context.sourceCode.text,
    });
    const graph = buildCssDependencyGraph({ sourceRoot, css, modules });
    const owners = inferCssOwners({ graph, css, modules, sourceRoot });

    return {
      "StyleSheet:exit"(node: StyleSheetPlain) {
        for (const definition of graph.definitions) {
          if (definition.file !== current) continue;
          const owner = owners.get(symbolId(definition));
          if (!owner) continue;
          const expected = owner === GLOBALS ? GLOBALS : `${owner}.css`;
          if (current === path.join(styles, expected)) continue;
          const kind = LABELS[definition.kind] ?? definition.kind;
          context.report({
            node,
            loc: {
              start: { line: definition.line, column: 1 },
              end: { line: definition.line, column: 2 },
            },
            message: `CSS ${kind} "${definition.name}" is consumed ${owner === GLOBALS ? "across feature scopes" : `only by feature "${owner}"`}; define it in ${expected}.`,
          });
        }
      },
    };
  },
};

export const featureCssPlacementRule = projectRule(featureCssPlacement);
