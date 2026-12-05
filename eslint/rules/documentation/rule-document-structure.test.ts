import { ruleDocumentStructureRule } from "./rule-document-structure";
import { describe, documentationRuleTester } from "./rule-tester";

void describe("A Rule MUST contain at least one Incorrect/Correct pair and MAY contain more than one.", () => {
  documentationRuleTester.run("rule-document-structure", ruleDocumentStructureRule, {
    valid: [
      {
        filename: "foo-rule.md",
        code: "# Foo Rule\n\nOverview.\n\n- Values MUST be kebab-case.\n\n## Incorrect — Bad Name\n\n```\nBad\n```\n\n## Correct — Good Name\n\n```\nGood\n```",
      },
      {
        filename: "foo-rule.md",
        code: "# Foo Rule\n\nOverview.\n\n- Values MUST be kebab-case.\n\n## Incorrect — First\n\n## Correct — First\n\n## Incorrect — Second\n\n## Correct — Second",
      },
    ],
    invalid: [
      {
        filename: "foo-rule.md",
        code: "# Foo Rule\n\nOverview.\n\n- Values MUST be kebab-case.",
        errors: [{ message: "0 Incorrect and 0 Correct examples" }],
      },
      {
        filename: "foo-rule.md",
        code: "# Foo Rule\n\nOverview.\n\n- Values MUST be kebab-case.\n\n## Incorrect — Bad Name\n\n```\nBad\n```",
        errors: [{ message: "1 Incorrect and 0 Correct examples" }],
      },
      {
        filename: "foo-rule.md",
        code: "# Foo Rule\n\nOverview.\n\n- Values MUST be kebab-case.\n\n## Incorrect — First\n\n## Incorrect — Second\n\n## Correct — First\n\n## Correct — Second",
        errors: [
          { message: 'Rule examples must alternate Incorrect then Correct; found "Incorrect — Second" at line 9.' },
        ],
      },
      {
        filename: "foo-rule.md",
        code: "# Foo Rule\n\nOverview.\n\n- Values MUST be kebab-case.\n\n## Correct — First\n\n## Incorrect — First",
        errors: [
          { message: 'Rule examples must alternate Incorrect then Correct; found "Correct — First" at line 7.' },
        ],
      },
    ],
  });
});

void describe("Every level-2 heading in a Rule MUST be an `Incorrect — ...` or `Correct — ...` example heading.", () => {
  documentationRuleTester.run("rule-document-structure", ruleDocumentStructureRule, {
    valid: [
      {
        filename: "foo-rule.md",
        code: "# Foo Rule\n\nOverview.\n\n- Values MUST be kebab-case.\n\n## Incorrect — Bad Name\n\n```\nBad\n```\n\n## Correct — Good Name\n\n```\nGood\n```",
      },
    ],
    invalid: [
      {
        filename: "foo-rule.md",
        code: "# Foo Rule\n\nOverview.\n\n- Values MUST be kebab-case.\n\n## Incorrect — Bad Name\n\n```\nBad\n```\n\n## Correct — Good Name\n\n```\nGood\n```\n\n## Extra Guidance\n\nMore prose.",
        errors: [{ message: "Rule level-2 heading must be an Incorrect/Correct example: Extra Guidance" }],
      },
    ],
  });
});

