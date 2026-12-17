import path from "node:path";
import tsParser from "@typescript-eslint/parser";
import ts from "typescript";
import { fixtureProgram } from "../project/fixture-program";
import { CwdAwareRuleTester, describe } from "../rule-tester";
import { typeSchemaConstantsRule } from "./type-schema-constants";

const root = path.resolve("/__pasika_types_only_fixture__");
let fixtureIndex = 0;
const file = (name: string): string =>
  path.join(
    root,
    "src",
    name.replace(/(?=\.(?:test|spec)\.[cm]?[jt]sx?$|\.[cm]?[jt]sx?$)/u, `-${String(++fixtureIndex)}`),
  );
const typeViolation =
  "types/ files must contain only TypeScript type declarations and type-only imports or exports. " +
  "See docs/next-codebase-guide/rules/types-and-schemas-rule.md";

const cases = {
  valid: [
    { code: "export const profileSchema = 1;", filename: file("schemas/index.ts") },
    {
      code: "export interface User { name: string }\nexport type UserId = string;",
      filename: file("types/index.ts"),
    },
    {
      code: "import type { User } from './user'; export type Profile = { user: User };",
      filename: file("features/profile/types/index.ts"),
    },
    { code: 'export type * from "./user";', filename: file("types/index.ts") },
    { code: 'export { type User } from "./user";', filename: file("types/index.ts") },
    { code: 'import { type User } from "./user"; export type Profile = User;', filename: file("types/index.ts") },
    {
      code: 'export {}; declare module "next-auth" { interface Session { user?: { id: string } } }',
      filename: file("types/next-auth.ts"),
    },
    { code: "const defaultCount = 1;", filename: file("types/account.test.ts") },
    { code: "const defaultCount = 1;", filename: file("features/profile/types/index.spec.ts") },
  ],
  invalid: [
    {
      code: "export const defaultCount = 1; export type Account = { count: number };",
      filename: file("types/index.ts"),
      errors: [{ message: typeViolation }],
    },
    {
      code: "const allowedPlatforms = ['youtube', 'twitch']; export type Platform = string;",
      filename: file("features/stream/types/index.ts"),
      errors: [{ message: typeViolation }],
    },
    {
      code: "import { z } from 'zod'; const profileSchema = z.string(); export type Profile = string;",
      filename: file("config/profile/types/index.ts"),
      errors: [{ message: typeViolation }, { message: typeViolation }],
    },
    {
      code: "const first = 'a', second = 'b';",
      filename: file("types/index.ts"),
      errors: [{ message: typeViolation }],
    },
    {
      code: "declare const typeBrand: unique symbol; export type Brand = typeof typeBrand;",
      filename: file("types/index.ts"),
      errors: [{ message: typeViolation }],
    },
    {
      code: "export function formatName(value: string) { return value; }",
      filename: file("features/profile/types/index.ts"),
      errors: [{ message: typeViolation }],
    },
    {
      code: "export enum Status { Active = 'active' }",
      filename: file("types/index.ts"),
      errors: [{ message: typeViolation }],
    },
    {
      code: "export class User {}",
      filename: file("types/index.ts"),
      errors: [{ message: typeViolation }],
    },
    {
      code: "import { value } from './values'; export type Profile = typeof value;",
      filename: file("types/index.ts"),
      errors: [{ message: typeViolation }],
    },
    {
      code: "export { value } from './values';",
      filename: file("types/index.ts"),
      errors: [{ message: typeViolation }],
    },
    {
      code: 'import "next-auth"; declare module "next-auth" { interface Session { id: string } }',
      filename: file("types/next-auth.ts"),
      errors: [{ message: typeViolation }],
    },
  ],
};

const virtualFiles = new Map<string, string>();
for (const test of [...cases.valid, ...cases.invalid]) virtualFiles.set(test.filename, test.code);

const program = fixtureProgram(root, virtualFiles, {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
});
const tester = new CwdAwareRuleTester(
  {
    languageOptions: {
      parser: tsParser,
      parserOptions: { programs: [program], tsconfigRootDir: root },
    },
  },
  root,
);

void describe("Files in `types/` MUST contain only TypeScript type declarations and type-only imports or exports.", () => {
  tester.run("type-schema-constants", typeSchemaConstantsRule, cases);
});
