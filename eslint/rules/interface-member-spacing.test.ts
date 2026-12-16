import path from "node:path";
import { describe, fixtureRuleTester } from "../rule-tester";
import { constantCasingRule } from "./constant-casing";

const root = path.resolve("/__pasika_fixture__");
const ruleTester = fixtureRuleTester(root);
const filename = path.join(root, "src", "features", "home", "milestone.tsx");
const message =
  "Consecutive interface properties must not be separated by blank lines. See docs/next-codebase-guide/rules/constants-rule.md";

void describe("Consecutive properties within a TypeScript `interface` MUST NOT be separated by blank lines; intentional comments between properties MUST be preserved.", () => {
  ruleTester.run("constant-casing:interface-member-spacing", constantCasingRule, {
    valid: [
      {
        filename,
        code: "interface MilestoneProps {\n  decoration?: React.ReactNode;\n  decorationOffset?: MilestoneDecorationOffset;\n  className?: string;\n}",
      },
      {
        filename,
        code: "interface Props {\n  children: React.ReactNode;\n\n  // Optional settings\n  compact?: boolean;\n}",
      },
      {
        filename,
        code: "interface Props {\n  first: string;\n  /** Group boundary */\n\n  second: number;\n}",
      },
      {
        filename,
        code: "interface Props {\n  first: string;\n\n  method(): void;\n}",
      },
      {
        filename,
        code: "type Props = {\n  first: string;\n\n  second: number;\n};",
      },
      {
        filename: path.join(root, "tests", "sample.test.ts"),
        code: "interface Props {\n  first: string;\n\n  second: number;\n}",
      },
    ],
    invalid: [
      {
        filename,
        code: "interface MilestoneProps {\n  decoration?: React.ReactNode;\n\n  decorationOffset?: MilestoneDecorationOffset;\n  className?: string;\n}",
        output:
          "interface MilestoneProps {\n  decoration?: React.ReactNode;\n  decorationOffset?: MilestoneDecorationOffset;\n  className?: string;\n}",
        errors: [{ message }],
      },
      {
        filename,
        code: "interface Props {\r\n  first: string;\r\n\r\n  second: number;\r\n}",
        output: "interface Props {\r\n  first: string;\r\n  second: number;\r\n}",
        errors: [{ message }],
      },
      {
        filename,
        code: "interface Props {\n  first: string;\n\n\n  second: number;\n}",
        output: "interface Props {\n  first: string;\n  second: number;\n}",
        errors: [{ message }],
      },
    ],
  });
});
