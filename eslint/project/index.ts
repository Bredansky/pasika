import path from "node:path";
import { parseModule, type ParsedModule } from "./parse-module";

const MODULE_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];
const INDEX_BASENAMES = ["index.ts", "index.tsx", "index.mts", "index.cts", "index.js", "index.jsx"];

interface ResolvedImport {
  target: string;
  names: readonly string[];
}

interface DirectImportGraph {
  bySource: ReadonlyMap<string, readonly ResolvedImport[]>;
  candidatesBySource: ReadonlyMap<string, ReadonlySet<string>>;
  symbolConsumers: ReadonlyMap<string, Set<string>>;
  reexportTargets: ReadonlyMap<string, ReadonlySet<string>>;
}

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
  /** Direct-only provenance, excluding transitive barrel consumers. */
  directGraph: DirectImportGraph;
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

/** Copy-on-write owner updates preserve independent graph sets and older snapshots. */
function updateOwners(
  owners: Map<string, Set<string>>,
  source: string,
  previousKeys: ReadonlySet<string>,
  nextKeys: ReadonlySet<string>,
): void {
  for (const key of previousKeys) {
    if (nextKeys.has(key)) continue;
    const existing = owners.get(key);
    if (!existing) continue;
    const updated = new Set(existing);
    updated.delete(source);
    if (updated.size > 0) owners.set(key, updated);
    else owners.delete(key);
  }
  for (const key of nextKeys) {
    if (previousKeys.has(key)) continue;
    const updated = new Set(owners.get(key));
    updated.add(source);
    owners.set(key, updated);
  }
}

function directTargets(edges: readonly ResolvedImport[]): Set<string> {
  return new Set(edges.map((edge) => edge.target));
}

function directSymbols(edges: readonly ResolvedImport[]): Set<string> {
  return new Set(edges.flatMap((edge) => edge.names.map((name) => symbolKey(edge.target, name))));
}

function equalKeys(left: ReadonlySet<string> | undefined, right: ReadonlySet<string> | undefined): boolean {
  if (left === right) return true;
  if (left === undefined || right === undefined) return false;
  if (left.size !== right.size) return false;
  for (const key of left) if (!right.has(key)) return false;
  return true;
}

function overlaps(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  for (const key of left) if (right.has(key)) return true;
  return false;
}

