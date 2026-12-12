import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import {
  buildRepositorySources,
  isRepositorySourceDirectory,
  isRepositorySourceFile,
  type RepositorySources,
} from "./repository-sources";
import { buildProjectIndex, isModulePath, specifierCandidates, type ProjectIndex } from "./index";

const REVALIDATE_AFTER_MS = 2000;

interface FileMetadata {
  file: string;
  modified: number;
  size: number;
}

function listFiles(directory: string, directories: Set<string>): FileMetadata[] {
  directories.add(directory);
  let entries: string[];
  try {
    entries = readdirSync(directory);
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    const file = path.join(directory, entry);
    try {
      const stat = statSync(file);
      if (stat.isDirectory()) {
        directories.add(file);
        return entry.startsWith(".") || entry === "node_modules" ? [] : listFiles(file, directories);
      }
      return stat.isFile() ? [{ file, modified: stat.mtimeMs, size: stat.size }] : [];
    } catch {
      return [];
    }
  });
}

/** Resolve physical files at the I/O boundary for rules not yet using the source snapshot. */
export function resolveFileSpecifier(fromFile: string, specifier: string, sourceRoot: string): string | undefined {
  for (const candidate of specifierCandidates(fromFile, specifier, sourceRoot)) {
    try {
      if (statSync(candidate).isFile()) return candidate;
    } catch {
      // Continue to the next candidate.
    }
  }
  return undefined;
}

let cache: { index: ProjectIndex; checkedAt: number; fingerprint: string } | undefined;

/** Load a source tree once, then let all analyses consume the same captured text. */
export function getProjectIndex(sourceRoot: string): ProjectIndex | undefined {
  const now = Date.now();
  if (cache?.index.sourceRoot === sourceRoot && now - cache.checkedAt < REVALIDATE_AFTER_MS) {
    return cache.index;
  }

  try {
    if (!statSync(sourceRoot).isDirectory()) return undefined;
  } catch {
    return undefined;
  }

  const directories = new Set<string>();
  const files = listFiles(sourceRoot, directories).sort((left, right) => left.file.localeCompare(right.file));
  let packageManifest: string | undefined;
  try {
    packageManifest = readFileSync(path.resolve(sourceRoot, "..", "package.json"), "utf8");
  } catch {
    // Missing or unreadable manifests do not establish a public package API.
  }
  const fingerprint = JSON.stringify([
    packageManifest,
    [...directories].sort(),
    files.map(({ file, modified, size }) => [file, modified, size]),
  ]);
  if (cache?.index.sourceRoot === sourceRoot && cache.fingerprint === fingerprint) {
    cache.checkedAt = now;
    return cache.index;
  }

  const sources = new Map<string, string>();
  for (const { file } of files) {
    if (path.basename(file).startsWith(".") || (!isModulePath(file) && path.extname(file) !== ".css")) continue;
    try {
      sources.set(file, readFileSync(file, "utf8"));
    } catch {
      // A file that disappears during loading cannot contribute to analysis.
    }
  }

  const index = buildProjectIndex(
    sourceRoot,
    sources,
    new Set(files.map(({ file }) => file)),
    directories,
    packageManifest,
  );
  cache = { index, checkedAt: now, fingerprint };
  return index;
}

export function clearProjectIndex(): void {
  cache = undefined;
}

/** Exact physical entry lookup for rules that have not migrated to project data yet. */
export function hasExactFileEntry(directory: string, entryName: string): boolean {
  try {
    return readdirSync(directory).includes(entryName);
  } catch {
    return false;
  }
}

export function hasFileComponentOwner(directory: string, name: string): boolean {
  return hasExactFileEntry(directory, `${name}.tsx`);
}

const repositoryCache = new Map<string, { checkedAt: number; fingerprint: string; snapshot: RepositorySources }>();

/** Capture repository-wide runtime sources without following generated or dependency directories. */
export function getRepositorySources(root: string): RepositorySources {
  const now = Date.now();
  const cached = repositoryCache.get(root);
  if (cached && now - cached.checkedAt < REVALIDATE_AFTER_MS) return cached.snapshot;
  const files: string[] = [];
  function visit(directory: string): void {
    try {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const file = path.join(directory, entry.name);
        if (entry.isDirectory() && isRepositorySourceDirectory(entry.name)) visit(file);
        else if (entry.isFile() && isRepositorySourceFile(root, file)) files.push(file);
      }
    } catch {
      // An inaccessible directory cannot contribute source text.
    }
  }
  visit(root);
  files.sort((a, b) => a.localeCompare(b));
  const fingerprint = JSON.stringify(
    files.map((file) => {
      try {
        const stat = statSync(file);
        return [file, stat.mtimeMs, stat.size];
      } catch {
        return [file];
      }
    }),
  );
  if (cached?.fingerprint === fingerprint) {
    cached.checkedAt = now;
    return cached.snapshot;
  }
  const sources = new Map<string, string>();
  for (const file of files) {
    try {
      sources.set(file, readFileSync(file, "utf8"));
    } catch {
      // A file that disappears during loading cannot contribute to analysis.
    }
  }
  const snapshot = buildRepositorySources(root, sources);
  repositoryCache.set(root, { checkedAt: now, fingerprint, snapshot });
  return snapshot;
}
