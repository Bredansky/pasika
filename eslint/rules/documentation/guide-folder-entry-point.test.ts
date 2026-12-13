import path from "node:path";
import type { MarkdownRuleDefinition } from "@eslint/markdown";
import { buildDocsSnapshot } from "./docs-snapshot";
import { createGuideFolderEntryPointRule } from "./guide-folder-entry-point";
import { describe, documentationRuleTester } from "./rule-tester";

const root = path.resolve("/__pasika_guide_fixture__", "docs");
const guide = path.join(root, "feature");
const sourceFile = path.join(guide, "rules", "sample-rule.md");
const message = "folder holds support documents but has no feature.md entry point";

function fixture(files: Record<string, string>): MarkdownRuleDefinition {
  const sources = new Map(Object.entries(files).map(([name, text]) => [path.join(root, name), text]));
  return createGuideFolderEntryPointRule(() => buildDocsSnapshot(root, sources));
}

void describe("A Guide with support files MUST become a folder named the same as its entry-point file, without the .md extension.", () => {
  documentationRuleTester.run("guide-folder-entry-point", fixture({ "feature/rules/sample-rule.md": "# Rule" }), {
    valid: [
      { filename: path.join(root, "rules", "top-rule.md"), code: "# Top level" },
      { filename: path.join(root, "unrelated.md"), code: "# Unrelated" },
    ],
    invalid: [{ filename: sourceFile, code: "# Rule", errors: [{ message }] }],
  });

  documentationRuleTester.run(
    "guide-folder-entry-point-with-guide",
    fixture({
      "feature/rules/sample-rule.md": "# Rule",
      "feature/feature-guide.md": "# Feature guide",
      "feature/feature.md": "# Feature",
    }),
    {
      valid: [
        { filename: path.join(guide, "feature.md"), code: "# Feature" },
        { filename: sourceFile, code: "# Rule" },
      ],
      invalid: [],
    },
  );

  documentationRuleTester.run(
    "guide-folder-entry-point-with-named-guide",
    fixture({
      "feature/references/example-reference.md": "# Reference",
      "feature/feature-guide.md": "# Feature Guide",
    }),
    {
      valid: [],
      invalid: [
        {
          filename: path.join(guide, "references", "example-reference.md"),
          code: "# Reference",
          errors: [{ message }],
        },
      ],
    },
  );
});
