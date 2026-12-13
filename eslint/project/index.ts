import path from "node:path";
import { parseModule, type ParsedModule } from "./parse-module";

const MODULE_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];
const INDEX_BASENAMES = ["index.ts", "index.tsx", "index.mts", "index.cts", "index.js", "index.jsx"];

export interface ProjectIndex {
  sourceRoot: string;
  hasPackageExports: boolean;
  sources: ReadonlyMap<string, string>;
  files: ReadonlySet<string>;
  directories: ReadonlySet<string>;
  /** Absolute file path to its parsed module. */
  modules: Map<string, ParsedModule>;
  /** Absolute file path to the files that import it. */
  consumers: Map<string, Set<string>>;
  /** `file` and name joined by a NUL, to the files that import that name from it. */
  symbolConsumers: Map<string, Set<string>>;
}

export const symbolKey = (file: string, name: string): string => `${file}\u0000${name}`;

/** Tests observe a symbol but do not establish its production ownership. */
export const isTestConsumer = (file: string): boolean => /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(path.basename(file));

export const isModulePath = (file: string): boolean => MODULE_EXTENSIONS.includes(path.extname(file));

/** Ordered local candidates, independent of file existence. */
export function specifierCandidates(fromFile: string, specifier: string, sourceRoot: string): string[] {
  let base: string;
  if (specifier.startsWith("@/")) {
    base = path.resolve(sourceRoot, specifier.slice(2));
  } else if (specifier.startsWith(".")) {
    base = path.resolve(path.dirname(fromFile), specifier);
  } else {
    return [];
  }

  return [
    base,
    ...MODULE_EXTENSIONS.map((extension) => `${base}${extension}`),
    ...INDEX_BASENAMES.map((name) => path.join(base, name)),
  ];
}

/** Resolve against the captured inventory, never against the live filesystem. */
export function resolveSpecifier(
  fromFile: string,
  specifier: string,
  index: Pick<ProjectIndex, "sourceRoot" | "files">,
): string | undefined {
  return specifierCandidates(fromFile, specifier, index.sourceRoot).find((candidate) => index.files.has(candidate));
}

function hasExports(manifest: string | undefined): boolean {
  if (manifest === undefined) return false;
  try {
    const parsed: unknown = JSON.parse(manifest);
    return typeof parsed === "object" && parsed !== null && "exports" in parsed;
  } catch {
    return false;
  }
}

/** Build the complete module graph from captured source text. */
export function buildProjectIndex(
  sourceRoot: string,
  input: ReadonlyMap<string, string>,
  inventory: ReadonlySet<string> = new Set(input.keys()),
  directoryInventory: ReadonlySet<string> = new Set(),
  packageManifest?: string,
  previous?: ProjectIndex,
): ProjectIndex {
  const sources = new Map([...input].sort(([left], [right]) => left.localeCompare(right)));
  const files = new Set([...inventory, ...sources.keys()]);
  const directories = new Set([sourceRoot, ...directoryInventory]);
  for (const file of files) {
    let directory = path.dirname(file);
    while (directory.startsWith(sourceRoot + path.sep) && !directories.has(directory)) {
      directories.add(directory);
      directory = path.dirname(directory);
    }
  }
  const modules = new Map<string, ParsedModule>();
  const consumers = new Map<string, Set<string>>();
  const symbolConsumers = new Map<string, Set<string>>();
  const index = {
    sourceRoot,
    sources,
    files,
    directories,
    modules,
    consumers,
    symbolConsumers,
    hasPackageExports: hasExports(packageManifest),
  };

  for (const [file, text] of sources) {
    if (!isModulePath(file)) continue;
    const parsed =
      previous?.sourceRoot === sourceRoot && previous.sources.get(file) === text
        ? previous.modules.get(file)
        : undefined;
    if (parsed) {
      modules.set(file, parsed);
      continue;
    }
    try {
      modules.set(file, parseModule(file, text));
    } catch {
      // A module that cannot be parsed contributes nothing to the graph.
    }
  }

  for (const [file, module] of modules) {
    for (const moduleImport of module.imports) {
      const target = resolveSpecifier(file, moduleImport.specifier, index);
      if (!target || !modules.has(target)) continue;

      const fileConsumers = consumers.get(target) ?? new Set<string>();
      fileConsumers.add(file);
      consumers.set(target, fileConsumers);

      for (const name of moduleImport.names) {
        const key = symbolKey(target, name);
        const nameConsumers = symbolConsumers.get(key) ?? new Set<string>();
        nameConsumers.add(file);
        symbolConsumers.set(key, nameConsumers);
      }
    }
  }

  // Propagate consumers through re-export barrels. A consumer importing a
  // symbol from `constants/index.ts` also consumes that symbol's source file.
  // Repeat until stable so nested barrels (`index.ts` -> sibling index.ts ->
  // source module) are handled as well.
  let changed = true;
  while (changed) {
    changed = false;
    for (const [file, module] of modules) {
      for (const reexport of module.reexports) {
        const target = resolveSpecifier(file, reexport.specifier, index);
        if (!target || !modules.has(target)) continue;

        const names =
          reexport.names.length > 0 ? reexport.names : (modules.get(target)?.exports.map((entry) => entry.name) ?? []);
        for (const name of names) {
          const sourceConsumers = symbolConsumers.get(symbolKey(file, name));
          if (sourceConsumers === undefined) continue;

          const targetConsumers = symbolConsumers.get(symbolKey(target, name)) ?? new Set<string>();
          for (const consumer of sourceConsumers) {
            if (targetConsumers.has(consumer)) continue;
            targetConsumers.add(consumer);
            changed = true;
          }
          symbolConsumers.set(symbolKey(target, name), targetConsumers);
        }
      }
    }
  }

  return index;
}
