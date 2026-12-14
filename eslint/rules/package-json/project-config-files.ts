/** Filesystem boundary for package.json rules that inspect repository configuration. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export interface WorkflowInputs {
  files: ReadonlyMap<string, string>;
  errors: readonly string[];
}

/** Explicit read boundary shared by native project configuration and virtual tests. */
export interface ProjectConfigFileSystem {
  exists: (file: string) => boolean;
  readDirectory: (directory: string) => string[];
  readText: (file: string) => string;
}

const physicalProjectConfigFileSystem: ProjectConfigFileSystem = {
  exists: existsSync,
  readDirectory: (directory) => readdirSync(directory),
  readText: (file) => readFileSync(file, "utf8"),
};

const CONFIG_NAMES = [
  "vitest.config.ts",
  "vitest.config.mts",
  "vitest.config.cts",
  "vitest.config.js",
  "vitest.config.mjs",
  "vitest.config.cjs",
] as const;

/** A missing GitHub Actions directory means the repository may use another CI provider. */
export function loadWorkflowInputs(
  root: string,
  fs: ProjectConfigFileSystem = physicalProjectConfigFileSystem,
): WorkflowInputs | undefined {
  const dir = path.join(root, ".github", "workflows");
  if (!fs.exists(dir)) return undefined;
  const files = new Map<string, string>();
  const errors: string[] = [];
  let entries: string[];
  try {
    entries = fs.readDirectory(dir);
  } catch (error) {
    return { files, errors: [`workflows: ${error instanceof Error ? error.message : String(error)}`] };
  }
  for (const name of entries.filter((entry) => /\.ya?ml$/i.test(entry)).sort()) {
    try {
      files.set(name, fs.readText(path.join(dir, name)));
    } catch (error) {
      errors.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return { files, errors };
}

export interface VitestConfigText {
  name: string;
  content: string;
}

/** Resolve the same config priority as Vitest itself. */
export function loadVitestConfig(
  root: string,
  fs: ProjectConfigFileSystem = physicalProjectConfigFileSystem,
): VitestConfigText | undefined {
  for (const name of CONFIG_NAMES) {
    const file = path.join(root, name);
    if (!fs.exists(file)) continue;
    try {
      return { name, content: fs.readText(file) };
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/** Capture named root configuration files once for pure rule analysis. */
export function loadRootConfigFiles(
  root: string,
  names: readonly string[],
  fs: ProjectConfigFileSystem = physicalProjectConfigFileSystem,
): ReadonlyMap<string, string> {
  const files = new Map<string, string>();
  for (const name of names) {
    const file = path.join(root, name);
    try {
      files.set(file, fs.readText(file));
    } catch {
      // Missing or unreadable configs do not prove compliance.
    }
  }
  return files;
}
