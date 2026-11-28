/**
 * ESLint rule: pasika/no-inline-awaited-member-access
 *
 * @see docs/next-codebase-guide/rules/redundant-aliases-rule.md
 */
import type { Rule } from "eslint";

const DOC = "See docs/next-codebase-guide/rules/redundant-aliases-rule.md";
const MESSAGE = `Bind the awaited result or destructure its properties before accessing a property. ${DOC}`;

export const noInlineAwaitedMemberAccessRule: Rule.RuleModule = {
  meta: {
    schema: [],
    type: "suggestion",
    docs: { description: "Prohibit property access directly on awaited expressions." },
  },
  create(context) {
    return {
      MemberExpression(node) {
        if (node.object.type !== "AwaitExpression") return;
        context.report({ node, message: MESSAGE });
      },
    };
  },
};
