import path from "node:path";
import tsParser from "@typescript-eslint/parser";
import { Linter } from "eslint";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import { projectFixture } from "../rule-tester";
import { applicationStructure } from "../rules/application-structure";
import { projectRule } from "../rules/project-rule";
import { fixtureProgram } from "./fixture-program";
import type { ExportKind } from "./parse-module";
import { refineProjectIndexWithTypes } from "./typed-export-kinds";
import type { ProjectIndex } from "./index";

vi.setConfig({ testTimeout: 20_000 });

const root = path.resolve("/__pasika_typed_kinds_fixture__");
const srcRoot = path.join(root, "src");
const file = (relativePath: string): string => path.join(srcRoot, relativePath);

const sources: Record<string, string> = {
  "shared/fake-zod.ts": 'export const z = { string: () => "not a schema" };\n',
  "shared/custom-schema.ts":
    'import type { ZodType } from "zod"; interface CustomSchema extends ZodType<string> {} export declare const customSchema: CustomSchema;\n',
  "shared/complex-schemas.ts":
    'import type { ZodType } from "zod"; export declare const unionSchema: ZodType<string> | ZodType<number>; export declare const intersectSchema: ZodType<string> & { readonly extra: string }; export declare const mixedUnion: ZodType<string> | string;\n',
  "constants/retry-delay.ts": "export const retryDelay = 3;\n",
  "schemas/base.ts": 'import { z } from "zod";\nexport const baseSchema = z.string();\n',
  "schemas/derived.ts": [
    'import * as zod from "zod";',
    'import { z } from "zod";',
    'import { baseSchema } from "./base";',
    "export const derivedSchema = baseSchema.optional();",
    "export const objectSchema = z.object({}).extend({ name: z.string() });",
    "export const regexSchema = z.string().regex(/date/);",
    "export const futureSchema = z.brandNewFactory().unseenFutureMethod();",
    "export const namespaceSchema = zod.object({});",
    "export const coerceSchema = z.coerce.number();",
  ].join("\n"),
  "schemas/results.ts": [
    'import { z } from "zod";',
    "declare const input: unknown;",
    "function makeAny(): any { return 1; }",
    "function makeUnknown(): unknown { return 1; }",
    "export const parsedSchema = z.string().parse(input);",
    'export const optionsSchema = z.enum(["a", "b"]).options;',
    "export const shapeSchema = z.object({}).shape;",
    "export const errorSchema = z.error();",
    "export const constructorSchema = z.ZodType;",
    "export const anySchema = makeAny();",
    "export const unknownSchema = makeUnknown();",
  ].join("\n"),
  "schemas/cross.ts": [
    'import { customSchema } from "../shared/custom-schema";',
    'import { intersectSchema, mixedUnion, unionSchema } from "../shared/complex-schemas";',
    "export const inheritedSchema = customSchema;",
    "export const combinedSchema = unionSchema;",
    "export const extendedSchema = intersectSchema;",
    "export const mixedSchema = mixedUnion;",
  ].join("\n"),
  "schemas/real.ts": 'import { z } from "zod";\nexport const userSchema = z.object({});\n',
  "schemas/profile.ts": 'import { z } from "zod";\nexport const profile = z.string();\n',
  "schemas/fake.ts": "export const fakeSchema = 1;\n",
  "schemas/lookalike.ts": 'import { z } from "../shared/fake-zod";\nexport const lookalikeSchema = z.string();\n',
  "schemas/alias.ts": 'import { z } from "zod";\nconst localSchema = z.string();\nexport { localSchema as renamed };\n',
  "schemas/fn.ts": "export const fakeSchema = () => 1;\n",
  "schemas/tsx-comp.tsx": "export const WidgetSchema = () => <div />;\n",
  "schemas/missing.ts": "export const missingSchema = 1;\n",
  "schemas/stale.ts": "export const staleSchema = 1;\n",
};

const zodDeclaration = [
  "export interface ZodType<T = unknown> {",
  "  optional(): ZodType<T | undefined>;",
  "  regex(value: RegExp): ZodType<T>;",
  "  min(value: number): ZodType<T>;",
  "  default(value: T): ZodType<T>;",
  "  extend(shape: Record<string, ZodType>): ZodType<T>;",
  "  unseenFutureMethod(): ZodType<T>;",
  "  parse(input: unknown): T;",
  "  readonly shape: Record<string, ZodType>;",
  "  readonly options: string[];",
  "}",
  "export interface ZodError { readonly issues: string[] }",
  "export declare const ZodType: { new (): ZodType };",
  "export declare const z: {",
  "  string(): ZodType<string>;",
  "  number(): ZodType<number>;",
  "  object(shape: Record<string, ZodType>): ZodType<object>;",
  "  enum(values: readonly string[]): ZodType<string>;",
  "  brandNewFactory(): ZodType<boolean>;",
  "  error(): ZodError;",
  "  ZodType: typeof ZodType;",
  "  coerce: { number(): ZodType<number> };",
  "};",
  "export declare const object: typeof z.object;",
].join("\n");

