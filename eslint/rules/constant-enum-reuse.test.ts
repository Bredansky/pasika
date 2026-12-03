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
const equalValueMembers = file(
  "features/alpha/invalid-members.ts",
  'enum DuplicateMembers { First = "repeated-member-value", Second = "repeated-member-value" }',
);
const repeatedMember = file("features/beta/raw-const.ts", 'const rawPending = "pending";');
const repeatedMemberConst = file("features/gamma/raw-const.ts", 'const rawPendingAgain = "pending";');
const color = file("features/alpha/color.ts", 'const baseColor = "#0f0915";');
const duplicateColor = file("features/beta/color.ts", 'const redundantColor = "hsl(270 40% 6%)";');
const sameScope = file(
  "features/alpha/same-scope.ts",
  'const firstToken = "local-value", secondToken = "local-value";',
);
const sameScopeColor = file(
  "features/alpha/same-scope-color.ts",
  'const ink = "#0f0915", matchingInk = "hsl(270 40% 6%)";',
);
const separateStatements = file(
  "features/alpha/separate-statements.ts",
  'const siteHomePath = "/"; const anotherPath = "/";',
);
const sameScopeEnumMember = file(
  "features/alpha/enum-member.ts",
  'enum Path { home = "/", about = "/" } const home = "/";',
);
const enumMemberDifferentCase = file(
  "features/alpha/enum-member-case.ts",
  'enum Path { Home = "/", About = "/about" } const home = "/";',
);
const separateEnumDomains = file(
  "features/alpha/separate-enums.ts",
  'enum Path { home = "/", about = "/" } enum Chars { thatsJustASlashNotAPath = "/", dash = "-" }',
);
const equalEnumValueUnrelatedConst = file(
  "features/alpha/unrelated-const-enum.ts",
  'enum Path { home = "/", about = "/" } const separator = "/";',
);
const separateCssRoles = file(
  "features/alpha/different-css-properties.ts",
  'const overflowHidden = "hidden"; const visibilityHidden = "hidden"; const style: CSSProperties = { overflow: overflowHidden }; element.style.visibility = visibilityHidden;',
);
const separateTableColumns = file(
  "features/alpha/different-table-columns.ts",
  'const chestS = "36 inches"; const sleeveXl = "36 inches"; const sizeRows = [["S", chestS, 2, 3], ["XL", 1, 2, sleeveXl]];',
);
const sameCssRole = file(
  "features/alpha/same-css-property.ts",
  'const overflowHiddenFirst = "hidden"; const overflowHiddenSecond = "hidden"; const first: CSSProperties = { overflow: overflowHiddenFirst }; const second: CSSProperties = { overflow: overflowHiddenSecond };',
);
const sameTableColumn = file(
  "features/alpha/same-table-column.ts",
  'const firstColumnValue = "table-item"; const secondColumnValue = "table-item"; const rows = [[firstColumnValue], [secondColumnValue]];',
);
const sameFileDuplicateEnums = file(
  "features/alpha/same-file-enums.ts",
  'enum FirstEnum { Alpha = "alpha-same", Beta = "beta-same" } enum SecondEnum { Beta = "beta-same", Alpha = "alpha-same" }',
);
const separateScopes = file(
  "features/alpha/separate-scopes.ts",
  'function first() { const localOne = "scope-value"; return localOne; } function second() { const localTwo = "scope-value"; return localTwo; }',
);
const numerics = file("features/alpha/numeric.ts", "const left = 2; const right = 2;");
const numericEnum = file("features/alpha/steps.ts", "enum Steps { Start, Middle, End = 5 }");
const numericEnumCopy = file("features/beta/steps-copy.ts", "enum Different { End = 5, Start = 0, Middle = 1 }");
const frameworkA = file("app/icon.tsx", 'export const contentType = "image/png";');
const frameworkB = file("app/apple-icon.tsx", 'export const contentType = "image/png";');
const unrelated = file("features/alpha/independent.ts", 'const uniqueToken = "unique-token";');

void describe("Identical string values declared as `const` in the same lexical scope MUST reuse one canonical `const` definition, including across separate declarations, unless their consumers prove distinct semantic roles (such as separate CSS properties or table columns); unrelated scopes and files do not require reuse.", () => {
  ruleTester.run("constant-enum-reuse: constants", constantEnumReuseRule, {
    valid: [
      original,
      duplicate,
      repeatedMember,
      repeatedMemberConst,
      color,
      duplicateColor,
      separateEnumDomains,
      equalEnumValueUnrelatedConst,
      separateCssRoles,
      separateTableColumns,
      separateScopes,
      numerics,
      frameworkA,
      frameworkB,
      unrelated,
    ],
    invalid: [
      { ...sameScope, errors: [{ message: /Constant secondToken duplicates firstToken/ }] },
      { ...separateStatements, errors: [{ message: /Reuse siteHomePath/ }] },
      { ...sameCssRole, errors: [{ message: /Reuse overflowHiddenFirst/ }] },
      { ...sameTableColumn, errors: [{ message: /Reuse firstColumnValue/ }] },
      { ...sameScopeColor, errors: [{ message: /Constant matchingInk duplicates ink/ }] },
    ],
  });
});

void describe("A string `const` whose name matches an enum member ignoring case and whose value matches within the same lexical scope MUST reuse that enum member; another enum with an equal value alone does not establish reusable identity.", () => {
  ruleTester.run("constant-enum-reuse: enum member reuse", constantEnumReuseRule, {
    valid: [separateEnumDomains, equalEnumValueUnrelatedConst],
    invalid: [
      { ...sameScopeEnumMember, errors: [{ message: /Reuse Path.home/ }] },
      { ...enumMemberDifferentCase, errors: [{ message: /Reuse Path.Home/ }] },
    ],
  });
});

void describe("Two complete TypeScript enums with identical member names and values declared in the same lexical scope MUST reuse one canonical enum; independent scopes or modules do not require reuse.", () => {
  ruleTester.run("constant-enum-reuse: identical enums", constantEnumReuseRule, {
    valid: [valueEnum, subset, partial, numericEnum, duplicateEnum, numericEnumCopy],
    invalid: [{ ...sameFileDuplicateEnums, errors: [{ message: /Enum SecondEnum is identical to FirstEnum/ }] }],
  });
});

void describe("Different members of one TypeScript enum MAY share the same runtime value; equality alone does not establish identity between independent enums.", () => {
  ruleTester.run("constant-enum-reuse: member aliases", constantEnumReuseRule, {
    valid: [valueEnum, equalValueMembers],
    invalid: [],
  });
});
