import type { Rule } from "eslint";
import { staticData } from "./inline-single-use-static-data";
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

function isRuleNode(node: unknown): node is Rule.Node {
  return typeof node === "object" && node !== null && "type" in node && "parent" in node;
}

/** Detect a static dictionary merely expanded into calls to the actual Vitest stubEnv API. */
function staticStubEnvLoop(node: Rule.Node, context: Rule.RuleContext): boolean {
  if (
    node.type !== "ForOfStatement" ||
    node.await ||
    node.left.type !== "VariableDeclaration" ||
    node.left.declarations.length !== 1 ||
    node.right.type !== "CallExpression"
  ) {
    return false;
  }
  const binding = node.left.declarations[0]?.id;
  if (binding?.type !== "ArrayPattern" || binding.elements.length !== 2) return false;
  const [key, value] = binding.elements;
  if (key?.type !== "Identifier" || value?.type !== "Identifier") return false;
  const { callee, arguments: args } = node.right;
  if (
    callee.type !== "MemberExpression" ||
    callee.computed ||
    callee.object.type !== "Identifier" ||
    callee.object.name !== "Object" ||
    callee.property.type !== "Identifier" ||
    callee.property.name !== "entries" ||
    args.length !== 1
  ) {
    return false;
  }
  let scope = context.sourceCode.getScope(node);
  for (;;) {
    const shadowed = scope.set.get("Object");
    if (shadowed) {
      if (shadowed.defs.length !== 0) return false;
      break;
    }
    if (!scope.upper) break;
    scope = scope.upper;
  }

  if (node.body.type === "BlockStatement" && node.body.body.length !== 1) return false;
  const body = node.body.type === "BlockStatement" ? node.body.body[0] : node.body;
  if (body?.type !== "ExpressionStatement" || body.expression.type !== "CallExpression") return false;
  const call = body.expression;
  if (!isRuleNode(call) || !isVitestStubEnvCall(call, context) || call.arguments.length !== 2) return false;
  const [keyArgument, valueArgument] = call.arguments;
  if (
    keyArgument?.type !== "Identifier" ||
    keyArgument.name !== key.name ||
    valueArgument?.type !== "Identifier" ||
    valueArgument.name !== value.name
  ) {
    return false;
  }

  let dictionary = args[0];
  if (dictionary?.type === "Identifier") {
    let sourceScope = context.sourceCode.getScope(node.right);
    for (;;) {
      const variable = sourceScope.set.get(dictionary.name);
      if (variable) {
        const [definition] = variable.defs;
        if (
          variable.defs.length !== 1 ||
          definition?.type !== "Variable" ||
          definition.parent.kind !== "const" ||
          definition.node.id.type !== "Identifier"
        ) {
          return false;
        }
        dictionary = definition.node.init ?? undefined;
        break;
      }
      if (!sourceScope.upper) return false;
      sourceScope = sourceScope.upper;
    }
  }
  return dictionary?.type === "ObjectExpression" && dictionary.properties.length > 0 && staticData(dictionary, context);
}

/** Environment keys are one proven contract, even across independent test callbacks. */
export function vitestEnvKeyReuse(context: Rule.RuleContext): Rule.RuleListener {
  const keys = new Map<string, Map<object, EnvKey>>();
  return {
    ForOfStatement(node) {
      if (!staticStubEnvLoop(node, context)) return;
      context.report({
        node,
        message:
          "A static Object.entries dictionary used solely for vi.stubEnv MUST use direct vi.stubEnv calls so each environment key remains independently auditable. See docs/next-codebase-guide/rules/constants-rule.md",
      });
    },
    CallExpression(node) {
      if (!isVitestStubEnvCall(node, context)) return;
      const argument = node.arguments[0];
      let rawValue: string | null | undefined;
      if (argument?.type === "Literal" && typeof argument.value === "string") {
        rawValue = argument.value;
      } else if (argument?.type === "TemplateLiteral" && argument.expressions.length === 0) {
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
