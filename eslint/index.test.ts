import assert from "node:assert/strict";
import { ESLint, type Linter } from "eslint";
import { describe, it } from "vitest";
import { pasikaNextjsApp, pasikaApp } from "./index";

const presetAutoFixTestTimeoutMs = 30_000;

function fileGlobs(blocks: Linter.Config[]): string[] {
  const out: string[] = [];
  for (const block of blocks) {
    const files = block.files;
    if (!files) continue;
    for (const glob of files) {
      if (Array.isArray(glob)) out.push(...glob);
      else out.push(glob);
    }
  }
  return out;
}

function fileLengthSeverity(config: unknown): unknown {
  if (typeof config !== "object" || config === null || !("rules" in config)) return undefined;
  const { rules } = config;
  if (typeof rules !== "object" || rules === null || !("pasika/file-length" in rules)) return undefined;
  const setting: unknown = rules["pasika/file-length"];
  if (!Array.isArray(setting)) return undefined;
  const severity: unknown = setting[0];
  return severity;
}

function constantEnumReuseSeverity(config: unknown): unknown {
  if (typeof config !== "object" || config === null || !("rules" in config)) return undefined;
  const { rules } = config;
  if (typeof rules !== "object" || rules === null || !("pasika/constant-enum-reuse" in rules)) {
    return undefined;
  }
  const setting: unknown = rules["pasika/constant-enum-reuse"];
  return Array.isArray(setting) ? setting[0] : setting;
}

function singleUseInlineSeverity(config: unknown): unknown {
  if (typeof config !== "object" || config === null || !("rules" in config)) return undefined;
  const { rules } = config;
  if (typeof rules !== "object" || rules === null || !("pasika/inline-single-use-static-data" in rules)) {
    return undefined;
  }
  return rules["pasika/inline-single-use-static-data"];
}

