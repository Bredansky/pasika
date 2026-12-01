import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import tsParser from "@typescript-eslint/parser";
import { vi } from "vitest";
import { CwdAwareRuleTester, describe } from "../rule-tester";
import { preferEnumRule } from "./prefer-enum";

vi.setConfig({ testTimeout: 20_000 });
const root = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-enum-file-parity-")));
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
    compilerOptions: { noEmit: true, target: "ES2022", module: "ESNext", moduleResolution: "Bundler" },
    include: ["src/**/*"],
  }),
);

const production = file("features/admin-auth/utils/session.ts", 'export const sessionStatusPending = "pending";');
const testFile = file("features/admin-auth/utils/session.test.ts", 'export const sessionStatusApproved = "approved";');
const specFile = file("features/admin-auth/utils/session.spec.ts", 'export const sessionStatusRejected = "rejected";');
const mockFile = file("features/admin-auth/utils/session.mock.ts", 'export const sessionStatusExpired = "expired";');
const unrelated = file("features/payments/utils/session.mock.ts", 'export const sessionStatusCanceled = "canceled";');

const tester = new CwdAwareRuleTester({
  languageOptions: {
    parser: tsParser,
    ecmaVersion: 2022,
    sourceType: "module",
    parserOptions: { projectService: true, tsconfigRootDir: root },
  },
});

const diagnostic = {
  message: /Related named constants in the sessionStatus domain must be members of one TypeScript enum/,
};

void describe("Known, fixed sets of two or more related string or numeric values MUST use a shared TypeScript `enum`, even if each value appears only once.", () => {
  tester.run("prefer-enum: test/spec/mock filenames do not change enforcement", preferEnumRule, {
    valid: [unrelated],
    invalid: [production, testFile, specFile, mockFile].map((entry) => ({
      ...entry,
      errors: [diagnostic],
    })),
  });
});