/** Recompute only components touched by direct ownership or re-export topology. */
function affectedSymbols(
  oldDirect: ReadonlyMap<string, ReadonlySet<string>> | undefined,
  nextDirect: ReadonlyMap<string, ReadonlySet<string>>,
  oldReexports: ReadonlyMap<string, ReadonlySet<string>> | undefined,
  nextReexports: ReadonlyMap<string, ReadonlySet<string>>,
): Set<string> {
  const affected = new Set<string>();
  for (const key of new Set([...(oldDirect?.keys() ?? []), ...nextDirect.keys()])) {
    if (!equalKeys(oldDirect?.get(key), nextDirect.get(key))) affected.add(key);
  }
  const neighbors = new Map<string, Set<string>>();
  for (const graph of [oldReexports, nextReexports]) {
    if (!graph) continue;
    for (const [source, targets] of graph) {
      for (const target of targets) {
        const outgoing = neighbors.get(source) ?? new Set<string>();
        outgoing.add(target);
        neighbors.set(source, outgoing);
        const incoming = neighbors.get(target) ?? new Set<string>();
        incoming.add(source);
        neighbors.set(target, incoming);
      }
    }
  }
  for (const key of new Set([...(oldReexports?.keys() ?? []), ...nextReexports.keys()])) {
    if (!equalKeys(oldReexports?.get(key), nextReexports.get(key))) affected.add(key);
  }
  const queue = [...affected];
  for (const key of queue) {
    for (const neighbor of neighbors.get(key) ?? []) {
      if (affected.has(neighbor)) continue;
      affected.add(neighbor);
      queue.push(neighbor);
    }
  }
  return affected;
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
  const prior = previous?.sourceRoot === sourceRoot ? previous : undefined;
  const modules = new Map<string, ParsedModule>();
  const consumers = new Map<string, Set<string>>(prior?.consumers);
  const symbolConsumers = new Map<string, Set<string>>();
  const bySource = new Map<string, readonly ResolvedImport[]>(prior?.directGraph.bySource);
  const candidatesBySource = new Map<string, ReadonlySet<string>>(prior?.directGraph.candidatesBySource);
  const directSymbolConsumers = new Map<string, Set<string>>(prior?.directGraph.symbolConsumers);
  const reexportTargets = new Map<string, Set<string>>();
  const index = {
    sourceRoot,
    sources,
    files,
    directories,
    modules,
    consumers,
    symbolConsumers,
    directGraph: { bySource, candidatesBySource, symbolConsumers: directSymbolConsumers, reexportTargets },
    hasPackageExports: hasExports(packageManifest),
  };

  for (const [file, text] of sources) {
    if (!isModulePath(file)) continue;
    const parsed = prior?.sources.get(file) === text ? prior.modules.get(file) : undefined;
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

  // Only added/removed paths and module availability can change resolution
  // without changing an importer's syntax. Track all candidates, not only the
  // previously selected target, so an extensionless shadow is not missed.
  const changedCandidates = new Set<string>();
  if (prior) {
    for (const file of prior.files) if (!files.has(file)) changedCandidates.add(file);
    for (const file of files) if (!prior.files.has(file)) changedCandidates.add(file);
    for (const file of prior.modules.keys()) if (!modules.has(file)) changedCandidates.add(file);
    for (const file of modules.keys()) if (!prior.modules.has(file)) changedCandidates.add(file);
  }

  const changedSources = new Set<string>();
  for (const file of bySource.keys()) if (!modules.has(file)) changedSources.add(file);
  for (const [file, module] of modules) {
    const candidates = candidatesBySource.get(file);
    if (
      prior?.modules.get(file) === module &&
      bySource.has(file) &&
      candidates !== undefined &&
      !overlaps(changedCandidates, candidates)
    ) {
      continue;
    }
    changedSources.add(file);
  }

  for (const file of changedSources) {
    const previousEdges = bySource.get(file) ?? [];
    const nextEdges: ResolvedImport[] = [];
    const candidates = new Set<string>();
    for (const moduleImport of modules.get(file)?.imports ?? []) {
      const options = specifierCandidates(file, moduleImport.specifier, sourceRoot);
      for (const candidate of options) candidates.add(candidate);
      const target = options.find((candidate) => files.has(candidate));
      if (target && modules.has(target)) nextEdges.push({ target, names: [...moduleImport.names] });
    }
    updateOwners(consumers, file, directTargets(previousEdges), directTargets(nextEdges));
    updateOwners(directSymbolConsumers, file, directSymbols(previousEdges), directSymbols(nextEdges));
    if (modules.has(file)) {
      bySource.set(file, nextEdges);
      candidatesBySource.set(file, candidates);
    } else {
      bySource.delete(file);
      candidatesBySource.delete(file);
    }
  }

  // Capture re-export topology separately from direct import ownership. Changes
  // in export-star targets can alter it even when the barrel's text is stable.
  for (const [file, module] of modules) {
    for (const reexport of module.reexports) {
      const target = resolveSpecifier(file, reexport.specifier, index);
      if (!target || !modules.has(target)) continue;
      const names =
        reexport.names.length > 0 ? reexport.names : (modules.get(target)?.exports.map((entry) => entry.name) ?? []);
      for (const name of names) {
        const key = symbolKey(file, name);
        const targets = reexportTargets.get(key) ?? new Set<string>();
        targets.add(symbolKey(target, name));
        reexportTargets.set(key, targets);
      }
    }
  }

  // An old and a new re-export edge belong to the same affected component.
  // Unrelated components retain their prior transitive consumer sets verbatim.
  const affected = affectedSymbols(
    prior?.directGraph.symbolConsumers,
    directSymbolConsumers,
    prior?.directGraph.reexportTargets,
    reexportTargets,
  );
  for (const [key, owners] of prior?.symbolConsumers ?? []) {
    if (!affected.has(key)) symbolConsumers.set(key, owners);
  }
  for (const key of affected) {
    const direct = directSymbolConsumers.get(key);
    if (direct) symbolConsumers.set(key, new Set(direct));
  }

  // Propagate only within affected components. Worklist converges for cycles
  // and multi-hop barrels; each re-export edge has a fixed same-name target.
  let changed = true;
  while (changed) {
    changed = false;
    for (const [source, targets] of reexportTargets) {
      if (!affected.has(source)) continue;
      const sourceConsumers = symbolConsumers.get(source);
      if (sourceConsumers === undefined) continue;
      for (const target of targets) {
        const targetConsumers = symbolConsumers.get(target) ?? new Set<string>();
        for (const consumer of sourceConsumers) {
          if (targetConsumers.has(consumer)) continue;
          targetConsumers.add(consumer);
          changed = true;
        }
        symbolConsumers.set(target, targetConsumers);
      }
    }
  }

  return index;
}
