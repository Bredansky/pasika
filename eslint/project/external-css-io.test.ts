import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { physicalFixture, type PhysicalFixture } from "../../test-utils/physical-fixture";
import { loadTailwindDefaults } from "../rules/tailwind/tailwind-defaults";
import { loadUnknownUtilityStyles } from "../rules/unknown-utility-sources";
import { clearProjectIndex } from "./load-project";

/** One installed-dependencies tree; each loader is exercised independently. */
describe("external CSS dependencies use a physical read-only I/O contract", () => {
  let owned: PhysicalFixture | undefined;
  let sourceRoot: string;
  let consumer: string;
  let importedCss: string;
  let theme: string;
  let absentConsumer: string;
  let brokenConsumer: string;

  beforeAll(() => {
    owned = physicalFixture("external-css-contract");
    const installedRoot = path.join(owned.root, "installed");
    sourceRoot = path.join(installedRoot, "src");
    consumer = path.join(sourceRoot, "app", "styles", "globals.css");
    const dependencies = path.join(installedRoot, "node_modules");
    const packageRoot = path.join(dependencies, "@fixture", "css");
    const themeRoot = path.join(dependencies, "tailwindcss");
    importedCss = path.join(packageRoot, "colors.css");
    theme = path.join(themeRoot, "theme.css");

    mkdirSync(path.dirname(consumer), { recursive: true });
    mkdirSync(packageRoot, { recursive: true });
    mkdirSync(themeRoot, { recursive: true });
    writeFileSync(
      consumer,
      ['@import "tailwindcss";', '@import "@fixture/css";', '@import "missing-package";'].join("\n"),
    );
    writeFileSync(
      path.join(packageRoot, "package.json"),
      JSON.stringify({ exports: { ".": { style: "./colors.css" } } }),
    );
    writeFileSync(importedCss, "@theme { --color-primary-canvas: red; }");
    writeFileSync(path.join(packageRoot, "index.js"), "export const ignored = true;");
    writeFileSync(path.join(themeRoot, "package.json"), JSON.stringify({ exports: { "./theme.css": "./theme.css" } }));
    writeFileSync(theme, "@theme {\n  --text-sm: 1rem;\n}");

    // createRequire() resolves from a filename; that consumer need not exist.
    const absentRoot = path.join(owned.root, "absent-tailwind");
    absentConsumer = path.join(absentRoot, "src", "globals.css");
    const brokenRoot = path.join(owned.root, "broken-tailwind");
    brokenConsumer = path.join(brokenRoot, "src", "globals.css");
    const brokenPackage = path.join(brokenRoot, "node_modules", "tailwindcss");
    mkdirSync(brokenPackage, { recursive: true });
    writeFileSync(
      path.join(brokenPackage, "package.json"),
      JSON.stringify({ exports: { "./theme.css": "./missing.css" } }),
    );
  });

  afterEach(() => {
    clearProjectIndex();
  });

  afterAll(() => {
    owned?.cleanup();
  });

  it("reads only installed npm CSS exports, not JavaScript or missing packages", () => {
    const captured = loadUnknownUtilityStyles(sourceRoot);
    expect(captured?.get(consumer)).toContain('@import "@fixture/css"');
    expect(captured?.get(importedCss)).toBe("@theme { --color-primary-canvas: red; }");
    expect([...(captured?.keys() ?? [])].sort()).toEqual([consumer, importedCss].sort());
    expect(loadUnknownUtilityStyles(path.join(sourceRoot, "missing"))).toBeUndefined();
  });

  it("reloads changed installed Tailwind tokens without changing npm CSS imports", () => {
    // The shared fixture is initialized exactly once; only this test changes the theme.
    expect(loadTailwindDefaults(consumer).get("--text-sm")).toBe("1rem");
    writeFileSync(theme, "@theme {\n  --text-sm: 1.25rem;\n}");
    expect(loadTailwindDefaults(consumer).get("--text-sm")).toBe("1.25rem");
  });

  it("treats a missing Tailwind package or missing exported theme as optional", () => {
    expect(loadTailwindDefaults(absentConsumer).size).toBe(0);
    expect(loadTailwindDefaults(brokenConsumer).size).toBe(0);
  });
});
