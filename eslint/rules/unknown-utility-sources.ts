/**
 * Filesystem boundary for unknown-utility CSS inventories.
 * Application sources come from the shared ProjectIndex; only imported npm
 * package manifests and stylesheets need separate reads from node_modules.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { generate, parse, walk } from "@eslint/css-tree";
import { getProjectIndex } from "../project/load-project";

/** Read actual CSS @import at-rules; quoted content and comments are not imports. */
function importedStylesheets(css: string): string[] {
  const specifiers: string[] = [];
  try {
    walk(parse(css, { parseAtrulePrelude: false }), {
      enter(node) {
        if (node.type !== "Atrule" || node.name !== "import" || !node.prelude) return;
        const prelude = generate(node.prelude);
        const match = /^\s*(?:url\(\s*)?["'](?<specifier>[^"']+)["']/u.exec(prelude);
        if (match?.groups?.specifier) specifiers.push(match.groups.specifier);
      },
    });
  } catch {
    // Syntax diagnostics belong to the CSS parser; malformed imports add no package source.
  }
  return specifiers;
}

/** Package and requested export key for a bare CSS import. */
function packageImport(specifier: string): { name: string; subpath: string | undefined } | undefined {
  if (specifier.startsWith(".") || specifier.startsWith("/") || specifier.includes("\\")) return undefined;
  const segments = specifier.split("/");
  const count = specifier.startsWith("@") ? 2 : 1;
  if (segments.length < count || segments.slice(0, count).some((part) => !part || part === "..")) return undefined;
  const subpath = segments.slice(count).join("/");
  return { name: segments.slice(0, count).join("/"), subpath: subpath || undefined };
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : undefined;
}

/** Resolve only the requested export condition, never a similarly named nested field. */
function cssExport(value: unknown): string | undefined {
  if (typeof value === "string") return value.endsWith(".css") ? value : undefined;
  const fields = record(value);
  if (!fields) return undefined;
  return cssExport(fields.style) ?? cssExport(fields.default) ?? cssExport(fields.import) ?? cssExport(fields.require);
}

/** Translate package metadata to the CSS path selected by this @import. */
function packageStylesheet(text: string, subpath: string | undefined): string | undefined {
  let manifest: Record<string, unknown> | undefined;
  try {
    manifest = record(JSON.parse(text));
  } catch {
    return undefined;
  }
  if (!manifest) return undefined;
  const exports = manifest.exports;
  const exportMap = record(exports);
  if (subpath !== undefined) {
    const key = `./${subpath}`;
    if (exportMap && Object.hasOwn(exportMap, key)) return cssExport(exportMap[key]);
    // Node restricts unlisted subpaths when package.json has an exports map.
    return exports === undefined && subpath.endsWith(".css") ? key : undefined;
  }
  const root = exportMap && Object.hasOwn(exportMap, ".") ? exportMap["."] : exports;
  return cssExport(manifest.style) ?? cssExport(root) ?? cssExport(manifest.main);
}

/** Reject lexical paths outside a dependency package, including ../ CSS exports. */
function packageCssPath(packageRoot: string, target: string): string | undefined {
  const file = path.resolve(packageRoot, target);
  const relative = path.relative(packageRoot, file);
  return relative !== "" && relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)
    ? file
    : undefined;
}

/** Combine captured project CSS with imported package CSS via a supplied text reader. */
export function resolveImportedStylesheets(
  projectSources: ReadonlyMap<string, string>,
  readText: (file: string) => string | undefined,
): ReadonlyMap<string, string> {
  const sources = new Map([...projectSources].filter(([file]) => path.extname(file) === ".css"));
  const capturedReads = new Map<string, string | undefined>();
  const readOnce = (file: string): string | undefined => {
    if (!capturedReads.has(file)) capturedReads.set(file, readText(file));
    return capturedReads.get(file);
  };
  // Packages imported by packages were not included by the original inventory.
  for (const [file, css] of [...sources]) {
    for (const specifier of importedStylesheets(css)) {
      const imported = packageImport(specifier);
      if (!imported || imported.name === "tailwindcss") continue;
      let directory = path.dirname(file);
      while (directory !== path.dirname(directory)) {
        const packageRoot = path.join(directory, "node_modules", imported.name);
        const manifest = readOnce(path.join(packageRoot, "package.json"));
        if (manifest !== undefined) {
          const target = packageStylesheet(manifest, imported.subpath);
          if (target) {
            const resolved = packageCssPath(packageRoot, target);
            if (resolved) {
              const text = readOnce(resolved);
              if (text !== undefined) sources.set(resolved, text);
            }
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
