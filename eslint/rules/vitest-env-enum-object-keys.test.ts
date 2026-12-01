import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import tsParser from "@typescript-eslint/parser";
import { vi } from "vitest";
import { CwdAwareRuleTester, describe } from "../rule-tester";
import { repeatedSemanticLiteralRule } from "./repeated-semantic-literal";

vi.setConfig({ testTimeout: 20_000 });
const root = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-env-fixture-enum-")));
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
      skipLibCheck: true,
    },
    include: ["src/**/*.ts"],
  }),
);

file(
  "config/env/index.ts",
  [
    "export enum EnvKey {",
    '  YouTubeApiKey = "YOUTUBE_API_KEY",',
    '  NextAuthSecret = "NEXTAUTH_SECRET",',
    '  AdminGoogleEmail = "ADMIN_GOOGLE_EMAIL",',
    "}",
    // The test must not import this module before stubbing environment values.
    "export const env = validateEnv(EnvKey);",
  ].join("\n"),
);
file(
  "config/other/index.ts",
  ["export enum OtherKey {", '  YouTubeApiKey = "YOUTUBE_API_KEY",', '  NextAuthSecret = "NEXTAUTH_SECRET",', "}"].join(
    "\n",
  ),
);

const tester = new CwdAwareRuleTester({
  languageOptions: {
    parser: tsParser,
    ecmaVersion: 2022,
    sourceType: "module",
    parserOptions: { projectService: true, tsconfigRootDir: root },
  },
});

const validFixture = [
  'import { vi, it } from "vitest";',
  'const configuredValue = "configured";',
  'const fixtureSecret = "secret";',
  "const validEnvStubs = { YOUTUBE_API_KEY: configuredValue, NEXTAUTH_SECRET: fixtureSecret, ADMIN_GOOGLE_EMAIL: configuredValue };",
  "for (const [key, value] of Object.entries(validEnvStubs)) vi.stubEnv(key, value);",
].join("\n");
const malformedFixture = [
  'import { it, vi } from "vitest";',
  'const invalid = "invalid";',
  "const malformedEnvStubs = { ADMIN_GOOGLE_EMAIL: invalid, NEXTAUTH_SECRET: invalid };",
  'it.each(Object.entries(malformedEnvStubs))("invalid %s", (key, value) => vi.stubEnv(key, value));',
].join("\n");

const message = /Environment fixture key .* duplicates EnvKey\./;

void describe("Equal string or numeric values MUST reuse one canonical definition when their shared semantic domain is proven; equality alone does not establish reuse.", () => {
  tester.run("repeated-semantic-literal: Vitest env object key reuse", repeatedSemanticLiteralRule, {
    valid: [
      file(
        "config/env/no-env-stub.test.ts",
        [
          "const configuredValue = 1;",
          "const payload = { YOUTUBE_API_KEY: configuredValue, NEXTAUTH_SECRET: configuredValue };",
          "Object.entries(payload).forEach(console.log);",
        ].join("\n"),
      ),
      file(
        "config/env/different-keys.test.ts",
        [
          'import { vi } from "vitest";',
          "const fixture = { OTHER_KEY: 1, ANOTHER_KEY: 2 };",
          "for (const [key, value] of Object.entries(fixture)) vi.stubEnv(key, String(value));",
        ].join("\n"),
      ),
      file(
        "config/env/direct-computed.test.ts",
        [
          'import { EnvKey } from "./index";',
          'import { vi } from "vitest";',
          "const fixture = { [EnvKey.YouTubeApiKey]: 1, [EnvKey.NextAuthSecret]: 2 };",
          "for (const [key, value] of Object.entries(fixture)) vi.stubEnv(key, String(value));",
        ].join("\n"),
      ),
      file(
        "config/other/does-not-stub.test.ts",
        [
          'import { it } from "vitest";',
          "const fixture = { YOUTUBE_API_KEY: 1, NEXTAUTH_SECRET: 2 };",
          'it.each(Object.entries(fixture))("%s", (_key, _value) => {});',
        ].join("\n"),
      ),
      file(
        "features/configuration/unrelated.test.ts",
        [
          'import { vi } from "vitest";',
          "const fixture = { YOUTUBE_API_KEY: 1, NEXTAUTH_SECRET: 2 };",
          "for (const [key, value] of Object.entries(fixture)) vi.stubEnv(key, String(value));",
        ].join("\n"),
      ),
      file(
        "config/env/shadowed-vi.test.ts",
        [
          "const vi = { stubEnv: (_key: string, _value: unknown) => {} };",
          "const fixture = { YOUTUBE_API_KEY: 1, NEXTAUTH_SECRET: 2 };",
          "for (const [key, value] of Object.entries(fixture)) vi.stubEnv(key, value);",
        ].join("\n"),
      ),
      file(
        "config/env/shadowed-object.test.ts",
        [
          'import { vi } from "vitest";',
          "const Object = { entries: (_fixture: unknown) => [] };",
          "const fixture = { YOUTUBE_API_KEY: 1, NEXTAUTH_SECRET: 2 };",
          "for (const [key, value] of Object.entries(fixture)) vi.stubEnv(key, value);",
        ].join("\n"),
      ),
    ],
    invalid: [
      {
        ...file("config/env/index.test.ts", validFixture),
        errors: [{ message }, { message }, { message }],
      },
      {
        ...file("config/env/malformed.test.ts", malformedFixture),
        errors: [{ message }, { message }],
      },
      {
        ...file(
          "config/env/destructured.test.ts",
          [
            'import { vi } from "vitest";',
            "const { stubEnv } = vi;",
            "const fixture = { YOUTUBE_API_KEY: 1, NEXTAUTH_SECRET: 2 };",
            "for (const [key, value] of Object.entries(fixture)) stubEnv(key, String(value));",
          ].join("\n"),
        ),
        errors: [{ message }, { message }],
      },
    ],
  });
});
