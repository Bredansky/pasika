import path from "node:path";
import { describe, projectFixture, ruleTester } from "../rule-tester";
import { projectRule } from "./project-rule";
import { valueExtraction } from "./value-extraction";

const FIXTURE: Record<string, string> = {
  // A value declared in src/app/ that a shared file imports independently.
  "app/pricing/limits.ts": "export const freeTierLimit = 10;\n",
  "shared/feature-gate.ts":
    'import { freeTierLimit } from "@/app/pricing/limits";\nexport const gate = freeTierLimit > 5;\n',

  // A framework file in src/app/ that nothing imports.
  "app/dashboard/page.tsx": "export default function Page() { return <div />; }\n",
};

const root = path.resolve("/__pasika_fixture__");
const index = projectFixture(path.join(root, "src"), FIXTURE);
const rule = projectRule(valueExtraction, () => index);

const file = (relativePath: string): string => path.join(root, "src", relativePath);
const read = (relativePath: string): string => FIXTURE[relativePath] ?? "";

const DOC = "See docs/next-codebase-guide/rules/constants-rule.md";

void describe("A constant or enum MUST remain in its declaring file until another file imports it; only then MUST it be extracted for sharing.", () => {
  ruleTester.run("value-extraction", rule, {
    valid: [
      {
        code: read("app/dashboard/page.tsx"),
        filename: file("app/dashboard/page.tsx"),
      },
    ],
    invalid: [
      {
        code: read("app/pricing/limits.ts"),
        filename: file("app/pricing/limits.ts"),
        errors: [
          {
            message: `This file in src/app/ is imported by src/shared/feature-gate.ts outside src/app/. Extract the value to a shared or feature folder so it can be imported independently. ${DOC}`,
          },
        ],
      },
    ],
  });
});
