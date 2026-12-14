import path from "node:path";
import { describe, ruleTester } from "../rule-tester";
import { createUnknownUtilityRule } from "./unknown-utility";

const root = path.resolve("/__pasika_fixture__");
const file = (relative: string): string => path.join(root, "src", relative);
const globals = path.join(root, "src", "app", "styles", "globals.css");
const css = '@import "tailwindcss";\n@theme inline { --*: initial; --spacing-4: 1rem; }';
const sources = new Map([[globals, css]]);
const unknownUtilityRule = createUnknownUtilityRule(() => sources);

const missing = (name: string): string =>
  `Utility class "${name}" is not a custom @utility, a theme-generated utility, or a built-in Tailwind utility.`;

void describe("Numeric spacing utilities MUST be backed by the base `--spacing` token after the global theme reset.", () => {
  ruleTester.run("unknown-utility-reset-spacing", unknownUtilityRule, {
    valid: [
      {
        code: '<div className="w-full mx-auto p-px border-2" />',
        filename: file("shared/spaced.tsx"),
      },
    ],
    invalid: [
      {
        code: '<div className="p-4 px-4 gap-4 size-4 inset-4" />',
        filename: file("shared/spaced.tsx"),
        errors: ["p-4", "px-4", "gap-4", "size-4", "inset-4"].map((name) => ({ message: missing(name) })),
      },
      {
        code: '<div className="p-2 px-2 gap-2 inset-0 size-0 translate-x-2" />',
        filename: file("shared/spaced.tsx"),
        errors: ["p-2", "px-2", "gap-2", "inset-0", "size-0", "translate-x-2"].map((name) => ({
          message: missing(name),
        })),
      },
    ],
  });
});
