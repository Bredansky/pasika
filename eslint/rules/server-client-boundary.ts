/**
 * ESLint rule: pasika/server-client-boundary
 *
 * A shared support entry must never transitively expose server-only code.
 * A "use client" entry must never reach server-only code through any runtime
 * import, re-export, require(), or dynamic import().
 * A server-only marker must precede every other import declaration.
 *
 * @see docs/next-codebase-guide/rules/client-boundary-rule.md
 */
import path from "node:path";
import { analyzeClientGraph, type ClientGraph } from "../project/client-boundary-graph";
import type { ProjectIndex } from "../project/index";
import { sourceRootOf } from "./project-root";
import { projectRule, type ProjectRule } from "./project-rule";

const SUPPORT_FOLDERS = new Set(["constants", "schemas", "types"]);
const DOC = "docs/next-codebase-guide/rules/client-boundary-rule.md";

function isSupportEntry(file: string): boolean {
  if (path.basename(file) !== "index.ts") return false;
  const parent = path.dirname(file);
  return SUPPORT_FOLDERS.has(path.basename(parent)) || SUPPORT_FOLDERS.has(path.basename(path.dirname(parent)));
}

function isServerEntry(file: string, index: ProjectIndex | undefined): boolean {
  if (path.basename(file) !== "server.ts") return false;
  const directory = path.dirname(file);
  return (
    SUPPORT_FOLDERS.has(path.basename(directory)) ||
    (SUPPORT_FOLDERS.has(path.basename(path.dirname(directory))) &&
      index?.files.has(path.join(directory, "index.ts")) === true)
  );
}

function pathToServerOnly(start: string, graph: ClientGraph): string[] | undefined {
  const queue: string[][] = [[start]];
  const visited = new Set<string>();

  for (const chain of queue) {
    const file = chain.at(-1);
    if (!file || visited.has(file)) continue;
    visited.add(file);

    const module = graph.modules.get(file);
    if (!module) continue;
    if (module.serverOnly) return chain;

    for (const imported of module.imports) {
      if (!visited.has(imported)) queue.push([...chain, imported]);
    }
  }
  return undefined;
}

export const serverClientBoundary: ProjectRule = {
  meta: {
    schema: [],
    type: "problem",
    docs: {
      description: "Prevent server-only boundary leaks and require server-only markers to precede other imports.",
    },
  },
  create(context, index) {
    const file = path.resolve(context.filename);
    const sourceRoot = index?.sourceRoot ?? sourceRootOf(context);
    const graph = index ? analyzeClientGraph(index) : undefined;
    const module = graph?.modules.get(file);
    const clientEntry = module?.client === true;
    const sharedEntry = isSupportEntry(file);
    const serverEntry = isServerEntry(file, index);
    if (!file.startsWith(sourceRoot + path.sep)) return {};

    return {
      Program(node) {
        const imports = context.sourceCode.ast.body.filter((statement) => statement.type === "ImportDeclaration");
        const marker = imports.find(
          (statement) => statement.source.value === "server-only" && statement.specifiers.length === 0,
        );
        if (marker && imports[0] !== marker) {
          context.report({
            node: marker,
            message: `The "server-only" marker MUST be the first import declaration. See ${DOC}`,
          });
        }

        if (!graph || !module || (!clientEntry && !sharedEntry && !serverEntry)) return;

        if (serverEntry) {
          if (!marker) {
            context.report({
              node,
              message: `A support server.ts entry MUST import "server-only" to enforce its Next.js server boundary. See ${DOC}`,
            });
          }
        }

        if (!clientEntry && !sharedEntry) return;
        const chain = pathToServerOnly(file, graph);
        if (!chain) return;
        const display = chain.map((entry) => path.relative(sourceRoot, entry).replaceAll("\\", "/")).join(" -> ");
        context.report({
          node,
          message: `${clientEntry ? "Client entry" : "Shared support barrel"} reaches server-only code: ${display}. Separate shared and server entry points. See ${DOC}`,
        });
      },
    };
  },
};

export const serverClientBoundaryRule = projectRule(serverClientBoundary);
