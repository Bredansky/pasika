import path from "node:path";
import { buildDocsSnapshot } from "./docs-snapshot";
import { describe, documentationRuleTester } from "./rule-tester";
import { createSupportDocumentPlacementRule } from "./support-document-placement";

const root = path.resolve("/__pasika_fixture__/docs");
const file = (relative: string): string => path.join(root, relative);
const snapshot = buildDocsSnapshot(
  root,
  new Map([[file("documentation-guide/documentation-guide.md"), "# Documentation Guide"]]),
);
const supportDocumentPlacementRule = createSupportDocumentPlacementRule(() => snapshot);

void describe("A Reference file MUST live in a references/ subfolder inside a *-guide folder that contains its matching Guide entry point.", () => {
  documentationRuleTester.run("support-document-placement", supportDocumentPlacementRule, {
    valid: [
      {
        filename: file("documentation-guide/references/glossary-reference.md"),
        code: "# Documentation Types Reference",
      },
      {
        filename: file("documentation-guide/_templates/grouped-reference.md"),
        code: "# [Topic] Reference",
      },
    ],
    invalid: [
      {
        filename: file("foo-guide/glossary-reference.md"),
        code: "# Glossary Reference",
        errors: [{ message: 'reference lives in "foo-guide/" instead of "references/"' }],
      },
      {
        filename: file("references/glossary-reference.md"),
        code: "# Glossary Reference",
        errors: [{ message: 'reference owner folder "docs/" does not use the "*-guide/" suffix' }],
      },
      {
        filename: file("missing-guide/references/glossary-reference.md"),
        code: "# Glossary Reference",
        errors: [
          {
            message: 'reference owner folder "missing-guide/" has no "missing-guide.md" entry point',
          },
        ],
      },
    ],
  });
});

void describe("A Rule file MUST live in a rules/ subfolder inside a *-guide folder that contains its matching Guide entry point.", () => {
  documentationRuleTester.run("support-document-placement", supportDocumentPlacementRule, {
    valid: [
      {
        filename: file("documentation-guide/rules/guide-creation-rule.md"),
        code: "# Guide Creation Rule",
      },
    ],
    invalid: [
      {
        filename: file("foo-guide/bar-rule.md"),
        code: "# Bar Rule",
        errors: [{ message: 'rule lives in "foo-guide/" instead of "rules/"' }],
      },
      {
        filename: file("rules/bar-rule.md"),
        code: "# Bar Rule",
        errors: [{ message: 'rule owner folder "docs/" does not use the "*-guide/" suffix' }],
      },
      {
        filename: file("missing-guide/rules/bar-rule.md"),
        code: "# Bar Rule",
        errors: [{ message: 'rule owner folder "missing-guide/" has no "missing-guide.md" entry point' }],
      },
    ],
  });
});
