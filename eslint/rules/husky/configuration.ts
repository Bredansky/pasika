import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export interface HuskyConfiguration {
  preCommit: string | undefined;
  usesVulyk: boolean;
  tracksSuppressions: boolean;
}

export function loadHuskyConfiguration(cwd: string): HuskyConfiguration {
  const hook = path.join(cwd, ".husky", "pre-commit");
  return {
    preCommit: existsSync(hook) ? readFileSync(hook, "utf8") : undefined,
    usesVulyk: existsSync(path.join(cwd, "vulyk.config.ts")),
    tracksSuppressions: existsSync(path.join(cwd, "eslint-suppressions.json")),
  };
}
