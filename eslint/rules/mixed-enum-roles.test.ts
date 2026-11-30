import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import tsParser from "@typescript-eslint/parser";
import { vi } from "vitest";
import { CwdAwareRuleTester, describe } from "../rule-tester";
import { preferEnumRule } from "./prefer-enum";

vi.setConfig({ testTimeout: 20_000 });
const root = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-mixed-enum-roles-")));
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

const exported = file(
  "constants/mixed.ts",
  'export enum Parts { First = "aria-busy", Second = "platform", Third = "-" }',
);
file(
  "features/props.ts",
  'import { Parts as P } from "../constants/mixed"; export interface Props { [P.First]: boolean }',
);
file(
  "features/id.ts",
  'import { Parts } from "../constants/mixed"; const delimiter = Parts["Third"]; export function id(value: string) { return [Parts.Second, value].join(delimiter); }',
);
const tester = new CwdAwareRuleTester({
  languageOptions: {
    parser: tsParser,
    ecmaVersion: 2022,
    sourceType: "module",
    parserOptions: { projectService: true, tsconfigRootDir: root },
  },
});
const error = { message: /combines distinct property keys and array join separators/ };

void describe("An enum MUST NOT combine distinct string members used as computed property keys with members used as array join separators, when their structural roles are disjoint.", () => {
  tester.run("prefer-enum: mixed structural roles", preferEnumRule, {
    valid: [
      file(
        "features/separate.ts",
        'const busy = "aria-busy"; const prefix = "platform"; const separator = "-"; interface Props { [busy]: boolean } function id(value: string) { return [prefix, value].join(separator); }',
      ),
      file(
        "features/keys.ts",
        'enum Fields { First = "first", Second = "second" } interface Row { [Fields.First]: string; [Fields.Second]: string }',
      ),
      file(
        "features/separators.ts",
        'enum Separator { Dash = "-", Slash = "/" } function join(values: string[], separator: Separator) { return values.join(separator); } function render(values: string[]) { return values.join(Separator.Dash) + values.join(Separator.Slash); }',
      ),
      file(
        "features/alternatives.ts",
        'enum Mode { Ready = "ready", Loading = "loading" } function label(mode: Mode) { return mode === Mode.Ready ? Mode.Ready : Mode.Loading; }',
      ),
      file(
        "features/unknown.ts",
        'enum Values { First = "first", Second = "second" } use(Values.First, Values.Second);',
      ),
      file(
        "features/fake.ts",
        'enum Parts { Key = "key", Separator = "-" } interface Row { [Parts.Key]: boolean } const fake = { join(value: string) { return value; } }; fake.join(Parts.Separator);',
      ),
      file(
        "features/overlap.ts",
        'enum Separator { Dash = "-", Slash = "/" } const labels = { [Separator.Dash]: "dash", [Separator.Slash]: "slash" }; const a = ["a", "b"].join(Separator.Dash); const b = ["a", "b"].join(Separator.Slash);',
      ),
      file(
        "features/only-prefix.ts",
        'enum Parts { Key = "key", Prefix = "prefix" } interface Row { [Parts.Key]: boolean } function id(value: string) { return [Parts.Prefix, value].join("-"); }',
      ),
      file(
        "features/ignored.test.ts",
        'enum Fixture { Key = "key", Separator = "-" } interface Row { [Fixture.Key]: boolean } const result = ["a", "b"].join(Fixture.Separator);',
      ),
    ],
    invalid: [
      { ...exported, errors: [error] },
      {
        ...file(
          "features/local.tsx",
          'enum PlatformSelectorDomEnum { AriaBusy = "aria-busy", InputIdPrefix = "platform", InputIdSeparator = "-" } interface Props { [PlatformSelectorDomEnum.AriaBusy]: boolean } export function Selector(props: Props, value: string) { const id = [PlatformSelectorDomEnum.InputIdPrefix, value].join(PlatformSelectorDomEnum.InputIdSeparator); return <div id={id} aria-busy={props[PlatformSelectorDomEnum.AriaBusy]} />; }',
        ),
        errors: [error],
      },
      {
        ...file(
          "features/readonly.ts",
          'enum Arbitrary { A = "key", B = ":" } const obj = { [Arbitrary.A]: true }; function format(values: readonly string[]) { return values.join(Arbitrary.B); }',
        ),
        errors: [error],
      },
    ],
  });
});