void describe("pasika presets", () => {
  it(
    "rejects broad object types without rejecting object values or concrete interfaces",
    async () => {
      const eslint = new ESLint({
        overrideConfigFile: true,
        overrideConfig: [
          ...pasikaNextjsApp,
          { files: ["src/**/*.ts"], languageOptions: { parserOptions: { projectService: false } } },
        ],
      });
      const rejected = await eslint.lintText(
        "type Config = Record<string, object>; function inspect(value: object): object { return value; }",
        { filePath: "src/config/sample/index.ts" },
      );
      const violations = rejected[0]?.messages.filter((message) => message.ruleId === "no-restricted-syntax") ?? [];
      assert.equal(violations.length, 3, JSON.stringify(rejected[0]?.messages));

      const accepted = await eslint.lintText(
        "interface Account { username: string } const accounts: Record<string, Account> = {}; const isObject = typeof accounts === 'object';",
        { filePath: "src/config/sample/index.ts" },
      );
      assert.equal(accepted[0]?.messages.filter((message) => message.ruleId === "no-restricted-syntax").length, 0);
    },
    presetAutoFixTestTimeoutMs,
  );

  it("pasikaNextjsApp contains every pasikaApp block (pasikaApp is a subset)", () => {
    assert.ok(pasikaNextjsApp.length > pasikaApp.length);
    for (const repoBlock of pasikaApp) {
      assert.ok(pasikaNextjsApp.includes(repoBlock), "pasikaNextjsApp should reuse the pasikaApp block by reference");
    }
  });

  it("pasikaApp carries no full src/** application rule block", () => {
    assert.ok(
      !fileGlobs(pasikaApp).some((glob) => glob.includes("src/")),
      "pasikaApp must not enable the full src/** application rule block",
    );
    assert.ok(
      fileGlobs(pasikaApp).some((glob) => glob === "package.json"),
      "pasikaApp must enforce the manifest rules",
    );
    assert.ok(
      fileGlobs(pasikaApp).some((glob) => glob.startsWith("eslint.config.")),
      "pasikaApp must enforce the zirka contract",
    );
    assert.ok(
      fileGlobs(pasikaApp).some((glob) => glob.startsWith("docs/")),
      "pasikaApp must lint the docs",
    );
  });

  it(
    "separates comma-joined constants and removes blank lines between ordinary declarations",
    async () => {
      const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: pasikaNextjsApp, fix: true });
      const input = [
        "const chestS2 = '36\"';",
        "",
        "const lengthS = '27\"',",
        "  sleeveS = '33\"',",
        "  chestM = '40\"',",
        "  lengthM = '28\"';",
      ].join("\n");
      const tsConfig: unknown = await eslint.calculateConfigForFile("src/features/merch/size-chart.ts");
      assert.ok(tsConfig && typeof tsConfig === "object" && "rules" in tsConfig);
      const rules: unknown = tsConfig.rules;
      assert.ok(rules && typeof rules === "object" && "one-var" in rules);
      assert.deepEqual(rules["one-var"], [2, "never"], "TypeScript source must enforce one declaration per variable");
      const [result] = await eslint.lintText(input, { filePath: "src/features/merch/size-chart.js" });
      assert.ok(result?.output, "autofix must rewrite multi-variable declarations");
      const lines = result.output.trim().split("\n");
      assert.equal(lines.length, 5, "simple constants must have no blank lines between them");
      assert.ok(
        lines.every((line) => /^const \w+ = '\d+"';$/.test(line.trimStart())),
        `each variable must have its own const keyword: ${JSON.stringify(lines)}`,
      );
      assert.deepEqual(
        lines.map((line) => line.trimStart().split(" ")[1] ?? "").sort((a, b) => a.localeCompare(b)),
        ["chestM", "chestS2", "lengthM", "lengthS", "sleeveS"],
        "the fix must preserve every binding",
      );
      assert.ok(
        !result.messages.some((message) => message.ruleId === "one-var" || message.ruleId === "pasika/constant-casing"),
      );
    },
    presetAutoFixTestTimeoutMs,
  );

  it("enforces single declarations in exported constants and blocks", async () => {
    const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: pasikaNextjsApp, fix: true });
    const input =
      "export const first = 1, second = 2;\nfunction useValues() { const third = 3, fourth = 4; return third + fourth; }";
    const [result] = await eslint.lintText(input, { filePath: "src/features/merch/size-config.js" });
    assert.ok(result?.output);
    assert.ok(result.output.includes("export const first = 1;"));
    assert.ok(result.output.includes("export const second = 2;"));
    assert.ok(result.output.includes("const third = 3;"));
    assert.ok(result.output.includes("const fourth = 4;"));
  });

  it("does not force single-use local const data inline in application or test files", async () => {
    const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: pasikaNextjsApp });
    for (const location of [
      "src/features/editor/render.ts",
      "src/features/editor/render.test.ts",
      "tests/unit/render.test.ts",
    ]) {
      const config: unknown = await eslint.calculateConfigForFile(location);
      assert.ok(config, `${location} should have a lint configuration`);
      assert.equal(
        singleUseInlineSeverity(config),
        undefined,
        `${location} must not require inline based on a single reference`,
      );
    }
  });

  it("mounts named-runtime-value enforcement in the Next.js source preset", () => {
    assert.ok(
      pasikaNextjsApp.some((block) => block.rules?.["pasika/no-inline-runtime-literal"] === "error"),
      "application literals must use named constants or enum members",
    );
    assert.ok(
      !pasikaApp.some((block) => block.rules?.["pasika/no-inline-runtime-literal"] === "error"),
      "the generic TypeScript repository preset must stay framework-independent",
    );
  });

  it("enforces project-wide const/enum reuse in root files and scripts without enabling other source rules", async () => {
    const next = new ESLint({ overrideConfigFile: true, overrideConfig: pasikaNextjsApp });
    const plain = new ESLint({ overrideConfigFile: true, overrideConfig: pasikaApp });
    for (const location of [
      "src/features/editor/render.ts",
      "eslint.config.ts",
      "scripts/reusable.ts",
      "scripts/reusable.js",
      "tests/unit/constants.test.ts",
      "config/build.mts",
    ]) {
      assert.equal(
        constantEnumReuseSeverity(await next.calculateConfigForFile(location)),
        2,
        `${location} must enforce project-wide reuse`,
      );
    }
    for (const location of ["eslint.config.ts", "scripts/reusable.ts"]) {
      assert.equal(
        constantEnumReuseSeverity(await plain.calculateConfigForFile(location)),
        undefined,
        `${location} must not inherit application rules in the plain TypeScript preset`,
      );
    }
  });

  it("applies theme utility mapping to CSS partials, not only globals.css", () => {
    const cssBlocks = pasikaNextjsApp.filter((block) => (block.files ?? []).includes("src/**/*.css"));
    assert.ok(cssBlocks.some((block) => block.rules?.["pasika/utility-mapping"] === "error"));
    assert.ok(cssBlocks.some((block) => block.rules?.["pasika/custom-utility-apply"] === "error"));
    assert.ok(cssBlocks.some((block) => block.rules?.["pasika/at-rule-spacing"] === "error"));
    assert.ok(cssBlocks.some((block) => block.rules?.["pasika/theme-token-order"] === "error"));
    assert.ok(cssBlocks.some((block) => block.rules?.["pasika/no-attribute-selector"] === "error"));
    assert.ok(cssBlocks.some((block) => block.rules?.["pasika/no-simple-class-rule"] === "error"));
    assert.ok(cssBlocks.some((block) => block.rules?.["pasika/tailwind-default-comment"] === "error"));
    assert.ok(cssBlocks.some((block) => block.rules?.["pasika/external-provider-comment"] === "error"));
    assert.ok(cssBlocks.some((block) => block.rules?.["pasika/unused-css-definition"] === "error"));
  });

  it("rejects bare CSS declarations in custom utilities inside imported stylesheet partials", async () => {
    const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: pasikaNextjsApp });
    const [result] = await eslint.lintText("@utility text-size-offset { left: calc(50% + 10px); }", {
      filePath: "src/app/styles/editor.css",
    });
    assert.ok(
      result?.messages.some((message) => message.ruleId === "pasika/custom-utility-apply"),
      "custom-utility-apply must reject direct declarations in CSS partials",
    );
  });

  it("pasikaNextjsApp runs every source rule on src/**", () => {
    const ruleRefs = (blocks: Linter.Config[]): Set<string> =>
      new Set(blocks.flatMap((block) => Object.keys(block.rules ?? {})));
    const next = ruleRefs(pasikaNextjsApp);
    assert.ok(next.has("pasika/filename-case"), "pasikaNextjsApp must keep the TypeScript app rules");
    assert.ok(next.has("pasika/cn-helper"), "pasikaNextjsApp must add the Next.js app rules");
    assert.ok(
      fileGlobs(pasikaNextjsApp).some((file) => file === "src/app/styles/globals.css"),
      "missing the Tailwind globals block",
    );
    assert.ok(
      fileGlobs(pasikaNextjsApp).some((glob) => glob.includes("src/**/*.{")),
      "pasikaNextjsApp must lint src/** with a source block",
    );
  });

  it("enforces the 300-line limit on TypeScript files throughout the repository in both presets", async () => {
    const locations = [
      "src/features/example/example.ts",
      "tests/unit/example.test.ts",
      "tests/e2e/example.spec.ts",
      "scripts/example.mts",
      "config/example.cts",
      "eslint.config.ts",
      "root-component.tsx",
    ];
    for (const preset of [pasikaApp, pasikaNextjsApp]) {
      const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: preset });
      for (const location of locations) {
        const config: unknown = await eslint.calculateConfigForFile(location);
        assert.equal(fileLengthSeverity(config), 2, `${location} must enforce file-length`);
      }
    }
  });

  it("rejects 301 lines and accepts 300 lines in a test file", async () => {
    const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: pasikaApp });
    const source = (lines: number): string =>
      Array.from({ length: lines }, (_, i) => `export const value${String(i)} = ${String(i)};`).join("\n");
    const filePath = "tests/unit/telegram-webhook.test.ts";
    const [allowed] = await eslint.lintText(source(300), { filePath });
    const [oversized] = await eslint.lintText(source(301), { filePath });
    assert.equal(allowed?.messages.filter((msg) => msg.ruleId === "pasika/file-length").length, 0);
    assert.equal(oversized?.messages.filter((msg) => msg.ruleId === "pasika/file-length").length, 1);
  });

  it("keeps framework-specific JavaScript source enforcement inside src", async () => {
    const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: pasikaNextjsApp });
    const app: unknown = await eslint.calculateConfigForFile("src/features/example/example.js");
    const script: unknown = await eslint.calculateConfigForFile("scripts/example.js");
    assert.equal(fileLengthSeverity(app), 2);
    assert.equal(fileLengthSeverity(script), undefined);
  });

  it("respects consumer ignores for generated TypeScript files", async () => {
    const eslint = new ESLint({
      overrideConfigFile: true,
      overrideConfig: [{ ignores: ["src/types/database-generated.ts"] }, ...pasikaApp],
    });
    assert.equal(await eslint.calculateConfigForFile("src/types/database-generated.ts"), undefined);
    const handwritten: unknown = await eslint.calculateConfigForFile("src/types/manual.ts");
    assert.equal(fileLengthSeverity(handwritten), 2);
  });

  it("the Next.js-stack requirement applies only to pasikaNextjsApp, not pasikaApp", () => {
    const ruleRefs = (blocks: Linter.Config[]): Set<string> =>
      new Set(blocks.flatMap((block) => Object.keys(block.rules ?? {})));
    assert.ok(ruleRefs(pasikaNextjsApp).has("pasika/nextjs-stack"), "pasikaNextjsApp must enforce nextjs-stack");
    assert.ok(
      !ruleRefs(pasikaApp).has("pasika/nextjs-stack"),
      "pasikaApp must not force the Next.js stack on plain repos",
    );
  });

  it("the src/** blocks ship a TypeScript/JSX parser and enable project services only for TypeScript", () => {
    const srcBlocks = (preset: Linter.Config[]): Linter.Config[] =>
      preset.filter((block) => (block.files ?? []).some((glob) => glob.includes("src/**/*.{")));
    const blocks = srcBlocks(pasikaNextjsApp);
    assert.ok(blocks.length >= 2, "pasikaNextjsApp must contain source and typed-project src/** blocks");

    const sourceBlock = blocks.find((block) =>
      (block.files ?? []).includes("src/**/*.{cjs,cts,js,jsx,mjs,mts,ts,tsx}"),
    );
    assert.ok(sourceBlock, "missing the broad src/** source block");
    assert.equal(typeof sourceBlock.languageOptions?.parser, "object", "source block must ship the TS/JSX parser");
    const sourceParserOptions = sourceBlock.languageOptions?.parserOptions;
    const sourceProjectService =
      typeof sourceParserOptions === "object" && sourceParserOptions !== null && "projectService" in sourceParserOptions
        ? sourceParserOptions.projectService
        : undefined;
    assert.equal(
      sourceProjectService,
      undefined,
      "the broad source block must not force JS files into the TypeScript project",
    );

    const typedBlock = blocks.find((block) => (block.files ?? []).includes("src/**/*.{cts,mts,ts,tsx}"));
    assert.ok(typedBlock, "missing the typed-project src/** block");
    assert.equal(typeof typedBlock.languageOptions?.parser, "object", "typed block must ship the parser");
    const typedParserOptions = typedBlock.languageOptions?.parserOptions;
    const typedProjectService =
      typeof typedParserOptions === "object" && typedParserOptions !== null && "projectService" in typedParserOptions
        ? typedParserOptions.projectService
        : undefined;
    assert.equal(
      typedProjectService,
      true,
      "typed source must enable TypeScript project services for ownership-aware rules",
    );

    assert.equal(srcBlocks(pasikaApp).length, 0, "pasikaApp carries no src/** block");
  });

  it("both presets enforce the zirka configuration contract on root config files", () => {
    const ruleRefs = (blocks: Linter.Config[]): Set<string> =>
      new Set(blocks.flatMap((block) => Object.keys(block.rules ?? {})));
    for (const preset of [pasikaApp, pasikaNextjsApp]) {
      assert.ok(ruleRefs(preset).has("pasika/zirka-baseline"), "preset must enforce zirka-baseline");
    }
    assert.ok(
      fileGlobs(pasikaApp).some((glob) => glob.startsWith("eslint.config.")),
      "zirka-baseline must run on the root eslint config file",
    );
  });

  it("no plugin name is redefined with a different object across a preset's blocks", () => {
    for (const preset of [pasikaApp, pasikaNextjsApp]) {
      const seen = new Map<string, unknown>();
      for (const block of preset) {
        for (const [name, plugin] of Object.entries(block.plugins ?? {})) {
          const existing = seen.get(name);
          if (existing === undefined) {
            seen.set(name, plugin);
          } else {
            assert.equal(plugin, existing, `plugin ${name} must be the same object across the preset's blocks`);
          }
        }
      }
    }
  });

  it("both presets enforce the vulyk docs contract on the manifest", () => {
    const ruleRefs = (blocks: Linter.Config[]): Set<string> =>
      new Set(blocks.flatMap((block) => Object.keys(block.rules ?? {})));
    for (const preset of [pasikaApp, pasikaNextjsApp]) {
      assert.ok(ruleRefs(preset).has("pasika/tracked-docs"), "preset must enforce tracked-docs");
      assert.ok(ruleRefs(preset).has("pasika/ci-checks"), "preset must enforce GitHub Actions checks");
    }
  });
});
