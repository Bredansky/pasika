/**
 * ESLint rule: pasika/enum-placement
 *
 * An enum stays in its component file while every external consumer also
 * imports that component. Independently imported enums belong in constants/,
 * except configuration-owned enums, which stay in config/<name>/. An enum that
 * lives in constants/ while every consumer also imports a component that uses
 * it belongs beside that component instead.
 *
 * @see docs/next-codebase-guide/rules/constants-rule.md
 */
import path from "node:path";
import type { Rule } from "eslint";
import { segmentsOf } from "../project/ccf";
import { isTestConsumer, type ProjectIndex, symbolKey } from "../project/index";
import { projectRule, type ProjectRule } from "./project-rule";

interface ComponentOwner {
  file: string;
  name: string;
}

function findComponentOwner(
  index: ProjectIndex,
  enumFile: string,
  consumers: ReadonlySet<string>,
): ComponentOwner | undefined {
  const candidates = new Set<string>();

  for (const consumer of consumers) {
    const consumerModule = index.modules.get(consumer);
    if (consumerModule?.exports.some((entry) => entry.kind === "component")) candidates.add(consumer);
    for (const importer of index.consumers.get(consumer) ?? []) candidates.add(importer);
  }

  for (const candidate of candidates) {
    if (candidate === enumFile) continue;
    const component = index.modules.get(candidate)?.exports.find((entry) => entry.kind === "component");
    if (!component) continue;
    const componentConsumers = index.symbolConsumers.get(symbolKey(candidate, component.name)) ?? new Set<string>();
    const internalConsumers = new Set<string>();
    for (const consumer of consumers) {
      if (consumer === candidate || (index.consumers.get(consumer)?.has(candidate) ?? false)) {
        internalConsumers.add(consumer);
      }
    }
    if (internalConsumers.size === 0) continue;
    const externalConsumers = [...consumers].filter((consumer) => !internalConsumers.has(consumer));
    if (!externalConsumers.some((consumer) => !isTestConsumer(consumer))) continue;
    if (!externalConsumers.every((consumer) => componentConsumers.has(consumer))) continue;
    return { file: candidate, name: component.name };
  }
  return undefined;
}

export const enumPlacement: ProjectRule = {
  meta: {
    schema: [],
    type: "problem",
    docs: {
      description: "Keep file-local enums local and place shared enums in constants/ except under config/<name>/.",
    },
  },
  create(context, index) {
    if (!index) return {};
    const filename = path.resolve(context.filename);
    const sourceRoot = index.sourceRoot;
    if (!filename.startsWith(sourceRoot + path.sep)) return {};
    const inConstantsFolder = path.basename(path.dirname(filename)) === "constants";
    const segments = segmentsOf(filename, sourceRoot);
    const inConfigModule = segments[0] === "config" && segments.length === 3;
    const component = index.modules.get(filename)?.exports.find((entry) => entry.kind === "component");
    const componentConsumers = component ? index.symbolConsumers.get(symbolKey(filename, component.name)) : undefined;

    return {
      TSEnumDeclaration(node: Rule.Node) {
        const enumId = "id" in node ? node.id : undefined;
        const enumName = enumId && typeof enumId === "object" && "name" in enumId ? enumId.name : undefined;
        if (typeof enumName !== "string") return;
        const consumers = index.symbolConsumers.get(symbolKey(filename, enumName));
        if (inConstantsFolder) {
          if (!consumers || consumers.size === 0) return;
          const owner = findComponentOwner(index, filename, consumers);
          if (!owner) return;
          context.report({
            node,
            message: `The enum "${enumName}" is consumed only alongside component "${owner.name}"; keep it beside that component and expose it on the component instead of constants/. See docs/next-codebase-guide/rules/constants-rule.md`,
          });
          return;
        }
        if (inConfigModule || !consumers || consumers.size === 0) return;
        if (component && [...consumers].every((consumer) => componentConsumers?.has(consumer))) return;
        context.report({
          node,
          message:
            "An enum imported independently of its component must live in constants/ at its CCF; keep component-owned enums beside their component. See docs/next-codebase-guide/rules/constants-rule.md",
        });
      },
    };
  },
};

export const enumPlacementRule = projectRule(enumPlacement);
