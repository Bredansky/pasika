import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  loadRootConfigFiles,
  loadVitestConfig,
  loadWorkflowInputs,
  type ProjectConfigFileSystem,
} from "./project-config-files";

const root = path.resolve("/__pasika_virtual_project_config__");

/** Mutable project configuration inventory with no temporary directories. */
function virtualProjectConfig(): {
  fs: ProjectConfigFileSystem;
  files: Map<string, string>;
  directories: Set<string>;
  unreadable: Set<string>;
} {
  const files = new Map<string, string>();
  const directories = new Set<string>();
  const unreadable = new Set<string>();
  const fs: ProjectConfigFileSystem = {
    exists: (file) => files.has(file) || directories.has(file),
    readDirectory: (directory) => {
      if (!directories.has(directory)) throw new Error("Not a directory");
      return [...files.keys()].filter((file) => path.dirname(file) === directory).map((file) => path.basename(file));
    },
    readText: (file) => {
      if (unreadable.has(file)) throw new Error("Unreadable file");
      const source = files.get(file);
      if (source === undefined) throw new Error("Missing file");
      return source;
    },
  };
  return { fs, files, directories, unreadable };
}

describe("configuration snapshots from a virtual filesystem", () => {
  it("captures YAML workflows in name order, skips other extensions and reports unreadable files", () => {
    const tree = virtualProjectConfig();
    const workflows = path.join(root, ".github", "workflows");
    expect(loadWorkflowInputs(root, tree.fs)).toBeUndefined();
    tree.directories.add(workflows);
    tree.files.set(path.join(workflows, "z-last.yml"), "last");
    tree.files.set(path.join(workflows, "notes.txt"), "not YAML");
    tree.files.set(path.join(workflows, "a-first.yaml"), "first");
    expect(loadWorkflowInputs(root, tree.fs)).toEqual({
      files: new Map([
        ["a-first.yaml", "first"],
        ["z-last.yml", "last"],
      ]),
      errors: [],
    });
    tree.unreadable.add(path.join(workflows, "a-first.yaml"));
    expect(loadWorkflowInputs(root, tree.fs)).toEqual({
      files: new Map([["z-last.yml", "last"]]),
      errors: ["a-first.yaml: Unreadable file"],
    });
  });

  it("reports an existing workflows path that is a file, not a directory", () => {
    const tree = virtualProjectConfig();
    tree.files.set(path.join(root, ".github", "workflows"), "not a directory");
    expect(loadWorkflowInputs(root, tree.fs)).toEqual({ files: new Map(), errors: ["workflows: Not a directory"] });
  });

  it("applies Vitest extension priority and treats a chosen unreadable config as absent", () => {
    const tree = virtualProjectConfig();
    const typescript = path.join(root, "vitest.config.ts");
    const javascript = path.join(root, "vitest.config.mjs");
    expect(loadVitestConfig(root, tree.fs)).toBeUndefined();
    tree.files.set(javascript, "export default { test: {} };");
    expect(loadVitestConfig(root, tree.fs)).toEqual({
      name: "vitest.config.mjs",
      content: "export default { test: {} };",
    });
    tree.files.set(typescript, "export default { test: { coverage: {} } };");
    expect(loadVitestConfig(root, tree.fs)).toEqual({
      name: "vitest.config.ts",
      content: "export default { test: { coverage: {} } };",
    });
    tree.unreadable.add(typescript);
    expect(loadVitestConfig(root, tree.fs)).toBeUndefined();
  });

  it("captures only requested readable root config texts without following missing entries", () => {
    const tree = virtualProjectConfig();
    const typescript = path.join(root, "vitest.config.ts");
    const javascript = path.join(root, "vitest.config.mjs");
    tree.files.set(typescript, "ts config");
    tree.files.set(javascript, "mjs config");
    expect(loadRootConfigFiles(root, ["vitest.config.ts", "vitest.config.mjs", "missing.ts"], tree.fs)).toEqual(
      new Map([
        [typescript, "ts config"],
        [javascript, "mjs config"],
      ]),
    );
    tree.unreadable.add(javascript);
    expect(loadRootConfigFiles(root, ["vitest.config.ts", "vitest.config.mjs"], tree.fs)).toEqual(
      new Map([[typescript, "ts config"]]),
    );
  });
});
