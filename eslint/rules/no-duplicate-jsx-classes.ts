/**
 * ESLint rule: pasika/no-duplicate-jsx-classes
 *
 * Identical static class sets on native JSX elements in different files
 * are extracted into a shared component when the set has five or more classes.
 * Explicitly exported class strings reused across files qualify from two classes.
 *
 * @see docs/next-tailwind-guide/rules/tailwind-class-reuse-rule.md
 */
import path from "node:path";
import { analyzeJsxReuse } from "../project/jsx-class-reuse";
import { projectRule, type ProjectRule } from "./project-rule";

export const noDuplicateJsxClasses: ProjectRule = {
  meta: {
    schema: [],
    type: "problem",
    docs: { description: "Extract identical static JSX class sets into reusable components." },
  },
  create(context, index) {
    if (!index) return {};
    const file = path.resolve(context.filename);
    if (!/\.(?:jsx|tsx)$/.test(file) || /\.(?:test|spec)\.(?:jsx|tsx)$/.test(file)) return {};
    const root = index.sourceRoot;
    const analysis = analyzeJsxReuse(index);
    const matches = analysis.matches.get(file) ?? [];
    const shared = analysis.shared.get(file) ?? [];
    if (matches.length === 0 && shared.length === 0) return {};

    return {
      Program(node) {
        for (const { occurrence, original, commonClasses } of matches) {
          const reference = path.relative(path.dirname(root), original.file).split(path.sep).join("/");
          context.report({
            node,
            loc: { line: occurrence.line, column: occurrence.column },
            message:
              `<${occurrence.tag}> repeats the same set of ${String(commonClasses.length)} classes as ` +
              `${reference}:${String(original.line)}. Extract a shared component. ` +
              "See docs/next-tailwind-guide/rules/tailwind-class-reuse-rule.md",
          });
        }
        for (const { occurrence, original } of shared) {
          const reference = path.relative(path.dirname(root), original.file).split(path.sep).join("/");
          const name = occurrence.symbol.split("\u0000")[1] ?? "class composition";
          const subject = occurrence.tag.endsWith("()") ? occurrence.tag : `<${occurrence.tag}>`;
          context.report({
            node,
            loc: { line: occurrence.line, column: occurrence.column },
            message:
              `${subject} reuses exported class composition "${name}" (${String(occurrence.classes.length)} classes) from ` +
              `${reference}:${String(original.line)}. Extract a shared component. ` +
              "See docs/next-tailwind-guide/rules/tailwind-class-reuse-rule.md",
          });
        }
      },
    };
  },
};

export const noDuplicateJsxClassesRule = projectRule(noDuplicateJsxClasses);
