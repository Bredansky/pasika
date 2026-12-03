/**
 * ESLint rule: pasika/repeated-semantic-literal
 *
 * Reuse values with a proven contract identity. Existing API route and
 * browser storage conventions provide bounded, syntax-based evidence.
 *
 * @see docs/next-codebase-guide/rules/constants-rule.md
 */
import path from "node:path";
import type { Rule } from "eslint";
import { getProjectIndex } from "../project/index";
import { getSemanticLiteralIndex, type CanonicalLiteral, type SemanticLiteral } from "../project/semantic-literals";
import { importedEnumLiteralUses } from "./imported-enum-literals";
import { sourceRootOf } from "./project-root";
import { reportRepeatedCssTransforms } from "./repeated-css-transforms";
import { reportRepeatedDomainValues } from "./repeated-domain-values";
import { reportSharedConstantReuse } from "./shared-constant-reuse";
import { reportTypedEnumReuse } from "./typed-enum-reuse";
import { reportVitestEnvEnumObjectKeys } from "./vitest-env-enum-object-keys";
import { vitestEnvKeyReuse } from "./vitest-env-key-reuse";

const DOC = "See docs/next-codebase-guide/rules/constants-rule.md";

export const repeatedSemanticLiteralRule: Rule.RuleModule = {
  meta: {
    schema: [],
    type: "problem",
    docs: {
      description:
        "Detect repeated raw and typed literals within proven domains; declared string const reuse is handled separately.",
    },
  },
  create(context) {
    const root = sourceRootOf(context);
    const file = path.resolve(context.filename);
    if (!file.startsWith(root + path.sep)) return {};
    const testReuse = vitestEnvKeyReuse(context);
    const project = getProjectIndex(root);
    if (!project?.modules.has(file)) {
      return {
        ...testReuse,
        Program() {
          reportTypedEnumReuse(context, root);
          reportVitestEnvEnumObjectKeys(context, root);
          reportRepeatedCssTransforms(context, root);
        },
      };
    }
    const index = getSemanticLiteralIndex(project);
    const current = index.uses.filter((entry) => entry.file === file);
    const imported = importedEnumLiteralUses(context, root);
    const recognized = new Set(imported.map((use) => `${String(use.line)}:${String(use.column)}`));
    const groups = new Map<string, SemanticLiteral[]>();
    for (const use of index.uses) {
      const key = JSON.stringify([use.role, use.value]);
      const group = groups.get(key) ?? [];
      group.push(use);
      groups.set(key, group);
    }
    const routeMembers = index.canonicals.filter(
      (entry): entry is CanonicalLiteral & { owner: string } =>
        entry.owner === "ApiRoute" || entry.owner === "ApiRouteEnum",
    );
    const routeDomains = new Set(routeMembers.map((entry) => JSON.stringify([entry.file, entry.owner])));
    const routeEnum = routeDomains.size === 1 ? routeMembers[0] : undefined;
    const routeValues = new Set(index.uses.filter((entry) => entry.family === "api-route").map((entry) => entry.value));
    const repeatedRoutes = [...groups.values()].filter(
      (group) => group.length >= 2 && group[0]?.family === "api-route",
    ).length;
    return {
      ...testReuse,
      Program(node) {
        reportRepeatedDomainValues(context, root, "string");
        reportSharedConstantReuse(context, root, project);
        reportTypedEnumReuse(context, root);
        reportVitestEnvEnumObjectKeys(context, root);
        reportRepeatedCssTransforms(context, root);
        for (const use of imported) {
          const relative = path.relative(root, use.sourceFile).replaceAll(path.sep, "/");
          context.report({
            node,
            loc: { line: use.line, column: use.column },
            message: `Reuse ${use.reference} from src/${relative} instead of raw ${JSON.stringify(use.value)}. ${DOC}`,
          });
        }
        for (const use of current) {
          if (recognized.has(`${String(use.line)}:${String(use.column)}`)) continue;
          const peers = groups.get(JSON.stringify([use.role, use.value])) ?? [];
          const count = new Set(peers.map((peer) => peer.file)).size;
          const value = JSON.stringify(use.value);
          let message: string | undefined;
          if (use.family === "api-route" && routeEnum) {
            const relative = path.relative(root, routeEnum.file).replaceAll(path.sep, "/");
            const member = routeMembers.find((candidate) => candidate.value === use.value);
            if (member) {
              message = `Reuse ${member.owner}.${member.name} from src/${relative} instead of raw ${value}.`;
            } else if (peers.length >= 2) {
              message = `The route ${value} repeats; add a member to existing ${routeEnum.owner} in src/${relative} and reuse it.`;
            } else {
              message = `The route ${value} belongs to existing ${routeEnum.owner}; add a member in src/${relative} and reuse it.`;
            }
          } else if (peers.length >= 2) {
            const placement =
              use.family === "api-route" && repeatedRoutes >= 2
                ? "a shared enum for this closed route domain"
                : "one shared const";
            message =
              count === 1
                ? `The string literal ${value} repeats in the same semantic role in this file. Extract a file-local const.`
                : `The string literal ${value} repeats in ${String(count)} source files for the same semantic role. Extract ${placement} at the consumers' CCF and import it.`;
          } else if (use.family === "api-route" && routeDomains.size === 0 && routeValues.size >= 2) {
            message = `The string literal ${value} is one of ${String(routeValues.size)} values in a closed api-route domain. Declare the domain in a shared enum at the consumers' CCF and reuse it.`;
          }
          if (message) {
            context.report({ node, loc: { line: use.line, column: use.column }, message: `${message} ${DOC}` });
          }
        }
      },
    };
  },
};
