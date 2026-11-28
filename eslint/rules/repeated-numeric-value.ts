/**
 * ESLint rule: pasika/repeated-numeric-value
 *
 * Require reuse only when numeric literals have the same proven domain.
 *
 * @see docs/next-codebase-guide/rules/constants-rule.md
 */
import path from "node:path";
import type { Rule } from "eslint";
import { isRuntimeSource } from "../project/semantic-literals";
import { sourceRootOf } from "./project-root";
import { reportRepeatedDomainValues } from "./repeated-domain-values";

export const repeatedNumericValueRule: Rule.RuleModule = {
  meta: {
    schema: [],
    type: "problem",
    docs: { description: "Require reuse of numeric values only in a proven shared semantic domain." },
  },
  create(context) {
    const root = sourceRootOf(context);
    const file = path.resolve(context.filename);
    if (!isRuntimeSource(file, root)) return {};
    return {
      Program() {
        reportRepeatedDomainValues(context, root, "number");
      },
    };
  },
};
