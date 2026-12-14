import path from "node:path";

const SOURCE_EXTENSIONS = /\.[cm]?[jt]sx?$/u;
const IGNORED_DIRECTORIES = new Set([
  ".git",
  ".next",
  ".turbo",
  ".cache",
  ".tmp",
  ".vercel",
  ".vulyk",
  "node_modules",
  "coverage",
  "dist",
  "build",
  "out",
]);
export function isRepositorySourceDirectory(name: string): boolean {
  return !IGNORED_DIRECTORIES.has(name);
}

export function isRepositorySourceFile(root: string, file: string): boolean {
  const relative = path.relative(root, file);
  if (!relative || path.isAbsolute(relative) || relative === ".." || relative.startsWith(`..${path.sep}`)) return false;
  const segments = relative.split(path.sep);
  const name = segments.pop() ?? "";
  return segments.every(isRepositorySourceDirectory) && SOURCE_EXTENSIONS.test(name) && !/\.d\.[cm]?ts$/u.test(name);
}

export interface RepositorySources {
  root: string;
  sources: ReadonlyMap<string, string>;
}

export function buildRepositorySources(root: string, input: ReadonlyMap<string, string>): RepositorySources {
  return {
    root,
    sources: new Map(
      [...input].filter(([file]) => isRepositorySourceFile(root, file)).sort(([a], [b]) => a.localeCompare(b)),
    ),
  };
}
