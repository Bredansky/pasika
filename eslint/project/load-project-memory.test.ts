import path from "node:path";
import { describe, expect, it } from "vitest";
import { createProjectSourceLoader, type ProjectFileSystem } from "./project-source-loader";

/** A deterministic filesystem with mutable file metadata and no physical files. */
function virtualFileSystem(): {
  fs: ProjectFileSystem;
  directory: (file: string) => void;
  write: (file: string, text: string) => void;
  remove: (file: string) => void;
  removeDirectory: (directory: string) => void;
} {
  const directories = new Set<string>();
  const files = new Map<string, { text: string; modified: number; size: number }>();
  let version = 0;

  function directory(file: string): void {
    let current = path.resolve(file);
    for (;;) {
      directories.add(current);
      const parent = path.dirname(current);
      if (parent === current) return;
      current = parent;
    }
  }

  function write(file: string, text: string): void {
    directory(path.dirname(file));
    files.set(path.resolve(file), { text, modified: ++version, size: Buffer.byteLength(text) });
  }

  function entries(parent: string): { name: string; isDirectory: () => boolean; isFile: () => boolean }[] {
    if (!directories.has(parent)) throw new Error(`Not a directory: ${parent}`);
    const children = new Set(
      [...directories, ...files.keys()].filter((file) => file !== parent && path.dirname(file) === parent),
    );
    return [...children].sort().map((file) => ({
      name: path.basename(file),
      isDirectory: () => directories.has(file),
      isFile: () => files.has(file),
    }));
  }

  const fs: ProjectFileSystem = {
    readDirectoryWithTypes: entries,
    stat: (file) => {
      const content = files.get(file);
      if (!content && !directories.has(file)) throw new Error(`Missing file: ${file}`);
      return {
        isDirectory: () => directories.has(file),
        isFile: () => content !== undefined,
        mtimeMs: content?.modified ?? 0,
        size: content?.size ?? 0,
      };
    },
    readText: (file) => {
      const content = files.get(file);
      if (!content) throw new Error(`Missing file: ${file}`);
      return content.text;
    },
  };

  return {
    fs,
    directory,
    write,
    remove: (file) => {
      files.delete(path.resolve(file));
    },
    removeDirectory: (directoryPath) => {
      directories.delete(path.resolve(directoryPath));
    },
  };
}

const root = path.resolve("/__pasika_virtual_project_loader__");

