import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export interface HuskyConfiguration {
  preCommit: string | undefined;
  usesVulyk: boolean;
  tracksSuppressions: boolean;
}

/** Explicit read boundary shared by actual repository loads and virtual tests. */
export interface HuskyFileSystem {
  exists: (file: string) => boolean;
  readText: (file: string) => string;
}

const physicalHuskyFileSystem: HuskyFileSystem = {
  exists: existsSync,
  readText: (file) => readFileSync(file, "utf8"),
};

export function loadHuskyConfiguration(cwd: string, fs: HuskyFileSystem = physicalHuskyFileSystem): HuskyConfiguration {
  const hook = path.join(cwd, ".husky", "pre-commit");
  return {
    preCommit: fs.exists(hook) ? fs.readText(hook) : undefined,
    usesVulyk: fs.exists(path.join(cwd, "vulyk.config.ts")),
    tracksSuppressions: fs.exists(path.join(cwd, "eslint-suppressions.json")),
  };
}
