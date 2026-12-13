import { readFileSync } from "node:fs";
import { buildDocsSnapshot, type DocsSnapshot } from "./docs-snapshot";
import { findDocsRoot, getProjectDocs } from "./project-index";

/** The filesystem boundary for rules that analyze multiple Markdown documents. */
export function loadDocsSnapshot(file: string): DocsSnapshot | undefined {
  const root = findDocsRoot(file);
  if (!root) return undefined;
  const texts = new Map<string, string>();
  for (const doc of getProjectDocs(root)) {
    try {
      texts.set(doc.filePath, readFileSync(doc.filePath, "utf8"));
    } catch {
      // Unreadable documents contribute no analyzable text.
    }
  }
  return buildDocsSnapshot(root, texts);
}
