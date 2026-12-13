import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadDocsSnapshot } from "../../eslint/rules/documentation/docs-snapshot-loader";
import { loadHuskyConfiguration } from "../../eslint/rules/husky/configuration";
import { physicalFixture, type PhysicalFixture } from "../../test-utils/physical-fixture";
import type { Registry } from "../types";
import { analyzeCoverage, buildCoverageReport } from "./coverage-report";
import { withDogfoodConfig } from "./dogfood-config";
import { parseCapturedDocs, parseDocs } from "./parse-docs";
import { readRegistry, sortRegistry, writeRegistry } from "./registry";
import { findRegistryRoot } from "./registry-root";

describe("physical documentation, registry and Husky I/O boundaries", () => {
  let owned: PhysicalFixture | undefined;
  let sandbox: string;

  beforeAll(() => {
    owned = physicalFixture("document-config-io");
    sandbox = owned.root;
  });

  afterAll(() => {
    owned?.cleanup();
  });

  it("agrees with pure snapshot analysis and persists the same canonical registry order", () => {
    const root = path.join(sandbox, "registry");
    const docsRoot = path.join(root, "docs");
    const rulesDir = path.join(root, "eslint", "rules");
    const document = path.join(docsRoot, "rules", "sample-rule.md");
    const testFile = path.join(rulesDir, "sample-rule.test.ts");
    const registryFile = path.join(root, "scripts", "registry.json");
    const body = "# Sample Rule\n\n- A module MUST use named exports.\n- A module MAY have a sibling.\n";
    mkdirSync(path.dirname(document), { recursive: true });
    mkdirSync(rulesDir, { recursive: true });
    mkdirSync(path.dirname(registryFile), { recursive: true });
    writeFileSync(document, body);
    writeFileSync(testFile, 'void describe("A module MUST use named exports.", () => {});');

    const disk = parseDocs(docsRoot);
    const captured = parseCapturedDocs(docsRoot, new Map([[document, body]]));
    expect(disk).toEqual(captured);

    const requirements = disk.flatMap((doc) =>
      doc.requirements.map((requirement) => ({
        doc: doc.doc,
        hash: requirement.hash,
        text: requirement.raw,
        ref: "pasika/filename-case",
      })),
    );
    const registry: Registry = { requirements: requirements.reverse() };
    const sorted = sortRegistry(registry, captured);
    writeRegistry(registryFile, registry, docsRoot);
    expect(findRegistryRoot(path.dirname(document))).toBe(root);
    expect(readRegistry(registryFile)).toEqual(sorted);
    expect(sorted.requirements.map((requirement) => requirement.text)).toEqual([
      "A module MUST use named exports.",
      "A module MAY have a sibling.",
    ]);

    const pure = analyzeCoverage({
      docs: captured,
      registry,
      testTitles: new Set(["A module MUST use named exports."]),
    });
    expect(buildCoverageReport({ docsRoot, rulesDir, registry })).toEqual(pure);
  });

  it("captures added, edited, and removed documents across successive physical loads", () => {
    const root = path.join(sandbox, "docs-loader", "docs");
    const guide = path.join(root, "sample-guide", "sample-guide.md");
    const reference = path.join(root, "sample-guide", "references", "terms-reference.md");
    mkdirSync(path.dirname(guide), { recursive: true });
    writeFileSync(guide, "# First Guide");

    expect(loadDocsSnapshot(guide)?.docs.map((doc) => doc.fileName)).toEqual(["sample-guide.md"]);
    mkdirSync(path.dirname(reference));
    writeFileSync(reference, "# Terms Reference");
    const added = loadDocsSnapshot(guide);
    expect(added?.docs.map((doc) => doc.fileName)).toEqual(["terms-reference.md", "sample-guide.md"]);
    expect(added?.sources.get(reference)).toBe("# Terms Reference");

    writeFileSync(guide, "# Updated Guide");
    unlinkSync(reference);
    const changed = loadDocsSnapshot(guide);
    expect(changed?.docs.map((doc) => [doc.fileName, doc.title])).toEqual([["sample-guide.md", "Updated Guide"]]);
    expect(changed?.sources.has(reference)).toBe(false);
  });

  it("loads physical hook, Vulyk and suppression configuration", () => {
    const root = path.join(sandbox, "husky");
    mkdirSync(root, { recursive: true });
    expect(loadHuskyConfiguration(root)).toEqual({ preCommit: undefined, usesVulyk: false, tracksSuppressions: false });
    mkdirSync(path.join(root, ".husky"));
    writeFileSync(path.join(root, ".husky", "pre-commit"), "npm run typecheck");
    writeFileSync(path.join(root, "vulyk.config.ts"), "export default {};");
    writeFileSync(path.join(root, "eslint-suppressions.json"), "{}");
    expect(loadHuskyConfiguration(root)).toEqual({
      preCommit: "npm run typecheck",
      usesVulyk: true,
      tracksSuppressions: true,
    });
  });
});

describe("physical dogfood configuration boundary", () => {
  it("creates a readable ESLint config and removes it when lint fails", async () => {
    let file = "";
    await expect(
      withDogfoodConfig("export default [];", (config) => {
        file = config;
        expect(existsSync(config)).toBe(true);
        expect(readFileSync(config, "utf8")).toBe("export default [];");
        throw new Error("lint failed");
      }),
    ).rejects.toThrow("lint failed");
    expect(existsSync(file)).toBe(false);
  });
});
