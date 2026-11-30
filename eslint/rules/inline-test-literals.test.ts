import { describe, ruleTester, srcFile } from "../rule-tester";
import { noInlineRuntimeLiteralRule } from "./no-inline-runtime-literal";

const filename = srcFile("features/credentials/utils/platform-credentials.test.ts");
const error = { message: /Inline the single-use test literal/ };

void describe("In test and spec files, non-exported, untyped constants initialized with a primitive string, numeric, or bigint literal MUST be inlined when they have exactly one value reference and no type-level references.", () => {
  ruleTester.run("no-inline-runtime-literal:single-use-test-literals", noInlineRuntimeLiteralRule, {
    valid: [
      { filename, code: 'throw new Error("unexpected cipher");' },
      { filename, code: 'const cipher = "cipher-instagram"; seed(cipher); switch (value) { case cipher: break; }' },
      { filename, code: 'const key = "APP_URL"; vi.stubEnv(key, "one"); vi.stubEnv(key, "two");' },
      { filename, code: "const value = makeValue(); expect(result).toBe(value);" },
      { filename, code: "const value = { id: 1 }; expect(result).toEqual(value);" },
      { filename, code: 'const value = "a"; type Value = typeof value; use(value);' },
      { filename, code: 'const value = "a"; type Value = typeof value;' },
      { filename, code: 'const value: string = "a"; use(value);' },
      { filename, code: 'export const value = "a"; use(value);' },
      { filename, code: 'const value = "a"; export { value };' },
      { filename, code: 'const value = "a"; export default value;' },
      { filename, code: 'import { fixtureUuid } from "./fixtures"; use(fixtureUuid);' },
      { filename, code: 'const value = "a"; expect(value).toBe(value);' },
      { filename, code: "const value = /a/; use(value);" },
      {
        filename: srcFile("features/credentials/utils/platform-credentials.ts"),
        code: 'const message = "error"; throw new Error(message);',
      },
      {
        filename: srcFile("features/credentials/utils/platform-credentials.mock.ts"),
        code: 'const message = "error"; throw new Error(message);',
      },
    ],
    invalid: [
      {
        filename,
        code: 'const errorMessageUnexpectedCipher = "unexpected cipher"; throw new Error(errorMessageUnexpectedCipher);',
        errors: [error],
      },
      { filename, code: 'const arbitraryName = "Instagram Account"; seed(arbitraryName);', errors: [error] },
      { filename, code: "const n = 42; expect(result).toBe(n);", errors: [error] },
      { filename, code: "const n = -1; expect(result).toBe(n);", errors: [error] },
      { filename, code: "const n = +1; expect(result).toBe(n);", errors: [error] },
      { filename, code: "const n = 10n; expect(result).toBe(n);", errors: [error] },
      { filename, code: "const n = -10n; expect(result).toBe(n);", errors: [error] },
      { filename, code: "const text = `hello`; expect(result).toBe(text);", errors: [error] },
      { filename, code: 'const email = "a@b.c"; const row = { email }; use(row);', errors: [error] },
      { filename, code: 'const value = "a"; function run(value: string) { use(value); } use(value);', errors: [error] },
      { filename, code: 'const value = "a"; function run() { use(value); }', errors: [error] },
      { filename, code: 'const a = "a", b = "b"; use(a); use(b); use(b);', errors: [error] },
      {
        filename: srcFile("features/editor/screen.spec.tsx"),
        code: 'const label = "ready"; render(<span>{label}</span>);',
        errors: [error],
      },
    ],
  });
});
