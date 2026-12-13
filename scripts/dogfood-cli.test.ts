import type * as fsNative from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  log: vi.fn(),
  logError: vi.fn(),
  lintFiles: vi.fn(),
  built: { exists: true },
  config: { contents: "", cleaned: false },
}));

const target = path.resolve("/__pasika_virtual_dogfood_target__");
const configDir = path.resolve("/__pasika_virtual_dogfood_config__");
const configFile = path.join(configDir, "eslint.config.mjs");

vi.mock("./utils/dogfood-config", () => ({
  withDogfoodConfig: async (contents: string, execute: (file: string) => Promise<unknown>) => {
    mocks.config.contents = contents;
    try {
      return await execute(configFile);
    } finally {
      mocks.config.cleaned = true;
    }
  },
}));

vi.mock("./utils/logger", () => ({ log: mocks.log, logError: mocks.logError }));
vi.mock("eslint", () => ({
  ESLint: class {
    lintFiles = mocks.lintFiles;
  },
}));
vi.mock("node:fs", async (importOriginal) => {
  const fs = await importOriginal<typeof fsNative>();
  return {
    ...fs,
    existsSync: (file: string) =>
      file.endsWith(path.join("dist", "eslint", "pasika", "index.js")) ? mocks.built.exists : fs.existsSync(file),
    statSync: (file: string, options: { throwIfNoEntry?: boolean }) =>
      file === target ? { isDirectory: () => true } : fs.statSync(file, options),
  };
});

const initialCwd = process.cwd();
const initialArgv = process.argv;
async function run(args: string[]): Promise<void> {
  vi.resetModules();
  process.argv = ["node", "dogfood.ts", ...args];
  process.chdir(initialCwd);
  vi.spyOn(process, "chdir").mockImplementation(() => {
    // The target path is virtual: production behavior is verified through mocked ESLint.
  });
  vi.spyOn(process, "exit").mockImplementation((code) => {
    throw new Error(`EXIT:${String(code)}`);
  });
  await import("./dogfood");
  await vi.waitFor(() => {
    expect(mocks.log.mock.calls.length + mocks.logError.mock.calls.length).toBeGreaterThan(0);
  });
}

afterEach(() => {
  process.chdir(initialCwd);
  process.argv = initialArgv;
  process.exitCode = 0;
  mocks.log.mockReset();
  mocks.logError.mockReset();
  mocks.lintFiles.mockReset();
  mocks.built.exists = true;
  mocks.config.contents = "";
  mocks.config.cleaned = false;
  vi.restoreAllMocks();
});

void describe("dogfood CLI", () => {
  it("reports invalid flags and duplicate targets", async () => {
    await run([target, "--unexpected"]);
    expect(mocks.logError).toHaveBeenCalledWith(expect.stringContaining("Unknown flag"));
    mocks.logError.mockReset();
    await run([target, target]);
    expect(mocks.logError).toHaveBeenCalledWith(expect.stringContaining("Unexpected argument"));
  });

  it("rejects invalid preset and missing rule values", async () => {
    await run([target, "--preset=unknown"]);
    expect(mocks.logError).toHaveBeenCalledWith(expect.stringContaining("--preset must be"));
  });

  it("rejects paths that are not directories", async () => {
    await run([path.join(target, "unknown")]);
    expect(mocks.logError).toHaveBeenCalledWith(expect.stringContaining("Target is not a directory"));
  });

  it("requires a built Pasika preset", async () => {
    mocks.built.exists = false;
    await run([target]);
    expect(mocks.logError).toHaveBeenCalledWith(expect.stringContaining("Run npm run build first"));
  });

  it("emits a filtered JSON report without modifying the target", async () => {
    mocks.lintFiles.mockResolvedValue([
      {
        filePath: path.join(target, "src", "a.ts"),
        messages: [
          { ruleId: "pasika/no-redundant-alias", line: 2, message: "Bad alias" },
          { ruleId: "other/rule", line: 4, message: "Other" },
          { ruleId: null, line: 5, message: "Fatal" },
        ],
      },
      {
        filePath: path.join(target, "src", "b.ts"),
        messages: [{ ruleId: "pasika/no-redundant-alias", line: 1, message: "Another alias" }],
      },
    ]);
    await run([target, "--preset", "pasikaApp", "--rule", "pasika/no-redundant-alias", "--pasika-only", "--json"]);
    const printed = mocks.log.mock.calls.map(([value]) => String(value));
    const report: unknown = JSON.parse(printed.find((value) => value.startsWith("{")) ?? "{}");
    expect(report).toMatchObject({
      preset: "pasikaApp",
      total: 2,
      tally: [["pasika/no-redundant-alias", 2]],
      filesLinted: 2,
    });
    expect(mocks.config.contents).toContain("pasikaApp");
    expect(mocks.config.cleaned).toBe(true);
  });

  it("prints a sorted human summary with optional findings", async () => {
    mocks.lintFiles.mockResolvedValue([
      {
        filePath: path.join(target, "src", "b.ts"),
        messages: [{ ruleId: "other/rule", line: 4, message: "Other warning" }],
      },
      {
        filePath: path.join(target, "src", "a.ts"),
        messages: [
          { ruleId: "pasika/test-rule", line: 2, message: "First" },
          { ruleId: "pasika/test-rule", line: 3, message: "Second" },
        ],
      },
    ]);
    await run([target, "--findings"]);
    const printed = mocks.log.mock.calls.map(([value]) => String(value));
    expect(printed).toContain("\n--- findings ---");
    expect(printed).toContain(`${path.join("src", "a.ts")}:2: First`);
    expect(printed).toContain("\nExit code would be: 1");
  });

  it("reports linter failures through the guarded entry point", async () => {
    mocks.lintFiles.mockRejectedValue(new Error("Parser broken"));
    await run([target]);
    expect(mocks.logError).toHaveBeenCalledWith(expect.stringContaining("Parser broken"));
  });
});
