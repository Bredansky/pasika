import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, ruleTester } from "../rule-tester";
import { rootSupportPlacementRule } from "./root-support-placement";
import { supportFilePlacementRule } from "./support-file-placement";

const FIXTURE: Record<string, string> = {
  "features/media-analytics/view.tsx": "export function Analytics() { return <div />; }",
  "app/api/media-analytics/route.ts":
    'import { runMediaCollection } from "@/utils/run-media-collection"; export async function GET() { return runMediaCollection(); }',
  "utils/run-media-collection.ts":
    'import { collectMediaSnapshots } from "./collect-media-snapshots"; export async function runMediaCollection() { return collectMediaSnapshots(); }',
  "utils/run-media-collection.test.ts":
    'import { runMediaCollection } from "./run-media-collection"; export const observed = runMediaCollection;',
  "utils/collect-media-snapshots.ts": [
    'import { mediaProviderContract } from "@/constants/media-provider-contracts";',
    'import type { MediaSnapshot } from "@/types/media-snapshot";',
    "export async function collectMediaSnapshots(): Promise<MediaSnapshot> {",
    "  return { visitors: mediaProviderContract };",
    "}",
  ].join("\n"),
  "constants/media-provider-contracts.ts":
    'import { defineApiContract } from "pasika/api-contract"; export const mediaProviderContract = defineApiContract({});',
  "types/media-snapshot.ts": "export type MediaSnapshot = { visitors: unknown };",
  "features/media-analytics/utils/save-media-snapshots.ts": "export function saveMediaSnapshots() { return true; }",
  "app/api/media-analytics/backup.ts":
    'import { saveMediaSnapshots } from "@/features/media-analytics/utils/save-media-snapshots"; export const backup = saveMediaSnapshots();',
  "utils/media-only-persist.ts": "export function mediaOnlyPersist() { return 1; }",
  "app/api/media-analytics/persist.ts":
    'import { mediaOnlyPersist } from "@/utils/media-only-persist"; export const persisted = mediaOnlyPersist();',
  "utils/shared-counter.ts": "export function sharedCounter() { return 1; }",
  "features/media-analytics/counter.ts":
    'import { sharedCounter } from "@/utils/shared-counter"; export const mediaCount = sharedCounter();',
  "features/billing/counter.ts":
    'import { sharedCounter } from "@/utils/shared-counter"; export const billCount = sharedCounter();',
  "utils/unrelated-route-helper.ts": "export function unrelatedRouteHelper() { return 1; }",
  "app/api/unrelated-route/route.ts":
    'import { unrelatedRouteHelper } from "@/utils/unrelated-route-helper"; export const GET = unrelatedRouteHelper;',
  "features/editor/utils/unused-helper.ts": "export function unusedHelper() { return 1; }",
  "features/editor/hooks/use-unused.ts": "export function useUnused() { return 1; }",
  "features/editor/types/unused-result.ts": "export type UnusedResult = { ok: boolean };",
  "features/editor/schemas/unused-result-schema.ts": "export const unusedResultSchema = {};",
  "features/editor/constants/unused-result-value.ts": "export const unusedResultValue = 1;",
  "features/editor/utils/unexported-abandoned.ts": "const unusedHelper = 1;",
  "features/editor/constants/orphan-barrel.ts": 'export * from "./test-fixture";',
  "features/editor/utils/live.ts": "export function live() { return 1; }",
  "features/editor/editor.tsx":
    'import { live } from "./utils/live"; export function Editor() { return <p>{live()}</p>; }',
  "features/editor/constants/test-fixture.ts": "export const testFixture = 1;",
  "features/editor/fixture.test.ts":
    'import { testFixture } from "./constants/test-fixture"; export const result = testFixture;',
};
const root = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-feature-owned-support-")));
for (const [relative, contents] of Object.entries(FIXTURE)) {
  const full = path.join(root, "src", relative);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, contents);
}
process.chdir(root);
const testFile = (name: string): { filename: string; code: string } => ({
  filename: path.join(root, "src", name),
  code: FIXTURE[name] ?? "",
});

void describe("Feature-owned app routes and their dedicated utility chains MUST NOT force support into root folders.", () => {
  ruleTester.run("support-file-placement", supportFilePlacementRule, {
    valid: [
      testFile("features/media-analytics/utils/save-media-snapshots.ts"),
      testFile("utils/shared-counter.ts"),
      testFile("utils/unrelated-route-helper.ts"),
    ],
    invalid: [
      { ...testFile("utils/run-media-collection.ts"), errors: 1 },
      { ...testFile("utils/collect-media-snapshots.ts"), errors: 1 },
      { ...testFile("constants/media-provider-contracts.ts"), errors: 1 },
      { ...testFile("types/media-snapshot.ts"), errors: 1 },
      { ...testFile("utils/media-only-persist.ts"), errors: 1 },
    ],
  });
});

void describe("Unconsumed support files and exports MUST NOT remain orphaned even inside a feature.", () => {
  ruleTester.run("root-support-placement", rootSupportPlacementRule, {
    valid: [testFile("features/editor/utils/live.ts"), testFile("features/editor/constants/test-fixture.ts")],
    invalid: [
      { ...testFile("features/editor/utils/unused-helper.ts"), errors: 1 },
      { ...testFile("features/editor/hooks/use-unused.ts"), errors: 1 },
      { ...testFile("features/editor/types/unused-result.ts"), errors: 1 },
      { ...testFile("features/editor/schemas/unused-result-schema.ts"), errors: 1 },
      { ...testFile("features/editor/constants/unused-result-value.ts"), errors: 1 },
      { ...testFile("features/editor/utils/unexported-abandoned.ts"), errors: 1 },
      { ...testFile("features/editor/constants/orphan-barrel.ts"), errors: 1 },
    ],
  });
});
