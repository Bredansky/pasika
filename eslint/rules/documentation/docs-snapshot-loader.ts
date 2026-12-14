import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { buildDocsSnapshot, type DocsSnapshot } from "./docs-snapshot";

/** Injectable directory/text boundary: snapshot behavior is testable without disk. */
export interface DocsSnapshotFileSystem {
  isDirectory: (directory: string) => boolean;
  readEntries: (directory: string) => readonly {
    name: string;
    isDirectory: () => boolean;
    isFile: () => boolean;
  }[];
  readText: (file: string) => string;
}

const physicalDocsFileSystem: DocsSnapshotFileSystem = {
  isDirectory: (directory) => statSync(directory).isDirectory(),
  readEntries: (directory) => readdirSync(directory, { withFileTypes: true }),
  readText: (file) => readFileSync(file, "utf8"),
};

/** Locate a physical docs root without requiring the source file to exist. */
function findDocsRoot(file: string, fs: DocsSnapshotFileSystem): string | undefined {
  let directory = path.dirname(path.resolve(file));
  for (;;) {
    if (path.basename(directory) === "docs") {
      try {
        if (fs.isDirectory(directory)) return directory;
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
function collectMarkdown(directory: string, sources: Map<string, string>, fs: DocsSnapshotFileSystem): void {
  try {
    for (const entry of fs.readEntries(directory)) {
      if (entry.isDirectory()) {
        if (!entry.name.startsWith("_")) collectMarkdown(path.join(directory, entry.name), sources, fs);
      } else if (entry.isFile() && entry.name.endsWith(".md")) {
        const file = path.join(directory, entry.name);
        try {
          sources.set(file, fs.readText(file));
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
export function loadDocsSnapshot(
  file: string,
  fs: DocsSnapshotFileSystem = physicalDocsFileSystem,
): DocsSnapshot | undefined {
  const root = findDocsRoot(file, fs);
  if (!root) return undefined;
  const sources = new Map<string, string>();
  collectMarkdown(root, sources, fs);
  return buildDocsSnapshot(root, sources);
}
