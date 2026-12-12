/**
 * ESLint rule: pasika/unused-css-definition
 *
 * Find unused @utility declarations, @keyframes and Tailwind theme tokens
 * through one project-wide CSS and source-module dependency graph.
 *
 * @see docs/next-tailwind-guide/rules/theme-and-utility-definition-rule.md
 */
import path from "node:path";
import type { StyleSheetPlain } from "@eslint/css-tree";
import { projectRule, type CssProjectRule } from "../project-rule";
import { buildCssDependencyGraph, cssProjectSources, type CssSymbol } from "./css-dependency-graph";
import { escapeRegExp } from "./source-files";

// These are Tailwind defaults or design-system primitives that can be used
// implicitly by generated CSS, rather than through a named class in source.
function isImplicitThemeToken(name: string): boolean {
  return (
    name === "--spacing" ||
    name === "--radius" ||
    name === "--font-sans" ||
    name === "--font-mono" ||
    name.startsWith("--breakpoint-") ||
    name.startsWith("--default-")
  );
}

function staticMention(content: string, name: string): boolean {
  const pattern = new RegExp(`(?<![\\w-])${escapeRegExp(name)}(?![\\w-])`, "u");
  return pattern.test(content);
}

function isUnused(
  symbol: CssSymbol,
  references: ReturnType<typeof buildCssDependencyGraph>["references"],
  moduleContents: string[],
): boolean {
  if (symbol.kind === "utility") {
    return !references.some((reference) => reference.kind === "utility" && reference.name === symbol.name);
  }
  if (symbol.kind === "keyframes") {
    return !references.some((reference) => reference.kind === "keyframes" && reference.name === symbol.name);
  }
  if (symbol.kind !== "theme-token" || isImplicitThemeToken(symbol.name)) return false;

  // Tailwind v4 pairs text size utilities with optional metadata tokens,
  // e.g. text-sm implicitly consumes --text-sm--line-height and
  // --text-sm--letter-spacing when the text-sm class is used.
  const pairedText = /^(?<base>--text-[\w-]+)--(?:line-height|letter-spacing|font-weight)$/u.exec(symbol.name);
  if (
    pairedText &&
    references.some((reference) => reference.kind === "theme-class" && reference.token === pairedText.groups?.base)
  ) {
    return false;
  }
  if (references.some((reference) => reference.kind === "theme-class" && reference.token === symbol.name)) {
    return false;
  }
  if (references.some((reference) => reference.kind === "variable" && reference.name === symbol.name)) {
    return false;
  }
  // Includes JS consumers reading variables through getComputedStyle(),
  // which don't appear as var(...) or generated Tailwind classes.
  return !moduleContents.some((content) => staticMention(content, symbol.name));
}

function unusedMessage(symbol: CssSymbol): string {
  if (symbol.kind === "utility") {
    return `Custom utility "${symbol.name}" is never referenced by project CSS or source.`;
  }
  if (symbol.kind === "keyframes") {
    return `@keyframes "${symbol.name}" is never referenced by project CSS or source.`;
  }
  return `Theme token "${symbol.name}" is never referenced by project CSS or source.`;
}

export const unusedCssDefinition: CssProjectRule = {
  meta: {
    schema: [],
    type: "problem",
    docs: {
      description:
        "Report unused @utility, @keyframes and non-foundational @theme tokens across project CSS and modules.",
    },
  },
  create(context, project) {
    if (!project) return {};
    const sourceRoot = project.sourceRoot;
    const current = path.normalize(path.resolve(context.filename));
    const { css, modules: moduleContents } = cssProjectSources(project.sources, {
      path: current,
      content: context.sourceCode.text,
    });
    const graph = buildCssDependencyGraph({ sourceRoot, css, modules: moduleContents });
    const sourceTexts = moduleContents.map((module) => module.content);
    const unused = graph.definitions.filter(
      (symbol) => symbol.file === current && isUnused(symbol, graph.references, sourceTexts),
    );

    return {
      "StyleSheet:exit"(node: StyleSheetPlain) {
        for (const symbol of unused) {
          context.report({
            node,
            loc: {
              start: { line: symbol.line, column: 1 },
              end: { line: symbol.line, column: 2 },
            },
            message: unusedMessage(symbol),
          });
        }
      },
    };
  },
};

export const unusedCssDefinitionRule = projectRule(unusedCssDefinition);
