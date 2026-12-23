/**
 * Control-flow spacing shared by pasika/constant-casing.
 *
 * Requires blank lines around control-flow statements inside a statement block
 * so branches and loops stand apart from surrounding code.
 *
 * @see docs/next-codebase-guide/rules/constants-rule.md
 */
import type { AST, Rule } from "eslint";

const MESSAGE =
  "Control-flow statements inside a block must be surrounded by blank lines unless first or last in the block. " +
  "See docs/next-codebase-guide/rules/constants-rule.md";
const BLANK_LINE = /\r?\n[\t ]*\r?\n/u;
const NEWLINE = "\n";
const CRLF_NEWLINE = "\r\n";
const CONTROL_FLOW_STATEMENT_TYPES = new Set<string>([
  "IfStatement",
  "ForStatement",
  "ForInStatement",
  "ForOfStatement",
  "WhileStatement",
  "DoWhileStatement",
  "SwitchStatement",
  "TryStatement",
]);

type Statement = AST.Program["body"][number];

function isControlFlowStatement(statement: Statement): boolean {
  return CONTROL_FLOW_STATEMENT_TYPES.has(statement.type);
}

export function enforceControlFlowSpacing(context: Rule.RuleContext, statements: readonly Statement[]): void {
  for (const [index, current] of statements.entries()) {
    const previous = statements[index - 1];
    if (previous === undefined) continue;
    if (!isControlFlowStatement(previous) && !isControlFlowStatement(current)) continue;

    const previousEnd = previous.range?.[1];
    const currentStart = current.range?.[0];
    if (previousEnd === undefined || currentStart === undefined) continue;

    const gap = context.sourceCode.text.slice(previousEnd, currentStart);
    if (BLANK_LINE.test(gap)) continue;

    const newline = context.sourceCode.text.includes(CRLF_NEWLINE) ? CRLF_NEWLINE : NEWLINE;
    context.report({
      node: current,
      message: MESSAGE,
      fix(fixer) {
        const startsWithNewline = gap.startsWith(NEWLINE) || gap.startsWith(CRLF_NEWLINE);
        const replacement = startsWithNewline ? `${newline}${gap}` : `${newline}${newline}${gap}`;
        return fixer.replaceTextRange([previousEnd, currentStart], replacement);
      },
    });
  }
}
