/**
 * ESLint rule: pasika/enum-placement
 *
 * An enum stays in its component file while every external consumer also
 * imports that component. Independently imported enums belong in constants/,
 * except configuration-owned enums, which stay in config/<name>/.
 *
 * @see docs/next-codebase-guide/rules/constants-rule.md
 */
import path from "node:path";
import type { Rule } from "eslint";
import { segmentsOf } from "../project/ccf";
import { symbolKey } from "../project/index";
import { getProjectIndex } from "../project/load-project";
import { sourceRootOf } from "./project-root";

export const enumPlacementRule: Rule.RuleModule = {
  meta: {
    schema: [],
    type: "problem",
    docs: {
      description: "Keep file-local enums local and place shared enums in constants/ except under config/<name>/.",
    },
  },
  create(context) {
    const filename = path.resolve(context.filename);
    const sourceRoot = sourceRootOf(context);
    if (!filename.startsWith(sourceRoot + path.sep)) return {};
    const inConstantsFolder = path.basename(path.dirname(filename)) === "constants";
    const segments = segmentsOf(filename, sourceRoot);
    const inConfigModule = segments[0] === "config" && segments.length === 3;
    const index = getProjectIndex(sourceRoot);
    const component = index?.modules.get(filename)?.exports.find((entry) => entry.kind === "component");
    const componentConsumers = component ? index?.symbolConsumers.get(symbolKey(filename, component.name)) : undefined;

    return {
      TSEnumDeclaration(node: Rule.Node) {
        const enumId = "id" in node ? node.id : undefined;
        const enumName = enumId && typeof enumId === "object" && "name" in enumId ? enumId.name : undefined;
        if (typeof enumName !== "string") return;
        const consumers = index?.symbolConsumers.get(symbolKey(filename, enumName));
        if (inConstantsFolder || inConfigModule || !consumers || consumers.size === 0) return;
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
