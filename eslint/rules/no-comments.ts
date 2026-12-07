/**
 * Reject ordinary source comments without trying to judge their prose quality.
 *
 * @see docs/next-codebase-guide/rules/comments-rule.md
 */
import type { Rule } from "eslint";

const MESSAGE = "Comments are not allowed in application code. Express intent through names and structure instead.";

export const noCommentsRule: Rule.RuleModule = {
  meta: {
    schema: [],
    type: "problem",
    docs: { description: "Ban source comments in JavaScript and TypeScript." },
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
          context.report({ node, loc: comment.loc?.start ?? { line: 1, column: 0 }, message: MESSAGE });
        }
      },
    };
  },
};
