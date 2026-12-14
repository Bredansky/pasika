import path from "node:path";
import { describe, ruleTester } from "../rule-tester";
import { createUnknownUtilityRule } from "./unknown-utility";

const root = path.resolve("/__pasika_fixture__");
const file = (relative: string): string => path.join(root, "src", relative);
const globals = path.join(root, "src", "app", "styles", "globals.css");
const css = [
  '@import "tailwindcss";',
  "@theme inline {",
  "  --*: initial;",
  "  /* Shared spacing scale */",
  "  --spacing: 0.25rem;",
  "  /* --color-only-in-comment: #ffffff; */",
  "}",
].join("\n");
const sources = new Map([[globals, css]]);
const unknownUtilityRule = createUnknownUtilityRule(() => sources);

void describe("Theme comments MUST NOT hide the base spacing token or register commented-out values.", () => {
  ruleTester.run("unknown-utility-commented-theme", unknownUtilityRule, {
    valid: [
      {
        code: '<div className="px-4 gap-2 top-1/4 left-1/2 inset-0" />',
        filename: file("shared/spaced.tsx"),
      },
    ],
    invalid: [
      {
        code: '<div className="text-only-in-comment" />',
        filename: file("shared/spaced.tsx"),
        errors: [
          {
            message:
              'Utility class "text-only-in-comment" is not a custom @utility, a theme-generated utility, or a built-in Tailwind utility.',
          },
        ],
      },
    ],
  });
});
