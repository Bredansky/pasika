import { allPasikaRuleIds } from "../../eslint/index";
import type { Registry, Requirement } from "../types";
import { parseDocs, type ParsedDoc } from "./parse-docs";

export interface ClassifyInput {
  /** Hash of the requirement, as `coverage` prints it. */
  hash: string;
  /** Rule ids that govern it, comma-separated; absent when judgment applies it. */
  ref?: string;
  /** How the requirement is met; required on every entry. */
  note?: string;
}

export interface ClassifyResult {
  registry: Registry;
  requirement: Requirement;
}

/** A requirement several checks cover lists them comma-separated. */
function refParts(ref: string | undefined): string[] {
  return (ref ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Records how a requirement is checked.
 *
 * Validates that the requirement exists in the documentation as written, that a
 * ref names a check that exists, and that an explanation is always present.
 * Throws with a readable message otherwise, so the caller can print it and exit.
 */
export function classifyRequirement(options: {
  docsRoot: string;
  registry: Registry;
  input: ClassifyInput;
}): ClassifyResult {
  return classifyCapturedRequirement({
    docs: parseDocs(options.docsRoot),
    registry: options.registry,
    input: options.input,
  });
}

/** Pure classification against a captured docs snapshot. */
export function classifyCapturedRequirement(options: {
  docs: readonly ParsedDoc[];
  registry: Registry;
  input: ClassifyInput;
}): ClassifyResult {
  const { docs, registry, input } = options;

  const parsed = docs.flatMap((doc) => doc.requirements.map((requirement) => ({ doc: doc.doc, requirement })));
  const match = parsed.find((entry) => entry.requirement.hash === input.hash);
  if (!match) {
    throw new Error(`No requirement in the documentation has hash "${input.hash}". Run coverage to list them.`);
  }

  const refs = refParts(input.ref);
  const unknown = refs.filter((ref) => !allPasikaRuleIds.includes(ref));
  if (unknown.length > 0) {
    throw new Error(`--ref ${unknown.map((ref) => `"${ref}"`).join(", ")} is not a rule.`);
  }

  const trimmedNote = (input.note ?? "").trim();
  // Judgment requirements (no rule) must explain how a reviewer applies them;
  // a rule-governed requirement needs no note.
  if (refs.length === 0 && trimmedNote === "") {
    throw new Error("--note is required when no rule governs a judgment requirement.");
  }

  const requirement: Requirement = {
    doc: match.doc,
    text: match.requirement.raw,
    hash: match.requirement.hash,
    ...(refs.length > 0 ? { ref: refs.join(", ") } : {}),
    // Notes live only on judgment requirements: a rule-governed entry carries none.
    ...(refs.length === 0 && trimmedNote !== "" ? { note: trimmedNote } : {}),
  };

  const requirements = registry.requirements.filter((entry) => entry.hash !== input.hash);
  requirements.push(requirement);

  return { registry: { requirements }, requirement };
}
