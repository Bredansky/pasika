import path from "node:path";
import { describe, fixtureRuleTester } from "../rule-tester";
import { schemaOnlyConstantsRule } from "./schema-only-constants";

const root = path.resolve("/__pasika_schema_only_fixture__");
const tester = fixtureRuleTester(root);
const file = (name: string): string => path.join(root, "src", name);
const zodImport = 'import { z } from "zod";\n';
const violation = (name: string): string =>
  `${name} is not a Zod schema. schemas/ files must contain only Zod-valued module-level constants; move supporting values into their owning config or constants module. See docs/next-codebase-guide/rules/types-and-schemas-rule.md`;

void describe("A module-level constant in a `schemas/` file MUST be a Zod schema value; supporting data, configuration values, and intermediate arrays MUST live outside `schemas/`.", () => {
  tester.run("schema-only-constants", schemaOnlyConstantsRule, {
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
    ],
  });
});
