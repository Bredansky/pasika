import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildDocsSnapshot } from "./docs-snapshot";
import { loadDocsSnapshot } from "./docs-snapshot-loader";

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
});
