import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, ruleTester } from "../rule-tester";
import { rootSupportPlacementRule } from "./root-support-placement";
import { supportFilePlacementRule } from "./support-file-placement";

const FIXTURE: Record<string, string> = {
  "features/media-analytics/view.tsx": "export function Analytics() { return <div />; }",
  "app/api/media-analytics/route.ts":
    'import { runMediaCollection } from "@/features/media-analytics/run-collection"; export async function GET() { return runMediaCollection(); }',
  "features/media-analytics/run-collection.ts":
    'import { collectMediaSnapshots } from "./utils/collect-media-snapshots"; export async function runMediaCollection() { return collectMediaSnapshots(); }',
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

void describe("Direct app imports count as root consumers; indirect app imports leave feature-owned support in its feature.", () => {
  ruleTester.run("support-file-placement", supportFilePlacementRule, {
    valid: [
      testFile("features/media-analytics/utils/collect-media-snapshots.ts"),
      testFile("features/media-analytics/constants/media-provider-contracts.ts"),
      testFile("features/media-analytics/types/media-snapshot.ts"),
      testFile("utils/direct-app-helper.ts"),
      testFile("utils/shared-counter.ts"),
      testFile("utils/unrelated-route-helper.ts"),
    ],
    invalid: [
      { ...testFile("utils/feature-only-helper.ts"), errors: 1 },
      { ...testFile("constants/feature-only-contract.ts"), errors: 1 },
      { ...testFile("types/feature-only-type.ts"), errors: 1 },
      { ...testFile("features/media-analytics/utils/direct-app-helper.ts"), errors: 1 },
      { ...testFile("features/media-analytics/constants/direct-app-contract.ts"), errors: 1 },
      { ...testFile("features/media-analytics/types/direct-app-type.ts"), errors: 1 },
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

void describe("An exported hook MUST have an external consumer; an unused export MUST be removed or kept private when used only within its module, and a `hooks/` file with no consumers or exports MUST be removed.", () => {
  ruleTester.run("root-support-placement", rootSupportPlacementRule, {
    valid: [],
    invalid: [{ ...testFile("features/editor/hooks/use-unused.ts"), errors: 1 }],
  });
});
