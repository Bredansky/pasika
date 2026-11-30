import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import tsParser from "@typescript-eslint/parser";
import { vi } from "vitest";
import { CwdAwareRuleTester, describe } from "../rule-tester";
import { repeatedSemanticLiteralRule } from "./repeated-semantic-literal";

vi.setConfig({ testTimeout: 20_000 });
const root = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-css-transform-reuse-")));
process.chdir(root);
function file(name: string, code: string): { filename: string; code: string } {
  const filename = path.join(root, "src", name);
  mkdirSync(path.dirname(filename), { recursive: true });
  writeFileSync(filename, code);
  return { filename, code };
}
writeFileSync(
  path.join(root, "tsconfig.json"),
  JSON.stringify({
    compilerOptions: {
      strict: true,
      target: "ES2022",
      module: "ESNext",
      moduleResolution: "Bundler",
      jsx: "preserve",
      skipLibCheck: true,
    },
    include: ["src/**/*"],
  }),
);
file(
  "constants/fragments.ts",
  'export const start = "translate("; export const separator = "px, "; export const end = "px)";',
);
const media = file(
  "features/media.tsx",
  [
    'import { start as prefix, separator, end } from "../constants/fragments";',
    "export function Media(x: number, y: number) { const transform = prefix + String(x) + separator + String(y) + end; return <div style={{ transform }} />; }",
  ].join("\n"),
);
const text = file(
  "features/text.tsx",
  [
    'import { start, separator } from "../constants/fragments";',
    'const suffix = "px) scale("; const close = ")";',
    `export function Text(x: number, y: number, scale: number) { return <div style={{ transform: \`\${start}\${String(x)}\${separator}\${String(y)}\${suffix}\${String(scale)}\${close}\` }} />; }`,
  ].join("\n"),
);
const raw = file(
  "features/raw.tsx",
  `export function Raw(x: number, y: number) { return <div style={{ transform: \`translate(\${x}px, \${y}px)\` }} />; }`,
);
file(
  "features/utils/transform.ts",
  `export function translate(x: number, y: number) { return \`translate(\${x}px, \${y}px)\`; }`,
);
const tester = new CwdAwareRuleTester({
  languageOptions: {
    parser: tsParser,
    ecmaVersion: 2022,
    sourceType: "module",
    parserOptions: { projectService: true, tsconfigRootDir: root },
  },
});
const error = { message: /Repeated CSS transform construction/ };

void describe("Repeated construction of the same supported CSS transform function in intrinsic JSX style objects MUST reuse a shared utility instead of individual syntax fragments.", () => {
  tester.run("repeated-semantic-literal: CSS transforms", repeatedSemanticLiteralRule, {
    valid: [
      file(
        "features/reused.tsx",
        'import { translate } from "./utils/transform"; export function View(x: number, y: number) { return <><div style={{ transform: translate(x, y) }} /><span style={{ transform: translate(y, x) }} /></>; }',
      ),
      file(
        "features/single.tsx",
        `export function Single(x: number) { const transform = \`translateX(\${x}px)\`; return <><div style={{ transform }} /><span style={{ transform }} /></>; }`,
      ),
      file(
        "features/percentage.tsx",
        `export function Percent(x: number, y: number) { return <div style={{ transform: \`translate(\${x}%, \${y}%)\` }} />; }`,
      ),
      file(
        "features/other.tsx",
        `export function Other(x: number, y: number) { return <div title={\`translate(\${x}px, \${y}px)\`} />; }`,
      ),
      file(
        "features/custom.tsx",
        `export function Custom(x: number, y: number) { return <Widget style={{ transform: \`translate(\${x}px, \${y}px)\` }} />; }`,
      ),
      file(
        "features/unknown.tsx",
        `export function Unknown(x: string, y: string) { return <div style={{ transform: \`translate(\${x}px, \${y}px)\` }} />; }`,
      ),
      file(
        "features/static.tsx",
        'export function Static() { return <div style={{ transform: "translate(1px, 2px)" }} />; }',
      ),
      file(
        "features/test.test.tsx",
        `export function Fixture(x: number, y: number) { return <div style={{ transform: \`translate(\${x}px, \${y}px)\` }} />; }`,
      ),
      file(
        "features/shadowed.tsx",
        `export function Shadowed(x: number, y: number, String: (n: number) => string) { return <div style={{ transform: \`translate(\${String(x)}px, \${String(y)}px)\` }} />; }`,
      ),
      file(
        "features/unknown-syntax.tsx",
        `export function UnknownSyntax(x: number, y: number) { return <div style={{ transform: \`translate(\${x}px, \${y}px) custom(1)\` }} />; }`,
      ),
    ],
    invalid: [
      { ...media, errors: [error] },
      { ...text, errors: [error] },
      { ...raw, errors: [error] },
      {
        ...file(
          "features/local.tsx",
          `export function Local(x: number, y: number) { return <><div style={{ transform: \`rotate(\${x}deg)\` }} /><div style={{ transform: \`rotate(\${y}deg)\` }} /></>; }`,
        ),
        errors: [error, error],
      },
    ],
  });
});
