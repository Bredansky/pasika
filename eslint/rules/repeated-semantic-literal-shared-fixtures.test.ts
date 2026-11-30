import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, ruleTester } from "../rule-tester";
import { repeatedSemanticLiteralRule } from "./repeated-semantic-literal";

const root = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-shared-test-fixtures-")));
process.chdir(root);

function file(relative: string, code: string): { filename: string; code: string } {
  const filename = path.join(root, "src", relative);
  mkdirSync(path.dirname(filename), { recursive: true });
  writeFileSync(filename, code);
  return { filename, code };
}

const first = file(
  "features/admin-auth/utils/options.test.ts",
  'const fixtureEmail = "owner@example.com"; const fixtureOtherEmail = "other@example.com"; consume(fixtureEmail, fixtureOtherEmail);',
);
const second = file(
  "features/admin-auth/utils/session.test.ts",
  'const fixtureEmail = "owner@example.com"; const fixtureOtherEmail = "other@example.com"; consume(fixtureEmail, fixtureOtherEmail);',
);
const canonical = file("features/admin-auth/constants/index.ts", 'export const fixtureToken = "shared-auth-token";');
const redundant = file(
  "features/admin-auth/utils/token.test.ts",
  'const fixtureToken = "shared-auth-token"; consume(fixtureToken);',
);
const reused = file(
  "features/admin-auth/utils/reused.test.ts",
  'import { fixtureToken } from "../constants"; consume(fixtureToken);',
);
const unrelatedName = file(
  "features/admin-auth/utils/unrelated.test.ts",
  'const fixtureUsername = "owner@example.com"; consume(fixtureUsername);',
);
const unrelatedFeature = file(
  "features/billing/utils/billing.test.ts",
  'const fixtureEmail = "owner@example.com"; consume(fixtureEmail);',
);
const changedValue = file(
  "features/admin-auth/utils/invalid-email.test.ts",
  'const fixtureEmail = "invalid@example.com"; consume(fixtureEmail);',
);
const differentFolder = file(
  "features/admin-auth/other/different.test.ts",
  'const fixtureEmail = "owner@example.com"; consume(fixtureEmail);',
);

void describe("Identically named and valued fixtures in sibling tests MUST reuse a shared definition; equal values in unrelated domains are not duplicates.", () => {
  ruleTester.run("repeated-semantic-literal: shared fixtures", repeatedSemanticLiteralRule, {
    valid: [canonical, reused, unrelatedName, unrelatedFeature, changedValue, differentFolder],
    invalid: [
      {
        ...first,
        errors: [
          { message: /fixtureEmail is defined in 2 sibling test files/ },
          { message: /fixtureOtherEmail is defined in 2 sibling test files/ },
        ],
      },
      {
        ...second,
        errors: [
          { message: /fixtureEmail is defined in 2 sibling test files/ },
          { message: /fixtureOtherEmail is defined in 2 sibling test files/ },
        ],
      },
      {
        ...redundant,
        errors: [{ message: /Reuse fixtureToken from src\/features\/admin-auth\/constants\/index.ts/ }],
      },
    ],
  });
});
