import path from "node:path";
import { describe, projectFixture, ruleTester } from "../rule-tester";
import { noUtilBarrel } from "./no-util-barrel";
import { projectRule } from "./project-rule";
import { utilFileNameRule } from "./util-file-name";

void describe("A utility file that exports one function MUST have a name in that function's kebab-case form.", () => {
  const utils = path.resolve("src", "utils");
  const valid = path.join(utils, "format-date.ts");
  const destructuredExport = path.join(utils, "ai-text-edit-mock.ts");
  const invalid = path.join(utils, "formatDate.ts");
  ruleTester.run("util-file-name", utilFileNameRule, {
    valid: [
      { code: "export function formatDate() { return ''; }", filename: valid },
      {
        code: "export const { path: apiRoutePath } = textEditApiContract; export function handlePost() {}",
        filename: destructuredExport,
      },
    ],
    invalid: [
      {
        code: "export function formatDate() { return ''; }",
        filename: invalid,
        errors: 1,
      },
    ],
  });
});

void describe("A utility MUST be imported directly without a barrel.", () => {
  const root = path.resolve("/__pasika_fixture__");
  const consumer = path.join(root, "src", "features", "billing", "invoice.ts");
  const index = projectFixture(path.join(root, "src"), {
    "utils/index.ts": 'export { formatDate } from "./format-date";\n',
    "utils/format-date.ts": "export function formatDate() { return ''; }\n",
    "features/billing/invoice.ts": "export const invoice = 1;\n",
  });
  const rule = projectRule(noUtilBarrel, () => index);
  ruleTester.run("no-util-barrel", rule, {
    valid: [{ code: 'import { formatDate } from "@/utils/format-date";', filename: consumer }],
    invalid: [
      {
        code: 'import { formatDate } from "@/utils";',
        filename: consumer,
        errors: 1,
      },
    ],
  });
});
