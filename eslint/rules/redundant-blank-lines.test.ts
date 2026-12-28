import path from "node:path";
import { describe, ruleTester, srcFile } from "../rule-tester";
import { constantCasingRule } from "./constant-casing";

const MESSAGE =
  "Blank lines between single-line statements inside a block are redundant unless kept around multiline control-flow/structural/function call statements or before return. " +
  "See docs/next-codebase-guide/rules/constants-rule.md";
const mockMessage =
  "Blank lines between consecutive vi.mock calls are redundant. See docs/next-codebase-guide/rules/constants-rule.md";
const filename = srcFile("features/planner/run-plan.ts");

void describe("Redundant blank lines inside blocks are removed unless kept around multiline statements or before return.", () => {
  ruleTester.run("constant-casing", constantCasingRule, {
    valid: [
      {
        code: "function run() {\n  const first = 1;\n  finish(first);\n}",
        filename,
      },
      {
        code: "function run() {\n  const first = 1;\n\n  return first;\n}",
        filename,
      },
      {
        code: "function run(values: number[]) {\n  reset();\n  for (const value of values) handle(value);\n  finish();\n}",
        filename,
      },
      {
        code: "function run() {\n  const first = 1;\n\n  const labels = {\n    first,\n  };\n\n  const after = labels.first;\n\n  return after;\n}",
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
      {
        code: "function run() {\n  setup(\n    value,\n  );\n\n  finish();\n}",
        filename,
      },
      {
        code: 'import { vi } from "vitest";\n\nvi.mock("./first");\nvi.mock("./second");',
        filename,
      },
      {
        code: 'import { vi } from "vitest";\n\nvi.mock("./first");\n\ndescribe("works", () => {});',
        filename,
      },
      {
        code: 'import { vi } from "vitest";\n\nvi.mock("./first");\n// keep\nvi.mock("./second");',
        filename,
      },
    ],
    invalid: [
      {
        code: "function run() {\n  const first = 1;\n\n  const second = 2;\n\n  return first + second;\n}",
        output: "function run() {\n  const first = 1;\n  const second = 2;\n\n  return first + second;\n}",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "function run() {\n\n  const first = 1;\n  finish(first);\n\n}",
        output: "function run() {\n  const first = 1;\n  finish(first);\n}",
        filename,
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        code: "function run() {\r\n  const first = 1;\r\n\r\n  const second = 2;\r\n\r\n  return first + second;\r\n}",
        output: "function run() {\r\n  const first = 1;\r\n  const second = 2;\r\n\r\n  return first + second;\r\n}",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "function run(values: number[]) {\n  reset();\n\n  for (const value of values) handle(value);\n\n  finish();\n}",
        output:
          "function run(values: number[]) {\n  reset();\n  for (const value of values) handle(value);\n  finish();\n}",
        filename,
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        code: 'it("works", () => {\n  const html = render();\n\n  expect(html).toContain("#");\n});',
        output: 'it("works", () => {\n  const html = render();\n  expect(html).toContain("#");\n});',
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "function run(value: number) {\n  const first =\n    value + 1;\n\n  const second = first * 2;\n\n  finish(second);\n}",
        output:
          "function run(value: number) {\n  const first =\n    value + 1;\n  const second = first * 2;\n  finish(second);\n}",
        filename,
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        code: 'test("works", () => {\n  logger.debug("one");\n\n  await page.click("Drafts");\n\n  expect(page).toBeVisible();\n});',
        output:
          'test("works", () => {\n  logger.debug("one");\n  await page.click("Drafts");\n  expect(page).toBeVisible();\n});',
        filename: path.resolve("e2e", "drafts-list.spec.ts"),
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        code: 'import { vi } from "vitest";\n\nvi.mock("./first");\n\nvi.mock("./second");',
        output: 'import { vi } from "vitest";\n\nvi.mock("./first");\nvi.mock("./second");',
        filename,
        errors: [{ message: mockMessage }],
      },
    ],
  });
});
