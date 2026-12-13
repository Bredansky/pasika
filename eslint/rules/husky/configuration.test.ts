import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { withPhysicalFixture } from "../../../test-utils/physical-fixture";
import { loadHuskyConfiguration } from "./configuration";

it("loads hook configuration from a real repository at the I/O boundary", () => {
  withPhysicalFixture("husky-config", (root) => {
    expect(loadHuskyConfiguration(root)).toEqual({ preCommit: undefined, usesVulyk: false, tracksSuppressions: false });
    mkdirSync(path.join(root, ".husky"));
    writeFileSync(path.join(root, ".husky", "pre-commit"), "npm run typecheck");
    writeFileSync(path.join(root, "vulyk.config.ts"), "export default {};");
    writeFileSync(path.join(root, "eslint-suppressions.json"), "{}");
    expect(loadHuskyConfiguration(root)).toEqual({
      preCommit: "npm run typecheck",
      usesVulyk: true,
      tracksSuppressions: true,
    });
  });
});
