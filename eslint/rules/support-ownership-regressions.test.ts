import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, ruleTester } from "../rule-tester";
import { rootSupportPlacementRule } from "./root-support-placement";
import { supportFilePlacementRule } from "./support-file-placement";

const FIXTURE: Record<string, string> = {
  "features/media-analytics/view.tsx": "export function Analytics() { return <div />; }",
  "app/api/media-analytics/route.ts":
    'import { runMediaCollection } from "@/features/media-analytics/utils/run-collection"; export async function GET() { return runMediaCollection(); }',
  "features/media-analytics/utils/run-collection.ts":
    'import { collectMediaSnapshots } from "./collect-media-snapshots"; export async function runMediaCollection() { return collectMediaSnapshots(); }',
  "features/media-analytics/utils/collect-media-snapshots.ts": [
    'import { mediaProviderContract } from "../constants/media-provider-contracts";',
    'import type { MediaSnapshot } from "../types/media-snapshot";',
    "export async function collectMediaSnapshots(): Promise<MediaSnapshot> {",
    "  return { visitors: mediaProviderContract };",
    "}",
  ].join("\n"),
  "features/media-analytics/constants/media-provider-contracts.ts":
    'import { defineApiContract } from "pasika/api-contract"; export const mediaProviderContract = defineApiContract({});',
  "features/media-analytics/types/media-snapshot.ts": "export type MediaSnapshot = { visitors: unknown };",
  // Production graph from Karaylo: app route -> root adapter -> root utility.
  // Tests never assign ownership; the production app route owns both functions.
  "constants/media-analytics-provider-contracts.ts":
    'import { defineApiContract } from "pasika/api-contract"; export const mediaAnalyticsProviderContract = defineApiContract({});',
  "types/route-snapshot.ts": "export type RouteSnapshot = { count: number };",
  "utils/collect-route-snapshots.ts":
    'import { mediaAnalyticsProviderContract } from "@/constants/media-analytics-provider-contracts"; import type { RouteSnapshot } from "@/types/route-snapshot"; export function collectRouteSnapshots(): RouteSnapshot { void mediaAnalyticsProviderContract; return {count: 1}; }',
  "utils/run-route-collection.ts":
    'import { collectRouteSnapshots } from "./collect-route-snapshots"; export function runRouteCollection() { return collectRouteSnapshots(); }',
  "app/api/media-analytics/collect-route/route.ts":
    'import { runRouteCollection } from "@/utils/run-route-collection"; export const GET = runRouteCollection;',
  "features/media-analytics/utils/collect-route-snapshots.test.ts":
    'import { collectRouteSnapshots } from "@/utils/collect-route-snapshots"; export const observed = collectRouteSnapshots;',
  // A test alone or a route name alone is insufficient proof of feature ownership.
  "utils/collect-other-route-snapshots.ts": "export function collectOtherRouteSnapshots() { return 1; }",
  "utils/run-other-route-collection.ts":
    'import { collectOtherRouteSnapshots } from "./collect-other-route-snapshots"; export const runOther = collectOtherRouteSnapshots;',
  "app/api/unrelated-route/other-route/route.ts":
    'import { runOther } from "@/utils/run-other-route-collection"; export const GET = runOther;',
  "features/media-analytics/utils/collect-other-route-snapshots.test.ts":
    'import { collectOtherRouteSnapshots } from "@/utils/collect-other-route-snapshots"; export const observed = collectOtherRouteSnapshots;',
  "utils/collect-direct-route-snapshots.ts": "export function collectDirectRouteSnapshots() { return 1; }",
  "app/api/media-analytics/direct-snapshots.ts":
    'import { collectDirectRouteSnapshots } from "@/utils/collect-direct-route-snapshots"; export const GET = collectDirectRouteSnapshots;',
  "features/media-analytics/utils/collect-direct-route-snapshots.test.ts":
    'import { collectDirectRouteSnapshots } from "@/utils/collect-direct-route-snapshots"; export const observed = collectDirectRouteSnapshots;',
  "utils/collect-unanchored-snapshots.ts": "export function collectUnanchoredSnapshots() { return 1; }",
  "utils/run-unanchored-collection.ts":
    'import { collectUnanchoredSnapshots } from "./collect-unanchored-snapshots"; export const runUnanchored = collectUnanchoredSnapshots;',
  "app/api/media-analytics/unanchored/route.ts":
    'import { runUnanchored } from "@/utils/run-unanchored-collection"; export const GET = runUnanchored;',
  "utils/collect-app-helper-snapshots.ts": "export function collectAppHelperSnapshots() { return 1; }",
  "features/media-analytics/utils/collect-app-helper-snapshots.test.ts":
    'import { collectAppHelperSnapshots } from "@/utils/collect-app-helper-snapshots"; export const observed = collectAppHelperSnapshots;',
  "utils/run-app-helper-collection.ts":
    'import { collectAppHelperSnapshots } from "./collect-app-helper-snapshots"; export const runHelper = collectAppHelperSnapshots;',
  "app/api/media-analytics/helper.ts":
    'import { runHelper } from "@/utils/run-app-helper-collection"; export const helper = runHelper;',
  // A real feature consumer independently establishes ownership, even if the
  // utility has no colocated test and is also read through a root route adapter.
  "utils/collect-feature-owned-snapshots.ts": "export function collectFeatureOwnedSnapshots() { return 1; }",
  "features/media-analytics/feature-owned.ts":
    'import { collectFeatureOwnedSnapshots } from "@/utils/collect-feature-owned-snapshots"; export const value = collectFeatureOwnedSnapshots();',
  "utils/run-feature-owned-collection.ts":
    'import { collectFeatureOwnedSnapshots } from "./collect-feature-owned-snapshots"; export const runOwned = collectFeatureOwnedSnapshots;',
  "app/api/media-analytics/feature-owned/route.ts":
    'import { runOwned } from "@/utils/run-feature-owned-collection"; export const GET = runOwned;',
  // One mismatching production branch defeats the feature-only inference.
  "utils/collect-mixed-route-snapshots.ts": "export function collectMixedRouteSnapshots() { return 1; }",
  "features/media-analytics/utils/collect-mixed-route-snapshots.test.ts":
    'import { collectMixedRouteSnapshots } from "@/utils/collect-mixed-route-snapshots"; export const observed = collectMixedRouteSnapshots;',
  "utils/run-mixed-route-collection.ts":
    'import { collectMixedRouteSnapshots } from "./collect-mixed-route-snapshots"; export const runMixed = collectMixedRouteSnapshots;',
  "app/api/media-analytics/mixed/route.ts":
    'import { runMixed } from "@/utils/run-mixed-route-collection"; export const GET = runMixed;',
  "app/api/billing/mixed/route.ts":
    'import { runMixed } from "@/utils/run-mixed-route-collection"; export const GET = runMixed;',
  "utils/feature-only-helper.ts": "export function featureOnlyHelper() { return 1; }",
  "features/media-analytics/feature-only.ts":
    'import { featureOnlyHelper } from "@/utils/feature-only-helper"; export const used = featureOnlyHelper();',
  "constants/feature-only-contract.ts":
    'import { defineApiContract } from "pasika/api-contract"; export const featureOnlyContract = defineApiContract({});',
  "features/media-analytics/feature-contract.ts":
    'import { featureOnlyContract } from "@/constants/feature-only-contract"; export const contract = featureOnlyContract;',
  "types/feature-only-type.ts": "export type FeatureOnlyType = { ok: boolean };",
  "features/media-analytics/feature-type.ts":
    'import type { FeatureOnlyType } from "@/types/feature-only-type"; export type FeatureResult = FeatureOnlyType;',
  "features/media-analytics/utils/direct-app-helper.ts": "export function directAppHelper() { return 1; }",
  "app/api/media-analytics/direct.ts":
    'import { directAppHelper } from "@/features/media-analytics/utils/direct-app-helper"; export const direct = directAppHelper();',
  "features/media-analytics/constants/direct-app-contract.ts":
    'import { defineApiContract } from "pasika/api-contract"; export const directAppContract = defineApiContract({});',
  "app/api/media-analytics/direct-contract.ts":
    'import { directAppContract } from "@/features/media-analytics/constants/direct-app-contract"; export const direct = directAppContract;',
  "features/media-analytics/types/direct-app-type.ts": "export type DirectAppType = { ok: true };",
  "app/api/media-analytics/direct-type.ts":
    'import type { DirectAppType } from "@/features/media-analytics/types/direct-app-type"; export type Direct = DirectAppType;',
  "utils/direct-app-helper.ts": "export function directRootHelper() { return 1; }",
  "app/api/media-analytics/direct-root.ts":
    'import { directRootHelper } from "@/utils/direct-app-helper"; export const direct = directRootHelper();',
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

void describe("Support used by one app feature belongs in that feature; use by multiple features belongs at root.", () => {
  ruleTester.run("support-file-placement", supportFilePlacementRule, {
    valid: [
      testFile("features/media-analytics/utils/collect-media-snapshots.ts"),
      testFile("features/media-analytics/constants/media-provider-contracts.ts"),
      testFile("features/media-analytics/types/media-snapshot.ts"),
      testFile("utils/collect-mixed-route-snapshots.ts"),
      testFile("utils/shared-counter.ts"),
      testFile("features/media-analytics/utils/direct-app-helper.ts"),
      testFile("features/media-analytics/constants/direct-app-contract.ts"),
      testFile("features/media-analytics/types/direct-app-type.ts"),
    ],
    invalid: [
      { ...testFile("utils/feature-only-helper.ts"), errors: 1 },
      { ...testFile("constants/feature-only-contract.ts"), errors: 1 },
      { ...testFile("types/feature-only-type.ts"), errors: 1 },
      { ...testFile("utils/direct-app-helper.ts"), errors: 1 },
      { ...testFile("utils/run-route-collection.ts"), errors: 1 },
      { ...testFile("utils/collect-other-route-snapshots.ts"), errors: 1 },
      { ...testFile("utils/collect-direct-route-snapshots.ts"), errors: 1 },
      { ...testFile("utils/collect-unanchored-snapshots.ts"), errors: 1 },
      { ...testFile("utils/collect-app-helper-snapshots.ts"), errors: 1 },
      { ...testFile("utils/unrelated-route-helper.ts"), errors: 1 },
      { ...testFile("utils/collect-route-snapshots.ts"), errors: 1 },
      { ...testFile("constants/media-analytics-provider-contracts.ts"), errors: 1 },
      { ...testFile("types/route-snapshot.ts"), errors: 1 },
      { ...testFile("utils/collect-feature-owned-snapshots.ts"), errors: 1 },
    ],
  });
});

void describe("Unconsumed support files and exports MUST NOT remain orphaned even inside a feature.", () => {
  ruleTester.run("root-support-placement", rootSupportPlacementRule, {
    valid: [testFile("features/editor/utils/live.ts"), testFile("features/editor/constants/test-fixture.ts")],
    invalid: [
      { ...testFile("features/editor/utils/unused-helper.ts"), errors: 1 },
      { ...testFile("features/editor/types/unused-result.ts"), errors: 1 },
      { ...testFile("features/editor/schemas/unused-result-schema.ts"), errors: 1 },
      { ...testFile("features/editor/constants/unused-result-value.ts"), errors: 1 },
      { ...testFile("features/editor/utils/unexported-abandoned.ts"), errors: 1 },
      { ...testFile("features/editor/constants/orphan-barrel.ts"), errors: 1 },
    ],
  });
});

void describe("Unconsumed hook exports are rejected even inside a feature.", () => {
  ruleTester.run("root-support-placement", rootSupportPlacementRule, {
    valid: [],
    invalid: [{ ...testFile("features/editor/hooks/use-unused.ts"), errors: 1 }],
  });
});
