import path from "node:path";
import tsParser from "@typescript-eslint/parser";
import ts from "typescript";
import { fixtureProgram } from "../project/fixture-program";
import { CwdAwareRuleTester, describe } from "../rule-tester";
import { typeSchemaConstantsRule } from "./type-schema-constants";

const root = path.resolve("/__pasika_schema_only_fixture__");
let fixtureIndex = 0;
const file = (name: string): string =>
  path.join(
    root,
    "src",
    name.replace(/(?=\.(?:test|spec)\.[cm]?[jt]sx?$|\.[cm]?[jt]sx?$)/u, `-${String(++fixtureIndex)}`),
  );
const zodImport = 'import { z } from "zod";\n';
const violation = (name: string): string =>
  `${name} is exported but is not a Zod schema. Exported constants in schemas/ must be Zod-valued; keep supporting values private to this file or move shared values into their owning config or constants module. See docs/next-codebase-guide/rules/types-and-schemas-rule.md`;
const typeViolation =
  "types/ files must contain only TypeScript type declarations and type-only imports or exports. " +
  "See docs/next-codebase-guide/rules/types-and-schemas-rule.md";

const cases = {
  valid: [
    {
      code: `${zodImport}const minimumRequiredTextLength = 1; export const userSchema = z.object({ id: z.string().min(minimumRequiredTextLength) });`,
      filename: file("schemas/index.ts"),
    },
    {
      code: `${zodImport}const { minimumRequiredTextLength } = { minimumRequiredTextLength: 1 }; export const userSchema = z.object({ id: z.string().min(minimumRequiredTextLength) });`,
      filename: file("schemas/index.ts"),
    },
    {
      code: `${zodImport}export const userSchema = z.object({}); export type { userSchema };`,
      filename: file("schemas/index.ts"),
    },
    {
      code: `${zodImport}const nameSchema = z.string(); export const userSchema = nameSchema.optional();`,
      filename: file("schemas/index.ts"),
    },
    {
      code: `${zodImport}export const userSchema = z.object({}).extend({ name: z.string() });`,
      filename: file("schemas/user.ts"),
    },
    { code: `${zodImport}const countSchema = z.coerce.number();`, filename: file("config/feed/schemas/index.ts") },
    { code: 'import * as zod from "zod"; const userSchema = zod.object({});', filename: file("schemas/index.ts") },
    {
      code: 'import { object as zodObject } from "zod"; const userSchema = zodObject({});',
      filename: file("schemas/index.ts"),
    },
    { code: `${zodImport}const datesSchema = z.string().regex(/date/);`, filename: file("schemas/index.ts") },
    {
      code: `${zodImport}const futureSchema = z.brandNewFactory().unseenFutureMethod();`,
      filename: file("schemas/index.ts"),
    },
    {
      code: 'import { baseSchema } from "./schemas/base"; const userSchema = baseSchema.optional();',
      filename: file("schemas/index.ts"),
    },
    {
      code: 'import { customSchema } from "../shared/custom-schema"; const inheritedSchema = customSchema;',
      filename: file("schemas/index.ts"),
    },
    {
      code: 'import { unionSchema } from "../shared/complex-schemas"; const combinedSchema = unionSchema;',
      filename: file("schemas/index.ts"),
    },
    {
      code: 'import { intersectSchema } from "../shared/complex-schemas"; const extendedSchema = intersectSchema;',
      filename: file("schemas/index.ts"),
    },
    {
      code: "const streamPlatforms = [...new Set(Object.values(accounts))];",
      filename: file("config/socials/index.ts"),
    },
    { code: "const minimumLength = 1;", filename: file("schemas/platforms.test.ts") },
    { code: "const minimumLength = 1;", filename: file("features/feed/schemas/index.spec.ts") },
    { code: `${zodImport}export type User = z.infer<typeof userSchema>;`, filename: file("schemas/index.ts") },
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
      code: `${zodImport}
import { accounts } from "../config/socials";
export const streamPlatforms = [...new Set(Object.values(accounts).filter((account) => account.streamingEnabled).map((account) => account.platform))];
export const streamPlatformSchema = z.enum(streamPlatforms);`,
      filename: file("schemas/platforms.ts"),
      errors: [{ message: violation("streamPlatforms") }],
    },
    {
      code: `${zodImport}export const minimumRequiredTextLength = 1;\nexport const textSchema = z.string().min(minimumRequiredTextLength);`,
      filename: file("config/home-feed/schemas/index.ts"),
      errors: [{ message: violation("minimumRequiredTextLength") }],
    },
    {
      code: `${zodImport}const defaultSlideCount = 1;\nexport { defaultSlideCount }; export const slidesSchema = z.number().default(defaultSlideCount);`,
      filename: file("features/templates/schemas/index.ts"),
      errors: [{ message: violation("defaultSlideCount") }],
    },
    {
      code: `${zodImport}const defaultSlideCount = 1;\nexport default defaultSlideCount;\nexport const slidesSchema = z.number().default(defaultSlideCount);`,
      filename: file("features/templates/schemas/index.ts"),
      errors: [{ message: violation("defaultSlideCount") }],
    },
    {
      code: `${zodImport}const defaultSlideCount = 1;\nexport { defaultSlideCount as initialSlideCount };\nexport const slidesSchema = z.number().default(defaultSlideCount);`,
      filename: file("features/templates/schemas/index.ts"),
      errors: [{ message: violation("defaultSlideCount") }],
    },
    {
      code: `${zodImport}const minimumRequiredTextLength = 1;\nexport type { minimumRequiredTextLength };\nexport const textSchema = z.string().min(minimumRequiredTextLength);`,
      filename: file("config/home-feed/schemas/index.ts"),
      errors: [{ message: violation("minimumRequiredTextLength") }],
    },
    {
      code: `${zodImport}const minimumRequiredTextLength = 1;\nexport { type minimumRequiredTextLength };\nexport const textSchema = z.string().min(minimumRequiredTextLength);`,
      filename: file("config/home-feed/schemas/index.ts"),
      errors: [{ message: violation("minimumRequiredTextLength") }],
    },
    {
      code: `${zodImport}const { minimumRequiredTextLength } = { minimumRequiredTextLength: 1 };\nexport { minimumRequiredTextLength };\nexport const textSchema = z.string().min(minimumRequiredTextLength);`,
      filename: file("config/home-feed/schemas/index.ts"),
      errors: [{ message: violation("minimumRequiredTextLength") }],
    },
    {
      code: `${zodImport}export const { minimumRequiredTextLength } = { minimumRequiredTextLength: 1 };`,
      filename: file("config/home-feed/schemas/index.ts"),
      errors: [{ message: violation("minimumRequiredTextLength") }],
    },
    {
      code: `${zodImport}export const parsedValue = z.string().parse(input);`,
      filename: file("schemas/index.ts"),
      errors: [{ message: violation("parsedValue") }],
    },
    {
      code: `${zodImport}export const schemaOptions = z.enum(["a", "b"]).options;`,
      filename: file("schemas/index.ts"),
      errors: [{ message: violation("schemaOptions") }],
    },
    {
      code: `${zodImport}export const fakeSchema = makeSchema();`,
      filename: file("schemas/index.ts"),
      errors: [{ message: violation("fakeSchema") }],
    },
    {
      code: `${zodImport}export const fakeSchema = z.object({}).shape;`,
      filename: file("schemas/index.ts"),
      errors: [{ message: violation("fakeSchema") }],
    },
    {
      code: `${zodImport}export const zodLibraryValue = z.error();`,
      filename: file("schemas/index.ts"),
      errors: [{ message: violation("zodLibraryValue") }],
    },
    {
      code: `${zodImport}export const zodConstructor = z.ZodType;`,
      filename: file("schemas/index.ts"),
      errors: [{ message: violation("zodConstructor") }],
    },
    {
      code: 'import { z } from "../shared/fake-zod"; export const misleadingSchema = z.string();',
      filename: file("schemas/index.ts"),
      errors: [{ message: violation("misleadingSchema") }],
    },
    {
      code: 'import { mixedUnion } from "../shared/complex-schemas"; export const notAlwaysSchema = mixedUnion;',
      filename: file("schemas/index.ts"),
      errors: [{ message: violation("notAlwaysSchema") }],
    },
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

const virtualFiles = new Map<string, string>([
  [
    path.join(root, "node_modules/zod/index.d.ts"),
    `export interface ZodType<T = unknown> {
  optional(): ZodType<T | undefined>;
  regex(value: RegExp): ZodType<T>;
  min(value: number): ZodType<T>;
  default(value: T): ZodType<T>;
  extend(shape: Record<string, ZodType>): ZodType<T>;
  unseenFutureMethod(): ZodType<T>;
  parse(input: unknown): T;
  readonly shape: Record<string, ZodType>;
  readonly options: string[];
}
export interface ZodError { readonly issues: string[] }
export declare const ZodType: { new(): ZodType };
export declare const z: {
  string(): ZodType<string>;
  number(): ZodType<number>;
  object(shape: Record<string, ZodType>): ZodType<object>;
  enum(values: readonly string[]): ZodType<string>;
  brandNewFactory(): ZodType<boolean>;
  error(): ZodError;
  ZodType: typeof ZodType;
  coerce: { number(): ZodType<number> };
};
export declare const object: typeof z.object;`,
  ],
  [path.join(root, "src/schemas/schemas/base.ts"), 'import { z } from "zod"; export const baseSchema = z.string();'],
  [
    path.join(root, "src/shared/custom-schema.ts"),
    'import type { ZodType } from "zod"; interface CustomSchema extends ZodType<string> {} export declare const customSchema: CustomSchema;',
  ],
  [path.join(root, "src/shared/fake-zod.ts"), 'export const z = { string: () => "not a schema" };'],
  [
    path.join(root, "src/shared/complex-schemas.ts"),
    'import type { ZodType } from "zod"; export declare const unionSchema: ZodType<string> | ZodType<number>; export declare const intersectSchema: ZodType<string> & { readonly extra: string }; export declare const mixedUnion: ZodType<string> | string;',
  ],
]);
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

void describe("Exported module-level constants in `schemas/` MUST be Zod schemas, and files in `types/` MUST contain only TypeScript type declarations and type-only imports or exports.", () => {
  tester.run("type-schema-constants", typeSchemaConstantsRule, cases);
});
