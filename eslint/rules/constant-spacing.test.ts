import path from "node:path";
import type { Rule } from "eslint";
import { describe, ruleTester, srcFile } from "../rule-tester";
import { enforceConstantSpacing } from "./constant-spacing";
import { sourceRootOf } from "./project-root";

const MESSAGE =
  "Consecutive const declarations must not have blank lines between them. See docs/next-codebase-guide/rules/constants-rule.md";
const TYPE_MESSAGE =
  "Consecutive type aliases must not have blank lines between them. See docs/next-codebase-guide/rules/constants-rule.md";
const BOUNDARY_MESSAGE =
  "Different declaration groups must be separated by a blank line. See docs/next-codebase-guide/rules/constants-rule.md";
const ENUM_MESSAGE =
  "Consecutive enum declarations must be separated by a blank line. See docs/next-codebase-guide/rules/constants-rule.md";
const STRUCTURED_MESSAGE =
  "Multiline template, object, array and callback const declarations must be separated by a blank line. See docs/next-codebase-guide/rules/constants-rule.md";
const VISIBILITY_MESSAGE =
  "Exported and non-exported const declarations must be separated by a blank line. See docs/next-codebase-guide/rules/constants-rule.md";
const filename = srcFile("features/auth/select.tsx");

const spacingRule: Rule.RuleModule = {
  meta: { schema: [], type: "layout", fixable: "whitespace" },
  create(context) {
    if (!path.resolve(context.filename).startsWith(sourceRootOf(context) + path.sep)) return {};
    return {
      Program() {
        enforceConstantSpacing(context);
      },
    };
  },
};

