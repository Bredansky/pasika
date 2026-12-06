/**
 * ESLint rule: pasika/no-eslint-disable
 *
 * Inline ESLint suppressions hide violations from repository-wide checks.
 *
 * @see docs/pasika-adoption-guide/rules/lint-setup-rule.md
 */
import type { Rule } from "eslint";

const disableDirective = /^\s*eslint-disable(?:-next-line|-line)?\b/u;

export const noEslintDisableRule: Rule.RuleModule = {
  meta: {
    schema: [],
    type: "problem",
    docs: { description: "Reject inline ESLint suppression directives; fix the reported violation instead." },
  },
  create(context) {
    return {
      Program(node) {
        for (const comment of context.sourceCode.getAllComments()) {
          if (!disableDirective.test(comment.value)) continue;
          context.report({
            node,
            loc: comment.loc?.start ?? { line: 1, column: 0 },
            message: "Do not use eslint-disable directives. Fix the underlying lint violation instead.",
          });
        }
      },
    };
  },
};