void describe("A Rule MUST follow the structural order of title, overview, one uninterrupted requirement bullet list, and Incorrect/Correct examples, with no blocks between these sections.", () => {
  const heading = "# Foo Rule\n\nThis rule keeps helpers named.\n\n- A helper MUST be exported.\n";
  const examples =
    "\n## Incorrect — Default Export\n\n```ts\nexport default 1;\n```\n\nWhy: default exports hide names.\n\n## Correct — Named Export\n\n```ts\nexport const one = 1;\n```\n\nWhy: named exports are visible.\n";
  const MESSAGE = "Rule requirements must be followed directly by the first Incorrect/Correct example";

  documentationRuleTester.run("rule-document-structure", ruleDocumentStructureRule, {
    valid: [
      { filename: "foo-rule.md", code: `${heading}${examples}` },
      {
        filename: "foo-rule.md",
        code: `# Foo Rule\n\nThis rule keeps helpers named.\n\n- A helper MUST have a name that\n  stays stable across modules.\n${examples}`,
      },
      {
        filename: "foo-rule.md",
        code: `# Foo Rule\n\nThis rule keeps helpers named.\n\n- A helper MUST have a name that\n  stays stable across modules.\n- A second helper MUST have a name.\n${examples}`,
      },
    ],
    invalid: [
      {
        filename: "foo-rule.md",
        code: `${heading}  The rule also detects exported class-name maps reused through custom components.\n${examples}`,
        errors: [{ message: MESSAGE }],
      },
      {
        filename: "foo-rule.md",
        code: `${heading}  Tests importing only the supporting value are independent consumers.\n- A second helper MUST have a name.\n${examples}`,
        errors: [{ message: MESSAGE }],
      },
      {
        filename: "foo-rule.md",
        code: `${heading}\nExtra explanation of the rule.\n${examples}`,
        errors: [{ message: MESSAGE }],
      },
      {
        filename: "foo-rule.md",
        code: `${heading}\n> Side note after requirements.\n${examples}`,
        errors: [{ message: MESSAGE }],
      },
      {
        filename: "foo-rule.md",
        code: `${heading}\n\`\`\`ts\nconst extra = true;\n\`\`\`\n${examples}`,
        errors: [{ message: MESSAGE }],
      },
    ],
  });
});

void describe("A Rule MUST follow the structural order of title, overview, one uninterrupted requirement bullet list, and Incorrect/Correct examples, with no blocks between these sections.", () => {
  const start = "# Foo Rule\n\nThis rule keeps names consistent.\n\n";
  const examples =
    "\n## Incorrect — Alias\n\n\x60\x60\x60ts\nconst bad = value;\n\x60\x60\x60\n\nWhy: the alias obscures its source.\n\n## Correct — Direct Read\n\n\x60\x60\x60ts\nuse(value);\n\x60\x60\x60\n\nWhy: the name stays clear.";
  const MESSAGE = "Rule requirement bullets must form one uninterrupted list without blank lines";

  documentationRuleTester.run("rule-document-structure:requirement-list", ruleDocumentStructureRule, {
    valid: [
      {
        filename: "foo-rule.md",
        code: `${start}- Names MUST be consistent.\n- Aliases MUST NOT rename names.\n${examples}`,
      },
      { filename: "foo-rule.md", code: `${start}- Names MUST be consistent.\n${examples}` },
    ],
    invalid: [
      {
        filename: "foo-rule.md",
        code: `${start}- Names MUST be consistent.\n\n- Aliases MUST NOT rename names.\n${examples}`,
        errors: [{ message: MESSAGE }],
      },
    ],
  });
});

void describe("A `Why:` explanation MUST be the final block of its example, followed only by the next Incorrect/Correct heading or the end of the Rule.", () => {
  const start = "# Foo Rule\n\nThis rule keeps names consistent.\n\n- Names MUST be consistent.\n";
  const bad =
    "\n## Incorrect — Alias\n\n\x60\x60\x60ts\nconst bad = value;\n\x60\x60\x60\n\nWhy: the alias obscures its source.";
  const good = "\n## Correct — Direct Read\n\n\x60\x60\x60ts\nuse(value);\n\x60\x60\x60\n\nWhy: the name stays clear.";
  const MESSAGE = "A Why explanation must be the final block of its example";

  documentationRuleTester.run("rule-document-structure:why-last", ruleDocumentStructureRule, {
    valid: [
      { filename: "foo-rule.md", code: start + bad + good },
      {
        filename: "foo-rule.md",
        code: `${
          start
        }\n## Incorrect — Alias\n\nAn introduction to the example.\n\n\x60\x60\x60ts\nconst bad = value;\n\x60\x60\x60\n\nWhy: the alias obscures its source.${
          good
        }`,
      },
      {
        filename: "foo-rule.md",
        code: `${
          start
        }\n## Incorrect — Alias\n\n\x60\x60\x60md\nWhy: unrelated text.\n\x60\x60\x60\n\nWhy: the alias obscures its source.${
          good
        }`,
      },
    ],
    invalid: [
      {
        filename: "foo-rule.md",
        code: `${start + bad}\n\nAn unrelated exception.${good}`,
        errors: [{ message: MESSAGE }],
      },
      {
        filename: "foo-rule.md",
        code: `${start + bad + good}\n\nAppended prose after the final Why.`,
        errors: [{ message: MESSAGE }],
      },
      {
        filename: "foo-rule.md",
        code: `${start + bad}\n\n\x60\x60\x60ts\nconst extra = true;\n\x60\x60\x60${good}`,
        errors: [{ message: MESSAGE }],
      },
      {
        filename: "foo-rule.md",
        code: `${start + bad}\n\n- Another requirement MUST be added.${good}`,
        errors: [{ message: MESSAGE }],
      },
    ],
  });
});

