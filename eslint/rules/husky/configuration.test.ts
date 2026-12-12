import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { loadHuskyConfiguration } from "./configuration";

it("loads hook configuration from a real repository at the I/O boundary", () => {
  const root = mkdtempSync(path.join(tmpdir(), "pasika-hook-loader-"));
  try {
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
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});
