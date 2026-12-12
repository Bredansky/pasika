import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearProjectIndex, getProjectIndex, getRepositorySources, resolveFileSpecifier } from "./load-project";

const tempDirs: string[] = [];

afterEach(() => {
  vi.useRealTimers();
  clearProjectIndex();
  for (const dir of tempDirs.splice(0)) rmSync(dir, { force: true, recursive: true });
});

function fixture(): string {
  const root = mkdtempSync(path.join(tmpdir(), "pasika-project-loader-"));
  tempDirs.push(root);
  return root;
}

describe("project loader integration", () => {
  it("captures source text, stylesheets, non-module files and empty directories", () => {
    const root = fixture();
    const sourceRoot = path.join(root, "src");
    mkdirSync(path.join(sourceRoot, "empty"), { recursive: true });
    mkdirSync(path.join(sourceRoot, "node_modules"));
    writeFileSync(path.join(sourceRoot, "value.ts"), "export const value = 1;");
    writeFileSync(path.join(sourceRoot, "theme.css"), ":root {}");
    writeFileSync(path.join(sourceRoot, "metadata.json"), "{}");
    writeFileSync(path.join(sourceRoot, "node_modules", "dependency.ts"), "export const dependency = 1;");
    const index = getProjectIndex(sourceRoot);
    expect(index?.sources.get(path.join(sourceRoot, "theme.css"))).toBe(":root {}");
    expect(index?.modules.has(path.join(sourceRoot, "value.ts"))).toBe(true);
    expect(index?.files.has(path.join(sourceRoot, "metadata.json"))).toBe(true);
    expect(index?.directories.has(path.join(sourceRoot, "empty"))).toBe(true);
    expect(index?.modules.has(path.join(sourceRoot, "node_modules", "dependency.ts"))).toBe(false);
    expect(getProjectIndex(path.join(root, "missing"))).toBeUndefined();
    expect(resolveFileSpecifier(path.join(sourceRoot, "value.ts"), "./theme.css", sourceRoot)).toBe(
      path.join(sourceRoot, "theme.css"),
    );
    expect(resolveFileSpecifier(path.join(sourceRoot, "value.ts"), "./missing", sourceRoot)).toBeUndefined();
  });

  it("captures repository-wide runtime sources and refreshes the snapshot without admitting dependencies or build output", () => {
    const root = fixture();
    const src = path.join(root, "src");
    const entry = path.join(root, "settings.ts");
    mkdirSync(src);
    mkdirSync(path.join(root, "node_modules"));
    mkdirSync(path.join(root, "dist"));
    writeFileSync(entry, "export const settings = 1;");
    writeFileSync(path.join(src, "index.ts"), "export const app = 1;");
    writeFileSync(path.join(src, "types.d.ts"), "declare const ignored: string;");
    writeFileSync(path.join(root, "node_modules", "vendor.ts"), "export const ignored = 1;");
    writeFileSync(path.join(root, "dist", "build.js"), "export const ignored = 2;");
    vi.useFakeTimers();
    const first = getRepositorySources(root);
    expect([...first.sources.keys()].sort()).toEqual([entry, path.join(src, "index.ts")].sort());
    expect(getRepositorySources(root)).toBe(first);
    vi.advanceTimersByTime(2001);
    expect(getRepositorySources(root)).toBe(first);
    writeFileSync(entry, "export const settings = 123;");
    vi.advanceTimersByTime(2001);
    const updated = getRepositorySources(root);
    expect(updated).not.toBe(first);
    expect(updated.sources.get(entry)).toBe("export const settings = 123;");
    expect(first.sources.get(entry)).toBe("export const settings = 1;");
  });

  it("refreshes package API metadata independently of changes in the source tree", () => {
    const root = fixture();
    const sourceRoot = path.join(root, "src");
    const manifest = path.join(root, "package.json");
    mkdirSync(sourceRoot);
    writeFileSync(path.join(sourceRoot, "index.ts"), "export const value = 1;");
    vi.useFakeTimers();
    const first = getProjectIndex(sourceRoot);
    expect(first?.hasPackageExports).toBe(false);
    writeFileSync(manifest, JSON.stringify({ exports: { ".": "./dist/index.js" } }));
    vi.advanceTimersByTime(2001);
    const published = getProjectIndex(sourceRoot);
    expect(published).not.toBe(first);
    expect(published?.hasPackageExports).toBe(true);
    expect(first?.hasPackageExports).toBe(false);
    writeFileSync(manifest, "{ invalid JSON");
    vi.advanceTimersByTime(2001);
    expect(getProjectIndex(sourceRoot)?.hasPackageExports).toBe(false);
  });

  it("reuses unchanged snapshots and refreshes the captured text when the tree changes", () => {
    const sourceRoot = fixture();
    const file = path.join(sourceRoot, "value.ts");
    writeFileSync(file, "export const value = 1;");
    vi.useFakeTimers();
    const first = getProjectIndex(sourceRoot);
    expect(first).toBeDefined();
    expect(getProjectIndex(sourceRoot)).toBe(first);
    vi.advanceTimersByTime(2001);
    expect(getProjectIndex(sourceRoot)).toBe(first);
    writeFileSync(file, "export const updated = 123;");
    vi.advanceTimersByTime(2001);
    const rebuilt = getProjectIndex(sourceRoot);
    expect(rebuilt).not.toBe(first);
    expect(rebuilt?.sources.get(file)).toBe("export const updated = 123;");
    expect(first?.sources.get(file)).toBe("export const value = 1;");
    clearProjectIndex();
    expect(getProjectIndex(sourceRoot)).not.toBe(rebuilt);
  });
});
