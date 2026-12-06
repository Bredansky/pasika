import assert from "node:assert/strict";
import { ESLint } from "eslint";
import { describe, it } from "vitest";
import { pasikaApp, pasikaNextjsApp } from "../index";
import { CwdAwareRuleTester } from "../rule-tester";
import { noEslintDisableRule } from "./no-eslint-disable";

const ruleTester = new CwdAwareRuleTester({ linterOptions: { noInlineConfig: true } });
const directive = ["eslint", "disable"].join("-");
const message = "Do not use eslint-disable directives. Fix the underlying lint violation instead.";

void describe("A repository MUST NOT use inline ESLint suppression directives; it MUST fix the underlying lint violation.", () => {
  ruleTester.run("no-eslint-disable", noEslintDisableRule, {
    valid: [`// Ordinary comment\nconst sample = "${directive}";`, "const value = true;"],
    invalid: [
      {
        code: `// ${directive}-next-line no-console\nconst value = true;`,
        errors: [
          {
            message: `'// ${directive}-next-line no-console' has no effect because you have 'noInlineConfig' setting in your config.`,
          },
          { message },
        ],
      },
    ],
  });

  it("pasikaApp enforces the rule even if the directive targets the rule itself", async () => {
    const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: pasikaApp });
    const cases: [string, string][] = [
      ["scripts/check.ts", `// ${directive}-next-line pasika/no-eslint-disable`],
      ["src/features/card/card.js", `/* ${directive} pasika/no-eslint-disable */`],
      ["src/features/card/card.jsx", `// ${directive}-line no-console`],
    ];
    for (const [filePath, comment] of cases) {
      const [result] = await eslint.lintText(`${comment}\nconst result = true;`, { filePath });
      assert.ok(
        result?.messages.some((entry) => entry.ruleId === "pasika/no-eslint-disable" && entry.message === message),
        `pasikaApp must report ${filePath}`,
      );
      const config: unknown = await eslint.calculateConfigForFile(filePath);
      assert.ok(config && typeof config === "object" && "linterOptions" in config);
      const options: unknown = config.linterOptions;
      assert.ok(options && typeof options === "object" && "noInlineConfig" in options);
      assert.equal(options.noInlineConfig, true);
    }
  });

  it("pasikaNextjsApp inherits the enforced rule and noInlineConfig from pasikaApp", () => {
    const block = pasikaApp.find(
      (entry) => entry.linterOptions?.noInlineConfig === true && entry.rules?.["pasika/no-eslint-disable"] === "error",
    );
    assert.ok(block);
    assert.ok(pasikaNextjsApp.includes(block));
  });

  it("allows ordinary comments and strings that mention the directive", async () => {
    const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: pasikaApp });
    const [result] = await eslint.lintText(
      `// Clarify why suppressions are forbidden.\nconst sample = "${directive}";`,
      { filePath: "scripts/check.js" },
    );
    assert.ok(!result?.messages.some((entry) => entry.ruleId === "pasika/no-eslint-disable"));
  });
});
