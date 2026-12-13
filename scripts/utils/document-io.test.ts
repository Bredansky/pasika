import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { withPhysicalFixture } from "../../test-utils/physical-fixture";
import type { Registry } from "../types";
import { analyzeCoverage, buildCoverageReport } from "./coverage-report";
import { withDogfoodConfig } from "./dogfood-config";
import { parseCapturedDocs, parseDocs } from "./parse-docs";
import { readRegistry, sortRegistry, writeRegistry } from "./registry";
import { findRegistryRoot } from "./registry-root";

describe("physical documentation and registry I/O boundaries", () => {
  it("agrees with pure snapshot analysis and persists the same canonical registry order", () => {
    withPhysicalFixture("document-io", (root) => {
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
