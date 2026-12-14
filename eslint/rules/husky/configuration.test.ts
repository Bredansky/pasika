import path from "node:path";
import { expect, it } from "vitest";
import { loadHuskyConfiguration } from "./configuration";

it("loads the hook, Vulyk and suppression flags from a captured filesystem", () => {
  const root = path.resolve("/__pasika_virtual_husky__");
  const files = new Map<string, string>();
  const fs = {
    exists: (file: string): boolean => files.has(file),
    readText: (file: string): string => {
      const value = files.get(file);
      if (value === undefined) throw new Error("Missing file");
      return value;
    },
  };
  expect(loadHuskyConfiguration(root, fs)).toEqual({
    preCommit: undefined,
    usesVulyk: false,
    tracksSuppressions: false,
  });
  files.set(path.join(root, ".husky", "pre-commit"), "npm run typecheck");
  files.set(path.join(root, "vulyk.config.ts"), "export default {};");
  files.set(path.join(root, "eslint-suppressions.json"), "{}");
  expect(loadHuskyConfiguration(root, fs)).toEqual({
    preCommit: "npm run typecheck",
    usesVulyk: true,
    tracksSuppressions: true,
  });
  files.delete(path.join(root, "vulyk.config.ts"));
  expect(loadHuskyConfiguration(root, fs).usesVulyk).toBe(false);
});
