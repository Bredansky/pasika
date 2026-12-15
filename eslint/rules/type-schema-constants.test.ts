import path from "node:path";
import { describe, fixtureRuleTester } from "../rule-tester";
import { typeSchemaConstantsRule } from "./type-schema-constants";

const root = path.resolve("/__pasika_schema_only_fixture__");
const tester = fixtureRuleTester(root);
const file = (name: string): string => path.join(root, "src", name);
const zodImport = 'import { z } from "zod";\n';
const violation = (name: string): string =>
  `${name} is not a Zod schema. schemas/ files must contain only Zod-valued module-level constants; move supporting values into their owning config or constants module. See docs/next-codebase-guide/rules/types-and-schemas-rule.md`;
const typeViolation =
  "types/ files must contain only TypeScript type declarations and type-only imports or exports. " +
  "See docs/next-codebase-guide/rules/types-and-schemas-rule.md";

void describe("Module-level constants in `schemas/` MUST be Zod schemas, and declarations in `types/` MUST be TypeScript types.", () => {
  tester.run("type-schema-constants", typeSchemaConstantsRule, {
    valid: [
      {
        code: `${zodImport}export const userSchema = z.object({ id: z.string() });`,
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
        code: 'import { baseSchema } from "./schemas/base"; const userSchema = baseSchema.optional();',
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
const streamPlatforms = [...new Set(Object.values(accounts).filter((account) => account.streamingEnabled).map((account) => account.platform))];
export const streamPlatformSchema = z.enum(streamPlatforms);`,
        filename: file("schemas/platforms.ts"),
        errors: [{ message: violation("streamPlatforms") }],
      },
      {
        code: `${zodImport}const minimumRequiredTextLength = 1;\nexport const textSchema = z.string().min(minimumRequiredTextLength);`,
        filename: file("config/home-feed/schemas/index.ts"),
        errors: [{ message: violation("minimumRequiredTextLength") }],
      },
      {
        code: `${zodImport}const defaultSlideCount = 1;\nexport const slidesSchema = z.number().default(defaultSlideCount);`,
        filename: file("features/templates/schemas/index.ts"),
        errors: [{ message: violation("defaultSlideCount") }],
      },
      {
        code: `${zodImport}const parsedValue = z.string().parse(input);`,
        filename: file("schemas/index.ts"),
        errors: [{ message: violation("parsedValue") }],
      },
      {
        code: `${zodImport}const schemaOptions = z.enum(["a", "b"]).options;`,
        filename: file("schemas/index.ts"),
        errors: [{ message: violation("schemaOptions") }],
      },
      {
        code: `${zodImport}const fakeSchema = makeSchema();`,
        filename: file("schemas/index.ts"),
        errors: [{ message: violation("fakeSchema") }],
      },
      {
        code: `${zodImport}const fakeSchema = z.object({}).shape;`,
        filename: file("schemas/index.ts"),
        errors: [{ message: violation("fakeSchema") }],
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
  });
});
