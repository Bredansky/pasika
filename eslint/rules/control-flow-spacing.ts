/**
 * Control-flow spacing shared by pasika/constant-casing.
 *
 * Requires blank lines around multiline control-flow statements and multiline structural declarations
 * inside a statement block, and removes other blank lines between statements inside blocks.
 *
 * @see docs/next-codebase-guide/rules/constants-rule.md
 */
import type { Rule } from "eslint";
import type * as ESTree from "estree";

const MESSAGE =
  "Multiline control-flow and structural declaration statements inside a block must be surrounded by blank lines unless first or last in the block, and return statements must be preceded by a blank line unless first in the block. " +
  "See docs/next-codebase-guide/rules/constants-rule.md";
const REDUNDANT_MESSAGE =
  "Blank lines between single-line statements inside a block are redundant unless kept around multiline control-flow/structural statements or before return. " +
  "See docs/next-codebase-guide/rules/constants-rule.md";
const REDUNDANT_MOCK_MESSAGE =
  "Blank lines between consecutive vi.mock calls are redundant. See docs/next-codebase-guide/rules/constants-rule.md";
const BLANK_LINE = /\r?\n[\t ]*\r?\n/u;
const WHITESPACE_ONLY = /^[\t \r\n]*$/u;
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
const WRAPPER_NODE_TYPES = new Set<string>([
  "TSAsExpression",
  "TSSatisfiesExpression",
  "TSTypeAssertion",
  "TSNonNullExpression",
  "ChainExpression",
  "ParenthesizedExpression",
]);
const STRUCTURAL_NODE_TYPES = new Set<string>([
  "ObjectExpression",
  "ArrayExpression",
  "JSXElement",
  "JSXFragment",
  "ArrowFunctionExpression",
  "FunctionExpression",
  "TemplateLiteral",
]);

interface CandidateNode {
  type: string;
  loc?: { start: { line: number }; end: { line: number } } | null;
  expression?: CandidateNode | boolean | null;
  arguments?: readonly (CandidateNode | null)[];
  consequent?: CandidateNode | null;
  alternate?: CandidateNode | null;
  name?: string;
}

type Statement = ESTree.Statement;
type ProgramStatement = ESTree.Program["body"][number];

function isControlFlowStatement(statement: Statement): boolean {
  return CONTROL_FLOW_STATEMENT_TYPES.has(statement.type);
}

function isMultilineNode(node: CandidateNode | null | undefined): boolean {
  return Boolean(node?.loc && node.loc.start.line !== node.loc.end.line);
}

function isStructuredInitializer(node: CandidateNode | null | undefined): boolean {
  if (!node) return false;
  if (WRAPPER_NODE_TYPES.has(node.type)) {
    return typeof node.expression === "object" ? isStructuredInitializer(node.expression) : false;
  }
  if (STRUCTURAL_NODE_TYPES.has(node.type)) return isMultilineNode(node);
  if (node.type === "CallExpression" || node.type === "NewExpression") {
    return (node.arguments ?? []).some((argument) => isStructuredInitializer(argument));
  }
  if (node.type === "ConditionalExpression") {
    return isStructuredInitializer(node.consequent) || isStructuredInitializer(node.alternate);
  }
  return false;
}

function isMultilineDeclaration(statement: Statement): boolean {
  if (statement.type !== "VariableDeclaration") return false;
  return statement.declarations.some((declarator) => isStructuredInitializer(declarator.init));
}

function isMultilineControlFlow(statement: Statement): boolean {
  return (
    isControlFlowStatement(statement) && Boolean(statement.loc && statement.loc.start.line !== statement.loc.end.line)
  );
}

