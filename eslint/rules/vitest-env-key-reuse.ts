import type { Rule } from "eslint";
import { isTestConsumer } from "../project/index";
import { isVitestStubEnvCall } from "./vitest-literals";

interface EnvKey {
  value: string;
  identity: object;
  node: Rule.Node;
  raw?: boolean;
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
  const keys = new Map<string, Map<object, EnvKey>>();
  const test = isTestConsumer(context.filename);
  return {
    CallExpression(node) {
      if (!isVitestStubEnvCall(node, context)) return;
      const argument = node.arguments[0];
      let rawValue: string | null | undefined;
      if (test && argument?.type === "Literal" && typeof argument.value === "string") {
        rawValue = argument.value;
      } else if (test && argument?.type === "TemplateLiteral" && argument.expressions.length === 0) {
        rawValue = argument.quasis[0]?.value.cooked;
      }
      const key =
        typeof rawValue === "string"
          ? { value: rawValue, identity: node, node, raw: true }
          : resolveKey(argument, node, context);
      if (!key) return;
      const definitions = keys.get(key.value) ?? new Map<object, EnvKey>();
      if (!definitions.has(key.identity)) definitions.set(key.identity, key);
      keys.set(key.value, definitions);
    },
    "Program:exit"() {
      for (const [value, definitions] of keys) {
        if (definitions.size < 2) continue;
        // Report one use per redundant binding; no automatic hoisting across scopes.
        const entries = [...definitions.values()];
        const canonical = entries.find((entry) => !entry.raw) ?? entries[0];
        const description = entries.some((entry) => entry.raw) ? "multiple definitions" : "multiple named definitions";
        for (const entry of entries) {
          if (entry === canonical) continue;
          context.report({
            node: entry.node,
            message: `The Vitest environment key ${JSON.stringify(value)} has ${description} in this file. Declare one file-local constant (or domain enum member) and reuse it. See docs/next-codebase-guide/rules/constants-rule.md`,
          });
        }
      }
    },
  };
}
