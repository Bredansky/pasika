import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import tsParser from "@typescript-eslint/parser";
import { Linter } from "eslint";
import { afterAll, expect, it } from "vitest";
import { describe, ruleTester } from "../rule-tester";
import { repeatedNumericValueRule } from "./repeated-numeric-value";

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

const originalWorkingDirectory = process.cwd();
const root = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-repeated-numeric-value-")));
for (const [relativePath, contents] of Object.entries(FIXTURE)) {
  const filePath = path.join(root, "src", relativePath);
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, contents);
}
process.chdir(root);
afterAll(() => {
  process.chdir(originalWorkingDirectory);
  rmSync(root, { recursive: true, force: true });
});

const file = (relativePath: string): string => path.join(root, "src", relativePath);
const read = (relativePath: string): string => FIXTURE[relativePath] ?? "";

void describe("Equal string or numeric values MUST reuse one canonical definition when their shared semantic domain is proven; equality alone does not establish reuse.", () => {
  ruleTester.run("repeated-numeric-value", repeatedNumericValueRule, {
    valid: Object.keys(FIXTURE).map((relative) => ({ code: read(relative), filename: file(relative) })),
    invalid: [],
  });

  it("reports repeated numbers within one explicit typed contract, but not unrelated domains", () => {
    const numericFile = path.join(root, "src", "constants", "timeout.ts");
    mkdirSync(path.dirname(numericFile), { recursive: true });
    const code = [
      "type TimeoutMs = 100 | 200;",
      "export const timeoutMs = 100;",
      "const repeatedTimeoutMs = 100;",
      "declare function schedule(value: TimeoutMs): void;",
      "schedule(timeoutMs);",
      "schedule(repeatedTimeoutMs);",
    ].join("\n");
    writeFileSync(numericFile, code);

    const unrelatedFile = path.join(root, "src", "features", "other", "retry.ts");
    mkdirSync(path.dirname(unrelatedFile), { recursive: true });
    const unrelatedCode = [
      "type RetryCount = 100 | 200;",
      "const retryCount = 100;",
      "declare function retry(count: RetryCount): void;",
      "retry(retryCount);",
    ].join("\n");
    writeFileSync(unrelatedFile, unrelatedCode);

    const tsconfig = path.join(root, "tsconfig.json");
    writeFileSync(
      tsconfig,
      JSON.stringify({
        compilerOptions: { strict: true, module: "ESNext", target: "ESNext", noEmit: true },
        include: ["src/**/*.ts", "src/**/*.tsx"],
      }),
    );

    const linter = new Linter({ configType: "flat", cwd: root });
    const config = [
      {
        files: ["**/*.ts"],
        languageOptions: {
          parser: tsParser,
          parserOptions: { project: tsconfig, tsconfigRootDir: root },
        },
        plugins: { pasika: { rules: { "repeated-numeric-value": repeatedNumericValueRule } } },
        rules: { "pasika/repeated-numeric-value": "error" as const },
      },
    ];

    const findings = linter.verify(readFileSync(numericFile, "utf8"), config, { filename: numericFile });
    expect(findings.map((item) => item.message)).toEqual([expect.stringContaining("Reuse timeoutMs")]);
    const unrelatedFindings = linter.verify(readFileSync(unrelatedFile, "utf8"), config, {
      filename: unrelatedFile,
    });
    expect(unrelatedFindings).toHaveLength(0);
  });
});
