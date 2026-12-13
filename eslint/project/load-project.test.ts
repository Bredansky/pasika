import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { physicalFixture, type PhysicalFixture } from "../../test-utils/physical-fixture";
import { loadRootConfigFiles, loadVitestConfig, loadWorkflowInputs } from "../rules/package-json/project-config-files";
import { loadTailwindDefaults } from "../rules/tailwind/tailwind-defaults";
import { loadUnknownUtilityStyles } from "../rules/unknown-utility-sources";
import { clearProjectIndex, getProjectIndex, getRepositorySources, resolveFileSpecifier } from "./load-project";

const fixtures: PhysicalFixture[] = [];

afterEach(() => {
  vi.useRealTimers();
  clearProjectIndex();
  for (const created of fixtures.splice(0)) created.cleanup();
});

function fixture(): string {
  const created = physicalFixture("project-loader");
  fixtures.push(created);
  return created.root;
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

  it("loads imported npm CSS from package manifests without adding unrelated dependency sources", () => {
    const root = fixture();
    const sourceRoot = path.join(root, "src");
    const styles = path.join(sourceRoot, "app", "styles");
    const packageRoot = path.join(root, "node_modules", "@fixture", "css");
    const plainRoot = path.join(root, "node_modules", "no-styles");
    mkdirSync(styles, { recursive: true });
    mkdirSync(packageRoot, { recursive: true });
    mkdirSync(plainRoot, { recursive: true });
    const mainFile = path.join(styles, "globals.css");
    const importedFile = path.join(packageRoot, "colors.css");
    writeFileSync(
      mainFile,
      '@import "tailwindcss";\n@import "@fixture/css";\n@import "no-styles";\n@import "missing-package";',
    );
    writeFileSync(
      path.join(packageRoot, "package.json"),
      JSON.stringify({ exports: { ".": { style: "./colors.css" } } }),
    );
    writeFileSync(importedFile, "@theme { --color-primary-canvas: red; }");
    writeFileSync(path.join(packageRoot, "index.js"), "export const ignored = true;");
    writeFileSync(path.join(plainRoot, "package.json"), JSON.stringify({ main: "./index.js" }));
    const captured = loadUnknownUtilityStyles(sourceRoot);
    expect(captured?.get(mainFile)).toContain('@import "@fixture/css"');
    expect(captured?.get(importedFile)).toBe("@theme { --color-primary-canvas: red; }");
    expect([...(captured?.keys() ?? [])].sort()).toEqual([mainFile, importedFile].sort());
    expect(loadUnknownUtilityStyles(path.join(root, "missing"))).toBeUndefined();
  });

  it("loads CI workflow and Vitest config text at the filesystem boundary", () => {
    const root = fixture();
    expect(loadWorkflowInputs(root)).toBeUndefined();
    expect(loadVitestConfig(root)).toBeUndefined();
    const workflows = path.join(root, ".github", "workflows");
    mkdirSync(workflows, { recursive: true });
    writeFileSync(path.join(workflows, "quality.yaml"), "on: [push, pull_request]");
    writeFileSync(path.join(workflows, "notes.txt"), "not YAML");
    expect(loadWorkflowInputs(root)).toEqual({
      files: new Map([["quality.yaml", "on: [push, pull_request]"]]),
      errors: [],
    });
    writeFileSync(path.join(root, "vitest.config.mjs"), "export default { test: {} };");
    expect(loadVitestConfig(root)).toEqual({ name: "vitest.config.mjs", content: "export default { test: {} };" });
    writeFileSync(path.join(root, "vitest.config.ts"), "export default { test: { coverage: {} } };");
    expect(loadVitestConfig(root)).toEqual({
      name: "vitest.config.ts",
      content: "export default { test: { coverage: {} } };",
    });
    expect(loadRootConfigFiles(root, ["vitest.config.ts", "vitest.config.mjs", "missing.config.ts"])).toEqual(
      new Map([
        [path.join(root, "vitest.config.ts"), "export default { test: { coverage: {} } };"],
        [path.join(root, "vitest.config.mjs"), "export default { test: {} };"],
      ]),
    );
  });

  it("reloads installed Tailwind theme tokens when the external package changes", () => {
    const root = fixture();
    const themeRoot = path.join(root, "node_modules", "tailwindcss");
    const theme = path.join(themeRoot, "theme.css");
    const consumer = path.join(root, "src", "app", "styles", "globals.css");
    mkdirSync(themeRoot, { recursive: true });
    mkdirSync(path.dirname(consumer), { recursive: true });
    writeFileSync(path.join(themeRoot, "package.json"), JSON.stringify({ exports: { "./theme.css": "./theme.css" } }));
    writeFileSync(consumer, "@import 'tailwindcss';");
    writeFileSync(theme, "@theme {\n  --text-sm: 1rem;\n}");
    expect(loadTailwindDefaults(consumer).get("--text-sm")).toBe("1rem");
    writeFileSync(theme, "@theme {\n  --text-sm: 1.25rem;\n}");
    expect(loadTailwindDefaults(consumer).get("--text-sm")).toBe("1.25rem");
  });

  it("reports a non-directory workflow path as configuration failure instead of crashing lint", () => {
    const root = fixture();
    mkdirSync(path.join(root, ".github"));
    writeFileSync(path.join(root, ".github", "workflows"), "not a directory");
    const inputs = loadWorkflowInputs(root);
    expect(inputs?.files.size).toBe(0);
    expect(inputs?.errors).toEqual([expect.stringContaining("workflows")]);
    // The physical source-root boundary still refuses a file masquerading as a directory.
    const sourceRoot = path.join(root, "src");
    writeFileSync(sourceRoot, "not a directory");
    expect(getProjectIndex(sourceRoot)).toBeUndefined();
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
