import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, ruleTester } from "../rule-tester";
import { constantEnumReuseRule } from "./constant-enum-reuse";

const root = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-constant-enum-reuse-")));
process.chdir(root);

function file(relative: string, code: string): { filename: string; code: string } {
  const filename = path.join(root, "src", relative);
  mkdirSync(path.dirname(filename), { recursive: true });
  writeFileSync(filename, code);
  return { filename, code };
}

const original = file("features/alpha/constant.ts", 'export const original = "fixed-value";');
const duplicate = file("features/beta/constant.ts", 'export const differentName = "fixed-value";');
const valueEnum = file(
  "features/alpha/payment.ts",
  'export enum PaymentStatus { Pending = "pending", Completed = "completed", Failed = "failed" }',
);
const subset = file(
  "features/beta/order.ts",
  'export enum OrderStatus { Pending = "pending", Completed = "completed" }',
);
const duplicateEnum = file(
  "features/beta/payment-copy.ts",
  'export enum TotallyDifferentName { Failed = "failed", Pending = "pending", Completed = "completed" }',
);
const partial = file("features/beta/partial.ts", 'enum Partial { Pending = "pending", Refunded = "refunded" }');
const invalidMembers = file(
  "features/alpha/invalid-members.ts",
  'enum DuplicateMembers { First = "repeated-member-value", Second = "repeated-member-value" }',
);
const repeatedMember = file("features/beta/raw-const.ts", 'const rawPending = "pending";');
const repeatedMemberConst = file("features/gamma/raw-const.ts", 'const rawPendingAgain = "pending";');
const color = file("features/alpha/color.ts", 'const baseColor = "#0f0915";');
const duplicateColor = file("features/beta/color.ts", 'const redundantColor = "hsl(270 40% 6%)";');
const numerics = file("features/alpha/numeric.ts", "const left = 2; const right = 2;");
const numericEnum = file("features/alpha/steps.ts", "enum Steps { Start, Middle, End = 5 }");
const numericEnumCopy = file("features/beta/steps-copy.ts", "enum Different { End = 5, Start = 0, Middle = 1 }");
const frameworkA = file("app/icon.tsx", 'export const contentType = "image/png";');
const frameworkB = file("app/apple-icon.tsx", 'export const contentType = "image/png";');
const unrelated = file("features/alpha/independent.ts", 'const uniqueToken = "unique-token";');

void describe("Identical string values declared as `const` MUST reuse one canonical `const` definition project-wide; numbers only require reuse when their typed contract proves identity.", () => {
  ruleTester.run("constant-enum-reuse: constants", constantEnumReuseRule, {
    valid: [original, repeatedMember, color, numerics, frameworkA, frameworkB, unrelated],
    invalid: [
      { ...duplicate, errors: [{ message: /Constant differentName duplicates original/ }] },
      { ...repeatedMemberConst, errors: [{ message: /Constant rawPendingAgain duplicates rawPending/ }] },
      { ...duplicateColor, errors: [{ message: /Constant redundantColor duplicates baseColor/ }] },
    ],
  });
});

void describe("Two complete TypeScript enums with identical member names and values MUST reuse one canonical enum.", () => {
  ruleTester.run("constant-enum-reuse: identical enums", constantEnumReuseRule, {
    valid: [valueEnum, subset, partial, numericEnum],
    invalid: [
      { ...duplicateEnum, errors: [{ message: /Enum TotallyDifferentName is identical to PaymentStatus/ }] },
      { ...numericEnumCopy, errors: [{ message: /Enum Different is identical to Steps/ }] },
    ],
  });
});

void describe("Each member of a TypeScript enum MUST have a unique value; duplicate values within one enum are forbidden.", () => {
  ruleTester.run("constant-enum-reuse: duplicate members", constantEnumReuseRule, {
    valid: [valueEnum],
    invalid: [{ ...invalidMembers, errors: [{ message: /Enum DuplicateMembers repeats the value of First/ }] }],
  });
});
