/** Locate the coverage registry, independently from CLI argument handling. */
import { existsSync } from "node:fs";
import path from "node:path";

export const REGISTRY_RELATIVE_PATH = path.join("scripts", "registry.json");

export function findRegistryRoot(
  startDir: string,
  fileExists: (file: string) => boolean = existsSync,
): string | undefined {
  let directory = path.resolve(startDir);
  for (;;) {
    if (fileExists(path.join(directory, REGISTRY_RELATIVE_PATH))) return directory;
    const parent = path.dirname(directory);
    if (parent === directory) return undefined;
    directory = parent;
  }
}
