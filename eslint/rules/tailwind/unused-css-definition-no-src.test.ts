import path from "node:path";
import { projectRule } from "../project-rule";
import { describe, fixtureTailwindRuleTester } from "./rule-tester";
import { unusedCssDefinition } from "./unused-css-definition";

const root = path.resolve("/__pasika_no_project_fixture__");
const ruleWithoutProject = projectRule(unusedCssDefinition, () => undefined);

void describe("The unused CSS definition rule MUST be inert when the source root is not a directory.", () => {
  fixtureTailwindRuleTester(root).run("unused-css-definition", ruleWithoutProject, {
    valid: [{ code: "@utility orphan { @apply px-1; }", filename: path.join(root, "styles.css") }],
    invalid: [],
  });
});
