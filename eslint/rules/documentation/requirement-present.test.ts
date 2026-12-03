import { requirementPresentRule } from "./requirement-present";
import { describe, documentationRuleTester } from "./rule-tester";

void describe("A Policy MUST state every requirement as a bullet that uses RFC 2119 vocabulary.", () => {
  documentationRuleTester.run("requirement-present", requirementPresentRule, {
    valid: [
      { filename: "foo-policy.md", code: "# Foo Policy\n\n- Values MUST be kebab-case." },
      { filename: "foo-guide.md", code: "# Foo Guide" },
    ],
    invalid: [
      {
        filename: "foo-policy.md",
        code: "# Foo Policy\n\n- Values are kebab-case.",
        errors: [{ message: "policy document states no requirement" }],
      },
    ],
  });
});
