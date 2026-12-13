/**
 * Reject arbitrary CSS comments while retaining annotations enforced by Pasika.
 *
 * @see docs/next-codebase-guide/rules/comments-rule.md
 */
import path from "node:path";
import { generate, parse, walk, type Atrule, type Declaration, type StyleSheetPlain } from "@eslint/css-tree";
import { projectRule, type CssProjectRule } from "../project-rule";
import { cssProjectSources } from "./css-dependency-graph";
import { authoredCssVariables, externalMapping } from "./external-mapping";
import { PACKAGE_COMMENT } from "./external-provider-comment";
import { loadTailwindDefaults, matchesTailwindDefault } from "./tailwind-defaults";
import { GROUP_RE } from "./theme-token-order";

const MESSAGE =
  "Unnecessary CSS comment. Only Pasika-required consumer groups, Tailwind defaults and external package annotations are allowed.";
const EXTERNAL_VARIABLE = /(?:\bvar\(\s*|-\(\s*)(?<source>--[a-z][\w-]*)/gu;

interface CssComment {
  text: string;
  start: number;
  end: number;
  line: number;
  column: number;
}

function contains(parent: Atrule, child: { start: number; end: number }): boolean {
  return Boolean(parent.loc && parent.loc.start.offset < child.start && parent.loc.end.offset >= child.end);
}

function isTrailing(text: string, endOfNode: number, comment: CssComment): boolean {
  const preceding = text.slice(endOfNode, comment.start);
  return (
    /^[;\s]*$/u.test(preceding) &&
    (preceding.includes(";") || text[endOfNode - 1] === ";") &&
    !preceding.includes("\n") &&
    !preceding.includes("\r")
  );
}

export const noCssComments: CssProjectRule = {
  meta: {
    schema: [],
    type: "problem",
    docs: { description: "Ban CSS comments except annotations required by other Pasika CSS rules." },
  },
  create(context, index) {
    const css = context.sourceCode.text;
    const comments: CssComment[] = [];
    const ast = parse(css, {
      parseAtrulePrelude: false,
      positions: true,
      onComment(_value, loc) {
        comments.push({
          text: css.slice(loc.start.offset, loc.end.offset),
          start: loc.start.offset,
          end: loc.end.offset,
          line: loc.start.line,
          column: loc.start.column,
        });
      },
    });
    const themeRules: Atrule[] = [];
    const inlineThemes: Atrule[] = [];
    const utilityRules: Atrule[] = [];
    const declarations: Declaration[] = [];
    const applyRules: Atrule[] = [];
    walk(ast, {
      enter(node) {
        if (node.type === "Declaration" && node.loc) declarations.push(node);
        if (node.type !== "Atrule" || !node.loc) return;
        if (node.name === "theme") {
          themeRules.push(node);
          if (node.prelude && /\binline\b/u.test(generate(node.prelude))) inlineThemes.push(node);
        }
        if (node.name === "utility") utilityRules.push(node);
        if (node.name === "apply") applyRules.push(node);
      },
    });
    const current = path.normalize(path.resolve(context.filename));
    const sources = cssProjectSources(index?.sources ?? new Map(), { path: current, content: css });
    const authored = authoredCssVariables(sources.css);
    const defaults = comments.some((comment) => comment.text === "/* Tailwind default */")
      ? loadTailwindDefaults(context.filename)
      : new Map<string, string>();

    const isAllowed = (comment: CssComment): boolean => {
      const startOfLine = css.lastIndexOf("\n", comment.start - 1) + 1;
      const endOfLine = css.indexOf("\n", comment.end);
      const line = css.slice(startOfLine, endOfLine < 0 ? css.length : endOfLine).trim();
      if (line === comment.text && GROUP_RE.test(comment.text)) return true;

      for (const declaration of declarations) {
        if (declaration.loc?.end.line !== comment.line) continue;
        if (!isTrailing(css, declaration.loc.end.offset, comment)) continue;
        const child = { start: declaration.loc.start.offset, end: comment.end };
        if (
          comment.text === "/* Tailwind default */" &&
          themeRules.some((theme) => contains(theme, child)) &&
          matchesTailwindDefault(defaults, declaration.property, generate(declaration.value))
        ) {
          return true;
        }
        if (
          PACKAGE_COMMENT.test(comment.text) &&
          inlineThemes.some((theme) => contains(theme, child)) &&
          externalMapping(generate(declaration.value), declaration.property, authored)
        ) {
          return true;
        }
      }

      if (PACKAGE_COMMENT.test(comment.text)) {
        for (const apply of applyRules) {
          const applyLoc = apply.loc;
          if (applyLoc?.end.line !== comment.line) continue;
          if (!isTrailing(css, applyLoc.end.offset, comment)) continue;
          if (!utilityRules.some((utility) => contains(utility, { start: applyLoc.start.offset, end: comment.end }))) {
            continue;
          }
          const source = [...css.slice(applyLoc.start.offset, applyLoc.end.offset).matchAll(EXTERNAL_VARIABLE)]
            .map((match) => match.groups?.source)
            .find((value) => value && !authored.has(value));
          if (source) return true;
        }
      }
      return false;
    };

    return {
      "StyleSheet:exit"(node: StyleSheetPlain) {
        for (const comment of comments) {
          if (isAllowed(comment)) continue;
          context.report({
            node,
            loc: {
              start: { line: comment.line, column: comment.column },
              end: { line: comment.line, column: comment.column + 1 },
            },
            message: MESSAGE,
          });
        }
      },
    };
  },
};

export const noCssCommentsRule = projectRule(noCssComments);
