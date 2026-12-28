/**
 * Pasika ESLint Ruleset
 *
 * Each rule enforces requirements from the `docs/` tree, and each rule file
 * carries a `@see` annotation naming the document it comes from. Which
 * documented requirement each rule covers is recorded in
 * `enforcement/registry.json` and verified by `pasika coverage`.
 */
import css from "@eslint/css";
import jsonPlugin from "@eslint/json";
import markdown from "@eslint/markdown";
import tsParser from "@typescript-eslint/parser";
import type { Linter } from "eslint";
import { accessibleClickTargetRule } from "./rules/accessible-click-target";
import { apiContractRule } from "./rules/api-contract";
import { applicationStructureRule } from "./rules/application-structure";
import { noRedundantClientBoundaryRule, requireClientBoundaryRule } from "./rules/client-boundary";
import { cnHelperRule } from "./rules/cn-helper";
import { componentCasingRule } from "./rules/component-casing";
import { componentNestingRule } from "./rules/component-nesting";
import { componentPlacementRule } from "./rules/component-placement";
import { configEntryOwnershipRule } from "./rules/config-entry-ownership";
import { configExtractionRule } from "./rules/config-extraction";
import { constantCasingRule } from "./rules/constant-casing";
import { constantEnumReuseRule } from "./rules/constant-enum-reuse";
import { crossFeatureImportRule } from "./rules/cross-feature-import";
import { cvaAppearancePropsRule } from "./rules/cva-appearance-props";
import { cvaBooleanVariantsRule } from "./rules/cva-boolean-variants";
import { dataComponentCaseRule } from "./rules/data-component-case";
import { documentationRules } from "./rules/documentation/index";
import { enforceBarrelExportsRule } from "./rules/enforce-barrel-exports";
import { enforceCnMergeRule } from "./rules/enforce-cn-merge";
import { enforceCvaVariantPropsRule } from "./rules/enforce-cva-variant-props";
import { enumPlacementRule } from "./rules/enum-placement";
import { envFileRules } from "./rules/env-file/index";
import { fileLengthRule } from "./rules/file-length";
import { filenameCaseRule } from "./rules/filename-case";
import { hookComplexityRule } from "./rules/hook-complexity";
import { hookExtractionRule } from "./rules/hook-extraction";
import { httpErrorUsageRule } from "./rules/http-error-usage";
import { huskyRules } from "./rules/husky/index";
import { importBoundariesRule } from "./rules/import-boundaries";
import { importSpacingRule } from "./rules/import-spacing";
import { importThroughIndexRule } from "./rules/import-through-index";
import { interactiveComponentRule } from "./rules/interactive-component";
import { jsxHygieneRule } from "./rules/jsx-hygiene";
import { localeDottedPathRule } from "./rules/locale-dotted-path";
import { localeKeyShapeRule } from "./rules/locale-key-shape";
import { localePlacementRule } from "./rules/locale-placement";
import { localesLocationRule } from "./rules/locales-location";
import { namedExportsRule } from "./rules/named-exports";
import { noArbitraryTailwindRule } from "./rules/no-arbitrary-tailwind";
import { noAsConstRule } from "./rules/no-as-const";
import { noCommentsRule } from "./rules/no-comments";
import { noDuplicateJsxClassesRule } from "./rules/no-duplicate-jsx-classes";
import { noEslintDisableRule } from "./rules/no-eslint-disable";
import { noExternalBarrelReexportsRule } from "./rules/no-external-barrel-reexports";
import { noInlineAwaitedMemberAccessRule } from "./rules/no-inline-awaited-member-access";
import { noInlineRuntimeLiteralRule } from "./rules/no-inline-runtime-literal";
import { noLiteralInlineStyleRule } from "./rules/no-literal-inline-style";
import { noMixedConcernsRule } from "./rules/no-mixed-concerns";
import { noRedundantAliasRule } from "./rules/no-redundant-alias";
import { noRenderRefDomCallsRule } from "./rules/no-render-ref-dom-calls";
import { noStylingClassAliasRule } from "./rules/no-styling-class-alias";
import { noUnusedAppExportsRule } from "./rules/no-unused-app-exports";
import { noUnusedCvaOptionsRule } from "./rules/no-unused-cva-options";
import { noUtilBarrelRule } from "./rules/no-util-barrel";
import { noVitestEnvironmentDirectiveRule } from "./rules/no-vitest-environment-directive";
import { repoPackageJsonRules, nextjsPackageJsonRules } from "./rules/package-json/index";
import { preferEnumRule } from "./rules/prefer-enum";
import { preferNamedImportsRule } from "./rules/prefer-named-imports";
import { preferObjectDestructuringRule } from "./rules/prefer-object-destructuring";
import { pureFunctionExtractRule } from "./rules/pure-function-extract";
import { repeatedNumericValueRule } from "./rules/repeated-numeric-value";
import { repeatedStructureRule } from "./rules/repeated-structure";
import { requireBarrelStarExportsRule } from "./rules/require-barrel-star-exports";
import { rootSupportPlacementRule } from "./rules/root-support-placement";
import { routeHandlerShapeRule } from "./rules/route-handler-shape";
import { schemaCasingRule } from "./rules/schema-casing";
import { schemaLocalConstantsRule } from "./rules/schema-local-constants";
import { serverClientBoundaryRule } from "./rules/server-client-boundary";
import { soleStateOwnerRule } from "./rules/sole-state-owner";
import { sourceUnderSrcRule } from "./rules/source-under-src";
import { stableExternalStoreSubscribeRule } from "./rules/stable-external-store-subscribe";
import { stayFlatRule } from "./rules/stay-flat";
import { supportFilePlacementRule } from "./rules/support-file-placement";
import { supportFolderShapeRule } from "./rules/support-folder-shape";
import { tailwindRules } from "./rules/tailwind/index";
import { typeExtractionRule } from "./rules/type-extraction";
import { typeSchemaConstantsRule } from "./rules/type-schema-constants";
import { uiStateRule } from "./rules/ui-state";
import { unknownUtilityRule } from "./rules/unknown-utility";
import { utilFileNameRule } from "./rules/util-file-name";
import { valueExtractionRule } from "./rules/value-extraction";
import { vulykRules } from "./rules/vulyk/index";
import { withResponseHelperRule } from "./rules/with-response-helper";
import { zirkaBaselineRule } from "./rules/zirka-baseline";
import { zodFetchHelperRule } from "./rules/zod-fetch-helper";
import { zodSchemaValidationRule } from "./rules/zod-schema-validation";
import { assertTypescriptAlignment } from "./ts-alignment";

