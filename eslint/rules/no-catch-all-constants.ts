/**
 * Detect proven mixed semantic domains in constants modules, including index.ts.
 * No identifier-prefix or literal-equality heuristics.
 *
 * @see docs/next-codebase-guide/rules/constants-rule.md
 */
import path from "node:path";
import type { Rule } from "eslint";
import ts from "typescript";
import { exportedConstantOwner, getConstantDomains } from "../project/constant-domains";
import { getProjectIndex, type ProjectIndex } from "../project/index";
import { constantDomainFamily, hasConflictingDomains } from "../project/typed-constant-domains";
import { typedParserServices } from "./contract-ownership";
import { sourceRootOf } from "./project-root";

type DomainIndex = ReturnType<typeof getConstantDomains>;

function pureDomain(file: string, project: ProjectIndex, domains: DomainIndex): string | undefined {
  const module = project.modules.get(file);
  if (!module?.exports.length || module.reexports.length) return undefined;
  const evidence = domains.byFile.get(file) ?? [];
  const exports = module.exports;
  const values = evidence.filter((item) => exportedConstantOwner(item.owner) && ts.isVariableDeclaration(item.owner));
  if (values.length !== exports.length || exports.some((entry) => entry.kind !== "constant")) return undefined;
  if (values.some((item) => item.domains.size !== 1)) return undefined;
  const common = new Set(values.flatMap((item) => [...item.domains]));
  return common.size === 1 ? common.values().next().value : undefined;
}

function siblingModule(file: string, project: ProjectIndex, domains: DomainIndex): string | undefined {
  const domain = pureDomain(file, project, domains);
  if (!domain) return undefined;
  const candidates = [...domains.byFile.keys()].filter(
    (candidate) => path.dirname(candidate) === path.dirname(file) && pureDomain(candidate, project, domains) === domain,
  );
  // Prefer a domain module over a barrel, then the module with more definitions.
  candidates.sort(
    (a, b) =>
      Number(path.basename(a) === "index.ts") - Number(path.basename(b) === "index.ts") ||
      (project.modules.get(b)?.exports.length ?? 0) - (project.modules.get(a)?.exports.length ?? 0) ||
      a.localeCompare(b),
  );
  const target = candidates[0];
  return target && target !== file ? target : undefined;
}

export const noCatchAllConstantsRule: Rule.RuleModule = {
  meta: {
    schema: [],
    type: "problem",
    docs: { description: "Detect constants used in unrelated, identifiable semantic domains." },
  },
  create(context) {
    const file = path.resolve(context.filename);
    const root = sourceRootOf(context);
    const relative = path.relative(root, file);
    if (relative.startsWith("..") || path.isAbsolute(relative) || !relative.split(path.sep).includes("constants")) {
      return {};
    }
    const services = typedParserServices(context.sourceCode.parserServices);
    if (!services) return {};

    return {
      Program(node) {
        const domains = getConstantDomains(services.program, root);
        const evidence = domains.byFile.get(file) ?? [];
        const families = new Map<string, Set<string>>();
        for (const item of evidence) {
          if (!exportedConstantOwner(item.owner)) continue;
          const name = item.owner.name.getText();
          if (hasConflictingDomains(item.domains)) {
            context.report({
              node,
              message: `Constant ${item.declaration.name.getText()} is consumed in distinct semantic domains (${[
                ...item.domains,
              ]
                .sort()
                .join(", ")}). Use separate definitions. See docs/next-codebase-guide/rules/constants-rule.md`,
            });
          }
          for (const domain of item.domains) {
            const family = constantDomainFamily(domain);
            const names = families.get(family) ?? new Set<string>();
            names.add(name);
            families.set(family, names);
          }
        }
        const project = getProjectIndex(root);
        const sibling = project && siblingModule(file, project, domains);
        if (sibling) {
          context.report({
            node,
            message:
              `Constants share a proven semantic domain with a sibling module.` +
              ` Group them in ${path
                .relative(root, sibling)
                .replaceAll(path.sep, "/")}. See docs/next-codebase-guide/rules/constants-rule.md`,
          });
        }
        // Require distinct exported owners. One misused value alone is not a bag.
        if (families.size < 2 || new Set([...families.values()].flatMap((names) => [...names])).size < 2) return;
        context.report({
          node,
          message: `Mixed semantic domains in constants module: ${[...families]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([family, names]) => `${family} (${[...names].sort().join(", ")})`)
            .join(
              "; ",
            )}. Split cohesive definitions while preserving consumer placement. See docs/next-codebase-guide/rules/constants-rule.md`,
        });
      },
    };
  },
};
