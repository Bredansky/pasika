import assert from "node:assert/strict";
import path from "node:path";
import { ESLint } from "eslint";
import { it } from "vitest";
import { pasikaNextjsApp } from "../../index";
import { buildProjectIndex } from "../../project/index";
import { projectRule } from "../project-rule";
import { noCssComments, noCssCommentsRule } from "./no-css-comments";
import { describe, tailwindRuleTester } from "./rule-tester";

const filename = path.resolve("src/app/styles/globals.css");
const message =
  "Unnecessary CSS comment. Only Pasika-required consumer groups, Tailwind defaults and external package annotations are allowed.";

void describe("Reject ordinary CSS comments while preserving required annotations", () => {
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

void describe("Only external package annotations MUST remain when captured sibling stylesheets own no matching CSS variable.", () => {
  const root = path.resolve("/__pasika_css_comment_fixture__/src");
  const current = path.join(root, "app", "styles", "globals.css");
  const sibling = path.join(root, "app", "styles", "shared.css");
  const index = buildProjectIndex(
    root,
    new Map([
      [sibling, ":root { --local-color: red; }"],
      [current, ":root { --stale-color: blue; }"],
    ]),
  );
  const rule = projectRule(noCssComments, () => index);
  tailwindRuleTester.run("no-css-comments:snapshot", rule, {
    valid: [
      {
        filename: current,
        code: "@theme inline { --color-brand: var(--stale-color); /* @company/tokens */ }",
      },
    ],
    invalid: [
      {
        filename: current,
        code: "@theme inline { --color-brand: var(--local-color); /* @company/tokens */ }",
        errors: [{ message }],
      },
    ],
  });
});

void describe("Apply the CSS comment rule to application stylesheets", () => {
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
