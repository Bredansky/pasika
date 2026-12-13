import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildDocsSnapshot } from "./docs-snapshot";
import { loadDocsSnapshot, type DocsSnapshotFileSystem } from "./docs-snapshot-loader";

/** Mutable virtual docs tree: no directories or files are created on disk. */
function virtualDocs(files: ReadonlyMap<string, string>): DocsSnapshotFileSystem {
  const isDirectory = (directory: string): boolean =>
    [...files.keys()].some((file) => file.startsWith(`${directory}${path.sep}`));
  return {
    isDirectory,
    readEntries: (directory) => {
      if (!isDirectory(directory)) throw new Error("Missing directory");
      const entries = new Map<string, boolean>();
      for (const file of files.keys()) {
        const relative = path.relative(directory, file);
        if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) continue;
        const [name, ...remaining] = relative.split(path.sep);
        if (name) entries.set(name, remaining.length > 0);
      }
      return [...entries].map(([name, directoryEntry]) => ({
        name,
        isDirectory: () => directoryEntry,
        isFile: () => !directoryEntry,
      }));
    },
    readText: (file) => {
      const text = files.get(file);
      if (text === undefined) throw new Error("Missing document");
      return text;
    },
  };
}

describe("documentation snapshots", () => {
  it("indexes only captured Markdown below docs, preserving titles and stable order", () => {
    const root = path.resolve("/__pasika_fixture__/docs");
    const guide = path.join(root, "sample-guide", "sample-guide.md");
    const reference = path.join(root, "sample-guide", "references", "terms-reference.md");
    const files = new Map([
      [reference, "# Terms Reference\n\nShared definitions."],
      [guide, "# Sample Guide\n\nRead the reference."],
      [path.join(root, "sample-guide", "_templates", "guide.md"), "# Excluded"],
      [path.join(root, "sample-guide", "other.txt"), "not Markdown"],
      [path.resolve(root, "..", "outside.md"), "# Outside"],
    ]);
    const snapshot = buildDocsSnapshot(root, files);
    expect(snapshot.docs.map((doc) => [doc.doc, doc.kind, doc.title])).toEqual([
      ["sample-guide/references/terms-reference.md", "reference", "Terms Reference"],
      ["sample-guide/sample-guide.md", "guide", "Sample Guide"],
    ]);
    files.clear();
    expect(snapshot.sources.get(guide)).toBe("# Sample Guide\n\nRead the reference.");
    expect(snapshot.sources.has(path.resolve(root, "..", "outside.md"))).toBe(false);
  });

  it("loads the repository's real documentation without creating a test project", () => {
    const root = path.resolve("docs");
    const guide = path.join(root, "documentation-guide", "documentation-guide.md");
    const snapshot = loadDocsSnapshot(guide);
    expect(snapshot?.docsRoot).toBe(root);
    expect(snapshot?.sources.has(guide)).toBe(true);
    expect(snapshot?.docs.some((doc) => doc.fileName === "glossary-reference.md")).toBe(true);
    expect(snapshot?.docs.every((doc) => !doc.doc.includes("/_templates/"))).toBe(true);
  });

  it("captures added, edited, and removed documents across successive virtual loads", () => {
    const root = path.resolve("/__pasika_virtual_documents__/docs");
    const guide = path.join(root, "sample-guide", "sample-guide.md");
    const reference = path.join(root, "sample-guide", "references", "terms-reference.md");
    const files = new Map([[guide, "# First Guide"]]);
    const fs = virtualDocs(files);
    expect(loadDocsSnapshot(guide, fs)?.docs.map((doc) => doc.fileName)).toEqual(["sample-guide.md"]);

    files.set(reference, "# Terms Reference");
    const added = loadDocsSnapshot(guide, fs);
    expect(added?.docs.map((doc) => doc.fileName)).toEqual(["terms-reference.md", "sample-guide.md"]);
    expect(added?.sources.get(reference)).toBe("# Terms Reference");

    files.set(guide, "# Updated Guide");
    files.delete(reference);
    const changed = loadDocsSnapshot(guide, fs);
    expect(changed?.docs.map((doc) => [doc.fileName, doc.title])).toEqual([["sample-guide.md", "Updated Guide"]]);
    expect(changed?.sources.has(reference)).toBe(false);
    expect(loadDocsSnapshot(path.resolve("/__pasika_virtual_documents__/outside.md"), fs)).toBeUndefined();
  });

  it("ignores unreadable documents and inaccessible subdirectories without rejecting the snapshot", () => {
    const root = path.resolve("/__pasika_virtual_documents__/docs");
    const guide = path.join(root, "sample-guide", "sample-guide.md");
    const unreadable = path.join(root, "sample-guide", "unreadable.md");
    const blocked = path.join(root, "blocked", "hidden.md");
    const template = path.join(root, "_templates", "template.md");
    const files = new Map([
      [guide, "# Visible Guide"],
      [unreadable, "# Unreadable"],
      [blocked, "# Inaccessible"],
      [template, "# Excluded"],
    ]);
    const disk = virtualDocs(files);
    const fs: DocsSnapshotFileSystem = {
      ...disk,
      readEntries: (directory) => {
        if (directory === path.join(root, "blocked")) throw new Error("Permission denied");
        return disk.readEntries(directory);
      },
      readText: (file) => {
        if (file === unreadable) throw new Error("File disappeared");
        return disk.readText(file);
      },
    };
    const snapshot = loadDocsSnapshot(guide, fs);
    expect(snapshot?.docs.map((doc) => doc.fileName)).toEqual(["sample-guide.md"]);
    expect(snapshot?.sources.has(unreadable)).toBe(false);
  });
});
