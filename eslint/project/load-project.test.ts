import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { physicalFixture, type PhysicalFixture } from "../../test-utils/physical-fixture";
import { loadRootConfigFiles, loadVitestConfig, loadWorkflowInputs } from "../rules/package-json/project-config-files";
import { loadTailwindDefaults } from "../rules/tailwind/tailwind-defaults";
import { loadUnknownUtilityStyles } from "../rules/unknown-utility-sources";
import { clearProjectIndex, getProjectIndex, resolveFileSpecifier } from "./load-project";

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

  it("loads CI workflow and Vitest config text, then reports invalid directory boundaries", () => {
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
    rmSync(workflows, { recursive: true, force: true });
    writeFileSync(workflows, "not a directory");
    const inputs = loadWorkflowInputs(root);
    expect(inputs?.files.size).toBe(0);
    expect(inputs?.errors).toEqual([expect.stringContaining("workflows")]);

    const sourceRoot = path.join(root, "src");
    writeFileSync(sourceRoot, "not a directory");
    expect(getProjectIndex(sourceRoot)).toBeUndefined();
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
});
