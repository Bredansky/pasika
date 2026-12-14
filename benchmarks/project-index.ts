/**
 * Read-only performance baseline on the real tracked Pasika source tree.
 *
 * Run from the repository root with `npx tsx benchmarks/project-index.ts`.
 * All simulated edits live in Maps; no source files or benchmarks are written.
 * Times are diagnostic, not CI thresholds, because hardware and JIT vary.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { buildProjectIndex } from "../eslint/project/index";

const root = process.cwd();
const tracked = execFileSync(
  "git",
  ["ls-files", "-z", "--", "*.ts", "*.tsx", "*.js", "*.jsx", "*.mts", "*.cts", "*.mjs", "*.cjs"],
  { cwd: root },
)
  .toString("utf8")
  .split("\0")
  .filter((relative) => relative.length > 0 && existsSync(path.join(root, relative)));
const sources = new Map(tracked.map((relative) => [path.join(root, relative), readFileSync(relative, "utf8")]));
const edited = path.join(root, "eslint", "project", "index.test.ts");
const original = sources.get(edited);
assert(original !== undefined, "Benchmark fixture must exist among tracked project modules");
assert(sources.size > 0, "Benchmark needs a nonempty tracked source tree");

function timed<T>(run: () => T): { ms: number; value: T } {
  const start = performance.now();
  const value = run();
  return { ms: performance.now() - start, value };
}

function median(values: readonly number[]): number {
  const ordered = [...values].sort((a, b) => a - b);
  const middle = Math.floor(ordered.length / 2);
  return ordered.length % 2 === 0 ? ((ordered[middle - 1] ?? 0) + (ordered[middle] ?? 0)) / 2 : (ordered[middle] ?? 0);
}

const warmups = 3;
const measurements = 10;
const full: number[] = [];
const unchanged: number[] = [];
const singleEdit: number[] = [];
let modules = 0;
let directSymbols = 0;
let exportedSymbols = 0;

for (let iteration = 0; iteration < warmups + measurements; iteration += 1) {
  const cold = timed(() => buildProjectIndex(root, sources));
  const same = timed(() => buildProjectIndex(root, sources, undefined, undefined, undefined, cold.value));
  const changedSources = new Map(sources);
  changedSources.set(edited, `${original}\n// in-memory benchmark edit ${String(iteration)}`);
  const editedIndex = timed(() => buildProjectIndex(root, changedSources, undefined, undefined, undefined, same.value));

  assert.notStrictEqual(editedIndex.value.modules.get(edited), same.value.modules.get(edited));
  assert.strictEqual(editedIndex.value.modules.size, cold.value.modules.size);
  modules = cold.value.modules.size;
  directSymbols = cold.value.directGraph.symbolConsumers.size;
  exportedSymbols = cold.value.symbolConsumers.size;
  if (iteration < warmups) continue;
  full.push(cold.ms);
  unchanged.push(same.ms);
  singleEdit.push(editedIndex.ms);
}

const fullMedian = median(full);
const unchangedMedian = median(unchanged);
const editMedian = median(singleEdit);
const rounded = (value: number): number => Math.round(value * 100) / 100;

process.stdout.write(
  `${JSON.stringify(
    {
      trackedFiles: tracked.length,
      parsedModules: modules,
      directSymbolKeys: directSymbols,
      symbolKeys: exportedSymbols,
      sampleEdit: path.relative(root, edited),
      warmups,
      measurements,
      medianMs: {
        full: rounded(fullMedian),
        unchanged: rounded(unchangedMedian),
        singleEdit: rounded(editMedian),
      },
      fullToSingleEditSpeedup: rounded(fullMedian / editMedian),
      note: "Real source files are read once before timing; the simulated edit is in-memory only.",
    },
    null,
    2,
  )}\n`,
);
