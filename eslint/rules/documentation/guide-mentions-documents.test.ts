import path from "node:path";
import { buildDocsSnapshot } from "./docs-snapshot";
import { createGuideMentionsDocumentsRule } from "./guide-mentions-documents";
import { describe, documentationRuleTester } from "./rule-tester";

const docsRoot = path.resolve("/__pasika_fixture__/docs");
const guideFile = path.join(docsRoot, "example-guide", "example-guide.md");
const files = new Map([
  [guideFile, "# Example Guide"],
  [path.join(docsRoot, "example-guide", "rules", "setup-rule.md"), "# Setup Rule"],
  [path.join(docsRoot, "example-guide", "references", "config-reference.md"), "# Config Reference"],
]);
const snapshot = buildDocsSnapshot(docsRoot, files);
const rule = createGuideMentionsDocumentsRule(() => snapshot);

const completeGuide = [
  "# Example Guide",
  "",
  "## How To Set Up",
  "",
  "1. Follow the [Setup Rule](rules/setup-rule.md).",
  "",
  "See the [Config Reference](references/config-reference.md).",
].join("\n");

void describe("A Guide entry point MUST reference each Rule it owns from within a How To step, MUST mention every Reference it owns, and MUST NOT link a document that does not exist.", () => {
  documentationRuleTester.run("guide-mentions-documents", rule, {
    valid: [
      { filename: guideFile, code: completeGuide },
      {
        // A non-entry-point guide is not responsible for its folder's full document inventory.
        filename: path.join(docsRoot, "example-guide", "review-guide.md"),
        code: "# Review Guide\n\n## How To Review\n\n1. Review the project.",
      },
    ],
    invalid: [
      {
        filename: guideFile,
        code: "# Example Guide\n\n## How To Set Up\n\n1. Read the [Config Reference](references/config-reference.md).",
        errors: [
          {
            message:
              "Guide entry point does not reference a Rule it owns from a How To step: example-guide/rules/setup-rule.md",
          },
        ],
      },
      {
        filename: guideFile,
        code: "# Example Guide\n\n## How To Set Up\n\n1. Follow the [Setup Rule](rules/setup-rule.md).",
        errors: [
          {
            message:
              "Guide entry point does not mention a document it owns: example-guide/references/config-reference.md",
          },
        ],
      },
      {
        filename: guideFile,
        code: `${completeGuide}\n\nRead the [Missing Reference](references/missing-reference.md).`,
        errors: [
          {
            message: "Guide links a document that does not exist: references/missing-reference.md",
          },
        ],
      },
    ],
  });

  documentationRuleTester.run(
    "guide-mentions-documents:missing-snapshot",
    createGuideMentionsDocumentsRule(() => undefined),
    { valid: [{ filename: guideFile, code: completeGuide }], invalid: [] },
  );
});
