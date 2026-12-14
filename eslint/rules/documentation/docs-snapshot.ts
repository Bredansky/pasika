import path from "node:path";

export interface DocMeta {
  filePath: string;
  doc: string;
  fileName: string;
  kind?: "guide" | "rule" | "reference" | "policy";
  title: string;
}

export interface DocsSnapshot {
  docsRoot: string;
  docs: readonly DocMeta[];
  sources: ReadonlyMap<string, string>;
}

const KINDS: [string, DocMeta["kind"]][] = [
  ["-rule.md", "rule"],
  ["-guide.md", "guide"],
  ["-reference.md", "reference"],
  ["-policy.md", "policy"],
];

/** Construct documentation metadata from captured text, without accessing disk. */
export function buildDocsSnapshot(root: string, files: ReadonlyMap<string, string>): DocsSnapshot {
  const docsRoot = path.resolve(root);
  const entries = [...files]
    .filter(([file]) => {
      const relative = path.relative(docsRoot, file);
      const segments = relative.split(path.sep);
      return (
        relative !== "" &&
        relative !== ".." &&
        !path.isAbsolute(relative) &&
        !relative.startsWith(`..${path.sep}`) &&
        segments.slice(0, -1).every((part) => !part.startsWith("_")) &&
        file.endsWith(".md")
      );
    })
    .sort(([left], [right]) => left.localeCompare(right));
  const sources = new Map(entries);
  const docs: DocMeta[] = entries.map(([filePath, content]) => {
    const fileName = path.basename(filePath);
    const kind = KINDS.find(([suffix]) => fileName.endsWith(suffix))?.[1];
    const title = /^# (?<title>.+)$/m.exec(content)?.groups?.title?.trim() ?? "";
    return { filePath, fileName, doc: path.relative(docsRoot, filePath).split(path.sep).join("/"), kind, title };
  });
  return { docsRoot, docs, sources };
}
