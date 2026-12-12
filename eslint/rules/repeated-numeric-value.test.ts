import path from "node:path";
import tsParser from "@typescript-eslint/parser";
import { Linter } from "eslint";
import ts from "typescript";
import { expect, it, vi } from "vitest";
import { fixtureProgram } from "../project/fixture-program";
import { describe, fixtureRuleTester } from "../rule-tester";
import { repeatedNumericValueRule } from "./repeated-numeric-value";

// These fixtures build real TypeScript programs and can run alongside coverage workers.
vi.setConfig({ testTimeout: 20_000 });

const FIXTURE: Record<string, string> = {
  "features/editor/preview.tsx":
    "export function Preview() { const compositionWidth = 360; const compositionHeight = 640; return <Player width={compositionWidth} height={compositionHeight} />; }\n",
  "features/editor/generate.ts": "export const generate = () => make({ width: 360, height: 640 });\n",
  "features/editor/export.ts":
    "const targetWidth = 1080; const targetHeight = 1920; export const order = { targetWidth, targetHeight };\n",
  "features/editor/player.tsx":
    "const previewFps = 30; export function PlayerPreview() { return <Player fps={previewFps} />; }\n",
  "features/remotion/root.tsx":
    "export function Root() { return <Composition width={1080} height={1920} fps={30} />; }\n",
  "features/editor/unique.ts": "export const timeoutMs = 5000;\n",
  "features/editor/identity.ts": "export const objectScale = 1; export const selectedIndex = -1;\n",
  "features/editor/numeric-boundaries-a.ts":
    "const firstIndex = 0; const retryCount = 1; const missingIndex = -1; export const values = { firstIndex, retryCount, missingIndex };\n",
  "features/remotion/numeric-boundaries-b.ts":
    "const firstIndex = 0; const retryCount = 1; const missingIndex = -1; export const values = { firstIndex, retryCount, missingIndex };\n",
  "features/shared/identity.ts": "export const previewScale = 1; export const activeIndex = -1;\n",
  "features/editor/thumbnail.ts": "export const thumbnailWidth = 320;\n",
  "features/editor/thumbnail.test.ts": "export const expectedWidth = 320;\n",
  "features/mocks/thumbnail.ts": "export const mockWidth = 320;\n",
  "features/editor/font.ts": "export const fontSize = 16;\n",
  "features/editor/icon.ts": "export const iconSize = 16;\n",
  "features/editor/duration.ts": "export const duration = 300;\n",
  "features/remotion/custom.tsx": "export const custom = <Composition durationInFrames={300} />;\n",
};

const root = path.resolve("/__pasika_fixture__");
const ruleTester = fixtureRuleTester(root);

const file = (relativePath: string): string => path.join(root, "src", relativePath);
const read = (relativePath: string): string => FIXTURE[relativePath] ?? "";

function lintTypedNumeric(files: Record<string, string>, entry: string): string[] {
  const project = path.resolve("/__pasika_numeric__");
  const sources = new Map(Object.entries(files).map(([relative, code]) => [path.join(project, "src", relative), code]));
  const program = fixtureProgram(project, sources, {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    types: [],
  });
  const filename = path.join(project, "src", entry);
  return new Linter({ cwd: project })
    .verify(
      sources.get(filename) ?? "",
      [
        {
          files: ["**/*.ts"],
          languageOptions: { parser: tsParser, parserOptions: { programs: [program] } },
          plugins: { pasika: { rules: { "repeated-numeric-value": repeatedNumericValueRule } } },
          rules: { "pasika/repeated-numeric-value": "error" },
        },
      ],
      { filename },
    )
    .map((item) => item.message);
}