const programFiles = new Map<string, string>([
  [path.join(root, "node_modules/zod/index.d.ts"), zodDeclaration],
  ...Object.entries(sources)
    .filter(([relativePath]) => relativePath !== "schemas/missing.ts" && relativePath !== "schemas/stale.ts")
    .map(([relativePath, code]): [string, string] => [file(relativePath), code]),
  [file("schemas/stale.ts"), "export const staleSchema = z.string();\n"],
]);

const freshIndex = (): ProjectIndex => projectFixture(srcRoot, sources);
const program = fixtureProgram(root, programFiles, {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
});

const kindOf = (index: ProjectIndex, relativePath: string, name: string): ExportKind | undefined =>
  index.modules.get(file(relativePath))?.exports.find((entry) => entry.name === name)?.kind;

describe("typed export kinds", () => {
  it("uses real Zod types instead of the Schema suffix", () => {
    const index = refineProjectIndexWithTypes(freshIndex(), program);

    expect(kindOf(index, "schemas/real.ts", "userSchema")).toBe("schema");
    expect(kindOf(index, "schemas/profile.ts", "profile")).toBe("schema");
    expect(kindOf(index, "schemas/alias.ts", "renamed")).toBe("schema");
    expect(kindOf(index, "schemas/base.ts", "baseSchema")).toBe("schema");
    for (const name of [
      "derivedSchema",
      "objectSchema",
      "regexSchema",
      "futureSchema",
      "namespaceSchema",
      "coerceSchema",
    ]) {
      expect(kindOf(index, "schemas/derived.ts", name)).toBe("schema");
    }
    for (const name of [
      "parsedSchema",
      "optionsSchema",
      "shapeSchema",
      "errorSchema",
      "constructorSchema",
      "anySchema",
      "unknownSchema",
    ]) {
      expect(kindOf(index, "schemas/results.ts", name)).toBe("constant");
    }
    expect(kindOf(index, "schemas/cross.ts", "inheritedSchema")).toBe("schema");
    expect(kindOf(index, "schemas/cross.ts", "combinedSchema")).toBe("schema");
    expect(kindOf(index, "schemas/cross.ts", "extendedSchema")).toBe("schema");
    expect(kindOf(index, "schemas/cross.ts", "mixedSchema")).toBe("constant");
    expect(kindOf(index, "schemas/fake.ts", "fakeSchema")).toBe("constant");
    expect(kindOf(index, "schemas/lookalike.ts", "lookalikeSchema")).toBe("constant");
    expect(kindOf(index, "schemas/fn.ts", "fakeSchema")).toBe("function");
    expect(kindOf(index, "schemas/tsx-comp.tsx", "WidgetSchema")).toBe("component");
    expect(kindOf(index, "constants/retry-delay.ts", "retryDelay")).toBe("constant");
    expect(kindOf(index, "shared/fake-zod.ts", "z")).toBe("constant");
  });

  it("keeps syntactic kinds for files the program cannot type-check", () => {
    const index = refineProjectIndexWithTypes(freshIndex(), program);

    expect(kindOf(index, "schemas/missing.ts", "missingSchema")).toBe("schema");
    expect(kindOf(index, "schemas/stale.ts", "staleSchema")).toBe("schema");
  });

  it("caches the refined index per program and index", () => {
    const index = freshIndex();
    const first = refineProjectIndexWithTypes(index, program);
    expect(refineProjectIndexWithTypes(index, program)).toBe(first);
  });

  it("hands the refined index to project rules when typed parser services exist", () => {
    const index = freshIndex();
    const rule = projectRule(applicationStructure, () => index);
    const linter = new Linter({ configType: "flat", cwd: root });
    const verify = (relativePath: string): ReturnType<Linter["verify"]> =>
      linter.verify(
        sources[relativePath] ?? "",
        [
          {
            files: ["**/*.ts", "**/*.tsx"],
            languageOptions: {
              parser: tsParser,
              parserOptions: { programs: [program], tsconfigRootDir: root, ecmaFeatures: { jsx: true } },
            },
            plugins: { pasika: { rules: { "application-structure": rule } } },
            rules: { "pasika/application-structure": "error" },
          },
        ],
        { filename: file(relativePath) },
      );

    expect(verify("schemas/real.ts")).toEqual([]);
    expect(verify("schemas/profile.ts")).toEqual([]);
    expect(verify("schemas/fake.ts").map((message): string => message.message)).toEqual([
      "Move this file to a constants/ folder; schemas/ is reserved for constants.",
    ]);
  });
});
