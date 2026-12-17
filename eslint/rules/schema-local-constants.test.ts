import path from "node:path";
import { describe, projectFixture, ruleTester } from "../rule-tester";
import { projectRule } from "./project-rule";
import { schemaLocalConstants } from "./schema-local-constants";

const FIXTURE: Record<string, string> = {
  // A validation constant extracted from a configuration module's schema.
  "config/home-feed/validation-constraints.ts": "export const minimumRequiredTextLength = 1;\n",
  "config/home-feed/schemas/index.ts":
    'import { z } from "zod";\nimport { minimumRequiredTextLength } from "../validation-constraints";\nexport const homeFeedConfigSchema = z.object({ title: z.string().min(minimumRequiredTextLength) });\n',

  // A configuration module made only of constants used by a shared schema.
  "config/schedule-validation/index.ts":
    "export const maximumDayOfWeek = 6;\nexport const minimumDayOfWeek = 0;\nexport const minimumRequiredStringLength = 1;\n",
  "schemas/schedule.ts":
    'import { z } from "zod";\nimport { maximumDayOfWeek, minimumDayOfWeek, minimumRequiredStringLength } from "../config/schedule-validation";\nexport const scheduleSchema = z.object({ day: z.number().min(minimumDayOfWeek).max(maximumDayOfWeek), title: z.string().min(minimumRequiredStringLength) });\n',

  // Shared by a schema and another file, so it is not local to one schema file.
  "constants/shared-limit.ts": "export const sharedLimit = 2;\n",
  "schemas/shared.ts":
    'import { sharedLimit } from "../constants/shared-limit";\nexport const sharedValue = sharedLimit;\n',
  "features/other.ts":
    'import { sharedLimit } from "@/constants/shared-limit";\nexport const otherValue = sharedLimit;\n',

  // Used by one file that is not a schema.
  "constants/ui-only.ts": "export const uiOnly = 1;\n",
  "features/ui.ts": 'import { uiOnly } from "@/constants/ui-only";\nexport const uiValue = uiOnly;\n',

  // An enum consumed only by a schema: enum-placement owns enum placement.
  "constants/status.ts": 'export enum Status { Active = "active" }\n',
  "schemas/status-schema.ts":
    'import { z } from "zod";\nimport { Status } from "../constants/status";\nexport const statusSchema = z.enum(Status);\n',

  // Referenced locally in the declaring module as well.
  "constants/local-and-schema.ts": "export const localLimit = 3;\nexport const related = localLimit + 1;\n",
  "schemas/local.ts":
    'import { localLimit } from "../constants/local-and-schema";\nexport const localValue = localLimit;\n',
};

const root = path.resolve("/__pasika_fixture__");
const index = projectFixture(path.join(root, "src"), FIXTURE);
const rule = projectRule(schemaLocalConstants, () => index);

const file = (relativePath: string): string => path.join(root, "src", relativePath);
const read = (relativePath: string): string => FIXTURE[relativePath] ?? "";

const DOC = "See docs/next-codebase-guide/rules/types-and-schemas-rule.md";

void describe("Private module-level constants used only by schemas in one file MUST stay in that file.", () => {
  ruleTester.run("schema-local-constants", rule, {
    valid: [
      { code: read("constants/shared-limit.ts"), filename: file("constants/shared-limit.ts") },
      { code: read("constants/ui-only.ts"), filename: file("constants/ui-only.ts") },
      { code: read("constants/status.ts"), filename: file("constants/status.ts") },
      { code: read("constants/local-and-schema.ts"), filename: file("constants/local-and-schema.ts") },
      { code: read("schemas/schedule.ts"), filename: file("schemas/schedule.ts") },
    ],
    invalid: [
      {
        code: read("config/home-feed/validation-constraints.ts"),
        filename: file("config/home-feed/validation-constraints.ts"),
        errors: [
          {
            message: `minimumRequiredTextLength is used only by the schema file src/config/home-feed/schemas/index.ts; declare it privately in that file instead of exporting it from here. ${DOC}`,
          },
        ],
      },
      {
        code: read("config/schedule-validation/index.ts"),
        filename: file("config/schedule-validation/index.ts"),
        errors: [
          {
            message: `maximumDayOfWeek is used only by the schema file src/schemas/schedule.ts; declare it privately in that file instead of exporting it from here. ${DOC}`,
          },
          {
            message: `minimumDayOfWeek is used only by the schema file src/schemas/schedule.ts; declare it privately in that file instead of exporting it from here. ${DOC}`,
          },
          {
            message: `minimumRequiredStringLength is used only by the schema file src/schemas/schedule.ts; declare it privately in that file instead of exporting it from here. ${DOC}`,
          },
        ],
      },
    ],
  });
});
