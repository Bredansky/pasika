/**
 * Reject ordinary source comments without trying to judge their prose quality.
 *
 * @see docs/next-codebase-guide/rules/comments-rule.md
 */
import type { Rule } from "eslint";

const MESSAGE = "Comments are not allowed in application code. Express intent through names and structure instead.";

const toolingTypeAnnotation = /^@(?:type|satisfies)\s+\{[\s\S]+\}$|^@import\s+[\s\S]+\s+from\s+["'][^"']+["']$/u;

function isToolingTypeAnnotation(comment: { type: string; value: string }): boolean {
  if (comment.type !== "Block" || !comment.value.startsWith("*")) return false;
  const lines = comment.value
    .split(/\r?\n/u)
    .map((line) => line.replace(/^\s*\*/u, "").trim())
    .filter((line) => line.length > 0);
  return lines.length > 0 && lines.every((line) => toolingTypeAnnotation.test(line));
}

export const noCommentsRule: Rule.RuleModule = {
  meta: {
    schema: [],
    type: "problem",
    docs: { description: "Ban source comments in JavaScript and TypeScript except JSDoc type annotations." },
  },
  create(context) {
    return {
      Program(node) {
        for (const comment of context.sourceCode.getAllComments()) {
          if (
            comment.loc?.start.line === 1 &&
            comment.loc.start.column === 0 &&
            context.sourceCode.text.startsWith("#!")
          ) {
            continue;
          }
          if (isToolingTypeAnnotation(comment)) continue;
          context.report({ node, loc: comment.loc?.start ?? { line: 1, column: 0 }, message: MESSAGE });
        }
      },
    };
  },
};
