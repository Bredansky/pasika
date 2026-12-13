import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { buildDocsSnapshot, type DocsSnapshot } from "./docs-snapshot";

/** Locate a physical docs root without requiring the source file to exist. */
function findDocsRoot(file: string): string | undefined {
  let directory = path.dirname(path.resolve(file));
  for (;;) {
    if (path.basename(directory) === "docs") {
      try {
        if (statSync(directory).isDirectory()) return directory;
      } catch {
        return undefined;
      }
    }
    const parent = path.dirname(directory);
    if (parent === directory) return undefined;
    directory = parent;
  }
}

/** Read the current directory inventory and text in one filesystem-boundary pass. */
function collectMarkdown(directory: string, sources: Map<string, string>): void {
  try {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!entry.name.startsWith("_")) collectMarkdown(path.join(directory, entry.name), sources);
      } else if (entry.isFile() && entry.name.endsWith(".md")) {
        const file = path.join(directory, entry.name);
        try {
          sources.set(file, readFileSync(file, "utf8"));
        } catch {
          // A disappearing or unreadable file does not contribute to this capture.
        }
      }
    }
  } catch {
    // Missing or unreadable directories contribute no documents.
  }
}

/** The only filesystem boundary for rules that analyze multiple Markdown documents. */
export function loadDocsSnapshot(file: string): DocsSnapshot | undefined {
  const root = findDocsRoot(file);
  if (!root) return undefined;
  const sources = new Map<string, string>();
  collectMarkdown(root, sources);
  return buildDocsSnapshot(root, sources);
}
