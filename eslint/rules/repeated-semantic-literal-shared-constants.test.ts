import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, ruleTester } from "../rule-tester";
import { repeatedSemanticLiteralRule } from "./repeated-semantic-literal";

const root = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-shared-constant-reuse-")));
process.chdir(root);

function file(relative: string, code: string): { filename: string; code: string } {
  const filename = path.join(root, "src", relative);
  mkdirSync(path.dirname(filename), { recursive: true });
  writeFileSync(filename, code);
  return { filename, code };
}

const firstTest = file(
  "features/admin-auth/utils/options.test.ts",
  'const fixtureEmail = "owner@example.com"; const fixtureOtherEmail = "other@example.com"; consume(fixtureEmail, fixtureOtherEmail);',
);
const secondTest = file(
  "features/admin-auth/utils/session.spec.ts",
  'const fixtureEmail = "owner@example.com"; const fixtureOtherEmail = "other@example.com"; consume(fixtureEmail, fixtureOtherEmail);',
);
const otherFolderTest = file(
  "features/admin-auth/other/another.test.ts",
  'const fixtureEmail = "owner@example.com"; consume(fixtureEmail);',
);
const productionA = file("features/orders/utils/order-a.ts", "const retryDelayMs = 250; consume(retryDelayMs);");
const productionB = file("features/orders/handlers/order-b.ts", "const retryDelayMs = 250; consume(retryDelayMs);");
const productionTest = file("features/orders/utils/retry.test.ts", "const retryDelayMs = 250; consume(retryDelayMs);");
const productionCanonical = file(
  "features/admin-auth/constants/index.ts",
  'export const fixtureToken = "shared-auth-token";',
);
const productionDuplicate = file(
  "features/admin-auth/utils/token.ts",
  'const fixtureToken = "shared-auth-token"; consume(fixtureToken);',
);
const testDuplicate = file(
  "features/admin-auth/utils/token.test.ts",
  'const fixtureToken = "shared-auth-token"; consume(fixtureToken);',
);
const productionReuse = file(
  "features/admin-auth/utils/token-consumer.ts",
  'import { fixtureToken } from "../constants"; consume(fixtureToken);',
);
const globalCanonical = file("constants/index.ts", 'export const apiHostname = "example.net";');
const globalSource = file(
  "features/payments/utils/request.ts",
  'const apiHostname = "example.net"; consume(apiHostname);',
);
const globalTest = file(
  "features/orders/utils/request.test.ts",
  'const apiHostname = "example.net"; consume(apiHostname);',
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
const unrelatedOwnersA = file("features/products/utils/limits.ts", "const timeoutMs = 100; consume(timeoutMs);");
const unrelatedOwnersB = file("features/checkout/utils/limits.ts", "const timeoutMs = 100; consume(timeoutMs);");
const configSource = file(
  "config/notifications/settings.ts",
  "const connectTimeoutMs = -10; consume(connectTimeoutMs);",
);
const configTest = file(
  "config/notifications/settings.test.ts",
  "const connectTimeoutMs = -10; consume(connectTimeoutMs);",
);
const unrelatedConfig = file("config/billing/settings.ts", "const connectTimeoutMs = -10; consume(connectTimeoutMs);");
const sharedNameSource = file("features/editor/utils/title.ts", 'const draftTitle = "Draft"; consume(draftTitle);');
const sharedNameTest = file("features/editor/utils/title.test.ts", 'const draftTitle = "Draft"; consume(draftTitle);');

void describe("Independently declared constants with the same name and value under one architectural owner MUST share a definition, regardless of which files consume them.", () => {
  ruleTester.run("repeated-semantic-literal: shared constants", repeatedSemanticLiteralRule, {
    valid: [
      productionCanonical,
      productionReuse,
      globalCanonical,
      unrelatedName,
      unrelatedFeature,
      changedValue,
      unrelatedOwnersA,
      unrelatedOwnersB,
      unrelatedConfig,
    ],
    invalid: [
      {
        ...firstTest,
        errors: [
          { message: /fixtureEmail has the same value in 3 files under features\/admin-auth/ },
          { message: /fixtureOtherEmail has the same value in 2 files under features\/admin-auth/ },
        ],
      },
      {
        ...secondTest,
        errors: [
          { message: /fixtureEmail has the same value in 3 files under features\/admin-auth/ },
          { message: /fixtureOtherEmail has the same value in 2 files under features\/admin-auth/ },
        ],
      },
      { ...otherFolderTest, errors: [{ message: /fixtureEmail has the same value in 3 files/ }] },
      { ...productionA, errors: [{ message: /retryDelayMs has the same value in 3 files/ }] },
      { ...productionB, errors: [{ message: /retryDelayMs has the same value in 3 files/ }] },
      { ...productionTest, errors: [{ message: /retryDelayMs has the same value in 3 files/ }] },
      {
        ...productionDuplicate,
        errors: [{ message: /Reuse fixtureToken from src\/features\/admin-auth\/constants\/index.ts/ }],
      },
      {
        ...testDuplicate,
        errors: [{ message: /Reuse fixtureToken from src\/features\/admin-auth\/constants\/index.ts/ }],
      },
      { ...globalSource, errors: [{ message: /Reuse apiHostname from src\/constants\/index.ts/ }] },
      { ...globalTest, errors: [{ message: /Reuse apiHostname from src\/constants\/index.ts/ }] },
      { ...configSource, errors: [{ message: /connectTimeoutMs has the same value in 2 files/ }] },
      { ...configTest, errors: [{ message: /connectTimeoutMs has the same value in 2 files/ }] },
      { ...sharedNameSource, errors: [{ message: /draftTitle has the same value in 2 files/ }] },
      { ...sharedNameTest, errors: [{ message: /draftTitle has the same value in 2 files/ }] },
    ],
  });
});
