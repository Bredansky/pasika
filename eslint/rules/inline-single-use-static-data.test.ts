import { describe, ruleTester, srcFile } from "../rule-tester";
import { inlineSingleUseStaticDataRule } from "./inline-single-use-static-data";

const file = srcFile("features/editor/render.ts");
const testFile = srcFile("features/editor/render.test.ts");
const error = { message: /Inline the single-use static data/ };

void describe("Non-exported constants holding side-effect-free, static data MUST be inlined at a proven transparent single-use data position when evaluation scope and typing are preserved, regardless of whether the source is a test, mock, or application module.", () => {
  ruleTester.run("inline-single-use-static-data", inlineSingleUseStaticDataRule, {
    valid: [
      { filename: file, code: 'const value = "draft"; submit({ title: value });' },
      { filename: testFile, code: 'const email = "other@example.com"; signIn({ profile: { email } });' },
      { filename: file, code: 'const loggerContext = "Canvas"; new Logger(loggerContext);' },
      { filename: testFile, code: 'const loggerContext = "Canvas"; new Logger(loggerContext);' },
      { filename: file, code: "const thresholdPx = 5; if (distance < thresholdPx) snap();" },
      { filename: testFile, code: "const thresholdPx = 5; if (distance < thresholdPx) snap();" },
      { filename: file, code: "const timeoutMs = 3000; setTimeout(callback, timeoutMs);" },
      { filename: file, code: 'consume({ id: 1, title: "Draft" });' },
      { filename: testFile, code: 'expect(result).toEqual({ value: "draft" });' },
      { filename: file, code: 'const key = "session"; read(key); write(key);' },
      { filename: testFile, code: 'const key = "session"; read(key); write(key);' },
      { filename: file, code: 'export const primaryColor = "blue"; use(primaryColor);' },
      { filename: file, code: "const input = createInput(); consume(input);" },
      { filename: file, code: "const input: CreateInput = { id: 1 }; consume(input);" },
      { filename: file, code: "const value = { timestamp: Date.now() }; consume(value);" },
      { filename: file, code: "const value = { name }; consume(value);" },
      { filename: file, code: "const value = { ...base }; consume(value);" },
      { filename: file, code: 'const value = { [name]: "value" }; consume(value);' },
      { filename: file, code: 'const value = ["a", ...other]; consume(value);' },
      { filename: file, code: "const object = { id: 1 }; object.id = 2;" },
      { filename: file, code: 'const array = ["a"]; array.push("b");' },
      { filename: file, code: "const setup = { id: 1 }; beforeEach(() => initialize(setup));" },
      { filename: testFile, code: 'const fixture = { id: 1 }; it("case", () => initialize(fixture));' },
      { filename: file, code: 'const value = "a"; type Value = typeof value; use(value);' },
      { filename: file, code: 'const value = "a"; export { value };' },
      { filename: file, code: 'const value = "a"; export default value;' },
      { filename: file, code: "const value = { id: 1 }; use(value.id);" },
      { filename: file, code: "const value = { id: 1 }; use({ value });" },
      { filename: file, code: "const value = { method() { return 1; } }; consume(value);" },
      { filename: file, code: "const value = { id: 1 }; const x = value; use(value, x); use(x);" },
    ],
    invalid: [
      {
        filename: srcFile("../tests/independent.test.ts"),
        code: 'const expected = { status: "ready" }; expect(result).toEqual(expected);',
        errors: [error],
      },
      {
        filename: testFile,
        code: 'const email = "owner@example.com"; const config = { GOOGLE_CLIENT_ID: "fixture-client", NEXTAUTH_SECRET: "a".repeat(32), ADMIN_GOOGLE_EMAIL: email }; beforeEach(() => { for (const [k,v] of Object.entries(config)) stubEnv(k,v); });',
        errors: [error],
      },
      { filename: file, code: "const value = 5; expect(actual).toBe(value);", errors: [error] },
      { filename: testFile, code: "const value = 5; expect(result).toBe(value);", errors: [error] },

      { filename: testFile, code: 'const value = "draft"; expect(result).toBe(value);', errors: [error] },
      { filename: file, code: "const data = { id: 1 }; consume(data);", errors: [error] },
      { filename: testFile, code: "const data = { id: 1 }; expect(result).toEqual(data);", errors: [error] },
      { filename: file, code: "const data = [{ a: 1 }, { b: 2 }]; consume(data);", errors: [error] },
      { filename: testFile, code: "const data = [1, 2]; expect(result).toEqual(data);", errors: [error] },
      { filename: file, code: "const flag = true; expect(actual).toBe(flag);", errors: [error] },
      { filename: file, code: "const absent = null; expect(actual).toBe(absent);", errors: [error] },
      { filename: file, code: "const data = -10; expect(actual).toBe(data);", errors: [error] },
      { filename: file, code: "const data = `ready`; expect(actual).toBe(data);", errors: [error] },
      {
        filename: testFile,
        code: 'const fixtureConfig = { APP: "client", TOKEN: "secret" }; beforeEach(() => { for (const [k,v] of Object.entries(fixtureConfig)) stubEnv(k,v); });',
        errors: [error],
      },
      {
        filename: file,
        code: "function run() { const data = { valid: true }; submit(data); }",
        errors: [error],
      },
    ],
  });
});
