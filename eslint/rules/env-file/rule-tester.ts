/**
 * Shared RuleTester wiring for the env file rule tests.
 */
import jsonPlugin from "@eslint/json";
import { describe, it } from "vitest";
import { CwdAwareRuleTester } from "../../rule-tester";
import { envFileRules } from "./index";

CwdAwareRuleTester.describe = describe;
CwdAwareRuleTester.it = it;

export const envFileRuleTester = new CwdAwareRuleTester({
  language: "json/json",
  plugins: {
    json: { languages: { json: jsonPlugin.languages.json } },
    pasika: { rules: envFileRules },
  },
});

export { describe };
