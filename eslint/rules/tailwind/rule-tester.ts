/**
 * Shared RuleTester wiring for the CSS rule tests.
 *
 * Each `describe` title in a rule test is the exact text of the requirement the
 * case pins, which is how `pasika coverage` verifies that a requirement recorded
 * as lint-enforced has a test behind it.
 */
import css from "@eslint/css";
import { describe, it } from "vitest";
import { tailwindRules } from "../../index";
import { CwdAwareRuleTester } from "../../rule-tester";

CwdAwareRuleTester.describe = describe;
CwdAwareRuleTester.it = it;

const config = {
  language: "css/css" as const,
  languageOptions: { tolerant: true },
  plugins: { css, pasika: { rules: tailwindRules } },
};

export const tailwindRuleTester = new CwdAwareRuleTester(config);

/** Use a virtual project root without mutating process.cwd(). */
export function fixtureTailwindRuleTester(root: string): CwdAwareRuleTester {
  return new CwdAwareRuleTester(config, root);
}

export { describe };
