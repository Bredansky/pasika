/**
 * ESLint helper: consecutive elements of array and object literals MUST NOT be
 * separated by blank lines; comments between entries are intentional boundaries.
 *
 * @see docs/next-codebase-guide/rules/constants-rule.md
 */
import type { Rule } from "eslint";

const MESSAGE =
  "Consecutive array and object elements must not be separated by blank lines. See docs/next-codebase-guide/rules/constants-rule.md";
const BLANK_LINE = /\r?\n[\t ]*\r?\n/u;

interface CollectionEntry {
  range?: [number, number];
  loc?: Rule.Node["loc"];
}

export function enforceCollectionMemberSpacing(
  context: Rule.RuleContext,
  node: Rule.Node,
  entries: readonly (CollectionEntry | null | undefined)[],
): void {
  const members = entries.filter((member): member is CollectionEntry => member !== null && member !== undefined);
  const source = context.sourceCode.text;

  for (let index = 1; index < members.length; index += 1) {
    const previous = members[index - 1];
    const current = members[index];
    const start = previous?.range?.[1];
    const end = current?.range?.[0];
    if (start === undefined || end === undefined) continue;

    const gap = source.slice(start, end);
    if (gap.replace(/[\s,;]/gu, "").length > 0 || !BLANK_LINE.test(gap)) continue;

    context.report({
      node,
      loc: current?.loc ?? node.loc ?? undefined,
      message: MESSAGE,
      fix(fixer) {
        const newline = gap.includes("\r\n") ? "\r\n" : "\n";
        const indentation = /[\t ]*$/u.exec(gap)?.[0] ?? "";
        const separator = gap.slice(0, gap.search(/\r?\n/u)).replace(/[\t ]+$/u, "");
        return fixer.replaceTextRange([start, end], separator + newline + indentation);
      },
    });
  }
}