void describe("Identical numeric values MUST reuse one canonical definition when a shared typed contract proves their identity.", () => {
  ruleTester.run("repeated-numeric-value", repeatedNumericValueRule, {
    valid: Object.keys(FIXTURE).map((relative) => ({ code: read(relative), filename: file(relative) })),
    invalid: [],
  });

  it("reports repeated numbers within one explicit typed contract, but not unrelated domains", () => {
    const numericFile = path.join(root, "src", "constants", "timeout.ts");

    const code = [
      "type TimeoutMs = 100 | 200;",
      "export const timeoutMs = 100;",
      "const repeatedTimeoutMs = 100;",
      "declare function schedule(value: TimeoutMs): void;",
      "schedule(timeoutMs);",
      "schedule(repeatedTimeoutMs);",
    ].join("\n");

    const unrelatedFile = path.join(root, "src", "features", "other", "retry.ts");

    const unrelatedCode = [
      "type RetryCount = 100 | 200;",
      "const retryCount = 100;",
      "declare function retry(count: RetryCount): void;",
      "retry(retryCount);",
    ].join("\n");

    const program = fixtureProgram(
      root,
      new Map([
        [numericFile, code],
        [unrelatedFile, unrelatedCode],
      ]),
      { strict: true, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext },
    );

    const linter = new Linter({ configType: "flat", cwd: root });
    const config = [
      {
        files: ["**/*.ts"],
        languageOptions: {
          parser: tsParser,
          parserOptions: { programs: [program], tsconfigRootDir: root },
        },
        plugins: { pasika: { rules: { "repeated-numeric-value": repeatedNumericValueRule } } },
        rules: { "pasika/repeated-numeric-value": "error" as const },
      },
    ];

    const findings = linter.verify(code, config, { filename: numericFile });
    expect(findings.map((item) => item.message)).toEqual([expect.stringContaining("Reuse timeoutMs")]);
    const unrelatedFindings = linter.verify(unrelatedCode, config, {
      filename: unrelatedFile,
    });
    expect(unrelatedFindings).toHaveLength(0);
  });

  it("reuses a canonical numeric const with independently declared typed consumers", () => {
    const files = {
      "contracts.ts": "export type Level = 0 | 1 | 2; export function setLevel(_level: Level) {}",
      "constants/levels.ts": "export const initialLevel = 1;",
      "consumer.ts":
        'import { initialLevel } from "./constants/levels"; import { setLevel } from "./contracts"; const duplicate = 1; setLevel(initialLevel); setLevel(duplicate);',
    };
    expect(lintTypedNumeric(files, "consumer.ts")).toEqual([
      expect.stringContaining("Reuse initialLevel from src/constants/levels.ts instead of redefining 1"),
    ]);
  });

  it("reports repeated raw numeric values across files sharing one explicit contract", () => {
    const files = {
      "contracts.ts": "export type Level = 0 | 1 | 2; export function setLevel(_level: Level) {}",
      "one.ts": 'import { setLevel } from "./contracts"; setLevel(1);',
      "two.ts": 'import { setLevel } from "./contracts"; setLevel(1);',
    };
    expect(lintTypedNumeric(files, "one.ts")).toEqual([expect.stringContaining("same proven semantic domain")]);
  });

  it("does not merge independent named numeric contracts or untyped objects", () => {
    const files = {
      "consumer.ts":
        "type Width = 100 | 200; type SampleCount = 100 | 200; declare function width(x: Width): void; declare function sample(x: SampleCount): void; const first = 100; const second = 100; width(first); sample(second);",
      "geometry.ts": "export const avatar = { width: 100 }; export const canvas = { width: 100 };",
    };
    expect(lintTypedNumeric(files, "consumer.ts")).toEqual([]);
    expect(lintTypedNumeric(files, "geometry.ts")).toEqual([]);
  });

  it("resolves one numeric domain in test files and production files", () => {
    const files = {
      "contracts.ts": "export type Level = 0 | 1 | 2; export function setLevel(_level: Level) {}",
      "one.ts": 'import { setLevel } from "./contracts"; setLevel(1);',
      "two.test.ts": 'import { setLevel } from "./contracts"; setLevel(1);',
    };
    expect(lintTypedNumeric(files, "one.ts")).toEqual([expect.stringContaining("same proven semantic domain")]);
    expect(lintTypedNumeric(files, "two.test.ts")).toEqual([expect.stringContaining("same proven semantic domain")]);
  });

  it("does not guess numeric domains from generic collections or open numeric types", () => {
    const files = {
      "one.ts":
        "declare function use<T>(value: T): void; const samples = new Set([100]); use(samples); const width = 100; use(width);",
      "two.ts":
        "declare function use<T>(value: T): void; const samples = [100]; use(samples); const width = 100; use(width);",
    };
    expect(lintTypedNumeric(files, "one.ts")).toEqual([]);
  });
});
