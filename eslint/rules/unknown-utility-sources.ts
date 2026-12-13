/**
 * Filesystem boundary for unknown-utility CSS inventories.
 * Application sources come from the shared ProjectIndex; only imported npm
 * package manifests and stylesheets need separate reads from node_modules.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { getProjectIndex } from "../project/load-project";

/** The npm package containing a bare @import specifier. */
function packageNameOf(specifier: string): string | undefined {
  if (specifier.startsWith(".") || specifier.startsWith("/")) return undefined;
  const segments = specifier.split("/");
  return specifier.startsWith("@") ? segments.slice(0, 2).join("/") : segments[0];
}

/** Combine captured project CSS with imported package CSS via a supplied text reader. */
export function resolveImportedStylesheets(
  projectSources: ReadonlyMap<string, string>,
  readText: (file: string) => string | undefined,
): ReadonlyMap<string, string> {
  const sources = new Map([...projectSources].filter(([file]) => path.extname(file) === ".css"));
  // Packages imported by packages were not included by the original inventory.
  for (const [file, css] of [...sources]) {
    for (const match of css.matchAll(/@import\s+(?:url\(\s*)?["'](?<specifier>[^"']+)["']/gi)) {
      const specifier = match.groups?.specifier;
      const name = specifier && packageNameOf(specifier);
      if (!name || name === "tailwindcss") continue;
      let directory = path.dirname(file);
      while (directory !== path.dirname(directory)) {
        const packageRoot = path.join(directory, "node_modules", name);
        const manifest = readText(path.join(packageRoot, "package.json"));
        if (manifest !== undefined) {
          const stylesheet = /"style"\s*:\s*"(?<file>[^"]+\.css)"/.exec(manifest)?.groups?.file;
          const main = /"main"\s*:\s*"(?<file>[^"]+\.css)"/.exec(manifest)?.groups?.file;
          const target = stylesheet ?? main;
          if (target) {
            const resolved = path.resolve(packageRoot, target);
            const text = readText(resolved);
            if (text !== undefined) sources.set(resolved, text);
          }
          break;
        }
        directory = path.dirname(directory);
      }
    }
  }
  return sources;
}

/** One captured CSS text inventory for a lint session. */
export function loadUnknownUtilityStyles(sourceRoot: string): ReadonlyMap<string, string> | undefined {
  const index = getProjectIndex(sourceRoot);
  if (!index) return undefined;
  return resolveImportedStylesheets(index.sources, (file) => {
    try {
      return readFileSync(file, "utf8");
    } catch {
      return undefined;
    }
  });
}