/**
 * The `src/**` app rules: every source rule the framework enforces. The
 * file-naming, import, export, folder, extraction, and hygiene rules apply to
 * any TypeScript repository; the React, JSX, hooks, Tailwind, CVA, and i18n
 * rules assume a Next.js/React application with a Tailwind theme and are inert
 * in other codebases.
 */
const pasikaNextjsAppRules = {
  // Framework-agnostic TypeScript rules.
  "api-contract": apiContractRule,
  "file-length": fileLengthRule,
  "filename-case": filenameCaseRule,
  "import-boundaries": importBoundariesRule,
  "import-spacing": importSpacingRule,
  "named-exports": namedExportsRule,
  "prefer-named-imports": preferNamedImportsRule,
  "support-file-placement": supportFilePlacementRule,
  "support-folder-shape": supportFolderShapeRule,
  "import-through-index": importThroughIndexRule,
  "util-file-name": utilFileNameRule,
  "no-util-barrel": noUtilBarrelRule,
  "no-external-barrel-reexports": noExternalBarrelReexportsRule,
  "no-as-const": noAsConstRule,
  "no-comments": noCommentsRule,
  "no-redundant-alias": noRedundantAliasRule,
  "no-inline-awaited-member-access": noInlineAwaitedMemberAccessRule,
  "no-inline-runtime-literal": noInlineRuntimeLiteralRule,
  "enforce-barrel-exports": enforceBarrelExportsRule,
  "require-barrel-star-exports": requireBarrelStarExportsRule,
  "config-entry-ownership": configEntryOwnershipRule,
  "config-extraction": configExtractionRule,
  "value-extraction": valueExtractionRule,
  "constant-casing": constantCasingRule,
  "prefer-enum": preferEnumRule,
  "constant-enum-reuse": constantEnumReuseRule,
  "prefer-object-destructuring": preferObjectDestructuringRule,
  "enum-placement": enumPlacementRule,
  "type-extraction": typeExtractionRule,
  "zod-schema-validation": zodSchemaValidationRule,
  "schema-casing": schemaCasingRule,
  "schema-local-constants": schemaLocalConstantsRule,
  "type-schema-constants": typeSchemaConstantsRule,
  "source-under-src": sourceUnderSrcRule,
  "zirka-baseline": zirkaBaselineRule,
  // Next.js/React application rules.
  "component-placement": componentPlacementRule,
  "component-casing": componentCasingRule,
  "require-client-boundary": requireClientBoundaryRule,
  "no-redundant-client-boundary": noRedundantClientBoundaryRule,
  "server-client-boundary": serverClientBoundaryRule,
  "application-structure": applicationStructureRule,
  "data-component-case": dataComponentCaseRule,
  "jsx-hygiene": jsxHygieneRule,
  "interactive-component": interactiveComponentRule,
  "accessible-click-target": accessibleClickTargetRule,
  "no-render-ref-dom-calls": noRenderRefDomCallsRule,
  "stable-external-store-subscribe": stableExternalStoreSubscribeRule,
  "ui-state": uiStateRule,
  "no-mixed-concerns": noMixedConcernsRule,
  "no-duplicate-jsx-classes": noDuplicateJsxClassesRule,
  "no-eslint-disable": noEslintDisableRule,
  "no-styling-class-alias": noStylingClassAliasRule,
  "no-vitest-environment-directive": noVitestEnvironmentDirectiveRule,
  "no-arbitrary-tailwind": noArbitraryTailwindRule,
  "no-literal-inline-style": noLiteralInlineStyleRule,
  "unknown-utility": unknownUtilityRule,
  "enforce-cn-merge": enforceCnMergeRule,
  "cn-helper": cnHelperRule,
  "enforce-cva-variant-props": enforceCvaVariantPropsRule,
  "cva-appearance-props": cvaAppearancePropsRule,
  "cva-boolean-variants": cvaBooleanVariantsRule,
  "no-unused-cva-options": noUnusedCvaOptionsRule,
  "no-unused-app-exports": noUnusedAppExportsRule,
  "cross-feature-import": crossFeatureImportRule,
  "pure-function-extract": pureFunctionExtractRule,
  "root-support-placement": rootSupportPlacementRule,
  "route-handler-shape": routeHandlerShapeRule,
  "http-error-usage": httpErrorUsageRule,
  "with-response-helper": withResponseHelperRule,
  "zod-fetch-helper": zodFetchHelperRule,
  "hook-complexity": hookComplexityRule,
  "locale-dotted-path": localeDottedPathRule,
  "locales-location": localesLocationRule,
  "hook-extraction": hookExtractionRule,
  "component-nesting": componentNestingRule,
  "stay-flat": stayFlatRule,
  "locale-placement": localePlacementRule,
  "sole-state-owner": soleStateOwnerRule,
  "locale-key-shape": localeKeyShapeRule,
  "repeated-numeric-value": repeatedNumericValueRule,
  "repeated-structure": repeatedStructureRule,
};

