import path from "node:path";
import { expect, it } from "vitest";
import { describe, tailwindRuleTester } from "./rule-tester";
import { createTailwindDefaultCommentRule, tailwindDefaultCommentRule } from "./tailwind-default-comment";
import { matchesTailwindDefault, parseTailwindDefaults } from "./tailwind-defaults";

void describe("Theme tokens with values identical to the installed Tailwind defaults MUST end with `/* Tailwind default */` on the same declaration line, distinguishing required re-declarations after `--*: initial` from custom overrides.", () => {
  const filename = path.resolve("src/app/styles/globals.css");
  const error = (token: string): { message: string } => ({
    message: `Tailwind default token ${token} MUST end with /* Tailwind default */ on the declaration line.`,
  });
  tailwindRuleTester.run("tailwind-default-comment", tailwindDefaultCommentRule, {
    valid: [
      { filename, code: "@theme inline {\n --text-sm: 0.875rem; /* Tailwind default */\n}" },
      { filename, code: "@theme inline {\n --text-sm: 1rem;\n --tracking-retro: .35em;\n}" },
      { filename, code: "@theme inline {\n --text-sm--letter-spacing: 0.015em;\n}" },
      { filename, code: "@theme inline {\n --leading-normal: 1.5; /* Tailwind default */\n}" },
      { filename, code: ".a { --text-sm: 0.875rem; }" },
      { filename, code: "@theme inline {\n --color-brand: red;\n}" },
    ],
    invalid: [
      { filename, code: "@theme inline {\n --text-sm: 0.875rem;\n}", errors: [error("--text-sm")] },
      { filename, code: "@theme inline {\n --font-weight-bold: 700;\n}", errors: [error("--font-weight-bold")] },
      { filename, code: "@theme inline {\n --tracking-widest: 0.1em;\n}", errors: [error("--tracking-widest")] },
      {
        filename,
        code: "@theme inline {\n --leading-tight: 1.25; /* comment before */\n}",
        errors: [error("--leading-tight")],
      },
      {
        filename,
        code: "@theme inline {\n --text-xs: 0.75rem;\n /* Tailwind default */\n}",
        errors: [error("--text-xs")],
      },
      {
        filename,
        code: "@theme inline {\n --text-xs: 0.75rem; /* Tailwind default */\n --text-lg: 1.125rem;\n}",
        errors: [error("--text-lg")],
      },
    ],
  });
});

void describe("Tailwind theme defaults MUST be parsed from captured package CSS rather than reading files in the analysis rule.", () => {
  const filename = path.resolve("/__pasika_tailwind_theme_fixture__/src/app/styles/globals.css");
  const defaults = parseTailwindDefaults(
    [
      "/*",
      "  --color-brand: red;",
      "*/",
      "@theme default {",
      "  --text-sm: 0.875rem;",
      "  --leading-normal: 1.5;",
      "}",
    ].join("\n"),
  );
  it("ignores declaration-like CSS comments and normalizes captured default values", () => {
    expect(defaults.has("--color-brand")).toBe(false);
    expect(matchesTailwindDefault(defaults, "--text-sm", " 0.875rem ")).toBe(true);
    expect(matchesTailwindDefault(defaults, "--text-sm", "1rem")).toBe(false);
  });

  tailwindRuleTester.run(
    "tailwind-default-comment:snapshot",
    createTailwindDefaultCommentRule(() => defaults),
    {
      valid: [
        { filename, code: "@theme { --color-brand: red; --text-sm: 1rem; }" },
        { filename, code: "@theme {\n --text-sm: 0.875rem; /* Tailwind default */\n}" },
      ],
      invalid: [
        {
          filename,
          code: "@theme { --text-sm: 0.875rem; }",
          errors: [
            {
              message: "Tailwind default token --text-sm MUST end with /* Tailwind default */ on the declaration line.",
            },
          ],
        },
      ],
    },
  );
});
