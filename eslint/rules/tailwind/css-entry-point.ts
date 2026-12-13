/**
 * ESLint rule: pasika/css-entry-point
 *
 * A repository has exactly one global stylesheet entry point at
 * `src/app/styles/globals.css` — the stylesheet that registers Tailwind with
 * `@import "tailwindcss"` — and every project stylesheet lives under
 * `src/app/styles/`. Only the root layout imports the entry point, which
 * directly imports every other project stylesheet (even import-only files).
 *
 * The rule builds the stylesheet import graph from disk (like
 * `unused-css-definition`), because a single stylesheet cannot see what other files
 * import it or what the entry point pulls in.
 *
 * @see docs/next-tailwind-guide/rules/global-stylesheet-rule.md
 */

import path from "node:path";
import type { StyleSheetPlain } from "@eslint/css-tree";
import { projectRule, type CssProjectRule } from "../project-rule";
import { cssProjectSources } from "./css-dependency-graph";
import { buildStylesheetGraph, resolveSpecifier } from "./stylesheet-graph";

const APP_STYLES_DIR = path.join("app", "styles");
const GLOBAL_STYLESHEET_PATH = path.join(APP_STYLES_DIR, "globals.css");
const FEATURE_STYLESHEET_NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*\.css$/u;
const FEATURE_STYLESHEET_ERROR =
  "Only globals.css and <feature>.css matching an existing src/features/<feature>/ directory are allowed in src/app/styles/.";

export const cssEntryPoint: CssProjectRule = {
  meta: {
    schema: [],
    type: "problem",
    docs: {
      description:
        "Require the app/styles CSS root, one global entry point, and direct imports for every project stylesheet.",
    },
  },
  create(context, project) {
    if (!project) return {};
    const sourceRoot = project.sourceRoot;
    const currentBuffer = { path: path.normalize(path.resolve(context.filename)), content: context.sourceCode.text };
    const { css, modules } = cssProjectSources(project.sources, currentBuffer);
    const cssFiles = css.map((source) => source.path);
    const moduleFiles = modules.map((source) => source.path);
    const texts = new Map([...css, ...modules].map(({ path: file, content }) => [file, content]));
    const textOf = (file: string): string => texts.get(file) ?? "";
    const graph = buildStylesheetGraph({ cssFiles, sourceRoot, textOf });
    const { globals, directChildren } = graph;

    return {
      "StyleSheet:exit"(node: StyleSheetPlain) {
        // Without an entry point, `global-stylesheet` reports the missing
        // registration; there is no graph to build against here.
        if (globals.length === 0) return;

        const current = path.normalize(path.resolve(context.filename));
        const relative = path.relative(sourceRoot, current);

        if (globals.includes(current)) {
          if (globals.length > 1) {
            context.report({
              node,
              message: "Only one stylesheet may register Tailwind as the global entry point.",
            });
            return;
          }
          if (relative !== GLOBAL_STYLESHEET_PATH) {
            context.report({
              node,
              message: "The global stylesheet entry point must be src/app/styles/globals.css.",
            });
            return;
          }

          const importers = moduleFiles.filter((modulePath) => {
            const source = textOf(modulePath);
            for (const match of source.matchAll(
              /\b(?:import\s*(?:[^"'`;]*?\bfrom\s*)?|require\s*\(\s*)["'](?<specifier>[^"']+\.css)["']/gu,
            )) {
              const specifier = match.groups?.specifier;
              if (!specifier) continue;
              const resolved = resolveSpecifier(modulePath, specifier, sourceRoot);
              if (resolved && path.normalize(resolved) === current) return true;
            }
            return false;
          });
          const importCount = importers.length;
          if (importCount !== 1) {
            context.report({
              node,
              message:
                `The global stylesheet entry point must be imported by exactly one module ` +
                `(the root layout), but it is imported by ${String(importCount)} module(s).`,
            });
          } else {
            const importer = importers[0];
            const isRootLayout =
              importer !== undefined &&
              path.dirname(importer) === path.join(sourceRoot, "app") &&
              /^layout\.(?:[cm]?[jt]sx?)$/u.test(path.basename(importer));
            if (!isRootLayout) {
              context.report({
                node,
                message: "The global stylesheet entry point must be imported by src/app/layout, not another module.",
              });
            }
          }
          return;
        }

        const isInAppStyles = relative === APP_STYLES_DIR || relative.startsWith(`${APP_STYLES_DIR}${path.sep}`);
        if (!isInAppStyles) {
          context.report({
            node,
            message: "Project stylesheets must live under src/app/styles/.",
          });
          return;
        }

        const basename = path.basename(current);
        const featureName = basename.slice(0, -".css".length);
        const featureDir = path.join(sourceRoot, "features", featureName);
        const isFeatureStylesheet =
          path.dirname(current) === path.join(sourceRoot, APP_STYLES_DIR) &&
          FEATURE_STYLESHEET_NAME.test(basename) &&
          project.directories.has(featureDir);
        if (!isFeatureStylesheet) {
          context.report({ node, message: FEATURE_STYLESHEET_ERROR });
        }

        if (!directChildren.has(current)) {
          context.report({
            node,
            message: "Every project stylesheet must be imported directly by src/app/styles/globals.css.",
          });
        }
      },
    };
  },
};

export const cssEntryPointRule = projectRule(cssEntryPoint);