export {
  documentationRules,
  tailwindRules,
  repoPackageJsonRules,
  nextjsPackageJsonRules,
  huskyRules,
  vulykRules,
  envFileRules,
};

/**
 * One plugin object every preset block references. ESLint only permits a
 * plugin name to be redefined across configs when the value is the same
 * object reference, and several blocks share file scopes (`src/**`, the
 * manifest, `src/app/styles/globals.css`), so a per-block plugin object would collide when
 * the blocks merge.
 */
export const pasikaPlugin = {
  rules: {
    // The shared plugin must register every rule the preset blocks reference,
    // so all rule sets live here.
    ...pasikaNextjsAppRules,
    ...documentationRules,
    ...tailwindRules,
    ...repoPackageJsonRules,
    ...nextjsPackageJsonRules,
    ...huskyRules,
    ...vulykRules,
    ...envFileRules,
  },
};

/**
 * The JSON language object shared by both manifest blocks, for the same reason
 * `pasikaPlugin` is shared: ESLint rejects a plugin name redefined with a
 * different object, and both blocks apply to `package.json`.
 */
const jsonLanguage = { languages: { json: jsonPlugin.languages.json } };

/** `pasika/<name>` ids for a rules object, in declaration order. */
function ruleIds(rules: Record<string, unknown>): string[] {
  return Object.keys(rules).map((name) => `pasika/${name}`);
}

