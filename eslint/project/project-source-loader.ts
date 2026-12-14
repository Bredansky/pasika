import path from "node:path";
import {
  buildRepositorySources,
  isRepositorySourceDirectory,
  isRepositorySourceFile,
  type RepositorySources,
} from "./repository-sources";
import { buildProjectIndex, isModulePath, type ProjectIndex } from "./index";

const REVALIDATE_AFTER_MS = 2000;

/** Injectable filesystem boundary for testing an entire loader without writing files. */
export interface ProjectFileSystem {
  readDirectoryWithTypes: (directory: string) => { name: string; isDirectory: () => boolean; isFile: () => boolean }[];
  stat: (file: string) => { isDirectory: () => boolean; isFile: () => boolean; mtimeMs: number; size: number };
  readText: (file: string) => string;
}

interface FileMetadata {
  file: string;
  modified: number;
  size: number;
}

interface ProjectIndexCacheEntry {
  index: ProjectIndex;
  checkedAt: number;
  fingerprint: string;
  signatures: ReadonlyMap<string, FileMetadata>;
  complete: boolean;
}

interface RepositorySourceCacheEntry {
  checkedAt: number;
  fingerprint: string;
  snapshot: RepositorySources;
  signatures: ReadonlyMap<string, string>;
  complete: boolean;
}

function listFiles(
  directory: string,
  directories: Set<string>,
  fs: ProjectFileSystem,
  scan: { complete: boolean },
): FileMetadata[] {
  directories.add(directory);
  let entries: ReturnType<ProjectFileSystem["readDirectoryWithTypes"]>;
  try {
    entries = fs.readDirectoryWithTypes(directory);
  } catch {
    scan.complete = false;
    return [];
  }
  return entries.flatMap((entry) => {
    const file = path.join(directory, entry.name);
    try {
      if (entry.isDirectory()) {
        directories.add(file);
        return entry.name.startsWith(".") || entry.name === "node_modules"
          ? []
          : listFiles(file, directories, fs, scan);
      }
      // Real files need metadata for cache fingerprints; unknown entry types may be symlinks.
      const stat = fs.stat(file);
      if (stat.isDirectory()) {
        directories.add(file);
        return entry.name.startsWith(".") || entry.name === "node_modules"
          ? []
          : listFiles(file, directories, fs, scan);
      }
      return stat.isFile() ? [{ file, modified: stat.mtimeMs, size: stat.size }] : [];
    } catch {
      scan.complete = false;
      return [];
    }
  });
}

/** Loaders own their caches and accept a replaceable read boundary and clock. */
export function createProjectSourceLoader(
  fs: ProjectFileSystem,
  clock: () => number = Date.now,
): {
  getProjectIndex: (sourceRoot: string) => ProjectIndex | undefined;
  clearProjectIndex: () => void;
  getRepositorySources: (root: string) => RepositorySources;
} {
  let cache: ProjectIndexCacheEntry | undefined;

  /** Load a source tree once, then let all analyses consume the same captured text. */
  function getProjectIndex(sourceRoot: string): ProjectIndex | undefined {
    const now = clock();
    if (cache?.index.sourceRoot === sourceRoot && now - cache.checkedAt < REVALIDATE_AFTER_MS) {
      return cache.index;
    }

    try {
      if (!fs.stat(sourceRoot).isDirectory()) return undefined;
    } catch {
      return undefined;
    }

    const scan = { complete: true };
    const directories = new Set<string>();
    const files = listFiles(sourceRoot, directories, fs, scan).sort((left, right) =>
      left.file.localeCompare(right.file),
    );
    let packageManifest: string | undefined;
    try {
      packageManifest = fs.readText(path.resolve(sourceRoot, "..", "package.json"));
    } catch {
      // Missing or unreadable manifests do not establish a public package API.
    }
    const fingerprint = JSON.stringify([
      packageManifest,
      [...directories].sort(),
      files.map(({ file, modified, size }) => [file, modified, size]),
    ]);
    const previous = cache?.index.sourceRoot === sourceRoot ? cache : undefined;
    if (previous?.fingerprint === fingerprint && previous.complete && scan.complete) {
      previous.checkedAt = now;
      return previous.index;
    }

    const sources = new Map<string, string>();
    const signatures = new Map<string, FileMetadata>();
    for (const current of files) {
      const { file } = current;
      if (path.basename(file).startsWith(".") || (!isModulePath(file) && path.extname(file) !== ".css")) continue;
      signatures.set(file, current);
      const old = previous?.signatures.get(file);
      const captured = previous?.index.sources.get(file);
      if (old?.modified === current.modified && old.size === current.size && captured !== undefined) {
        sources.set(file, captured);
        continue;
      }
      try {
        sources.set(file, fs.readText(file));
      } catch {
        scan.complete = false;
        // A file that disappears during loading cannot contribute to analysis.
      }
    }

    const index = buildProjectIndex(
      sourceRoot,
      sources,
      new Set(files.map(({ file }) => file)),
      directories,
      packageManifest,
      previous?.index,
    );
    cache = { index, checkedAt: now, fingerprint, signatures, complete: scan.complete };
    return index;
  }

  function clearProjectIndex(): void {
    cache = undefined;
  }

  const repositoryCache = new Map<string, RepositorySourceCacheEntry>();

  /** Capture repository-wide runtime sources without following generated or dependency directories. */
  function getRepositorySources(root: string): RepositorySources {
    const now = clock();
    const cached = repositoryCache.get(root);
    if (cached && now - cached.checkedAt < REVALIDATE_AFTER_MS) return cached.snapshot;
    const files: string[] = [];
    const scan = { complete: true };
    function visit(directory: string): void {
      try {
        for (const entry of fs.readDirectoryWithTypes(directory)) {
          const file = path.join(directory, entry.name);
          if (entry.isDirectory() && isRepositorySourceDirectory(entry.name)) visit(file);
          else if (entry.isFile() && isRepositorySourceFile(root, file)) files.push(file);
        }
      } catch {
        scan.complete = false;
        // An inaccessible directory cannot contribute source text.
      }
    }
    visit(root);
    files.sort((a, b) => a.localeCompare(b));
    const signatures = new Map<string, string>();
    const fingerprint = JSON.stringify(
      files.map((file) => {
        try {
          const stat = fs.stat(file);
          signatures.set(file, JSON.stringify([stat.mtimeMs, stat.size]));
          return [file, stat.mtimeMs, stat.size];
        } catch {
          return [file];
        }
      }),
    );
    let complete = scan.complete && signatures.size === files.length;
    if (cached?.fingerprint === fingerprint && cached.complete && complete) {
      cached.checkedAt = now;
      return cached.snapshot;
    }
    const sources = new Map<string, string>();
    for (const file of files) {
      const signature = signatures.get(file);
      const previous = cached?.snapshot.sources.get(file);
      if (signature !== undefined && signature === cached?.signatures.get(file) && previous !== undefined) {
        sources.set(file, previous);
        continue;
      }
      try {
        sources.set(file, fs.readText(file));
      } catch {
        complete = false;
        // A file that disappears during loading cannot contribute to analysis.
      }
    }
    const snapshot = buildRepositorySources(root, sources);
    repositoryCache.set(root, { checkedAt: now, fingerprint, snapshot, signatures, complete });
    return snapshot;
  }

  return { getProjectIndex, clearProjectIndex, getRepositorySources };
}
