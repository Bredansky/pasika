import type { Rule } from "eslint";

const DOC = "See docs/next-codebase-guide/rules/constants-rule.md";

/** Recognize only static primitive values, not expressions that may have effects. */
function isPrimitiveLiteral(node: unknown): boolean {
  if (typeof node !== "object" || node === null || !("type" in node)) return false;
  if (node.type === "Literal") {
    return (
      ("value" in node && ["string", "number", "bigint"].includes(typeof node.value)) ||
      ("bigint" in node && typeof node.bigint === "string")
    );
  }
  if (node.type === "TemplateLiteral") {
    return "expressions" in node && Array.isArray(node.expressions) && node.expressions.length === 0;
  }
  if (node.type === "UnaryExpression" && "operator" in node && ["+", "-"].includes(String(node.operator))) {
    const argument = "argument" in node ? node.argument : undefined;
    return (
      typeof argument === "object" &&
      argument !== null &&
      "type" in argument &&
      argument.type === "Literal" &&
      "value" in argument &&
      (typeof argument.value === "number" || (node.operator === "-" && typeof argument.value === "bigint"))
    );
  }
  return false;
}

/** Count resolved references, not textual matches or fixture naming conventions. */
export function requireInlineTestLiterals(context: Rule.RuleContext): Rule.RuleListener {
  return {
    VariableDeclarator(node) {
      if (node.parent.type !== "VariableDeclaration" || node.parent.kind !== "const") return;
      if (node.id.type !== "Identifier" || !isPrimitiveLiteral(node.init)) return;
      if ("typeAnnotation" in node.id && node.id.typeAnnotation) return;
      if (node.parent.parent.type === "ExportNamedDeclaration") return;
      const variable = context.sourceCode.getDeclaredVariables(node)[0];
      if (!variable) return;
      const reads = variable.references.filter((reference) => reference.isRead());
      if (reads.length !== 1) return;
      const reference = reads[0];
      if (!reference || reference.isWrite()) return;
      if ("isTypeReference" in reference && reference.isTypeReference) return;
      const parent =
        "parent" in reference.identifier &&
        typeof reference.identifier.parent === "object" &&
        reference.identifier.parent !== null &&
        "type" in reference.identifier.parent &&
        typeof reference.identifier.parent.type === "string"
          ? reference.identifier.parent.type
          : undefined;
      if (parent === "ExportSpecifier" || parent === "ExportDefaultDeclaration") return;
      if (parent?.startsWith("TS") && parent !== "TSAsExpression" && parent !== "TSSatisfiesExpression") return;
      context.report({
        node: node.id,
        message: `Inline the single-use test literal ${node.id.name} at its value reference, or reuse a canonical semantic constant. ${DOC}`,
      });
    },
  };
}
