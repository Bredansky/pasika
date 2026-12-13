import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "vitest";
import type { Registry, Requirement } from "./types";
import { classifyCapturedRequirement } from "./utils/classify";
import { parseCapturedDocs } from "./utils/parse-docs";
import { sortRegistry } from "./utils/registry";

const DOC = `# Example Rule

A document needs an overview.

- A module MUST use named exports.
- A module MAY re-export a sibling.

## Incorrect — Default Export

\`\`\`ts
export default function sum() {}
\`\`\`

Why: helper files use named exports only.

## Correct — Named Export

\`\`\`ts
export function sum() {}
\`\`\`

Why: the export is named.
`;

const docsRoot = path.resolve("/__pasika_coverage_fixture__/docs");
const docs = parseCapturedDocs(docsRoot, new Map([[path.join(docsRoot, "rules", "example-rule.md"), DOC]]));
const requirements = docs.flatMap((doc) => doc.requirements);
const [mustRequirement, mayRequirement] = requirements;
if (!mustRequirement || !mayRequirement) throw new Error("fixture did not parse two requirements");

const emptyRegistry: Registry = { requirements: [] };

const classify = (
  input: Parameters<typeof classifyCapturedRequirement>[0]["input"],
): ReturnType<typeof classifyCapturedRequirement> =>
  classifyCapturedRequirement({ docs, registry: emptyRegistry, input });

void describe("classifyRequirement", () => {
  it("rejects a hash that no requirement in the documentation has", () => {
    assert.throws(() => classify({ hash: "deadbeef00", note: "why" }), /has hash "deadbeef00"/);
  });

  it("requires a note only for a judgment requirement, and never stores one on a rule", () => {
    // A rule-governed entry needs no note.
    const ruled = classify({ hash: mustRequirement.hash, ref: "pasika/filename-case" });
    assert.equal(ruled.requirement.ref, "pasika/filename-case");
    assert.equal(ruled.requirement.note, undefined);
    // A judgment entry still requires one.
    assert.throws(() => classify({ hash: mustRequirement.hash, note: "  " }), /judgment/);
  });

  it("rejects a ref that is not a rule", () => {
    assert.throws(
      () => classify({ hash: mustRequirement.hash, ref: "pasika/not-a-rule", note: "why" }),
      /is not a rule/,
    );
  });

  it("accepts a ref naming the rule that governs the requirement", () => {
    const { requirement } = classify({
      hash: mustRequirement.hash,
      ref: "pasika/filename-case",
      note: "reports a default export where the file exports values",
    });
    assert.equal(requirement.ref, "pasika/filename-case");
    assert.equal(requirement.note, undefined, "a rule-governed entry carries no note");
    assert.equal("kind" in requirement, false, "kind is gone from the registry entry");
  });

  it("accepts an entry without a ref, applied by judgment", () => {
    const { requirement } = classify({
      hash: mayRequirement.hash,
      note: "a reviewer decides whether the sibling is worth re-exporting",
    });
    assert.equal(requirement.ref, undefined);
    assert.equal(requirement.note, "a reviewer decides whether the sibling is worth re-exporting");
  });

  it("records the requirement as the documentation currently words it", () => {
    const { registry, requirement } = classify({
      hash: mustRequirement.hash,
      ref: "pasika/filename-case",
      note: "reports a default export",
    });
    assert.equal(requirement.text, mustRequirement.text);
    assert.equal(requirement.doc, "rules/example-rule.md");
    assert.equal(requirement.ref, "pasika/filename-case");
    assert.equal(registry.requirements.length, 1);
  });

  it("replaces rather than duplicates when the same requirement is classified again", () => {
    const first = classify({ hash: mustRequirement.hash, note: "applied by judgment" });
    const second = classifyCapturedRequirement({
      docs,
      registry: first.registry,
      input: { hash: mustRequirement.hash, ref: "pasika/filename-case", note: "reports a default export" },
    });
    assert.equal(second.registry.requirements.length, 1, "reclassifying replaces rather than duplicates");
    assert.equal(second.requirement.ref, "pasika/filename-case");
  });

  it("accepts several rule refs for one requirement", () => {
    const { requirement } = classify({
      hash: mustRequirement.hash,
      ref: "pasika/overview, pasika/no-template-prompt",
      note: "docs-check: two rules cover it",
    });
    assert.equal(requirement.ref, "pasika/overview, pasika/no-template-prompt");
  });
});

/** A registry entry for one parsed requirement. */
function toEntry(parsed: { doc: string; raw: string; hash: string }): Requirement {
  return { doc: parsed.doc, text: parsed.raw, hash: parsed.hash, ref: "pasika/filename-case", note: "reports it" };
}

void describe("writeRegistry", () => {
  it("writes entries in document order, then line order within each doc", () => {
    const root = path.resolve("/__pasika_write_fixture__/docs");
    // Two docs whose path order and requirement order both matter.
    const captured = parseCapturedDocs(
      root,
      new Map([
        [
          path.join(root, "rules", "b-rule.md"),
          "# B Rule\n\n- A b-first requirement MUST hold.\n- A b-second requirement MUST hold too.\n",
        ],
        [
          path.join(root, "rules", "a-rule.md"),
          "# A Rule\n\n- An a-first requirement MUST hold.\n- An a-second requirement MUST hold too.\n",
        ],
      ]),
    );
    const parsed = captured.flatMap((doc) => doc.requirements.map((requirement) => ({ doc: doc.doc, ...requirement })));
    // Deliberately shuffled: reverse of the doc order.
    const written = sortRegistry({ requirements: parsed.map(toEntry).reverse() }, captured);
    assert.deepEqual(
      written.requirements.map((entry) => entry.hash),
      parsed.map((entry) => entry.hash),
      "registry reads in the same order as the docs",
    );
  });

  it("places an entry whose hash the docs no longer contain after the parsed ones", () => {
    const root = path.resolve("/__pasika_write_fixture__/docs");
    const captured = parseCapturedDocs(
      root,
      new Map([[path.join(root, "only-rule.md"), "# Only Rule\n\n- The one requirement MUST hold.\n"]]),
    );
    const parsed = captured.flatMap((doc) => doc.requirements.map((requirement) => ({ doc: doc.doc, ...requirement })));
    const stale: Requirement = {
      doc: "only-rule.md",
      text: "A removed requirement MUST be gone.",
      hash: "0000000000",
      note: "the bullet was deleted from the doc",
    };

    const written = sortRegistry({ requirements: [stale, ...parsed.map(toEntry)] }, captured);
    assert.deepEqual(
      written.requirements.map((entry) => entry.hash),
      [...parsed.map((entry) => entry.hash), stale.hash],
      "the stale entry trails the parsed ones",
    );
  });
});
