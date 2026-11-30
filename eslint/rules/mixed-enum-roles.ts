/** Report enums with proven incompatible consumer domains. */
import type { Rule } from "eslint";
import ts from "typescript";
import { getEnumRoleConflicts } from "../project/enum-member-domains";
import { typedParserServices } from "./contract-ownership";

const DOC = "See docs/next-codebase-guide/rules/constants-rule.md";

export function reportMixedEnumRoles(context: Rule.RuleContext, root: string): void {
  const services = typedParserServices(context.sourceCode.parserServices);
  if (!services) return;
  const source = services.esTreeNodeToTSNodeMap.get(context.sourceCode.ast);
  if (!source || !ts.isSourceFile(source)) return;
  const index = getEnumRoleConflicts(services.program, root);
  for (const { owner, groups } of index.get(source) ?? []) {
    const position = source.getLineAndCharacterOfPosition(owner.name.getStart(source));
    const domains = groups.map((group) => group.join(" / ")).join(" vs ");
    context.report({
      node: context.sourceCode.ast,
      loc: { line: position.line + 1, column: position.character },
      message: `Enum ${owner.name.text} combines incompatible semantic domains (${domains}). Use separate named constants or enums for genuine closed domains. ${DOC}`,
    });
  }
}
