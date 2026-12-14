import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveImportedStylesheets } from "./unknown-utility-sources";

const root = path.resolve("/__pasika_css_package_fixture__");
const entry = path.join(root, "src", "app", "styles", "globals.css");
const packageRoot = (name: string): string => path.join(root, "node_modules", name);

function resolve(importName: string, packages: ReadonlyMap<string, string>): ReadonlyMap<string, string> {
  return resolveImportedStylesheets(new Map([[entry, `@import "${importName}";`]]), (file) => packages.get(file));
}

describe("npm stylesheet imports use an explicit read-only package boundary", () => {
  it("reads each package manifest and stylesheet once per snapshot, including missing paths", () => {
    const secondEntry = path.join(root, "src", "dashboard", "styles.css");
    const installedRoot = packageRoot("fixture-shared");
    const manifest = path.join(installedRoot, "package.json");
    const stylesheet = path.join(installedRoot, "colors.css");
    const files = new Map([
      [manifest, JSON.stringify({ style: "./colors.css" })],
      [stylesheet, "@theme { --color-shared: red; }"],
    ]);
    const sources = new Map([
      [entry, '@import "fixture-shared";\n@import "fixture-shared";\n@import "missing-shared";'],
      [secondEntry, '@import "fixture-shared";\n@import "missing-shared";'],
    ]);
    const reads = new Map<string, number>();
    const resolveSources = (): ReadonlyMap<string, string> =>
      resolveImportedStylesheets(sources, (file) => {
        reads.set(file, (reads.get(file) ?? 0) + 1);
        return files.get(file);
      });

    const first = resolveSources();
    expect(first.get(stylesheet)).toBe("@theme { --color-shared: red; }");
    expect([...first.keys()].sort()).toEqual([entry, secondEntry, stylesheet].sort());
    expect(reads.get(manifest)).toBe(1);
    expect(reads.get(stylesheet)).toBe(1);
    expect([...reads.values()].every((count) => count === 1)).toBe(true);

    files.set(stylesheet, "@theme { --color-shared: blue; }");
    const next = resolveSources();
    expect(next.get(stylesheet)).toBe("@theme { --color-shared: blue; }");
    expect(first.get(stylesheet)).toBe("@theme { --color-shared: red; }");
    expect(reads.get(manifest)).toBe(2);
    expect(reads.get(stylesheet)).toBe(2);
    expect([...reads.values()].every((count) => count === 2)).toBe(true);
  });

  it("ignores absent, malformed, non-CSS and escaping package exports using only virtual manifests", () => {
    const installedCss = path.join(packageRoot("@fixture/css"), "colors.css");
    const ignoredJavaScript = path.join(packageRoot("no-styles"), "index.js");
    const outsideCss = path.join(root, "node_modules", "other.css");
    const packageFiles = new Map([
      [path.join(packageRoot("@fixture/css"), "package.json"), JSON.stringify({ style: "./colors.css" })],
      [installedCss, "@theme { --color-primary-canvas: red; }"],
      [path.join(packageRoot("no-styles"), "package.json"), JSON.stringify({ main: "./index.js" })],
      [ignoredJavaScript, "export const ignored = true;"],
      [path.join(packageRoot("bad-manifest"), "package.json"), "{ invalid JSON"],
      [path.join(packageRoot("missing-style"), "package.json"), JSON.stringify({ style: "./absent.css" })],
      [path.join(packageRoot("unsafe-style"), "package.json"), JSON.stringify({ style: "../other.css" })],
      [outsideCss, "@theme { --color-unsafe: red; }"],
    ]);
    const imports = [
      '@import "@fixture/css";',
      '@import "no-styles";',
      '@import "bad-manifest";',
      '@import "missing-style";',
      '@import "unsafe-style";',
      '@import "missing-package";',
    ].join("\n");
    const sources = resolveImportedStylesheets(new Map([[entry, imports]]), (file) => packageFiles.get(file));
    expect([...sources.keys()].sort()).toEqual([entry, installedCss].sort());
    expect(sources.get(installedCss)).toBe("@theme { --color-primary-canvas: red; }");
    expect(sources.has(ignoredJavaScript)).toBe(false);
    expect(sources.has(outsideCss)).toBe(false);
  });

  it("resolves the selected exports subpath rather than an unrelated root style condition", () => {
    const pkg = packageRoot("@fixture/theme");
    const rootCss = path.join(pkg, "root.css");
    const subpathCss = path.join(pkg, "utilities.css");
    const files = new Map([
      [
        path.join(pkg, "package.json"),
        JSON.stringify({
          exports: {
            ".": { style: "./root.css" },
            "./utilities": { style: "./utilities.css" },
          },
        }),
      ],
      [rootCss, "@utility root-only { color: red; }"],
      [subpathCss, "@utility subpath-only { color: blue; }"],
    ]);

    const result = resolve("@fixture/theme/utilities", files);
    expect(result.get(subpathCss)).toContain("subpath-only");
    expect(result.has(rootCss)).toBe(false);
  });

  it("does not treat an unrelated nested style field as the package root stylesheet", () => {
    const pkg = packageRoot("fixture-unrelated");
    const nestedCss = path.join(pkg, "nested.css");
    const mainCss = path.join(pkg, "main.css");
    const files = new Map([
      [
        path.join(pkg, "package.json"),
        JSON.stringify({ exports: { "./nested": { style: "./nested.css" } }, main: "./main.css" }),
      ],
      [nestedCss, "@utility unrelated { color: red; }"],
      [mainCss, "@utility correct { color: blue; }"],
    ]);

    const result = resolve("fixture-unrelated", files);
    expect(result.get(mainCss)).toContain("correct");
    expect(result.has(nestedCss)).toBe(false);
  });

  it("supports direct CSS subpaths without an exports map and refuses package-root escape", () => {
    const pkg = packageRoot("fixture-direct");
    const css = path.join(pkg, "assets", "styles.css");
    const outside = path.join(root, "node_modules", "other.css");
    const files = new Map([
      [path.join(pkg, "package.json"), JSON.stringify({ style: "../other.css" })],
      [css, "@utility direct-only { color: green; }"],
      [outside, "@utility escaped { color: red; }"],
    ]);
    const direct = resolve("fixture-direct/assets/styles.css", files);
    expect(direct.get(css)).toContain("direct-only");
    expect(direct.has(outside)).toBe(false);

    const rootImport = resolve("fixture-direct", files);
    expect(rootImport.has(outside)).toBe(false);
  });

  it("ignores apparent @import directives inside CSS comments and quoted declaration values", () => {
    const rootCss = path.join(packageRoot("fixture-real"), "real.css");
    const decoyCss = path.join(packageRoot("fixture-decoy"), "decoy.css");
    const sources = new Map([
      [
        entry,
        [
          '@import "fixture-real";',
          '/* @import "fixture-decoy"; */',
          ".example::before { content: '@import \"fixture-decoy\";'; }",
        ].join("\n"),
      ],
    ]);
    const files = new Map([
      [path.join(packageRoot("fixture-real"), "package.json"), JSON.stringify({ style: "./real.css" })],
      [path.join(packageRoot("fixture-decoy"), "package.json"), JSON.stringify({ style: "./decoy.css" })],
      [rootCss, "@utility real-only { color: green; }"],
      [decoyCss, "@utility decoy-only { color: red; }"],
    ]);

    const result = resolveImportedStylesheets(sources, (file) => files.get(file));
    expect(result.has(rootCss)).toBe(true);
    expect(result.has(decoyCss)).toBe(false);
  });
});