void describe("Every level-2 heading in a Rule MUST be an `Incorrect — ...` or `Correct — ...` example heading.", () => {
  const filename = "global-stylesheet-rule.md";
  const prefix =
    "# Global Stylesheet Rule\n\nStyles must remain explicit.\n\n- CSS selectors MUST NOT use attributes.\n\n";
  const earlier =
    '## Incorrect — Attribute Selector\n\n```css\n[data-state=open] { display: block; }\n```\n\nWhy: attribute matching hides styling.\n\n## Correct — Utility on Element\n\n```tsx\n<div className="block" />\n```\n\nWhy: the utility is explicit.\n';
  documentationRuleTester.run("rule-document-structure:attribute-selector-regression", ruleDocumentStructureRule, {
    valid: [{ filename, code: prefix + earlier }],
    invalid: [
      {
        filename,
        code: `${prefix}${earlier}\n## Attribute Selector Example\n\nIncorrect: attribute selectors.\n\nCorrect: utility classes.\n`,
        errors: [{ message: "Rule level-2 heading must be an Incorrect/Correct example: Attribute Selector Example" }],
      },
    ],
  });
});

void describe("A Rule MUST follow the structural order of title, overview, one uninterrupted requirement bullet list, and Incorrect/Correct examples, with no blocks between these sections.", () => {
  const beginning = "# Foo Rule\n\nOne short overview sentence.\n\n";
  const ending = `- Values MUST have names.

## Incorrect — Inline Value

~~~ts
use("raw");
~~~

Why: the value is unnamed.

## Correct — Named Value

~~~ts
const value = "raw";
use(value);
~~~

Why: the value has a name.`;
  const MESSAGE = "Rule requirement bullets must follow the overview directly";

  documentationRuleTester.run("rule-document-structure:overview-to-requirements", ruleDocumentStructureRule, {
    valid: [
      { filename: "foo-rule.md", code: `${beginning}${ending}` },
      {
        filename: "foo-rule.md",
        code: `# Foo Rule\n\nTwo short sentences. Both describe the rule.\n\n${ending}`,
      },
    ],
    invalid: [
      {
        filename: "foo-rule.md",
        code: `${beginning}### Implementation Notes\n\nDetails that evade overview sentence counting.\n\n${ending}`,
        errors: [{ message: MESSAGE }],
      },
      {
        filename: "foo-rule.md",
        code: `${beginning}A second paragraph invents an escape hatch.\n\n${ending}`,
        errors: [{ message: MESSAGE }],
      },
      {
        filename: "foo-rule.md",
        code: `${beginning}> A detached note about implementation.\n\n${ending}`,
        errors: [{ message: MESSAGE }],
      },
      {
        filename: "foo-rule.md",
        code: `${beginning}~~~ts\nconst extra = true;\n~~~\n\n${ending}`,
        errors: [{ message: MESSAGE }],
      },
    ],
  });
});

