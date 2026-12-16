import type { Rule } from "eslint";

const MESSAGE =
  "Consecutive interface properties must not be separated by blank lines. See docs/next-codebase-guide/rules/constants-rule.md";
const BLANK_LINE = /\r?\n[\t ]*\r?\n/u;

type InterfaceMember = Omit<Rule.Node, "type"> & { type: string };
export type InterfaceBody = Rule.Node & { body?: InterfaceMember[] };

export function enforceInterfaceMemberSpacing(context: Rule.RuleContext, node: InterfaceBody): void {
  const members = node.body ?? [];
  const source = context.sourceCode.text;

  for (let index = 1; index < members.length; index += 1) {
    const previous = members[index - 1];
    const current = members[index];
    if (previous?.type !== "TSPropertySignature" || current?.type !== "TSPropertySignature") continue;

    const start = previous.range?.[1];
    const end = current.range?.[0];
    if (start === undefined || end === undefined) continue;

    const gap = source.slice(start, end);
    if (gap.trim() || !BLANK_LINE.test(gap)) continue;

    context.report({
      node,
      loc: current.loc ?? node.loc ?? undefined,
      message: MESSAGE,
      fix(fixer) {
        const newline = gap.includes("\r\n") ? "\r\n" : "\n";
        const indentation = /[\t ]*$/u.exec(gap)?.[0] ?? "";
        return fixer.replaceTextRange([start, end], newline + indentation);
      },
    });
  }
}
