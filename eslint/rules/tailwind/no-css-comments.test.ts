import assert from "node:assert/strict";
import path from "node:path";
import { ESLint } from "eslint";
import { it } from "vitest";
import { pasikaNextjsApp } from "../../index";
import { noCssCommentsRule } from "./no-css-comments";
import { describe, tailwindRuleTester } from "./rule-tester";

const filename = path.resolve("src/app/styles/globals.css");
const message =
  "Unnecessary CSS comment. Only Pasika-required consumer groups, Tailwind defaults and external package annotations are allowed.";

void describe("Application CSS MUST NOT contain comments except annotations required by Pasika's CSS consumer-group, Tailwind-default, and external-provider rules.", () => {
  tailwindRuleTester.run("no-css-comments", noCssCommentsRule, {
    valid: [
      { filename, code: "@theme inline { --color-ink: #123456; }" },
      { filename, code: "@theme inline { --spacing: 0.25rem; /* Tailwind default */ }" },
      { filename, code: "/* global */\n@theme inline { --color-brand: red; }" },
      { filename, code: "/* Group: features/editor/editor-panel.tsx */\n@utility editor-frame { @apply rounded-md; }" },
      { filename, code: "@theme inline {\n --font-sans: var(--font-inter, Arial); /* next */\n}" },
      { filename, code: "@theme inline {\n --color-brand: var(--vendor-color); /* @company/tokens */\n}" },
      {
        filename,
        code: "@utility origin-radix {\n @apply origin-(--radix-select-content-transform-origin); /* @radix-ui/react-select */\n}",
      },
      { filename, code: '.message::before { content: "/* literal */"; }' },
      { filename, code: "@theme inline { --color-ink: red; }\n@utility title { @apply text-ink; }" },
    ],
    invalid: [
      { filename, code: "/* Use our brand colors */\n@theme inline { --color-ink: red; }", errors: [{ message }] },
      { filename, code: "@theme inline {\n --color-ink: red; /* note */\n}", errors: [{ message }] },
      { filename, code: "/* Group: irrelevant */\n@theme inline { --color-brand: red; }", errors: [{ message }] },
      { filename, code: "@theme inline {\n --color-ink: red; /* next */\n}", errors: [{ message }] },
      { filename, code: "@theme inline {\n --color-ink: red; /* Tailwind default */\n}", errors: [{ message }] },
      {
        filename,
        code: "/* @company/tokens */\n@theme inline { --color-brand: var(--vendor-color); }",
        errors: [{ message }],
      },
      { filename, code: ":root { --font-sans: var(--font-inter, Arial); /* next */ }", errors: [{ message }] },
      {
        filename,
        code: "@utility origin-radix {\n @apply origin-top; /* @radix-ui/react-select */\n}",
        errors: [{ message }],
      },
      {
        filename,
        code: "/* first */\n/* second */\n@theme inline { --color-ink: red; }",
        errors: [{ message }, { message }],
      },
    ],
  });
});

void describe("Permitted CSS annotations MUST follow the exact syntax and placement of their corresponding CSS rules.", () => {
  it("enforces the CSS rule in both the main entry and feature stylesheets", async () => {
    const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: pasikaNextjsApp });
    for (const filePath of ["src/app/styles/globals.css", "src/app/styles/editor.css"]) {
      const config: unknown = await eslint.calculateConfigForFile(filePath);
      assert.ok(config && typeof config === "object" && "rules" in config);
      const rules: unknown = config.rules;
      assert.ok(rules && typeof rules === "object" && "pasika/no-css-comments" in rules);
      const setting: unknown = rules["pasika/no-css-comments"];
      assert.ok(Array.isArray(setting));
      assert.equal(setting[0], 2, filePath);
    }
  });
});
