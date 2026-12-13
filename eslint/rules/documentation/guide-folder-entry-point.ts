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

          // A missing entry point has no source file for ESLint to visit.
          // Report on actual support documents as well as root-level files.
          const currentDir = path.dirname(filename);
          const guideDir = ["rules", "references"].includes(path.basename(currentDir))
            ? path.dirname(currentDir)
            : currentDir;

          if (guideFolders.has(guideDir)) {
            const expectedEntryPoint = `${path.basename(guideDir)}.md`;
            const hasEntryPoint = docs.some(
              (doc) => path.dirname(doc.filePath) === guideDir && doc.fileName === expectedEntryPoint,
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