describe("project source loader with an in-memory filesystem and clock", () => {
  it("revalidates source metadata but rereads only changed and new source text", () => {
    const tree = virtualFileSystem();
    const sourceRoot = path.join(root, "incremental-project", "src");
    const one = path.join(sourceRoot, "one.ts");
    const two = path.join(sourceRoot, "two.ts");
    const three = path.join(sourceRoot, "three.ts");
    const manifest = path.join(root, "incremental-project", "package.json");
    tree.write(one, "export const one = 1;");
    tree.write(two, "export const two = 2;");
    const statCalls = new Map<string, number>();
    const readCalls = new Map<string, number>();
    const fs: ProjectFileSystem = {
      ...tree.fs,
      stat: (file) => {
        statCalls.set(file, (statCalls.get(file) ?? 0) + 1);
        return tree.fs.stat(file);
      },
      readText: (file) => {
        readCalls.set(file, (readCalls.get(file) ?? 0) + 1);
        return tree.fs.readText(file);
      },
    };
    let now = 0;
    const loader = createProjectSourceLoader(fs, () => now);
    const first = loader.getProjectIndex(sourceRoot);
    expect(first?.sources.get(one)).toBe("export const one = 1;");
    expect(first?.sources.get(two)).toBe("export const two = 2;");
    expect(readCalls.get(one)).toBe(1);
    expect(readCalls.get(two)).toBe(1);

    now += 2001;
    expect(loader.getProjectIndex(sourceRoot)).toBe(first);
    expect(readCalls.get(one)).toBe(1);
    expect(readCalls.get(two)).toBe(1);
    expect(statCalls.get(one)).toBe(2);
    expect(statCalls.get(two)).toBe(2);

    tree.write(one, "export const one = 10;");
    now += 2001;
    const changed = loader.getProjectIndex(sourceRoot);
    expect(changed).not.toBe(first);
    expect(changed?.sources.get(one)).toBe("export const one = 10;");
    expect(changed?.sources.get(two)).toBe("export const two = 2;");
    expect(changed?.modules.get(one)).toBeDefined();
    expect(changed?.modules.get(two)).toBe(first?.modules.get(two));
    expect(changed?.modules.get(one)).not.toBe(first?.modules.get(one));
    expect(readCalls.get(one)).toBe(2);
    expect(readCalls.get(two)).toBe(1);

    tree.write(one, "export const one = 10;");
    now += 2001;
    const touched = loader.getProjectIndex(sourceRoot);
    expect(touched).not.toBe(changed);
    expect(touched?.modules.get(one)).toBe(changed?.modules.get(one));
    expect(touched?.modules.get(two)).toBe(changed?.modules.get(two));
    expect(readCalls.get(one)).toBe(3);
    expect(readCalls.get(two)).toBe(1);

    tree.write(three, "export const three = 3;");
    now += 2001;
    const added = loader.getProjectIndex(sourceRoot);
    expect(added?.files.has(three)).toBe(true);
    expect(added?.modules.has(three)).toBe(true);
    expect(added?.modules.get(two)).toBe(touched?.modules.get(two));
    expect(added?.modules.get(one)).toBe(touched?.modules.get(one));
    expect(readCalls.get(one)).toBe(3);
    expect(readCalls.get(two)).toBe(1);
    expect(readCalls.get(three)).toBe(1);

    tree.remove(one);
    now += 2001;
    const removed = loader.getProjectIndex(sourceRoot);
    expect(removed?.files.has(one)).toBe(false);
    expect(removed?.modules.has(one)).toBe(false);
    expect(removed?.modules.get(two)).toBe(added?.modules.get(two));
    expect(readCalls.get(two)).toBe(1);
    expect(readCalls.get(three)).toBe(1);

    tree.write(manifest, JSON.stringify({ exports: { ".": "./dist/index.js" } }));
    now += 2001;
    const published = loader.getProjectIndex(sourceRoot);
    expect(published?.hasPackageExports).toBe(true);
    expect(published?.modules.get(two)).toBe(removed?.modules.get(two));
    expect(readCalls.get(two)).toBe(1);
    expect(readCalls.get(three)).toBe(1);
    expect(readCalls.get(manifest)).toBeGreaterThan(0);
  });

  it("invalidates an index for changes in empty directories without rereading unchanged files", () => {
    const tree = virtualFileSystem();
    const sourceRoot = path.join(root, "directory-project", "src");
    const source = path.join(sourceRoot, "entry.ts");
    const empty = path.join(sourceRoot, "added-empty");
    tree.write(source, "export const value = 1;");
    let reads = 0;
    let now = 0;
    const loader = createProjectSourceLoader(
      {
        ...tree.fs,
        readText: (file) => {
          if (file === source) reads += 1;
          return tree.fs.readText(file);
        },
      },
      () => now,
    );
    const initial = loader.getProjectIndex(sourceRoot);
    tree.directory(empty);
    now += 2001;
    const added = loader.getProjectIndex(sourceRoot);
    expect(added).not.toBe(initial);
    expect(added?.directories.has(empty)).toBe(true);
    expect(reads).toBe(1);
    tree.removeDirectory(empty);
    now += 2001;
    const removed = loader.getProjectIndex(sourceRoot);
    expect(removed).not.toBe(added);
    expect(removed?.directories.has(empty)).toBe(false);
    expect(reads).toBe(1);
  });

  it("retries partially read source snapshots after unchanged metadata is revalidated", () => {
    const tree = virtualFileSystem();
    const sourceRoot = path.join(root, "unreadable-project", "src");
    const source = path.join(sourceRoot, "entry.ts");
    tree.write(source, "export const recovered = true;");
    let available = false;
    let now = 0;
    const loader = createProjectSourceLoader(
      {
        ...tree.fs,
        readText: (file) => {
          if (file === source && !available) throw new Error("Temporary read failure");
          return tree.fs.readText(file);
        },
      },
      () => now,
    );
    const partial = loader.getProjectIndex(sourceRoot);
    expect(partial?.sources.has(source)).toBe(false);
    available = true;
    now += 2001;
    const complete = loader.getProjectIndex(sourceRoot);
    expect(complete).not.toBe(partial);
    expect(complete?.sources.get(source)).toBe("export const recovered = true;");
    now += 2001;
    expect(loader.getProjectIndex(sourceRoot)).toBe(complete);
  });

  it("revalidates every source metadata once while rereading only new and modified text", () => {
    const tree = virtualFileSystem();
    const one = path.join(root, "incremental", "src", "one.ts");
    const two = path.join(root, "incremental", "src", "two.ts");
    const three = path.join(root, "incremental", "src", "three.ts");
    const projectRoot = path.join(root, "incremental");
    tree.write(one, "export const one = 1;");
    tree.write(two, "export const two = 2;");
    const stats = new Map<string, number>();
    const reads = new Map<string, number>();
    const fs: ProjectFileSystem = {
      ...tree.fs,
      stat: (file) => {
        stats.set(file, (stats.get(file) ?? 0) + 1);
        return tree.fs.stat(file);
      },
      readText: (file) => {
        reads.set(file, (reads.get(file) ?? 0) + 1);
        return tree.fs.readText(file);
      },
    };
    let now = 0;
    const loader = createProjectSourceLoader(fs, () => now);
    const first = loader.getRepositorySources(projectRoot);
    expect([...first.sources.keys()].sort()).toEqual([one, two].sort());
    expect([...stats.values()]).toEqual([1, 1]);
    expect([...reads.values()]).toEqual([1, 1]);

    now += 2001;
    expect(loader.getRepositorySources(projectRoot)).toBe(first);
    expect([...stats.values()]).toEqual([2, 2]);
    expect([...reads.values()]).toEqual([1, 1]);

    tree.write(one, "export const one = 10;");
    now += 2001;
    const changed = loader.getRepositorySources(projectRoot);
    expect(changed).not.toBe(first);
    expect(changed.sources.get(one)).toBe("export const one = 10;");
    expect(changed.sources.get(two)).toBe(first.sources.get(two));
    expect(reads.get(one)).toBe(2);
    expect(reads.get(two)).toBe(1);
    expect([...stats.values()]).toEqual([3, 3]);

    tree.write(three, "export const three = 3;");
    now += 2001;
    const added = loader.getRepositorySources(projectRoot);
    expect([...added.sources.keys()].sort()).toEqual([one, three, two].sort());
    expect(reads.get(one)).toBe(2);
    expect(reads.get(two)).toBe(1);
    expect(reads.get(three)).toBe(1);

    tree.remove(one);
    now += 2001;
    const removed = loader.getRepositorySources(projectRoot);
    expect([...removed.sources.keys()].sort()).toEqual([three, two].sort());
    expect(reads.get(one)).toBe(2);
    expect(reads.get(two)).toBe(1);
    expect(reads.get(three)).toBe(1);
  });

  it("retries files that disappear between metadata checking and reading", () => {
    const tree = virtualFileSystem();
    const projectRoot = path.join(root, "unreliable");
    const file = path.join(projectRoot, "entry.ts");
    tree.write(file, "export const ready = true;");
    let canRead = false;
    const fs: ProjectFileSystem = {
      ...tree.fs,
      readText: (source) => {
        if (!canRead) throw new Error("Temporarily unreadable");
        return tree.fs.readText(source);
      },
    };
    let now = 0;
    const loader = createProjectSourceLoader(fs, () => now);
    expect(loader.getRepositorySources(projectRoot).sources.has(file)).toBe(false);
    canRead = true;
    now += 2001;
    expect(loader.getRepositorySources(projectRoot).sources.get(file)).toBe("export const ready = true;");
  });

  it("does not trust an unchanged fingerprint while source metadata is unavailable", () => {
    const tree = virtualFileSystem();
    const projectRoot = path.join(root, "unverified");
    const file = path.join(projectRoot, "source.ts");
    tree.write(file, "export const value = 1;");
    let canStat = false;
    let reads = 0;
    const fs: ProjectFileSystem = {
      ...tree.fs,
      stat: (source) => {
        if (!canStat) throw new Error("Temporary stat failure");
        return tree.fs.stat(source);
      },
      readText: (source) => {
        reads += 1;
        return tree.fs.readText(source);
      },
    };
    let now = 0;
    const loader = createProjectSourceLoader(fs, () => now);
    const first = loader.getRepositorySources(projectRoot);
    expect(first.sources.get(file)).toBe("export const value = 1;");
    expect(reads).toBe(1);

    tree.write(file, "export const value = 2;");
    now += 2001;
    const updated = loader.getRepositorySources(projectRoot);
    expect(updated.sources.get(file)).toBe("export const value = 2;");
    expect(updated).not.toBe(first);
    expect(reads).toBe(2);

    canStat = true;
    now += 2001;
    expect(loader.getRepositorySources(projectRoot).sources.get(file)).toBe("export const value = 2;");
    now += 2001;
    expect(loader.getRepositorySources(projectRoot).sources.get(file)).toBe("export const value = 2;");
    expect(reads).toBe(3);
  });

  it("retries incomplete repository directory scans even when discovered metadata stays unchanged", () => {
    const tree = virtualFileSystem();
    const projectRoot = path.join(root, "flaky-repository-directory");
    const visible = path.join(projectRoot, "visible.ts");
    const nested = path.join(projectRoot, "src");
    const hidden = path.join(nested, "hidden.ts");
    tree.write(visible, "export const visible = true;");
    tree.write(hidden, "export const hidden = true;");

    let accessible = true;
    let nestedReads = 0;
    const fs: ProjectFileSystem = {
      ...tree.fs,
      readDirectoryWithTypes: (directory) => {
        if (directory === nested) {
          nestedReads += 1;
          if (!accessible) throw new Error("Temporary directory failure");
        }
        return tree.fs.readDirectoryWithTypes(directory);
      },
    };
    let now = 0;
    const loader = createProjectSourceLoader(fs, () => now);
    const complete = loader.getRepositorySources(projectRoot);
    expect(complete.sources.get(hidden)).toBe("export const hidden = true;");

    accessible = false;
    now += 2001;
    const partial = loader.getRepositorySources(projectRoot);
    expect([...partial.sources.keys()]).toEqual([visible]);
    expect(nestedReads).toBe(2);

    now += 2001;
    const retry = loader.getRepositorySources(projectRoot);
    expect(retry).not.toBe(partial);
    expect(nestedReads).toBe(3);

    accessible = true;
    now += 2001;
    const recovered = loader.getRepositorySources(projectRoot);
    expect(recovered.sources.get(hidden)).toBe("export const hidden = true;");
    expect(nestedReads).toBe(4);
  });

  it("uses typed directory entries without redundant stat calls for known directories", () => {
    const tree = virtualFileSystem();
    const sourceRoot = path.join(root, "typed-src");
    const source = path.join(sourceRoot, "nested", "value.ts");
    const dependency = path.join(sourceRoot, "node_modules", "ignored.ts");
    const hidden = path.join(sourceRoot, ".hidden", "ignored.ts");
    const empty = path.join(sourceRoot, "empty");
    tree.write(source, "export const value = 1;");
    tree.write(dependency, "export const ignored = 1;");
    tree.write(hidden, "export const hidden = 1;");
    tree.directory(empty);

    const stats: string[] = [];
    const typedReads: string[] = [];
    const fs: ProjectFileSystem = {
      ...tree.fs,
      readDirectoryWithTypes: (directory) => {
        typedReads.push(directory);
        return tree.fs.readDirectoryWithTypes(directory);
      },
      stat: (file) => {
        stats.push(file);
        return tree.fs.stat(file);
      },
    };
    const index = createProjectSourceLoader(fs).getProjectIndex(sourceRoot);
    expect(index?.sources.get(source)).toBe("export const value = 1;");
    expect(index?.sources.has(dependency)).toBe(false);
    expect(index?.sources.has(hidden)).toBe(false);
    expect(index?.directories.has(empty)).toBe(true);
    expect(index?.directories.has(path.join(sourceRoot, "node_modules"))).toBe(true);
    expect(index?.directories.has(path.join(sourceRoot, ".hidden"))).toBe(true);
    expect(typedReads).toEqual([sourceRoot, empty, path.join(sourceRoot, "nested")]);
    expect(stats).toEqual([sourceRoot, source]);
  });

  it("falls back to stat for symlink-like entries with unknown directory types", () => {
    const tree = virtualFileSystem();
    const sourceRoot = path.join(root, "symlink-src");
    const linkedDirectory = path.join(sourceRoot, "linked");
    const linkedSource = path.join(linkedDirectory, "value.ts");
    tree.write(linkedSource, "export const value = 2;");
    const statPaths: string[] = [];
    const fs: ProjectFileSystem = {
      ...tree.fs,
      readDirectoryWithTypes: (directory) =>
        tree.fs
          .readDirectoryWithTypes(directory)
          .map((entry) =>
            directory === sourceRoot && entry.name === "linked"
              ? { name: entry.name, isDirectory: () => false, isFile: () => false }
              : entry,
          ),
      stat: (file) => {
        statPaths.push(file);
        return tree.fs.stat(file);
      },
    };
    const index = createProjectSourceLoader(fs).getProjectIndex(sourceRoot);
    expect(index?.sources.get(linkedSource)).toBe("export const value = 2;");
    expect(index?.directories.has(linkedDirectory)).toBe(true);
    expect(statPaths).toEqual([sourceRoot, linkedDirectory, linkedSource]);
  });

  it("captures repository sources and invalidates only after a changed fingerprint", () => {
    const tree = virtualFileSystem();
    const entry = path.join(root, "settings.ts");
    const inside = path.join(root, "src", "index.ts");
    tree.write(entry, "export const settings = 1;");
    tree.write(inside, "export const app = 1;");
    tree.write(path.join(root, "src", "types.d.ts"), "declare const ignored: string;");
    tree.write(path.join(root, "node_modules", "vendor.ts"), "export const ignored = 1;");
    tree.write(path.join(root, "dist", "build.js"), "export const ignored = 2;");

    let now = 0;
    const loader = createProjectSourceLoader(tree.fs, () => now);
    const first = loader.getRepositorySources(root);
    expect([...first.sources.keys()].sort()).toEqual([entry, inside].sort());
    expect(loader.getRepositorySources(root)).toBe(first);
    now += 2001;
    expect(loader.getRepositorySources(root)).toBe(first);

    tree.write(entry, "export const settings = 123;");
    expect(loader.getRepositorySources(root)).toBe(first);
    now += 2001;
    const updated = loader.getRepositorySources(root);
    expect(updated).not.toBe(first);
    expect(updated.sources.get(entry)).toBe("export const settings = 123;");
    expect(first.sources.get(entry)).toBe("export const settings = 1;");
  });

  it("updates exported-package metadata independently of the source tree", () => {
    const tree = virtualFileSystem();
    const sourceRoot = path.join(root, "src");
    const manifest = path.join(root, "package.json");
    tree.write(path.join(sourceRoot, "index.ts"), "export const value = 1;");
    let now = 0;
    const loader = createProjectSourceLoader(tree.fs, () => now);
    const first = loader.getProjectIndex(sourceRoot);
    expect(first?.hasPackageExports).toBe(false);

    tree.write(manifest, JSON.stringify({ exports: { ".": "./dist/index.js" } }));
    now += 2001;
    const published = loader.getProjectIndex(sourceRoot);
    expect(published).not.toBe(first);
    expect(published?.hasPackageExports).toBe(true);
    expect(first?.hasPackageExports).toBe(false);

    tree.write(manifest, "{ invalid JSON");
    now += 2001;
    expect(loader.getProjectIndex(sourceRoot)?.hasPackageExports).toBe(false);
  });

  it("reuses unchanged source snapshots and refreshes text after revalidation or clearing the cache", () => {
    const tree = virtualFileSystem();
    const sourceRoot = path.join(root, "src");
    const file = path.join(sourceRoot, "value.ts");
    tree.write(file, "export const value = 1;");
    let now = 0;
    const loader = createProjectSourceLoader(tree.fs, () => now);
    const first = loader.getProjectIndex(sourceRoot);
    expect(first).toBeDefined();
    expect(loader.getProjectIndex(sourceRoot)).toBe(first);
    now += 2001;
    expect(loader.getProjectIndex(sourceRoot)).toBe(first);

    tree.write(file, "export const updated = 123;");
    expect(loader.getProjectIndex(sourceRoot)).toBe(first);
    now += 2001;
    const updated = loader.getProjectIndex(sourceRoot);
    expect(updated).not.toBe(first);
    expect(updated?.sources.get(file)).toBe("export const updated = 123;");
    expect(first?.sources.get(file)).toBe("export const value = 1;");
    loader.clearProjectIndex();
    expect(loader.getProjectIndex(sourceRoot)).not.toBe(updated);
    expect(loader.getProjectIndex(path.join(root, "missing"))).toBeUndefined();
  });
});
