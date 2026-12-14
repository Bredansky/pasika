/**
 * ESLint rule: pasika/no-external-barrel-reexports
 *
 * Barrels expose declarations owned by their directory; forwarding unrelated
 * modules creates aliases with no independent purpose.
 *
 * @see docs/next-codebase-guide/rules/exports-and-imports-rule.md
 */

import path from "node:path";
import type { Rule } from "eslint";
import { projectRule, type ProjectRule } from "./project-rule";

const INDEX_FILES = new Set(["index.ts", "index.tsx", "index.mts", "index.cts"]);

function isExternalSource(directory: string, specifier: unknown): boolean {
  if (typeof specifier !== "string" || !specifier.startsWith("./")) return true;

  const target = path.resolve(directory, specifier);
  const relative = path.relative(directory, target);
  return relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
}

export const noExternalBarrelReexports: ProjectRule = {
  meta: {
    schema: [],
    type: "problem",
    docs: {
      description: "Disallow index barrels forwarding exports owned by other directories.",
    },
  },
  create(context, index) {
    const filename = path.resolve(context.filename);
    const basename = path.basename(filename);
    const directory = path.dirname(filename);
    const parent = path.basename(directory);
    const grandparent = path.basename(path.dirname(directory));
    const support = ["constants", "schemas", "types"];
    if (
      !INDEX_FILES.has(basename) &&
      !(
        basename === "server.ts" &&
        (support.includes(parent) ||
          (support.includes(grandparent) && index?.files.has(path.join(directory, "index.ts"))))
      )
    ) {
      return {};
    }

    function checkSource(node: Rule.Node, specifier: unknown): void {
      if (!isExternalSource(directory, specifier)) return;

      context.report({
        node,
        message:
          `Support barrels must re-export only modules within their own folder; "${String(specifier)}" belongs elsewhere. ` +
          "Import directly from the owning module instead. " +
          "See docs/next-codebase-guide/rules/exports-and-imports-rule.md",
      });
    }

    return {
      ExportNamedDeclaration(node) {
        if (node.source) checkSource(node, node.source.value);
      },
      ExportAllDeclaration(node) {
        checkSource(node, node.source.value);
      },
    };
  },
};

export const noExternalBarrelReexportsRule = projectRule(noExternalBarrelReexports);
