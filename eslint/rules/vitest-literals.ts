import type { Rule } from "eslint";

function identifierName(node: unknown): string | undefined {
  return typeof node === "object" &&
    node !== null &&
    "type" in node &&
    node.type === "Identifier" &&
    "name" in node &&
    typeof node.name === "string"
    ? node.name
    : undefined;
}

function importedVitestName(local: string, node: Rule.Node, context: Rule.RuleContext): string | undefined {
  let scope = context.sourceCode.getScope(node);
  for (;;) {
    const variable = scope.set.get(local);
    if (variable) {
      for (const definition of variable.defs) {
        if (definition.type !== "ImportBinding" || definition.parent.source.value !== "vitest") continue;
        if (definition.node.type === "ImportSpecifier") return identifierName(definition.node.imported);
        if (definition.node.type === "ImportNamespaceSpecifier") return "namespace";
      }
      return undefined;
    }
    if (!scope.upper) return undefined;
    scope = scope.upper;
  }
}

// Resolve the actual import, rather than exempting every call named "test" or
// every string in a test file. Modifiers change registration, not the title.
function callPath(callee: unknown, node: Rule.Node, context: Rule.RuleContext): string[] {
  const name = identifierName(callee);
  if (name) {
    const imported = importedVitestName(name, node, context);
    return imported ? [imported] : [];
  }
  if (typeof callee !== "object" || callee === null || !("type" in callee)) return [];
  if (
    callee.type === "MemberExpression" &&
    "object" in callee &&
    "property" in callee &&
    "computed" in callee &&
    !callee.computed
  ) {
    const member = identifierName(callee.property);
    const base = callPath(callee.object, node, context);
    if (!member || !base.length) return [];
    return base[0] === "namespace" ? [member] : [...base, member];
  }
  if (callee.type === "CallExpression" && "callee" in callee) {
    const base = callPath(callee.callee, node, context);
    return base.at(-1) === "each" ? base : [];
  }
  return [];
}

export function isVitestStubEnvCall(node: Rule.Node, context: Rule.RuleContext): boolean {
  if (node.type !== "CallExpression") return false;
  const [name, ...modifiers] = callPath(node.callee, node, context);
  return name === "vi" && modifiers.length === 1 && modifiers[0] === "stubEnv";
}
