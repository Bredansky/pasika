import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { physicalFixture, type PhysicalFixture } from "../../test-utils/physical-fixture";
import { loadRootConfigFiles, loadVitestConfig, loadWorkflowInputs } from "../rules/package-json/project-config-files";
import { clearProjectIndex, getProjectIndex, resolveFileSpecifier } from "./load-project";

describe("project source and config loaders share one physical filesystem contract", () => {
  let owned: PhysicalFixture | undefined;
  let root: string;

  beforeAll(() => {
    owned = physicalFixture("project-loader-io");
    root = owned.root;
  });

  afterEach(() => {
    clearProjectIndex();
  });

  afterAll(() => {
    owned?.cleanup();
  });

  it("captures source text, stylesheets, non-module files and empty directories", () => {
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

  it("loads CI workflow and Vitest config text, then reports invalid directory boundaries", () => {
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

    // Keep this error case independent of the source tree used by the sibling test.
    const invalidSourceRoot = path.join(root, "src-not-a-directory");
    writeFileSync(invalidSourceRoot, "not a directory");
    expect(getProjectIndex(invalidSourceRoot)).toBeUndefined();
  });
});
