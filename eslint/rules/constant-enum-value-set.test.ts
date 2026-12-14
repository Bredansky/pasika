import path from "node:path";
import { buildRepositorySources } from "../project/repository-sources";
import { describe, fixtureRuleTester } from "../rule-tester";
import { createConstantEnumReuseRule } from "./constant-enum-reuse";

const root = path.resolve("/__pasika_fixture__");
const files = new Map<string, string>();
const ruleTester = fixtureRuleTester(root);

function file(relative: string, code: string): { filename: string; code: string } {
  const filename = path.join(root, "src", relative);
  files.set(filename, code);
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
  "features/a-payment/status.ts",
  'enum PaymentState { Pending = "pending", Complete = "complete", Failed = "failed" }',
);
const otherUnrelatedStatus = file(
  "features/b-jobs/status.ts",
  'enum JobState { Waiting = "pending", Success = "complete", Error = "failed" }',
);
const twoValueEnum = file(
  "features/flags/a-two-value.ts",
  'enum Availability { Enabled = "app-enabled", Disabled = "app-disabled" }',
);
const renamedTwoValueEnum = file(
  "features/flags/b-renamed-two-value.ts",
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
const matchingAliases = file(
  "features/flags/z-matching-aliases.ts",
  'enum RenamedAliases { FirstAlias = "route-first", B = "route-second", A = "route-first", C = "route-third" }',
);
const incompleteEnum = file(
  "features/flags/incomplete.ts",
  'declare const externallyComputed: string; enum DynamicValues { First = externallyComputed, Second = "route-second" }',
);

const repository = buildRepositorySources(root, files);
const constantEnumReuseRule = createConstantEnumReuseRule(() => repository);

void describe("Two complete TypeScript enums with identical value sets MUST reuse one canonical enum throughout the project.", () => {
  ruleTester.run("constant-enum-reuse: renamed members", constantEnumReuseRule, {
    valid: [
      canonicalSlugs,
      canonicalTitles,
      partialSlugs,
      unrelatedStatus,
      twoValueEnum,
      repeatedValues,
      differentAliases,
      incompleteEnum,
    ],
    invalid: [
      { ...renamedSlugs, errors: [{ message: /Enum RouteSlug has the same complete value set as ShowcaseGroupSlug/ }] },
      {
        ...renamedTitles,
        errors: [{ message: /Enum RouteDisplayName has the same complete value set as ShowcaseGroupTitle/ }],
      },
      {
        ...otherUnrelatedStatus,
        errors: [{ message: /Enum JobState has the same complete value set as PaymentState/ }],
      },
      { ...renamedTwoValueEnum, errors: [{ message: /Enum Switch has the same complete value set as Availability/ }] },
      {
        ...matchingAliases,
        errors: [{ message: /Enum RenamedAliases has the same complete value set as AliasValues/ }],
      },
    ],
  });
});