// Rule-id groups, used internally to assemble the preset blocks and
// `allPasikaRuleIds`. Only `allPasikaRuleIds` is part of the public API.
const pasikaNextjsAppRuleIds = ruleIds(pasikaNextjsAppRules);
const documentationRuleIds = ruleIds(documentationRules);
const tailwindRuleIds = ruleIds(tailwindRules); // Tailwind stylesheet rules belong to the Next presets.
const repoPackageJsonRuleIds = ruleIds(repoPackageJsonRules);
const nextjsPackageJsonRuleIds = ruleIds(nextjsPackageJsonRules);
const huskyRuleIds = ruleIds(huskyRules);
const vulykRuleIds = ruleIds(vulykRules);
const envFileRuleIds = ruleIds(envFileRules);

/** Every rule id, as they appear in configuration and in lint output. */
export const allPasikaRuleIds = [
  ...pasikaNextjsAppRuleIds,
  ...documentationRuleIds,
  ...tailwindRuleIds,
  ...repoPackageJsonRuleIds,
  ...nextjsPackageJsonRuleIds,
  ...huskyRuleIds,
  ...vulykRuleIds,
  ...envFileRuleIds,
];

/**
 * The parser the `src/**` blocks ship. The TS/TSX source rules read ESTree
 * nodes and many re-parse with the TypeScript compiler API, so the preset
 * must parse `.ts`/`.tsx` as TypeScript even when used standalone (without
 * `zirka`, which otherwise supplies the parser). `@typescript-eslint/parser`
 * is a runtime dependency so an installing consumer always gets it.
 */
const pasikaAppLanguageOptions: Linter.Config["languageOptions"] = {
  parser: tsParser,
  parserOptions: {
    ecmaVersion: "latest",
    sourceType: "module",
    ecmaFeatures: { jsx: true },
  },
};

/**
 * Inline suppressions cannot opt out of this check, including when a
 * directive attempts to disable pasika/no-eslint-disable itself.
 */
const pasikaNoInlineSuppressionsConfig: Linter.Config = {
  files: ["**/*.{cjs,cts,js,jsx,mjs,mts,ts,tsx}"],
  linterOptions: { noInlineConfig: true },
  languageOptions: pasikaAppLanguageOptions,
  plugins: { pasika: pasikaPlugin },
  rules: { "pasika/no-eslint-disable": "error", "pasika/no-comments": "error" },
};

/**
 * Repository-wide TypeScript file length, including tests, scripts and root
 * configuration files. Consumers exclude generated files with ESLint ignores.
 */
const pasikaTypeScriptFileLengthConfig: Linter.Config = {
  files: ["**/*.{cts,mts,ts,tsx}"],
  languageOptions: pasikaAppLanguageOptions,
  plugins: { pasika: pasikaPlugin },
  rules: { "pasika/file-length": "error" },
};

/** The app's TS/TSX source (`src/**`), running every source rule. */
const pasikaNextjsAppConfig: Linter.Config = {
  files: ["src/**/*.{cjs,cts,js,jsx,mjs,mts,ts,tsx}"],
  languageOptions: pasikaAppLanguageOptions,
  plugins: {
    pasika: pasikaPlugin,
  },
  rules: {
    ...Object.fromEntries(pasikaNextjsAppRuleIds.map((id) => [id, "error"])),
    "one-var": ["error", "never"],
    "no-restricted-syntax": [
      "error",
      {
        selector: "TSObjectKeyword",
        message:
          "Do not use the broad TypeScript object type; define an explicit interface or a specific value contract. See docs/next-codebase-guide/rules/types-and-schemas-rule.md",
      },
    ],
  },
};

/**
 * Apply strict project-wide constant/enum reuse outside src/ as well.
 * Other framework and feature-placement rules remain limited to src/.
 */
const pasikaNextjsProjectReuseConfig: Linter.Config = {
  files: ["**/*.{cjs,cts,js,jsx,mjs,mts,ts,tsx}"],
  ignores: [
    "src/**",
    "node_modules/**",
    "dist/**",
    "coverage/**",
    ".next/**",
    ".tmp/**",
    ".vulyk/**",
    "build/**",
    "out/**",
  ],
  languageOptions: pasikaAppLanguageOptions,
  plugins: { pasika: pasikaPlugin },
  rules: { "pasika/constant-enum-reuse": "error" },
};

