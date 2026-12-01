import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import tsParser from "@typescript-eslint/parser";
import { vi } from "vitest";
import { CwdAwareRuleTester, describe } from "../rule-tester";
import { preferEnumRule } from "./prefer-enum";

vi.setConfig({ testTimeout: 20_000 });
const root = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-mixed-enum-constant-")));
process.chdir(root);

function file(relative: string, code: string): { filename: string; code: string } {
  const filename = path.join(root, "src", relative);
  mkdirSync(path.dirname(filename), { recursive: true });
  writeFileSync(filename, code);
  return { filename, code };
}
writeFileSync(
  path.join(root, "tsconfig.json"),
  JSON.stringify({
    compilerOptions: { strict: true, noEmit: true, target: "ES2022", module: "ESNext", moduleResolution: "Bundler" },
    include: ["src/**/*"],
  }),
);

const mixedConstant = file(
  "features/admin-auth/constants/index.ts",
  'export const adminGoogleEmailKey = "ADMIN_GOOGLE_EMAIL";',
);
const mixedConsumer = file(
  "features/admin-auth/utils/options.test.ts",
  [
    'import { adminGoogleEmailKey } from "../constants";',
    'enum AdminAuthEnvKey { GoogleClientId = "GOOGLE_CLIENT_ID", GoogleClientSecret = "GOOGLE_CLIENT_SECRET", NextAuthSecret = "NEXTAUTH_SECRET", NextAuthUrl = "NEXTAUTH_URL" }',
    "declare const vi: { stubEnv(key: string, value: string): void };",
    'vi.stubEnv(AdminAuthEnvKey.GoogleClientId, "client");',
    'vi.stubEnv(AdminAuthEnvKey.GoogleClientSecret, "secret");',
    'vi.stubEnv(AdminAuthEnvKey.NextAuthSecret, "session");',
    'vi.stubEnv(AdminAuthEnvKey.NextAuthUrl, "https://example.com");',
    'vi.stubEnv(adminGoogleEmailKey, "owner@example.com");',
  ].join("\n"),
);
const independent = file(
  "features/payment/constants/index.ts",
  'export const adminGoogleEmailKey = "ADMIN_GOOGLE_EMAIL";',
);
const secondArgument = file(
  "features/editor/utils/other.spec.ts",
  [
    'enum EditorMode { Grid = "grid", List = "list" }',
    'const editorModeDetail = "detail";',
    "declare const configure: (name: string, value: string) => void;",
    'configure(EditorMode.Grid, "anything");',
    'configure(EditorMode.List, "anything");',
    'configure("something", editorModeDetail);',
  ].join("\n"),
);
const unrelated = file(
  "features/other/utils/inputs.mock.ts",
  [
    'enum Provider { Google = "google", Microsoft = "microsoft" }',
    'const otherProvider = "other";',
    "declare const login: (provider: string) => void;",
    "login(Provider.Google);",
    "login(Provider.Microsoft);",
    "login(otherProvider);",
  ].join("\n"),
);
const oneEnumMember = file(
  "features/editor/utils/one-member.test.ts",
  [
    'enum EditorState { Ready = "ready", Failed = "failed" }',
    'const editorStatePending = "pending";',
    "declare const processState: (state: string) => void;",
    "processState(EditorState.Ready);",
    "processState(editorStatePending);",
  ].join("\n"),
);

const tester = new CwdAwareRuleTester({
  languageOptions: {
    parser: tsParser,
    ecmaVersion: 2022,
    sourceType: "module",
    parserOptions: { projectService: true, tsconfigRootDir: root },
  },
});

void describe("Known, fixed sets of two or more related string or numeric values MUST use a shared TypeScript `enum`, even if each value appears only once.", () => {
  tester.run("prefer-enum: mixed enum and imported constant in one call-slot domain", preferEnumRule, {
    valid: [mixedConsumer, independent, secondArgument, unrelated, oneEnumMember],
    invalid: [
      {
        ...mixedConstant,
        errors: [{ message: /standalone constant used alongside an existing TypeScript enum/ }],
      },
    ],
  });
});
