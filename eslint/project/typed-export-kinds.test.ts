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
  "constants/retry-delay.ts": "export const retryDelay = 3;\n",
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
  "}",
  "export declare const z: {",
  "  string(): ZodType<string>;",
  "  object(shape: Record<string, ZodType>): ZodType<object>;",
  "};",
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
