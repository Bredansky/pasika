import { readFileSync, readdirSync, statSync } from "node:fs";
import { createProjectSourceLoader, type ProjectFileSystem } from "./project-source-loader";
import { specifierCandidates } from "./index";

const physicalFileSystem: ProjectFileSystem = {
  readDirectory: (directory) => readdirSync(directory),
  readDirectoryWithTypes: (directory) => readdirSync(directory, { withFileTypes: true }),
  stat: (file) => statSync(file),
  readText: (file) => readFileSync(file, "utf8"),
};

/** Resolve physical files at the I/O boundary for rules not yet using the source snapshot. */
export function resolveFileSpecifier(fromFile: string, specifier: string, sourceRoot: string): string | undefined {
  for (const candidate of specifierCandidates(fromFile, specifier, sourceRoot)) {
    try {
      if (statSync(candidate).isFile()) return candidate;
    } catch {
      // Continue to the next candidate.
    }
  }
  return undefined;
}

const physicalLoader = createProjectSourceLoader(physicalFileSystem);

export const getProjectIndex = physicalLoader.getProjectIndex;
export const clearProjectIndex = physicalLoader.clearProjectIndex;
export const getRepositorySources = physicalLoader.getRepositorySources;