export function enforceControlFlowSpacing(context: Rule.RuleContext, statements: readonly Statement[]): void {
  for (const [index, current] of statements.entries()) {
    const previous = statements[index - 1];
    if (previous === undefined) continue;
    const returnNeedsSpacing = current.type === "ReturnStatement" && previous.loc?.end.line !== current.loc?.start.line;
    const requiresSpacing =
      isMultilineControlFlow(previous) ||
      isMultilineControlFlow(current) ||
      isMultilineDeclaration(previous) ||
      isMultilineDeclaration(current) ||
      returnNeedsSpacing;
    if (!requiresSpacing) continue;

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

function compactGap(gap: string, newline: string): string {
  const lastBreakIndex = gap.lastIndexOf(NEWLINE);
  return `${newline}${gap.slice(lastBreakIndex + 1)}`;
}

function isMultilineStatement(statement: Statement): boolean {
  return Boolean(statement.loc && statement.loc.start.line !== statement.loc.end.line);
}

function isVitestMockStatement(statement: ProgramStatement): boolean {
  if (statement.type !== "ExpressionStatement") return false;
  const expression = statement.expression;
  if (expression.type !== "CallExpression") return false;
  const callee = expression.callee;
  if (callee.type !== "MemberExpression" || callee.computed) return false;
  const object = callee.object;
  const property = callee.property;
  return (
    object.type === "Identifier" && object.name === "vi" && property.type === "Identifier" && property.name === "mock"
  );
}

export function enforceTopLevelMockSpacing(context: Rule.RuleContext, node: ESTree.Program): void {
  const { body } = node;
  const newline = context.sourceCode.text.includes(CRLF_NEWLINE) ? CRLF_NEWLINE : NEWLINE;
  for (const [index, current] of body.entries()) {
    const previous = body[index - 1];
    if (previous === undefined) continue;
    if (!isVitestMockStatement(previous) || !isVitestMockStatement(current)) continue;
    reportMockGap(context, current, previous.range?.[1], current.range?.[0], newline);
  }
}

function reportMockGap(
  context: Rule.RuleContext,
  node: ProgramStatement,
  start: number | undefined,
  end: number | undefined,
  newline: string,
): void {
  if (start === undefined || end === undefined) return;
  const gap = context.sourceCode.text.slice(start, end);
  if (!WHITESPACE_ONLY.test(gap) || !BLANK_LINE.test(gap)) return;
  context.report({
    node,
    message: REDUNDANT_MOCK_MESSAGE,
    fix(fixer) {
      return fixer.replaceTextRange([start, end], compactGap(gap, newline));
    },
  });
}

function reportRedundantGap(
  context: Rule.RuleContext,
  node: Statement,
  start: number | undefined,
  end: number | undefined,
  newline: string,
): void {
  if (start === undefined || end === undefined) return;

  const gap = context.sourceCode.text.slice(start, end);
  if (!WHITESPACE_ONLY.test(gap) || !BLANK_LINE.test(gap)) return;

  context.report({
    node,
    message: REDUNDANT_MESSAGE,
    fix(fixer) {
      return fixer.replaceTextRange([start, end], compactGap(gap, newline));
    },
  });
}

export function enforceRedundantBlankLines(context: Rule.RuleContext, node: ESTree.BlockStatement): void {
  const { body } = node;
  const first = body[0];
  const last = body.at(-1);
  if (first === undefined || last === undefined) return;

  const newline = context.sourceCode.text.includes(CRLF_NEWLINE) ? CRLF_NEWLINE : NEWLINE;
  const openBrace = context.sourceCode.getFirstToken(node);
  const closeBrace = context.sourceCode.getLastToken(node);
  reportRedundantGap(context, first, openBrace?.range[1], first.range?.[0], newline);
  reportRedundantGap(context, last, last.range?.[1], closeBrace?.range[0], newline);

  for (const [index, current] of body.entries()) {
    const previous = body[index - 1];
    if (previous === undefined) continue;
    if (isMultilineControlFlow(previous) || isMultilineControlFlow(current)) continue;
    if (isMultilineDeclaration(previous) || isMultilineDeclaration(current)) continue;
    const multilineOther =
      previous.type !== "VariableDeclaration" && isMultilineStatement(previous)
        ? true
        : current.type !== "VariableDeclaration" && isMultilineStatement(current);
    if (multilineOther) continue;
    if (current.type === "ReturnStatement") continue;
    reportRedundantGap(context, current, previous.range?.[1], current.range?.[0], newline);
  }
}
