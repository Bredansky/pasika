import { describe, ruleTester, srcFile } from "../rule-tester";
import { repeatedSemanticLiteralRule } from "./repeated-semantic-literal";

const filename = srcFile("config/app-url/index.test.ts");
const envImport = 'import { vi, it } from "vitest";';
const duplicateKeys =
  'it("first", () => { const envKey = "APP_URL"; vi.stubEnv(envKey, "one"); }); it("second", () => { const otherKey = "APP_URL"; vi.stubEnv(otherKey, "two"); });';
const error = { message: /The Vitest environment key "APP_URL" has multiple named definitions in this file/ };

void describe("Equal string or numeric values MUST reuse one canonical definition when their shared semantic domain is proven; equality alone does not establish reuse.", () => {
  ruleTester.run("repeated-semantic-literal", repeatedSemanticLiteralRule, {
    valid: [
      { filename, code: `${envImport}vi.stubEnv("APP_URL", "one"); vi.stubEnv("OTHER_URL", "one");` },
      { filename, code: `${envImport}vi.stubEnv("APP_URL", "APP_URL");` },
      { filename, code: 'const vi = { stubEnv: use }; vi.stubEnv("APP_URL", "one"); vi.stubEnv("APP_URL", "two");' },
      {
        filename,
        code: `${
          envImport
        }const appUrlKey = "APP_URL"; it("first", () => vi.stubEnv(appUrlKey, "one")); it("second", () => vi.stubEnv(appUrlKey, "two"));`,
      },
      {
        filename,
        code: `${envImport}const appUrlKey = "APP_URL"; vi.stubEnv(appUrlKey, "one"); vi.stubEnv(appUrlKey, "two");`,
      },
      {
        filename,
        code: `${
          envImport
        }const appUrlKey = "APP_URL"; const anotherKey = "VERCEL_URL"; vi.stubEnv(appUrlKey, "same"); vi.stubEnv(anotherKey, "same");`,
      },
      {
        filename,
        code: `${
          envImport
        }const appUrlKey = "APP_URL"; const fixtureValue = "APP_URL"; vi.stubEnv(appUrlKey, fixtureValue);`,
      },
      { filename, code: `import { it } from "vitest"; const vi = { stubEnv: use };${duplicateKeys}` },
      {
        filename,
        code: `${
          envImport
        }const appUrlKey = "APP_URL"; vi.stubEnv(appUrlKey, "one"); function other(vi) { const otherKey = "APP_URL"; vi.stubEnv(otherKey, "two"); }`,
      },
      {
        filename,
        code: `${
          envImport
        }const appUrlKey = "APP_URL"; vi.stubEnv(appUrlKey, "one"); let otherKey = "APP_URL"; otherKey = "OTHER"; vi.stubEnv(otherKey, "two");`,
      },
      {
        filename,
        code: `${
          envImport
        }const appUrlKey = "APP_URL"; vi.stubEnv(appUrlKey, "one"); const { otherKey } = source; vi.stubEnv(otherKey, "two");`,
      },
      {
        filename,
        code: `${envImport}const appUrlKey = "APP_URL"; vi.stubEnv(appUrlKey, "one"); vi.stubEnv(dynamicKey(), "two");`,
      },
    ],
    invalid: [
      {
        filename,
        code: `${envImport}vi.stubEnv("APP_URL", "one"); vi.stubEnv("APP_URL", "two");`,
        errors: [{ message: /The Vitest environment key "APP_URL" has multiple definitions/ }],
      },
      {
        filename,
        code: `${envImport}vi.stubEnv("APP_URL", "one"); const key = "APP_URL"; vi.stubEnv(key, "two");`,
        errors: [{ message: /The Vitest environment key "APP_URL" has multiple definitions/, column: 33 }],
      },
      {
        filename,
        code: `${envImport}vi.stubEnv(\`APP_URL\`, "one"); vi.stubEnv("APP_URL", "two");`,
        errors: [{ message: /The Vitest environment key "APP_URL" has multiple definitions/ }],
      },
      { filename, code: envImport + duplicateKeys, errors: [error] },
      {
        filename,
        code: 'import { vi as mock } from "vitest"; const firstKey = "APP_URL"; const secondKey = "APP_URL"; mock.stubEnv(firstKey, "one"); mock.stubEnv(secondKey, "two");',
        errors: [error],
      },
      {
        filename,
        code: 'import * as testing from "vitest"; const firstKey = "APP_URL"; const secondKey = "APP_URL"; testing.vi.stubEnv(firstKey, "one"); testing.vi.stubEnv(secondKey, "two");',
        errors: [error],
      },
      {
        filename,
        code: `${
          envImport
        }const appUrlKey = "APP_URL"; vi.stubEnv(appUrlKey, "one"); it("shadow", () => { const appUrlKey = "APP_URL"; vi.stubEnv(appUrlKey, "two"); vi.stubEnv(appUrlKey, "three"); });`,
        errors: [error],
      },
    ],
  });
});
