/**
 * @fileoverview Guide folders must have an entry point.
 */
import path from "node:path";
import type { MarkdownRuleDefinition } from "@eslint/markdown";
import type { Root } from "mdast";
import type { DocsSnapshot } from "./docs-snapshot";
import { loadDocsSnapshot } from "./docs-snapshot-loader";
import { getFilename } from "./helpers";

export function createGuideFolderEntryPointRule(
  snapshotFor: (file: string) => DocsSnapshot | undefined,
): MarkdownRuleDefinition {
  return {
    meta: {
      type: "problem",
      docs: {
        description: "Guide folders must have an entry point.",
        recommended: true,
      },
    },
    create(context) {
      return {
        root(node: Root) {
          const filename = getFilename(context);
          if (!filename.endsWith(".md")) return;

          const snapshot = snapshotFor(filename);
          if (!snapshot) return;
          const { docs, docsRoot } = snapshot;

          // Find guide folders: folders that hold rules/ or references/
          const guideFolders = new Set(
            docs
              .filter((doc) => ["rules", "references"].includes(path.basename(path.dirname(doc.filePath))))
              .map((doc) => path.dirname(path.dirname(doc.filePath)))
              // A rules/ or references/ folder directly under docs root belongs to no guide
              .filter((folder) => path.resolve(folder) !== path.resolve(docsRoot)),
          );

          // Check if current file is in a guide folder that needs an entry point
          const currentDir = path.dirname(filename);

          if (guideFolders.has(currentDir)) {
            const expectedEntryPoint = `${path.basename(currentDir)}.md`;
            const hasEntryPoint = docs.some(
              (doc) => path.dirname(doc.filePath) === currentDir && doc.fileName === expectedEntryPoint,
            );

            if (!hasEntryPoint) {
              context.report({
                node,
                message: `folder holds support documents but has no ${expectedEntryPoint} entry point`,
              });
            }
          }
        },
      };
    },
  };
}

export const guideFolderEntryPointRule = createGuideFolderEntryPointRule(loadDocsSnapshot);
