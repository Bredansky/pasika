/**
 * Consolidate proven semantic domains in constants modules at the same ownership level.
 * Unrelated domains may coexist until a dedicated domain module is established.
 * No identifier-prefix or literal-equality heuristics.
 *
 * @see docs/next-codebase-guide/rules/constants-rule.md
 */
import path from "node:path";
import type { Rule } from "eslint";
import ts from "typescript";
import { exportedConstantOwner, getConstantDomains } from "../project/constant-domains";
import { getProjectIndex, type ProjectIndex } from "../project/index";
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

interface DomainGrouping {
  target: string;
  names: string[];
}

function siblingModules(file: string, project: ProjectIndex, domains: DomainIndex): DomainGrouping[] {
  const module = project.modules.get(file);
  if (!module?.exports.length || module.reexports.length) return [];

  const namesByDomain = new Map<string, string[]>();
  for (const item of domains.byFile.get(file) ?? []) {
    if (!exportedConstantOwner(item.owner) || !ts.isVariableDeclaration(item.owner) || item.domains.size !== 1) {
      continue;
    }
    const domain = item.domains.values().next().value;
    if (!domain) continue;
    const names = namesByDomain.get(domain) ?? [];
    names.push(item.owner.name.getText());
    namesByDomain.set(domain, names);
  }

  const candidates = [...domains.byFile.keys()]
    .filter((candidate) => path.dirname(candidate) === path.dirname(file))
    .map((candidate) => ({ file: candidate, domain: pureDomain(candidate, project, domains) }))
    .filter((candidate): candidate is { file: string; domain: string } => candidate.domain !== undefined);

  // Prefer an established domain-specific module over the barrel, then the module with more definitions.
  candidates.sort(
    (a, b) =>
      Number(path.basename(a.file) === "index.ts") - Number(path.basename(b.file) === "index.ts") ||
      (project.modules.get(b.file)?.exports.length ?? 0) - (project.modules.get(a.file)?.exports.length ?? 0) ||
      a.file.localeCompare(b.file),
  );

  const groupings: DomainGrouping[] = [];
  for (const [domain, names] of namesByDomain) {
    const target = candidates.find((candidate) => candidate.domain === domain)?.file;
    if (target && target !== file) groupings.push({ target, names });
  }
  return groupings;
}

export const noCatchAllConstantsRule: Rule.RuleModule = {
  meta: {
    schema: [],
    type: "problem",
    docs: {
      description: "Group proven domains at their existing ownership level without forcing unrelated constants apart.",
    },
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
        const project = getProjectIndex(root);
        if (!project) return;
        for (const { target, names } of siblingModules(file, project, domains)) {
          context.report({
            node,
            message:
              `Constants ${names.join(", ")} share a proven semantic domain with a sibling module.` +
              ` Group them in ${path
                .relative(root, target)
                .replaceAll(path.sep, "/")}. See docs/next-codebase-guide/rules/constants-rule.md`,
          });
        }
      },
    };
  },
};
