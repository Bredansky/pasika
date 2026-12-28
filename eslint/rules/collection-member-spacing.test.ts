import path from "node:path";
import { describe, fixtureRuleTester } from "../rule-tester";
import { constantCasingRule } from "./constant-casing";

const root = path.resolve("/__pasika_fixture__");
const ruleTester = fixtureRuleTester(root);
const filename = path.join(root, "src", "features", "home", "routes.ts");
const message =
  "Consecutive array and object elements must not be separated by blank lines. See docs/next-codebase-guide/rules/constants-rule.md";

void describe("Consecutive elements within array and object literals MUST NOT be separated by blank lines; intentional comments between elements MUST be preserved.", () => {
  ruleTester.run("constant-casing:collection-member-spacing", constantCasingRule, {
    valid: [
      {
        filename,
        code: 'const routes = new Set<string>([\n  "one",\n  "two",\n]);',
      },
      {
        filename,
        code: 'const routes = new Set<string>([\n  "one",\n\n  // Group boundary\n  "two",\n]);',
      },
      {
        filename,
        code: 'const routes = new Set<string>([\n  "one",\n  /** Group boundary */\n\n  "two",\n]);',
      },
      {
        filename,
        code: 'const settings = {\n  first: "one",\n  second: "two",\n};',
      },
      {
        filename,
        code: 'const single = ["one"];',
      },
      {
        filename,
        code: 'const sparse = ["one", , "two"];',
      },
      {
        filename: path.join(root, "tests", "sample.test.ts"),
        code: 'const settings = {\n  first: "one",\n\n  second: "two",\n};',
      },
    ],
    invalid: [
      {
        filename,
        code: 'const routes = new Set<string>([\n  "one",\n\n  "two",\n]);',
        output: 'const routes = new Set<string>([\n  "one",\n  "two",\n]);',
        errors: [{ message }],
      },
      {
        filename,
        code: 'const settings = {\n  first: "one",\n\n  second: "two",\n};',
        output: 'const settings = {\n  first: "one",\n  second: "two",\n};',
        errors: [{ message }],
      },
      {
        filename,
        code: 'const settings = {\r\n  first: "one",\r\n\r\n  second: "two",\r\n};',
        output: 'const settings = {\r\n  first: "one",\r\n  second: "two",\r\n};',
        errors: [{ message }],
      },
      {
        filename,
        code: 'const routes = [\n  "one",\n\n\n  "two",\n];',
        output: 'const routes = [\n  "one",\n  "two",\n];',
        errors: [{ message }],
      },
    ],
  });
});
