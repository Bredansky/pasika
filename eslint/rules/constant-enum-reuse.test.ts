import path from "node:path";
import tsParser from "@typescript-eslint/parser";
import { Linter } from "eslint";
import ts from "typescript";
import { expect, it } from "vitest";
import { fixtureProgram } from "../project/fixture-program";
import { buildRepositorySources } from "../project/repository-sources";
import { describe, fixtureRuleTester } from "../rule-tester";
import { createConstantEnumReuseRule } from "./constant-enum-reuse";

const root = path.resolve("/__pasika_fixture__");
const files = new Map<string, string>();
const ruleTester = fixtureRuleTester(root);

function projectFile(relative: string, code: string): { filename: string; code: string } {
  const filename = path.join(root, relative);
  files.set(filename, code);
  return { filename, code };
}

function file(relative: string, code: string): { filename: string; code: string } {
  return projectFile(path.join("src", relative), code);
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
  'export enum PaymentStatus { Failed = "failed", Pending = "pending", Completed = "completed" }',
);
const colorEnum = file("features/alpha/color-enum.ts", 'enum ThemeColor { Ink = "#112233", Shade = "#0f0915" }');
const normalizedColorEnum = file(
  "features/beta/color-enum.ts",
  'enum AlternateThemeColor { Shade = "hsl(270 40% 6%)", Ink = "rgb(17,34,51)" }',
);
const independentSameShape = file(
  "features/beta/independent-enum.ts",
  'export enum TotallyDifferentName { Failed = "failed", Pending = "pending", Completed = "completed" }',
);
const testEnum = file(
  "features/tests/enum.test.ts",
  'enum TestDirection { Left = "distinct-test-left", Right = "distinct-test-right" }',
);
const anotherTestEnum = file(
  "features/tests/enum-copy.test.ts",
  'enum OtherTestDirection { Right = "distinct-test-right", Left = "distinct-test-left" }',
);
const partial = file("features/beta/partial.ts", 'enum Partial { Pending = "pending", Refunded = "refunded" }');
const equalValueMembers = file(
  "features/alpha/invalid-members.ts",
  'enum DuplicateMembers { First = "repeated-member-value", Second = "repeated-member-value" }',
);
const repeatedMember = file("features/beta/raw-const.ts", 'const rawPending = "pending";');
const repeatedMemberConst = file("features/gamma/raw-const.ts", 'const rawPendingAgain = "pending";');
const singleMemberEnum = file("features/alpha/single-enum.ts", 'enum SingleStatus { Only = "one-enum-value" }');
const distinctSingleMemberEnum = file(
  "features/beta/single-distinct.ts",
  'enum OtherStatus { Other = "one-enum-value" }',
);
const duplicateSingleMemberEnum = file(
  "features/beta/single-enum-copy.ts",
  'enum RenamedStatus { Only = "one-enum-value" }',
);
const singleMemberConst = file("features/gamma/single-enum-const.ts", 'const totallyDifferentName = "one-enum-value";');
const testFixtureUsingEnumValue = file(
  "features/tests/single-enum-value.test.ts",
  'const testOnlyValue = "one-enum-value";',
);
const color = file("features/alpha/color.ts", 'const baseColor = "#0f0915";');
const duplicateColor = file("features/beta/color.ts", 'const redundantColor = "hsl(270 40% 6%)";');
const sameScope = file(
  "features/alpha/same-scope.ts",
  'const firstToken = "local-value", secondToken = "local-value";',
);
const sameScopeColor = file(
  "features/alpha/same-scope-color.ts",
  'const ink = "#112233", matchingInk = "rgb(17,34,51)";',
);
const separateStatements = file(
  "features/alpha/separate-statements.ts",
  'const siteHomePath = "/"; const anotherPath = "/";',
);
const sameScopeEnumMember = file(
  "features/alpha/enum-member.ts",
  'enum Path { home = "/", about = "/another-route" } const home = "/";',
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
  'enum Path { home = "/different-domain-route", about = "/another-domain-route" } const separator = "/different-domain-route";',
);
const cursorGlyphEnum = file("features/site-effects/cursor-glyph.ts", 'enum CursorGlyph { Star = "*", Tilde = "~" }');
const robotsWildcard = file("features/seo/robots.ts", 'const robotsAllUserAgents = "*";');
const cursorTilde = file("features/site-effects/tilde.ts", 'const cursorTilde = "~";');
const separateCssRoles = file(
  "features/alpha/different-css-properties.ts",
  'const overflowHidden = "hidden"; const visibilityHidden = "hidden"; const style: CSSProperties = { overflow: overflowHidden }; element.style.visibility = visibilityHidden;',
);
const separateTableColumns = file(
  "features/alpha/different-table-columns.ts",
  'const chestS = "36 inches"; const sleeveXl = "36 inches"; const sizeRows = [["S", chestS, 2, 3], ["XL", 1, 2, sleeveXl]];',
);
const importedCssDefinitions = file(
  "features/alpha/imported-css.ts",
  'export const overflowVisible = "visible"; export const visibilityVisible = "visible";',
);
const importedCssConsumer = file(
  "features/beta/imported-css-consumer.ts",
  'import { overflowVisible, visibilityVisible } from "../alpha/imported-css"; const style: CSSProperties = { overflow: overflowVisible, visibility: visibilityVisible };',
);
const fixtureInFirstTest = file("features/tests/first.test.ts", 'const firstFixture = "independent-fixture";');
const fixtureInSecondTest = file("features/tests/second.test.ts", 'const secondFixture = "independent-fixture";');
const unrelatedRuntimeFixture = file("features/tests/runtime.ts", 'const runtimeValue = "independent-fixture";');
const duplicateWithinTest = file(
  "features/tests/duplicate.test.ts",
  'const firstFixture = "duplicate-fixture"; const secondFixture = "duplicate-fixture";',
);
const sameCssRole = file(
  "features/alpha/same-css-property.ts",
  'const overflowClipFirst = "clip"; const overflowClipSecond = "clip"; const first: CSSProperties = { overflow: overflowClipFirst }; const second: CSSProperties = { overflow: overflowClipSecond };',
);
const sameTableColumn = file(
  "features/alpha/same-table-column.ts",
  'const firstColumnValue = "table-item"; const secondColumnValue = "table-item"; const rows = [[firstColumnValue], [secondColumnValue]];',
);
const sameFileDuplicateEnums = file(
  "features/alpha/same-file-enums.ts",
  'enum FirstEnum { Alpha = "alpha-same", Beta = "beta-same" } enum SecondEnum { Beta = "beta-same", Alpha = "alpha-same" }',
);
const globalEnum = file(
  "features/alpha/global-enum.ts",
  'export enum SharedRoute { Landing = "/landing-unique-global", Checkout = "/checkout-unique-global" }',
);
const globalEnumMemberConst = file(
  "features/beta/global-enum-member.ts",
  'export const landing = "/landing-unique-global";',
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
const frameworkC = file("app/opengraph-image.tsx", 'export const contentType = "image/png";');
const frameworkD = file("app/twitter-image.tsx", 'export const contentType = "image/png";');
const metadataDuplicateA = file("app/banner.tsx", 'export const contentType = "image/png";');
const metadataDuplicateB = file("app/brand-logo.tsx", 'export const contentType = "image/png";');
const unrelated = file("features/alpha/independent.ts", 'const uniqueToken = "unique-token";');
const rootConstant = projectFile("project-settings.ts", 'export const rootToken = "root-only-token";');
const rootDuplicate = file("features/alpha/root-copy.ts", 'const rootCopy = "root-only-token";');
const nestedOutsideSrc = projectFile("scripts/reusable.ts", 'export const scriptToken = "outside-src-token";');
const nestedOutsideSrcCopy = file("features/alpha/script-copy.ts", 'const scriptCopy = "outside-src-token";');
const rootEnum = projectFile("root-modes.ts", 'enum RootMode { On = "root-enum-on", Off = "root-enum-off" }');
const rootEnumConst = file("features/alpha/root-enum-const.ts", 'const unrelatedName = "root-enum-on";');
const rootEnumCopy = file(
  "features/alpha/root-enum-copy.ts",
  'enum RenamedRootMode { Off = "root-enum-off", On = "root-enum-on" }',
);
const rootDuplicateFirst = projectFile("a-root.ts", 'const firstRoot = "root-to-root-repeat";');
const rootDuplicateSecond = projectFile("z-root.ts", 'const secondRoot = "root-to-root-repeat";');
projectFile("dist/generated.ts", 'enum GeneratedOnly { Hidden = "generated-output-string" }');
const generatedValue = file("features/alpha/generated-value.ts", 'const generatedValue = "generated-output-string";');
projectFile("node_modules/vendor/index.ts", 'enum VendorOnly { Hidden = "dependency-owned-string" }');
const vendorValue = file("features/alpha/vendor-value.ts", 'const vendorValue = "dependency-owned-string";');

const repository = buildRepositorySources(root, files);
const constantEnumReuseRule = createConstantEnumReuseRule(() => repository);

void describe("Equal string values alone MUST NOT force independent constants or test fixtures to reuse one declaration.", () => {
  ruleTester.run("constant-enum-reuse: independent strings", constantEnumReuseRule, {
    valid: [
      original,
      duplicate,
      color,
      duplicateColor,
      separateEnumDomains,
      globalEnum,
      globalEnumMemberConst,
      sameScope,
      sameScopeColor,
      sameScopeEnumMember,
      enumMemberDifferentCase,
      equalEnumValueUnrelatedConst,
      separateStatements,
      separateScopes,
      separateCssRoles,
      separateTableColumns,
      importedCssDefinitions,
      importedCssConsumer,
      sameCssRole,
      sameTableColumn,
      fixtureInFirstTest,
      fixtureInSecondTest,
      unrelatedRuntimeFixture,
      duplicateWithinTest,
      numerics,
      frameworkA,
      frameworkB,
      unrelated,
      rootConstant,
      rootDuplicate,
      nestedOutsideSrc,
      nestedOutsideSrcCopy,
      rootEnum,
      rootEnumConst,
      rootDuplicateFirst,
      rootDuplicateSecond,
      generatedValue,
      vendorValue,
      repeatedMember,
      repeatedMemberConst,
      singleMemberConst,
      testFixtureUsingEnumValue,
      cursorGlyphEnum,
      cursorTilde,
      robotsWildcard,
    ],
    invalid: [],
  });
});

void describe("Two complete TypeScript enums with identical value sets MUST reuse one canonical enum throughout the project.", () => {
  ruleTester.run("constant-enum-reuse: identical enums", constantEnumReuseRule, {
    valid: [valueEnum, subset, partial, numericEnum, anotherTestEnum, singleMemberEnum, colorEnum],
    invalid: [
      {
        ...duplicateEnum,
        errors: [{ message: /Enum PaymentStatus has the same complete value set as PaymentStatus/ }],
      },
      {
        ...independentSameShape,
        errors: [{ message: /Enum TotallyDifferentName has the same complete value set as PaymentStatus/ }],
      },
      {
        ...sameFileDuplicateEnums,
        errors: [{ message: /Enum SecondEnum has the same complete value set as FirstEnum/ }],
      },
      { ...numericEnumCopy, errors: [{ message: /Enum Different has the same complete value set as Steps/ }] },
      {
        ...testEnum,
        errors: [{ message: /Enum TestDirection has the same complete value set as OtherTestDirection/ }],
      },
      {
        ...distinctSingleMemberEnum,
        errors: [{ message: /Enum OtherStatus has the same complete value set as SingleStatus/ }],
      },
      {
        ...duplicateSingleMemberEnum,
        errors: [{ message: /Enum RenamedStatus has the same complete value set as SingleStatus/ }],
      },
      { ...rootEnumCopy, errors: [{ message: /Enum RenamedRootMode has the same complete value set as RootMode/ }] },
      {
        ...normalizedColorEnum,
        errors: [{ message: /Enum AlternateThemeColor has the same complete value set as ThemeColor/ }],
      },
    ],
  });
});

void describe("enum member aliases", () => {
  ruleTester.run("constant-enum-reuse: member aliases", constantEnumReuseRule, {
    valid: [valueEnum, equalValueMembers],
    invalid: [],
  });
});

void describe("Next.js image metadata files (`icon`, `apple-icon`, `opengraph-image`, and `twitter-image` under `app/`) MAY each declare their own named `contentType` constant. These are independent framework metadata exports, so identical MIME values in separate image routes MUST NOT trigger cross-file constant reuse.", () => {
  ruleTester.run("constant-enum-reuse: next image metadata", constantEnumReuseRule, {
    valid: [frameworkA, frameworkB, frameworkC, frameworkD, metadataDuplicateA, metadataDuplicateB],
    invalid: [],
  });
});

function lintTypedStrings(sourceFiles: Record<string, string>, entry: string): string[] {
  const project = path.resolve("/__pasika_string_domains__");
  const sources = new Map(
    Object.entries(sourceFiles).map(([relative, code]) => [path.join(project, "src", relative), code]),
  );
  const program = fixtureProgram(project, sources, {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    types: [],
  });
  const typedRepository = buildRepositorySources(project, sources);
  const filename = path.join(project, "src", entry);
  const typedRule = createConstantEnumReuseRule(() => typedRepository);
  return new Linter({ cwd: project })
    .verify(
      sources.get(filename) ?? "",
      [
        {
          files: ["**/*.ts"],
          languageOptions: { parser: tsParser, parserOptions: { programs: [program] } },
          plugins: { pasika: { rules: { "constant-enum-reuse": typedRule } } },
          rules: { "pasika/constant-enum-reuse": "error" },
        },
      ],
      { filename },
    )
    .map((item) => item.message);
}

void describe("Equal string constants MUST reuse one canonical definition only when a shared typed semantic domain proves their identity; matching text alone MUST NOT force extraction or cross-module imports.", () => {
  it("reports duplicates under one shared domain but leaves a second typed domain alone", () => {
    const sourceFiles = {
      "contracts.ts":
        'export type PadCharacter = "0" | " "; export type TokenValue = "0" | "x"; export function pad(_value: PadCharacter) {} export function token(_value: TokenValue) {}',
      "constants/pad.ts": 'export const timerPad = "0";',
      "consumer.ts":
        'import { timerPad } from "./constants/pad"; import { pad, token } from "./contracts"; const duplicatePad = "0"; const otherToken = "0"; pad(timerPad); pad(duplicatePad); token(otherToken);',
    };
    expect(lintTypedStrings(sourceFiles, "consumer.ts")).toEqual([
      expect.stringContaining('Reuse timerPad from src/constants/pad.ts instead of redefining "0"'),
    ]);
    expect(lintTypedStrings(sourceFiles, "constants/pad.ts")).toEqual([]);
  });

  it("preserves equal timer padding and video defaults across independent contracts", () => {
    const sourceFiles = {
      "timer.ts":
        'type PadCharacter = "0" | " "; declare function pad(value: PadCharacter): void; const timerPad = "0"; pad(timerPad);',
      "video.ts":
        'type VideoFallback = "0" | "unknown"; declare function fallback(value: VideoFallback): void; const videoFallback = "0"; fallback(videoFallback);',
    };
    expect(lintTypedStrings(sourceFiles, "timer.ts")).toEqual([]);
    expect(lintTypedStrings(sourceFiles, "video.ts")).toEqual([]);
  });

  it("does not require equal untyped strings to share a global constant", () => {
    const sourceFiles = {
      "timer.ts": 'const timerPad = "0"; export function timer() { return timerPad; }',
      "video.ts": 'const videoFallback = "0"; export function video() { return videoFallback; }',
    };
    expect(lintTypedStrings(sourceFiles, "timer.ts")).toEqual([]);
    expect(lintTypedStrings(sourceFiles, "video.ts")).toEqual([]);
  });
});

void describe("A string `const` MUST NOT be forced to reuse a matching TypeScript enum member solely because its literal value is equal; a proven shared semantic contract is required.", () => {
  it("does not mistake equal literals for enum domain membership", () => {
    const sourceFiles = {
      "contract.ts":
        'export enum SyncState { Idle = "idle", Active = "active" } export function setState(_status: SyncState) {}',
      "consumer.ts":
        'import { SyncState, setState } from "./contract"; const rawIdle = "idle"; setState(SyncState.Idle); setState(rawIdle);',
    };
    expect(lintTypedStrings(sourceFiles, "consumer.ts")).toEqual([]);
  });
});