/** The Next.js preset also enforces test conventions in root-level tests/ files. */
const pasikaNextjsTestConfig: Linter.Config = {
  files: ["tests/**/*.{test,spec}.{ts,tsx}"],
  languageOptions: pasikaAppLanguageOptions,
  plugins: { pasika: pasikaPlugin },
  rules: {
    "pasika/no-vitest-environment-directive": "error",
  },
};

/** Root-level Playwright e2e specs reuse the statement and collection spacing trims. */
const pasikaRootE2eConfig: Linter.Config = {
  files: ["e2e/**/*.{cts,mts,ts,tsx}"],
  languageOptions: pasikaAppLanguageOptions,
  plugins: { pasika: pasikaPlugin },
  rules: {
    "pasika/constant-casing": "error",
  },
};

/** Type information for ownership-aware contract rules, without forcing JS files into a TS project. */
const pasikaTypedProjectServiceConfig: Linter.Config = {
  files: ["src/**/*.{cts,mts,ts,tsx}"],
  languageOptions: {
    parser: tsParser,
    parserOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      ecmaFeatures: { jsx: true },
      projectService: true,
    },
  },
};

/**
 * The canonical `src/app/styles/globals.css` entry — marked by
 * `@import "tailwindcss"`. The Tailwind structural rules run only here:
 * each assumes this file IS the entry point, so they'd misreport any other
 * stylesheet.
 */
const tailwindStructureRules: Linter.Config = {
  files: ["src/app/styles/globals.css"],
  plugins: {
    css,
    pasika: pasikaPlugin,
  },
  language: "css/css",
  languageOptions: { tolerant: true },
  rules: Object.fromEntries(
    tailwindRuleIds
      .filter(
        (id) =>
          id !== "pasika/css-entry-point" &&
          id !== "pasika/feature-css-placement" &&
          id !== "pasika/unique-css-definition" &&
          id !== "pasika/theme-token-order" &&
          id !== "pasika/utility-mapping" &&
          id !== "pasika/utility-name-parity" &&
          id !== "pasika/no-utility-alias" &&
          id !== "pasika/root-variables" &&
          id !== "pasika/external-provider-comment" &&
          id !== "pasika/color-role-usage" &&
          id !== "pasika/color-literal-usage" &&
          id !== "pasika/theme-mode",
      )
      .map((id) => [id, "error"]),
  ),
};

/**
 * Every stylesheet under `src` — cross-file definition ownership, imports,
 * redundant aliases, and deterministic variable-backed theme declarations.
 * These checks must also cover CSS files imported by the global entry point.
 */
const tailwindImportGraph: Linter.Config = {
  files: ["src/**/*.css"],
  plugins: {
    css,
    pasika: pasikaPlugin,
  },
  language: "css/css",
  languageOptions: { tolerant: true },
  rules: {
    "pasika/at-rule-spacing": "error",
    "pasika/no-css-comments": "error",
    "pasika/no-attribute-selector": "error",
    "pasika/no-simple-class-rule": "error",
    "pasika/tailwind-default-comment": "error",
    "pasika/external-provider-comment": "error",
    "pasika/theme-token-order": "error",
    "pasika/unused-css-definition": "error",
    "pasika/css-entry-point": "error",
    "pasika/feature-css-placement": "error",
    "pasika/unique-css-definition": "error",
    "pasika/unique-css-token-value": "error",
    "pasika/custom-utility-apply": "error",
    "pasika/utility-mapping": "error",
    "pasika/utility-name-parity": "error",
    "pasika/no-utility-alias": "error",
    "pasika/root-variables": "error",
    "pasika/color-role-usage": "error",
    "pasika/color-literal-usage": "error",
    "pasika/theme-mode": "error",
  },
};

/**
 * `package.json` block that applies to any repository: the framework-agnostic
 * manifest rules plus the husky (git-hook) and vulyk (docs) rules, on the JSON
 * language.
 */
