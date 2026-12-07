import assert from "node:assert/strict";
import { ESLint } from "eslint";
import { describe, it } from "vitest";
import { pasikaApp } from "../index";
import { ruleTester } from "../rule-tester";
import { noCommentsRule } from "./no-comments";

const message = "Comments are not allowed in application code. Express intent through names and structure instead.";

void describe("Comments MUST NOT appear in JavaScript, TypeScript, JSX, TSX, or CSS, except executable hashbangs and Pasika-required CSS annotations (consumer groups, Tailwind defaults, and external providers) in their prescribed syntax and placement.", () => {
  ruleTester.run("no-comments:hashbang", noCommentsRule, {
    valid: ["#!/usr/bin/env node\\nconst value = true;"],
    invalid: [],
  });
});

void describe("Reject explanatory comments in JavaScript and TypeScript", () => {
  ruleTester.run("no-comments", noCommentsRule, {
    valid: [
      'const label = "not // a comment";',
      'const label = "not /* a comment */";',
      "const value = /\\/\\//u.test(input);",
      "const description = `/* still a string */`;",
    ],
    invalid: [
      { code: "// Explain value\nconst value = 2;", errors: [{ message }] },
      { code: "const value = 2; // unnecessary", errors: [{ message }] },
      { code: "/* leading */ const value = 2;", errors: [{ message }] },
      { code: "/** @returns a value */\nfunction value() { return 2; }", errors: [{ message }] },
      { code: 'const card = <div>{/* explanation */ "value"}</div>;', errors: [{ message }] },
      { code: "/* first */\n// second\nconst value = 2;", errors: [{ message }, { message }] },
      { code: "const value = true; // @ts-ignore", errors: [{ message }] },
    ],
  });

  it("pasikaApp enforces the rule in scripts, configuration and source files", async () => {
    const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: pasikaApp });
    for (const filePath of [
      "scripts/check.ts",
      "src/features/card/card.js",
      "src/features/card/card.tsx",
      "eslint.config.ts",
    ]) {
      const [result] = await eslint.lintText("// Not needed\nexport const sample = true;", { filePath });
      assert.ok(
        result?.messages.some((entry) => entry.ruleId === "pasika/no-comments"),
        filePath,
      );
    }
  });
});
