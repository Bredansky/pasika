import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, ruleTester } from "../rule-tester";
import { constantEnumReuseRule } from "./constant-enum-reuse";

const root = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-enum-value-set-")));
process.chdir(root);

function file(relative: string, code: string): { filename: string; code: string } {
  const filename = path.join(root, "src", relative);
  mkdirSync(path.dirname(filename), { recursive: true });
  writeFileSync(filename, code);
  return { filename, code };
}

const canonicalSlugs = file(
  "constants/showcase-group-slug.ts",
  'enum ShowcaseGroupSlug { Home = "home", Stream = "stream-page", Merch = "merch-page", Mod = "mod-page" }',
);
const renamedSlugs = file(
  "features/showcase/route-slug.ts",
  'enum RouteSlug { ModPage = "mod-page", MerchPage = "merch-page", StreamPage = "stream-page", Home = "home" }',
);
const canonicalTitles = file(
  "constants/showcase-group-title.ts",
  'enum ShowcaseGroupTitle { Home = "Home", Stream = "Stream Page", Merch = "Merch Page", Mod = "Mod Page" }',
);
const renamedTitles = file(
  "features/showcase/route-display-name.ts",
  'enum RouteDisplayName { ModPage = "Mod Page", Home = "Home", MerchPage = "Merch Page", StreamPage = "Stream Page" }',
);
const partialSlugs = file(
  "features/showcase/partial-slug.ts",
  'enum PartialRouteSlug { Home = "home", StreamPage = "stream-page", MerchPage = "merch-page" }',
);
const unrelatedStatus = file(
  "features/payment/status.ts",
  'enum PaymentState { Pending = "pending", Complete = "complete", Failed = "failed" }',
);
const otherUnrelatedStatus = file(
  "features/jobs/status.ts",
  'enum JobState { Waiting = "pending", Success = "complete", Error = "failed" }',
);
const twoValueEnum = file(
  "features/flags/two-value.ts",
  'enum Availability { Enabled = "app-enabled", Disabled = "app-disabled" }',
);
const renamedTwoValueEnum = file(
  "features/flags/renamed-two-value.ts",
  'enum Switch { On = "app-enabled", Off = "app-disabled" }',
);
const repeatedValues = file(
  "features/flags/repeated.ts",
  'enum AliasValues { First = "route-first", Alias = "route-first", Second = "route-second", Third = "route-third" }',
);
const differentAliases = file(
  "features/flags/alias-renamed.ts",
  'enum OtherAliasValues { First = "route-first", Second = "route-second", Third = "route-third", Alias = "route-third" }',
);

void describe("Two complete TypeScript enums with identical member names and values, or matching descriptive value sets despite renamed members, MUST reuse one canonical enum throughout the project.", () => {
  ruleTester.run("constant-enum-reuse: renamed members", constantEnumReuseRule, {
    valid: [
      canonicalSlugs,
      canonicalTitles,
      partialSlugs,
      unrelatedStatus,
      otherUnrelatedStatus,
      twoValueEnum,
      renamedTwoValueEnum,
      repeatedValues,
      differentAliases,
    ],
    invalid: [
      { ...renamedSlugs, errors: [{ message: /Enum RouteSlug has the same complete value set as ShowcaseGroupSlug/ }] },
      {
        ...renamedTitles,
        errors: [{ message: /Enum RouteDisplayName has the same complete value set as ShowcaseGroupTitle/ }],
      },
    ],
  });
});