void describe("In source modules, consecutive ordinary const declarations with the same export visibility MUST have no blank line between them regardless of line wrapping; multiline object and array literals MUST be separated, and different declaration groups MUST be separated by a blank line; comments MAY separate groups.", () => {
  ruleTester.run("constant-spacing", spacingRule, {
    valid: [
      { code: "type A = string;\ntype B = number;\n\nexport type C = A;\nexport type D = B;", filename },
      {
        code: 'export type MediaLayerData = Extract<Layer, { type: LayerType.Media }>;\nexport type Position = TextLayerData["position"];',
        filename,
      },
      { code: "type A = string;\n\n// Separate group\ntype B = number;", filename },
      { code: "const first = 1;\nconst second = 2;", filename },
      { code: 'const badgeSecondaryClasses =\n  "long classes";\nconst badgeSlot = "badge";', filename },
      { code: "const first = {\n  value: 2,\n};\n\nconst second = 3;", filename },
      { code: "const first = 1;\n\nexport const second = 2;", filename },
      { code: "const first = 1;\n\n// Deliberate group\nconst second = 2;", filename },
      { code: "const first = 1;\n/* Deliberate group */\n\nconst second = 2;", filename },
      { code: "function run() {\n  const first = 1;\n\n  const second = 2;\n}", filename },
      { code: 'const selectTriggerSlot = "select-trigger";\n\nenum SelectTriggerSize { Small = "sm" }', filename },
      { code: 'enum SelectTriggerSize { Small = "sm" }\n\nconst selectTriggerSlot = "select-trigger";', filename },
      {
        code: 'const selectTriggerSlot = "select-trigger";\n// Size options\nenum SelectTriggerSize { Small = "sm" }',
        filename,
      },
      { code: "const first = 1, other = 2;\n\nconst second = 3;", filename },
      { code: "const { first } = config;\n\nconst second = 2;", filename },
      { code: "interface First {}\n\ninterface Second {}", filename },
      { code: "function first() {}\n\nfunction second() {}", filename },
      { code: "const first = 1;\n\nconst second = 2;", filename: "scripts/build.ts" },
    ],
    invalid: [
      {
        code: "type A = string;\nexport type B = A;",
        output: "type A = string;\n\nexport type B = A;",
        filename,
        errors: [{ message: BOUNDARY_MESSAGE }],
      },
      {
        code: "export type A = string;\r\ntype B = A;",
        output: "export type A = string;\r\n\r\ntype B = A;",
        filename,
        errors: [{ message: BOUNDARY_MESSAGE }],
      },
      {
        code: 'export type MediaLayerData = Extract<Layer, { type: LayerType.Media }>;\n\nexport type Position = TextLayerData["position"];',
        output:
          'export type MediaLayerData = Extract<Layer, { type: LayerType.Media }>;\nexport type Position = TextLayerData["position"];',
        filename,
        errors: [{ message: TYPE_MESSAGE }],
      },
      {
        code: "type A = string;\r\n\r\ntype B = number;",
        output: "type A = string;\r\ntype B = number;",
        filename,
        errors: [{ message: TYPE_MESSAGE }],
      },
      {
        code: "const first = 1;\n\nconst second = 2;",
        output: "const first = 1;\nconst second = 2;",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: 'const badgeSecondaryClasses =\n  "long classes";\n\nconst badgeSlot = "badge";',
        output: 'const badgeSecondaryClasses =\n  "long classes";\nconst badgeSlot = "badge";',
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "const first = 1;\nconst second = {\n  value: 2,\n};",
        output: "const first = 1;\n\nconst second = {\n  value: 2,\n};",
        filename,
        errors: [{ message: STRUCTURED_MESSAGE }],
      },
      {
        code: "export const first = getQuery(\n  key,\n);\n\nexport const second = getQuery(\n  key,\n);",
        output: "export const first = getQuery(\n  key,\n);\nexport const second = getQuery(\n  key,\n);",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "const first = 1;\nexport const second = 2;",
        output: "const first = 1;\n\nexport const second = 2;",
        filename,
        errors: [{ message: VISIBILITY_MESSAGE }],
      },
      {
        code: "const first = 1;\r\nexport const second = 2;",
        output: "const first = 1;\r\n\r\nexport const second = 2;",
        filename,
        errors: [{ message: VISIBILITY_MESSAGE }],
      },
      {
        code: "const first = 1;\n\n\nconst second = 2;",
        output: "const first = 1;\nconst second = 2;",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "const first = 1;\n  \n  const second = 2;",
        output: "const first = 1;\n  const second = 2;",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "const first = 1;\nconst second = 2;\n\nconst third = 3;\n\nconst fourth = 4;",
        output: "const first = 1;\nconst second = 2;\nconst third = 3;\nconst fourth = 4;",
        filename,
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        code: 'const selectTriggerSlot = "select-trigger";\nenum SelectTriggerSize { Small = "sm" }',
        output: 'const selectTriggerSlot = "select-trigger";\n\nenum SelectTriggerSize { Small = "sm" }',
        filename,
        errors: [{ message: BOUNDARY_MESSAGE }],
      },
      {
        code: 'export enum SelectTriggerSize { Small = "sm" }\r\nexport const selectTriggerSlot = "select-trigger";',
        output:
          'export enum SelectTriggerSize { Small = "sm" }\r\n\r\nexport const selectTriggerSlot = "select-trigger";',
        filename,
        errors: [{ message: BOUNDARY_MESSAGE }],
      },
      {
        code: "import type { X } from './x';\ntype Value = X;\nenum Kind { A = 1 }\nconst first = 1;\nfunction run() {}\nexport { run };",
        output:
          "import type { X } from './x';\n\ntype Value = X;\n\nenum Kind { A = 1 }\n\nconst first = 1;\n\nfunction run() {}\n\nexport { run };",
        filename,
        errors: [
          { message: BOUNDARY_MESSAGE },
          { message: BOUNDARY_MESSAGE },
          { message: BOUNDARY_MESSAGE },
          { message: BOUNDARY_MESSAGE },
          { message: BOUNDARY_MESSAGE },
        ],
      },
      {
        code: "const first = 1; const second = 2;",
        output: "const first = 1;\n const second = 2;",
        filename,
        errors: [{ message: MESSAGE }],
      },
    ],
  });
});

void describe("Consecutive enum declarations MUST be separated by a blank line.", () => {
  ruleTester.run("enum-spacing", spacingRule, {
    valid: [
      { code: "enum First { A = 1 }\n\nenum Second { B = 2 }", filename },
      { code: "export enum First { A = 1 }\n\nexport enum Second { B = 2 }", filename },
      { code: "enum First { A = 1 }\n// Separate group\nenum Second { B = 2 }", filename },
    ],
    invalid: [
      {
        code: "enum First { A = 1 }\nenum Second { B = 2 }",
        output: "enum First { A = 1 }\n\nenum Second { B = 2 }",
        filename,
        errors: [{ message: ENUM_MESSAGE }],
      },
      {
        code: "export enum First { A = 1 }\r\nexport enum Second { B = 2 }",
        output: "export enum First { A = 1 }\r\n\r\nexport enum Second { B = 2 }",
        filename,
        errors: [{ message: ENUM_MESSAGE }],
      },
    ],
  });
});