void describe("A Rule overview MUST contain one or two short sentences naming the problem the rule solves, and MUST NOT contain instructions or links to other documentation.", () => {
  documentationRuleTester.run("rule-document-structure: overview", ruleDocumentStructureRule, {
    valid: [
      {
        filename: "foo-rule.md",
        code: '# Foo Rule\n\nShort overview.\n\n- Named values MUST be used.\n\n## Incorrect — Inline\n\n~~~ts\ncall("raw");\n~~~\n\nWhy: the value is unnamed.\n\n## Correct — Named\n\n~~~ts\nconst value = "raw";\ncall(value);\n~~~\n\nWhy: the value has a name.',
      },
      {
        filename: "foo-rule.md",
        code: '# Foo Rule\n\nTwo short sentences. Both are short.\n\n- Named values MUST be used.\n\n## Incorrect — Inline\n\n~~~ts\ncall("raw");\n~~~\n\nWhy: the value is unnamed.\n\n## Correct — Named\n\n~~~ts\nconst value = "raw";\ncall(value);\n~~~\n\nWhy: the value has a name.',
      },
    ],
    invalid: [
      {
        filename: "foo-rule.md",
        code: "# Foo Rule\n\n- Named values MUST be used.",
        errors: [{ message: "no overview follows the title" }],
      },
      {
        filename: "foo-rule.md",
        code: "# Foo Rule\n\nSee the [Guide](guide.md) for details.",
        errors: [{ message: "overview links another document" }],
      },
      {
        filename: "foo-rule.md",
        code: "# Foo Rule\n\nThree sentences here. This is the second. This is the third.",
        errors: [{ message: "overview uses 3 sentences, at most two are allowed" }],
      },
    ],
  });
});

void describe("A Rule MUST contain at least one bullet point that uses RFC 2119 vocabulary (MUST, MUST NOT, SHOULD, SHOULD NOT, MAY).", () => {
  documentationRuleTester.run("rule-document-structure: requirements", ruleDocumentStructureRule, {
    valid: [
      {
        filename: "foo-rule.md",
        code: '# Foo Rule\n\nShort overview.\n\n- Named values MUST be used.\n\n## Incorrect — Inline\n\n~~~ts\ncall("raw");\n~~~\n\nWhy: the value is unnamed.\n\n## Correct — Named\n\n~~~ts\nconst value = "raw";\ncall(value);\n~~~\n\nWhy: the value has a name.',
      },
    ],
    invalid: [
      {
        filename: "foo-rule.md",
        code: "# Foo Rule\n\nOverview.\n\n- Values have names.",
        errors: [{ message: "rule document states no requirement" }],
      },
      {
        filename: "foo-rule.md",
        code: "# Foo Rule\n\nOverview.",
        errors: [{ message: "rule document states no requirement" }],
      },
    ],
  });
});

void describe("A Rule MUST follow the structural order of title, overview, one uninterrupted requirement bullet list, and Incorrect/Correct examples, with no blocks between these sections.", () => {
  documentationRuleTester.run("rule-document-structure: full sequence", ruleDocumentStructureRule, {
    valid: [
      {
        filename: "foo-rule.md",
        code: '# Foo Rule\n\nShort overview.\n\n- Named values MUST be used.\n\n## Incorrect — Inline\n\n~~~ts\ncall("raw");\n~~~\n\nWhy: the value is unnamed.\n\n## Correct — Named\n\n~~~ts\nconst value = "raw";\ncall(value);\n~~~\n\nWhy: the value has a name.',
      },
      { filename: "foo-policy.md", code: "Policy rules are checked separately." },
    ],
    invalid: [
      {
        filename: "foo-rule.md",
        code: "Overview.\n\n- Value MUST be named.",
        errors: [{ message: "Rule must begin with a level-1 title" }],
      },
      {
        filename: "foo-rule.md",
        code: "# Foo Rule\n\nOverview.\n\n### Extra Notes\n\n- Value MUST be named.",
        errors: [{ message: "Rule requirement bullets must follow the overview directly" }],
      },
      {
        filename: "foo-rule.md",
        code: "# Foo Rule\n\nOverview.\n\n- Value MUST be named.\n\nExtra explanation.\n\n## Incorrect — Bad\n\n## Correct — Good",
        errors: [{ message: "Rule requirements must be followed directly by the first Incorrect/Correct example" }],
      },
      {
        filename: "foo-rule.md",
        code: "# Foo Rule\n\nOverview.\n\n- Value MUST be named.\n\n## Incorrect — Bad\n\n### Extra Section\n\n## Correct — Good",
        errors: [{ message: "Rule examples cannot contain additional headings: Extra Section" }],
      },
    ],
  });
});
