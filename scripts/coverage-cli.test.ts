import type * as fsNative from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  log: vi.fn(),
  logError: vi.fn(),
  build: vi.fn(),
  read: vi.fn(() => ({ requirements: [] })),
  write: vi.fn(),
  classify: vi.fn(),
  existing: new Set<string>(),
}));

vi.mock("./utils/logger", () => ({ log: mocks.log, logError: mocks.logError }));
vi.mock("./utils/coverage-report", () => ({ buildCoverageReport: mocks.build }));
vi.mock("./utils/registry", () => ({ readRegistry: mocks.read, writeRegistry: mocks.write }));
vi.mock("./utils/classify", () => ({ classifyRequirement: mocks.classify }));
vi.mock("node:fs", async (importOriginal) => {
  const fs = await importOriginal<typeof fsNative>();
  return { ...fs, existsSync: (file: string) => mocks.existing.has(path.normalize(file)) };
});

const originalArgv = process.argv;
const project = path.resolve("/__pasika_virtual_coverage_cli__");
const registry = path.join(project, "scripts", "registry.json");
const docs = path.join(project, "docs");
mocks.existing.add(registry);
mocks.existing.add(docs);

const clean = (): {
  total: number;
  governed: number;
  judgment: number;
  issues: unknown[];
  nextRegistry: { requirements: unknown[] };
} => ({
  total: 2,
  governed: 1,
  judgment: 1,
  issues: [],
  nextRegistry: { requirements: [] },
});

async function invoke(args: string[] = [], cwd = project): Promise<void> {
  vi.resetModules();
  vi.spyOn(process, "cwd").mockReturnValue(cwd);
  process.argv = ["node", "coverage.ts", ...args];
  const exit = vi.spyOn(process, "exit").mockImplementation((code) => {
    throw new Error(`EXIT:${String(code)}`);
  });
  await expect(import("./coverage")).rejects.toThrow(/^EXIT:/u);
  exit.mockRestore();
}

afterEach(() => {
  process.argv = originalArgv;
  vi.restoreAllMocks();
  mocks.existing.clear();
  mocks.existing.add(registry);
  mocks.existing.add(docs);
  mocks.log.mockReset();
  mocks.logError.mockReset();
  mocks.build.mockReset();
  mocks.read.mockClear();
  mocks.write.mockClear();
  mocks.classify.mockReset();
});

void describe("coverage CLI", () => {
  it("reports clean requirements and exits successfully", async () => {
    mocks.build.mockReturnValue(clean());
    await invoke();
    expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining("2 requirements"));
  });

  it("prints JSON diagnostics and sets a failing exit status", async () => {
    mocks.build.mockReturnValue({
      ...clean(),
      issues: [{ kind: "new", doc: "rules/example.md", line: 12, text: "New requirement" }],
    });
    await invoke(["--json"]);
    expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining('"total": 2'));
  });

  it("prints issue labels, locations, and details", async () => {
    mocks.build.mockReturnValue({
      ...clean(),
      issues: [
        { kind: "missing-test", doc: "rules/example.md", line: 12, text: "X".repeat(90), detail: "No linked test" },
        { kind: "removed", doc: "rules/other.md", text: "Old requirement" },
      ],
    });
    await invoke();
    expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining("No linked test"));
    expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining("no test"));
  });

  it("accepts changed requirements and writes the reconciled registry", async () => {
    mocks.build.mockReturnValue({
      ...clean(),
      issues: [{ kind: "changed", doc: "rules/example.md", text: "Updated" }],
    });
    await invoke(["--accept"]);
    expect(mocks.write).toHaveBeenCalledWith(registry, expect.anything(), docs);
    expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining("Accepted 1 change"));
  });

  it("does not accept an unclassified new requirement", async () => {
    mocks.build.mockReturnValue({
      ...clean(),
      issues: [{ kind: "new", doc: "rules/example.md", text: "New" }],
    });
    await invoke(["--accept"]);
    expect(mocks.write).toHaveBeenCalledTimes(1);
    expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining("unclassified 1"));
  });

  it("classifies an existing requirement through a rule", async () => {
    mocks.build.mockReturnValue(clean());
    mocks.classify.mockReturnValue({
      registry: { requirements: [] },
      requirement: { text: "Keep it", ref: "pasika/example" },
    });
    await invoke(["--classify", "abc", "--ref", "pasika/example", "--note", "verified"]);
    expect(mocks.classify).toHaveBeenCalledWith(
      expect.objectContaining({
        input: { hash: "abc", ref: "pasika/example", note: "verified" },
      }),
    );
    expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining("governed by pasika/example"));
  });

  it("reports failed classification without modifying the registry", async () => {
    mocks.build.mockReturnValue(clean());
    mocks.classify.mockImplementation(() => {
      throw new Error("Missing hash");
    });
    await invoke(["--classify", "bad"]);
    expect(mocks.write).not.toHaveBeenCalled();
    expect(mocks.logError).toHaveBeenCalledWith(expect.stringContaining("Missing hash"));
  });

  it("rejects a project with no documentation directory", async () => {
    const emptyDocs = path.resolve("/__pasika_virtual_coverage_no_docs__");
    mocks.existing.add(path.join(emptyDocs, "scripts", "registry.json"));
    await invoke([], emptyDocs);
    expect(mocks.logError).toHaveBeenCalledWith(expect.stringContaining("No documentation folder"));
  });

  it("rejects a location with no registry in its ancestor tree", async () => {
    const missing = path.resolve("/__pasika_virtual_coverage_missing__");
    await invoke([], missing);
    expect(mocks.logError).toHaveBeenCalledWith(expect.stringContaining("No scripts"));
  });
});