const pasikaAppPackageJsonConfig: Linter.Config = {
  files: ["package.json"],
  plugins: {
    json: jsonLanguage,
    pasika: pasikaPlugin,
  },
  language: "json/json",
  rules: Object.fromEntries(
    [...repoPackageJsonRuleIds, ...huskyRuleIds, ...vulykRuleIds, ...envFileRuleIds].map((id) => [id, "error"]),
  ),
};

/**
 * `package.json` block for the framework only: the Next.js-stack requirement,
 * on the JSON language. Kept out of `pasikaApp` so a repository that does
 * not adopt the framework is never forced to list its packages.
 */
const pasikaNextjsAppPackageJsonConfig: Linter.Config = {
  files: ["package.json"],
  plugins: {
    json: jsonLanguage,
    pasika: pasikaPlugin,
  },
  language: "json/json",
  rules: Object.fromEntries(nextjsPackageJsonRuleIds.map((id) => [id, "error"])),
};

/**
 * Root zirka block: the framework's configuration contract. Runs on the
 * repository's eslint config file and verifies it takes its lint, format, and
 * TypeScript configuration from zirka rather than restating it locally.
 */
const zirkaConfig: Linter.Config = {
  files: ["eslint.config.{ts,mts,cts,js,mjs,cjs}"],
  plugins: { pasika: pasikaPlugin },
  rules: { "pasika/zirka-baseline": "error" },
};

/** Markdown/docs block: the documentation-guide rules, on the gfm language. */
const documentationConfig: Linter.Config = {
  files: ["docs/**/*.md"],
  plugins: {
    markdown,
    pasika: pasikaPlugin,
  },
  language: "markdown/gfm",
  rules: Object.fromEntries(documentationRuleIds.map((id) => [id, "error"])),
};

/**
 * TypeScript app preset: the framework-agnostic baseline — the package.json
 * manifest (incl. husky hook and vulyk requirements), the zirka configuration
 * contract, the documentation markdown rules, and the repository-wide TypeScript
 * file-length limit. Only the Next.js preset adds the full `src/**` source rules.
 * Use this for a plain TypeScript repository that does not adopt the framework.
 */
export const pasikaApp: Linter.Config[] = [
  pasikaNoInlineSuppressionsConfig,
  pasikaAppPackageJsonConfig,
  zirkaConfig,
  documentationConfig,
  pasikaTypeScriptFileLengthConfig,
];

/**
 * Wrap the `pasikaNextjsApp` preset so the TypeScript alignment diagnostic runs the
 * first time the array is consumed (spread into a config, iterated, measured),
 * instead of at module load. That keeps `pasikaApp`-only repositories —
 * which never use pasika's bundled parser — completely unaffected: they can
 * stay on whatever TypeScript major they pin. A pasikaNextjsApp consumer whose
 * hoisted TypeScript has a different major than the compiler pasika bundles
 * gets a load-time error urging the upgrade, instead of crashing later inside
 * the type-aware rules. See `./ts-alignment`.
 */
const pasikaNextjsAppWithDiagnostic = <T extends Linter.Config[]>(preset: T): T => {
  let checked = false;
  return new Proxy(preset, {
    get(target, property, receiver) {
      if (!checked && (property === Symbol.iterator || property === "length")) {
        checked = true;
        assertTypescriptAlignment();
      }
      return Reflect.get(target, property, receiver);
    },
  });
};

/**
 * Next.js app preset: the full adopted-to-the-framework stack. Anything in
 * `pasikaApp` plus the framework-only blocks — the Next.js-stack manifest
 * requirement, the `src/**` app source rules, project-wide constant/enum
 * reuse, and the Tailwind stylesheet rules. `pasikaApp` is a strict subset of `pasikaNextjsApp`. Consuming this
 * preset (spreading or iterating it) runs the TypeScript alignment diagnostic
 * first, so a mismatched compiler major fails config load with an actionable
 * error instead of crashing every type-aware rule later.
 */
export const pasikaNextjsApp: Linter.Config[] = pasikaNextjsAppWithDiagnostic([
  ...pasikaApp,
  pasikaNextjsAppPackageJsonConfig,
  pasikaNextjsAppConfig,
  pasikaNextjsProjectReuseConfig,
  pasikaNextjsTestConfig,
  pasikaRootE2eConfig,
  pasikaTypedProjectServiceConfig,
  tailwindStructureRules,
  tailwindImportGraph,
]);
