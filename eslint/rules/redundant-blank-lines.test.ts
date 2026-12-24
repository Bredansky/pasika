import { describe, ruleTester, srcFile } from "../rule-tester";
import { constantCasingRule } from "./constant-casing";

const MESSAGE =
  "Blank lines between statements inside a block are redundant unless required around control-flow statements. " +
  "See docs/next-codebase-guide/rules/constants-rule.md";
const filename = srcFile("features/planner/run-plan.ts");

void describe("Redundant blank lines inside blocks are removed unless required around control-flow statements.", () => {
  ruleTester.run("constant-casing", constantCasingRule, {
    valid: [
      {
        code: "function run() {\n  const first = 1;\n  return first;\n}",
        filename,
      },
      {
        code: "function run() {\n  const first = 1;\n\n  if (first > 0) {\n    return first;\n  }\n\n  return 0;\n}",
        filename,
      },
      {
        code: "function first() {\n  return 1;\n}\n\nfunction second() {\n  return 2;\n}",
        filename,
      },
      {
        code: "function run() {}",
        filename,
      },
    ],
    invalid: [
      {
        code: "function run() {\n  const first = 1;\n\n  const second = 2;\n\n  return first + second;\n}",
        output: "function run() {\n  const first = 1;\n  const second = 2;\n  return first + second;\n}",
        filename,
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        code: "function run() {\n\n  const first = 1;\n  return first;\n\n}",
        output: "function run() {\n  const first = 1;\n  return first;\n}",
        filename,
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        code: "function run(value: number) {\n  const doubled = value * 2;\n\n  if (doubled > 0) {\n    return doubled;\n  }\n\n  const result = doubled;\n\n  return result;\n}",
        output:
          "function run(value: number) {\n  const doubled = value * 2;\n\n  if (doubled > 0) {\n    return doubled;\n  }\n\n  const result = doubled;\n  return result;\n}",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "function run() {\r\n  const first = 1;\r\n\r\n  return first;\r\n}",
        output: "function run() {\r\n  const first = 1;\r\n  return first;\r\n}",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: 'it("works", () => {\n  const html = render();\n\n  expect(html).toContain("#");\n});',
        output: 'it("works", () => {\n  const html = render();\n  expect(html).toContain("#");\n});',
        filename,
        errors: [{ message: MESSAGE }],
      },
    ],
  });
});
