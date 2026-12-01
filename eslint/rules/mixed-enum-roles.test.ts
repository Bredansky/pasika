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
      moduleDetection: "force",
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
const exportedComposition = file("constants/compose.ts", 'export enum Parts { A = "(", B = ")" }');
file(
  "features/compose.ts",
  'import { Parts as P } from "../constants/compose"; const left = P.A; export function format(value: string) { return left + value + P["B"]; }',
);
const testOnlySource = file(
  "features/test-only-source.ts",
  'export enum Parts { Key = "key", Separator = "-" } interface Row { [Parts.Key]: boolean }',
);
const testOnlyConsumer = file(
  "features/test-only-consumer.spec.ts",
  'import { Parts } from "./test-only-source"; const result = ["a", "b"].join(Parts.Separator);',
);
const mixedRolesTest = file(
  "features/mixed-roles.test.ts",
  'enum Fixture { Key = "key", Separator = "-" } interface Row { [Fixture.Key]: boolean } const result = ["a", "b"].join(Fixture.Separator);',
);
const tester = new CwdAwareRuleTester({
  languageOptions: {
    parser: tsParser,
    ecmaVersion: 2022,
    sourceType: "module",
    parserOptions: { projectService: true, tsconfigRootDir: root },
  },
});
const error = { message: /combines incompatible semantic domains/ };

void describe("Enum members MUST represent alternative values within a single semantic domain, not unrelated constants grouped by their consumer or purpose.", () => {
  tester.run("prefer-enum: mixed structural roles", preferEnumRule, {
    valid: [
      file(
        "features/composition-alternatives.ts",
        'enum Token { A = "a", B = "b" } function select(token: Token) { return token; } select(Token.A); export function format(value: string) { return Token.A + value + Token.B; }',
      ),
      file(
        "features/composition-shared-role.ts",
        'enum Token { A = "-", B = "/" } function format(value: string) { return value.split(Token.A).join(Token.B) + Token.A + value + Token.B; }',
      ),
      file(
        "features/composition-conditional.ts",
        'enum Token { A = "a", B = "b" } export function format(flag: boolean, value: string) { return flag ? Token.A + value : value + Token.B; }',
      ),
      file(
        "features/composition-distinct.ts",
        'enum Left { A = "a" } enum Right { B = "b" } export function format(value: string) { return Left.A + value + Right.B; }',
      ),
      file(
        "features/composition-repeat.ts",
        'enum Token { A = "a", B = "b" } export function format(value: string) { return Token.A + value + Token.A; }',
      ),
      file(
        "features/composition-adjacent.ts",
        'enum Token { A = "a", B = "b" } export const text = Token.A + Token.B;',
      ),
      file(
        "features/composition-arithmetic.ts",
        "enum NumberEnum { A = 1, B = 2 } export function sum(value: number) { return NumberEnum.A + value + NumberEnum.B; }",
      ),
      file(
        "features/composition-call.ts",
        'enum Token { A = "a", B = "b" } function select(token: string) { return token; } export function format(value: string) { return select(Token.A) + value + select(Token.B); }',
      ),
      file(
        "features/text-tokens.ts",
        'enum Token { Slash = "/", Dash = "-" } function format(value: string) { return value.split(Token.Slash).join(Token.Dash); }',
      ),
      file(
        "features/key-contracts.ts",
        'enum Field { First = "first", Second = "second" } interface Row { [Field.First]: string } function read(params: URLSearchParams) { return params.get(Field.Second); }',
      ),
      file(
        "features/shared-contract.ts",
        'enum Token { First = "first", Second = "second" } function select(token: Token) { return token; } select(Token.First); interface Row { [Token.First]: string } const text = ["a", "b"].join(Token.Second);',
      ),
      file(
        "features/shared-runtime.ts",
        'enum Token { First = "first", Second = "second" } interface Row { [Token.First]: string } function format(token: Token) { return ["a", "b"].join(token); } const text = ["a", "b"].join(Token.Second);',
      ),
      file(
        "features/numeric-alternatives.ts",
        "enum Radix { Binary = 2, Hex = 16 } function format(value: number) { return value.toString(Radix.Binary) + value.toString(Radix.Hex); }",
      ),
      file(
        "features/only-unknown.ts",
        'enum Unknown { First = "one", Second = "two" } interface Row { [Unknown.First]: boolean } function unknown(value: string) { return value; } unknown(Unknown.Second);',
      ),
      testOnlyConsumer,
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
    ],
    invalid: [
      { ...testOnlySource, errors: [error] },
      { ...mixedRolesTest, errors: [error] },
      { ...exportedComposition, errors: [error] },
      {
        ...file(
          "features/compose-prompt.ts",
          'enum TextEditPromptEnum { TranslatePrefix = "Translate the following text to ", TranslateSuffix = ". Return only the translated text:", GrammarPrefix = "Fix grammar:" } export function promptFor(targetLanguage: string, text: string) { return TextEditPromptEnum.TranslatePrefix + targetLanguage + TextEditPromptEnum.TranslateSuffix + text; }',
        ),
        errors: [error],
      },
      {
        ...file(
          "features/compose-template.ts",
          `enum Parts { Left = "(", Right = ")" } export function format(value: string) { return \`\${Parts.Left}\${value}\${Parts.Right}\`; }`,
        ),
        errors: [error],
      },
      {
        ...file(
          "features/compose-nested.ts",
          'enum Parts { A = "[", B = "]" } export function format(value: number) { return Parts.A + (value + Parts.B); }',
        ),
        errors: [error],
      },
      {
        ...file(
          "features/search-params.ts",
          'enum Parts { A = "q", B = ":" } function format(params: URLSearchParams, input: string) { return params.get(Parts.A) + input.split(Parts.B); }',
        ),
        errors: [error],
      },
      {
        ...file(
          "features/storage.ts",
          'enum Parts { A = "settings", B = "prefix" } function read(storage: Storage, input: string) { return storage.getItem(Parts.A) + input.startsWith(Parts.B); }',
        ),
        errors: [error],
      },
      {
        ...file(
          "features/platform-domains.tsx",
          'enum Parts { A = "button", B = "text" } export function View() { return <><div role={Parts.A} /><input type={Parts.B} /></>; }',
        ),
        errors: [error],
      },
      {
        ...file(
          "features/typeof.ts",
          'enum Parts { A = "string", B = "key" } interface Row { [Parts.B]: boolean } function isString(input: unknown) { return typeof input === Parts.A; }',
        ),
        errors: [error],
      },
      {
        ...file(
          "features/number-format.ts",
          "enum Parts { Radix = 16, Digits = 2 } function format(value: number) { return value.toString(Parts.Radix) + value.toFixed(Parts.Digits); }",
        ),
        errors: [error],
      },
      {
        ...file(
          "features/disconnected-bridge.tsx",
          'enum Parts { A = "key", B = "button", C = "-" } const row = { [Parts.A]: true }; const text = ["a", "b"].join(Parts.A) + ["a", "b"].join(Parts.C); export function View() { return <div role={Parts.B} />; }',
        ),
        errors: [error],
      },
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
