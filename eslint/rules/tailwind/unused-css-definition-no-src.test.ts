import { realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll } from "vitest";
import { physicalFixture } from "../../../test-utils/physical-fixture";
import { describe, fixtureTailwindRuleTester } from "./rule-tester";
import { unusedCssDefinitionRule } from "./unused-css-definition";

const fixture = physicalFixture("unused-css-no-src");
const root = realpathSync(fixture.root);
writeFileSync(path.join(root, "src"), "not a directory");
afterAll(fixture.cleanup);

void describe("The unused CSS definition rule MUST be inert when the source root is not a directory.", () => {
  fixtureTailwindRuleTester(root).run("unused-css-definition", unusedCssDefinitionRule, {
    valid: [{ code: "@utility orphan { @apply px-1; }", filename: path.join(root, "styles.css") }],
    invalid: [],
  });
});
