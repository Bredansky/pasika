import type { Rule } from "eslint";
import { isVitestStubEnvCall } from "./vitest-literals";

interface EnvKey {
  value: string;
  identity: object;
  node: Rule.Node;
}

/** Resolve only a directly initialized, immutable local string binding. */
function resolveKey(argument: unknown, call: Rule.Node, context: Rule.RuleContext): EnvKey | undefined {
  if (typeof argument !== "object" || argument === null || !("type" in argument)) return undefined;
  if (argument.type !== "Identifier" || !("name" in argument) || typeof argument.name !== "string") return undefined;
  let scope = context.sourceCode.getScope(call);
  for (;;) {
    const variable = scope.set.get(argument.name);
    if (variable) {
      if (variable.defs.length !== 1) return undefined;
      const definition = variable.defs[0];
      if (
        definition?.type !== "Variable" ||
        definition.parent.kind !== "const" ||
        definition.node.id.type !== "Identifier"
      ) {
        return undefined;
      }
      const initializer = definition.node.init;
      if (initializer?.type !== "Literal" || typeof initializer.value !== "string") return undefined;
      return { value: initializer.value, identity: variable, node: call };
    }
    if (!scope.upper) return undefined;
    scope = scope.upper;
  }
}

/** Environment keys are one proven contract, even across independent test callbacks. */
export function vitestEnvKeyReuse(context: Rule.RuleContext): Rule.RuleListener {
  const keys = new Map<string, Map<object, Rule.Node>>();
  return {
    CallExpression(node) {
      if (!isVitestStubEnvCall(node, context)) return;
      const key = resolveKey(node.arguments[0], node, context);
      if (!key) return;
      const definitions = keys.get(key.value) ?? new Map<object, Rule.Node>();
      if (!definitions.has(key.identity)) definitions.set(key.identity, key.node);
      keys.set(key.value, definitions);
    },
    "Program:exit"() {
      for (const [value, definitions] of keys) {
        if (definitions.size < 2) continue;
        // Report one use per redundant binding; no automatic hoisting across scopes.
        for (const node of [...definitions.values()].slice(1)) {
          context.report({
            node,
            message: `The Vitest environment key ${JSON.stringify(value)} has multiple named definitions in this file. Declare one file-local constant (or domain enum member) and reuse it. See docs/next-codebase-guide/rules/constants-rule.md`,
          });
        }
      }
    },
  };
}
