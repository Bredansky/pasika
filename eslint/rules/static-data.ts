/** Determine whether a value is structurally static for an API-specific check. */
import type { Rule } from "eslint";
import type { Node } from "estree";

function isRuleNode(node: unknown): node is Rule.Node {
  return typeof node === "object" && node !== null && "type" in node && "parent" in node;
}

export function staticData(
  node: Node | null | undefined,
  context: Rule.RuleContext,
  seen = new Set<object>(),
): boolean {
  if (!node) return false;
  if (node.type === "Literal") {
    return node.value === null || ["string", "number", "bigint", "boolean"].includes(typeof node.value);
  }
  if (node.type === "Identifier") {
    if (!isRuleNode(node)) return false;
    let scope = context.sourceCode.getScope(node);
    for (;;) {
      const variable = scope.set.get(node.name);
      if (variable) {
        const [definition] = variable.defs;
        if (
          variable.defs.length !== 1 ||
          definition?.type !== "Variable" ||
          definition.parent.kind !== "const" ||
          definition.node.id.type !== "Identifier" ||
          !definition.node.init ||
          seen.has(variable) ||
          variable.references.some((reference) => reference.isWrite() && reference.identifier !== definition.node.id)
        ) {
          return false;
        }
        seen.add(variable);
        return staticData(definition.node.init, context, seen);
      }
      if (!scope.upper) return false;
      scope = scope.upper;
    }
  }
  if (node.type === "TemplateLiteral") return node.expressions.length === 0;
  if (node.type === "UnaryExpression") {
    return (
      ["+", "-"].includes(node.operator) &&
      node.argument.type === "Literal" &&
      (typeof node.argument.value === "number" || (node.operator === "-" && typeof node.argument.value === "bigint"))
    );
  }
  if (node.type === "CallExpression") {
    // The string literal is the receiver, so this is a bounded, deterministic
    // standard-library computation rather than a user-supplied callback.
    const { callee, arguments: args } = node;
    return (
      callee.type === "MemberExpression" &&
      !callee.computed &&
      callee.object.type === "Literal" &&
      typeof callee.object.value === "string" &&
      callee.property.type === "Identifier" &&
      callee.property.name === "repeat" &&
      args.length === 1 &&
      args[0]?.type === "Literal" &&
      typeof args[0].value === "number" &&
      Number.isInteger(args[0].value) &&
      args[0].value >= 0
    );
  }
  if (node.type === "ArrayExpression") {
    return node.elements.every(
      (item) => item !== null && item.type !== "SpreadElement" && staticData(item, context, new Set(seen)),
    );
  }
  if (node.type === "ObjectExpression") {
    return node.properties.every(
      (item) =>
        item.type === "Property" &&
        item.kind === "init" &&
        !item.method &&
        !item.computed &&
        !item.shorthand &&
        staticData(item.value, context, new Set(seen)),
    );
  }
  return false;
}
