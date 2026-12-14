import path from "node:path";
import tsParser from "@typescript-eslint/parser";
import ts from "typescript";
import { expect, it, vi } from "vitest";
import { fixtureProgram } from "../project/fixture-program";
import { CwdAwareRuleTester, describe } from "../rule-tester";
import { preferEnumRule } from "./prefer-enum";
import { semanticZodEnumMembers } from "./prefer-enum-zod";

vi.setConfig({ testTimeout: 40_000 });

const root = path.resolve("/__pasika_fixture__");
const files = new Map<string, string>();
const srcRoot = path.join(root, "src");

function source(relativePath: string, content: string): string {
  const filename = path.join(srcRoot, relativePath);
  files.set(filename, content);
  return filename;
}

const telegram = [
  'export const telegramInputMediaPhotoKind = "photo";',
  'export const telegramInputMediaDocumentKind = "document";',
  'export const telegramInputMediaAudioKind = "audio";',
  'export const telegramInputMediaVideoKind = "video";',
  'export const telegramProxyFileIdQueryKey = "file_id";',
].join("\n");

const telegramFile = source("constants/telegram.ts", telegram);
source("constants/index.ts", 'export * from "./telegram";');
const schema = [
  'import { z } from "zod";',
  'import { telegramInputMediaPhotoKind, telegramInputMediaVideoKind, telegramInputMediaDocumentKind, telegramInputMediaAudioKind } from "../constants";',
  "export const inputMediaSchema = z.enum([",
  "  telegramInputMediaPhotoKind, telegramInputMediaVideoKind,",
  "  telegramInputMediaDocumentKind, telegramInputMediaAudioKind,",
  "]);",
].join("\n");
source("schemas/telegram-api-payload.ts", schema);

// A semantic domain can be inferred across files without relying on names.
const arbitrary = source(
  "constants/unrelated.ts",
  [
    'export const alpha = "left";',
    'export const beta = "right";',
    'export const unmatched = "unmatched";',
    'export const sameA = "same";',
    'export const sameB = "same";',
    'export const partialA = "partial";',
    "export const untypedA = 3;",
    "export const untypedB = 5;",
    'export const shadowed = "original";',
  ].join("\n"),
);
source(
  "schemas/other.ts",
  [
    'import { z as schema } from "zod";',
    'import { alpha as first, beta as second, sameA, sameB, partialA, untypedA, untypedB, shadowed } from "../constants/unrelated";',
    "export const options = schema.enum([first, second]);",
    "export const duplicate = schema.enum([sameA, sameB]);",
    "export const notFullyResolved = schema.enum([partialA, missing]);",
    "export const nonStrings = schema.enum([untypedA, untypedB]);",
    "export const noImports = unrelated.enum([sameA, sameB]);",
    "export const plainData = [first, second];",
    'export function local() { const shadowed = "inner"; return schema.enum([shadowed, second]); }',
  ].join("\n"),
);

const diagnostic =
  "Constants used as alternatives in a Zod enum must be members of one TypeScript enum. " +
  "See docs/next-codebase-guide/rules/constants-rule.md";

void describe("Semantically detect closed Zod enum sets without relying on constant names.", () => {
  it("finds Telegram media alternatives and aliased imports without flagging partial or unrelated sets", () => {
    const program = fixtureProgram(
      root,
      files,
      { noEmit: true, moduleResolution: ts.ModuleResolutionKind.Bundler, module: ts.ModuleKind.ESNext },
      [
        telegramFile,
        arbitrary,
        path.join(srcRoot, "schemas/telegram-api-payload.ts"),
        path.join(srcRoot, "schemas/other.ts"),
      ],
    );
    const members = semanticZodEnumMembers(program, srcRoot);
    for (const name of [
      "telegramInputMediaPhotoKind",
      "telegramInputMediaVideoKind",
      "telegramInputMediaDocumentKind",
      "telegramInputMediaAudioKind",
    ]) {
      expect(members.has(`${telegramFile}:${name}`)).toBe(true);
    }
    for (const name of ["alpha", "beta"]) {
      expect(members.has(`${arbitrary}:${name}`)).toBe(true);
    }
    for (const name of [
      "telegramProxyFileIdQueryKey",
      "unmatched",
      "sameA",
      "sameB",
      "partialA",
      "untypedA",
      "untypedB",
      "shadowed",
    ]) {
      const filename = name.startsWith("telegram") ? telegramFile : arbitrary;
      expect(members.has(`${filename}:${name}`)).toBe(false);
    }
  });

  it("uses test, spec and mock modules as both Zod enum constant definitions and consumers", () => {
    const testValues = source(
      "features/admin-auth/fixtures/account.test.ts",
      'export const accepted = "accepted"; export const rejected = "rejected";',
    );
    const mockValues = source(
      "features/admin-auth/fixtures/account.mock.ts",
      'export const enabled = "enabled"; export const disabled = "disabled";',
    );
    const specConsumer = source(
      "features/admin-auth/schemas/account.spec.ts",
      [
        'import { z } from "zod";',
        'import { enabled, disabled } from "../fixtures/account.mock";',
        "export const accountSchema = z.enum([enabled, disabled]);",
      ].join("\n"),
    );
    const mockConsumer = source(
      "features/admin-auth/schemas/account.mock.ts",
      [
        'import { z } from "zod";',
        'import { accepted, rejected } from "../fixtures/account.test";',
        "export const accountSchema = z.enum([accepted, rejected]);",
      ].join("\n"),
    );
    const program = fixtureProgram(
      root,
      files,
      {
        noEmit: true,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        module: ts.ModuleKind.ESNext,
      },
      [testValues, mockValues, specConsumer, mockConsumer],
    );
    const members = semanticZodEnumMembers(program, srcRoot);
    const cases: [string, string][] = [
      [testValues, "accepted"],
      [testValues, "rejected"],
      [mockValues, "enabled"],
      [mockValues, "disabled"],
    ];
    for (const [file, name] of cases) {
      expect(members.has(`${file}:${name}`)).toBe(true);
    }
  });

  const program = fixtureProgram(root, files, {
    strict: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
  });

  const typedRuleTester = new CwdAwareRuleTester(
    {
      languageOptions: {
        parser: tsParser,
        ecmaVersion: 2022,
        sourceType: "module",
        parserOptions: { programs: [program], tsconfigRootDir: root },
      },
    },
    root,
  );

  typedRuleTester.run("prefer-enum: imported constants in a Zod closed set", preferEnumRule, {
    valid: [
      { filename: path.join(srcRoot, "schemas/telegram-api-payload.ts"), code: schema },
      { filename: path.join(srcRoot, "constants/index.ts"), code: 'export * from "./telegram";' },
    ],
    invalid: [
      {
        filename: telegramFile,
        code: telegram,
        errors: Array.from({ length: 4 }, () => ({ message: diagnostic })),
      },
    ],
  });
});
