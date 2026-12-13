/**
 * @fileoverview A How To section whose steps use terms that a glossary
 * Reference defines must link that Reference from the section's first step, and
 * every block of a shared glossary must be read by one of them, so a split
 * belongs to a workflow rather than to an author's taxonomy.
 */
import path from "node:path";
import type { MarkdownRuleDefinition } from "@eslint/markdown";
import type { Heading, Nodes, Root } from "mdast";
import type { DocsSnapshot } from "./docs-snapshot";
import { loadDocsSnapshot } from "./docs-snapshot-loader";
import { getFilename, getTextContent, headingAnchor, isDocLink, linkTarget } from "./helpers";

/** Whether a reference document is the guide's glossary, the only kind that defines terms. */
function isGlossary(filePath: string): boolean {
  return path.basename(filePath).includes("glossary");
}

interface GlossaryTerm {
  /** How the glossary's own cell spells the term, which is how a report names it. */
  term: string;
  /** Every spelling that counts as using the term, an abbreviation included. */
  names: string[];
}

/**
 * The names a term's cell accepts. A cell that spells a term with its
 * abbreviation — `Closest common folder (CCF)` — counts under both, so a step
 * that writes the abbreviation the glossary itself supplies uses the term too.
 */
function termNames(cell: string): string[] {
  const abbreviation = /\((?<abbreviation>[^()]+)\)/.exec(cell)?.groups?.abbreviation?.trim();
  return abbreviation ? [cell, abbreviation] : [cell];
}

/** The first cell of every table row that is not a header or separator. */
function extractTableTerms(content: string): GlossaryTerm[] {
  const terms: GlossaryTerm[] = [];
  const rowPattern = /^\|(?<cell>[^|]*)\|/gm;

  for (const match of content.matchAll(rowPattern)) {
    const cell = match.groups?.cell?.trim() ?? "";
    if (!cell || /^:?-+:?$/.test(cell) || cell.toLowerCase() === "term") continue;
    terms.push({ term: cell, names: termNames(cell) });
  }

  return terms;
}

/**
 * Extract the terms a glossary Reference defines, and nothing from a reference
 * that is not a glossary. A glossary that defines its terms in tables — grouped
 * under `## <Group> Terms` headings — contributes the term column of those
 * tables; one without tables falls back to its `## Term` headings.
 */
function extractGlossaryTerms(filePath: string, content: string): GlossaryTerm[] {
  if (!isGlossary(filePath)) return [];

  const tableTerms = extractTableTerms(content);
  if (tableTerms.length > 0) return tableTerms;

  const terms: GlossaryTerm[] = [];
  const headingPattern = /^## (?<term>.+)$/gm;

  for (const match of content.matchAll(headingPattern)) {
    const term = match.groups?.term?.trim();
    if (term) terms.push({ term, names: termNames(term) });
  }

  return terms;
}

/**
 * The block headings a glossary groups its tables under. A glossary that keeps
 * one table has none, which is what its single block requires.
 */
function extractBlockHeadings(content: string): string[] {
  const headings: string[] = [];
  let fenced = false;

  for (const line of content.split("\n")) {
    if (/^\s*(?:```|~~~)/.test(line)) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;

    const heading = /^##\s+(?<text>.+)$/.exec(line)?.groups?.text;
    if (heading) headings.push(heading.trim());
  }

  return headings;
}

/**
 * Term matching ignores code spans and case, so a step that names a term in
 * prose — "a tracked doc" for the `Tracked doc` entry — still counts.
 */
function normalize(text: string): string {
  return text.replaceAll("`", "").toLowerCase();
}

interface GuideSection {
  heading: Heading;
  title: string;
  /** Every step in the section, in order. */
  stepTexts: string[];
  /** The documents the section's first step links. */
  firstStepLinks: string[];
}

/** Collect every How To section with its steps, so each one is checked on its own. */
function collectSections(node: Root): GuideSection[] {
  const sections: GuideSection[] = [];
  const children = node.children;

  for (const [index, child] of children.entries()) {
    if (child.type !== "heading" || child.depth !== 2) continue;

    const title = getTextContent(child).trim();
    if (!/^How To \S/.test(title)) continue;

    // A level-two heading of any kind ends the section, so a section's content
    // is exactly what sits between its heading and the next one.
    const end = children.findIndex(
      (sibling, siblingIndex) => siblingIndex > index && sibling.type === "heading" && sibling.depth === 2,
    );
    const section: GuideSection = { heading: child, title, stepTexts: [], firstStepLinks: [] };
    collectSteps(children.slice(index + 1, end === -1 ? children.length : end), section);
    sections.push(section);
  }

  return sections;
}

/**
 * Add a section's steps, keeping the first one's document links. Steps are the
 * items of its lists however they are marked, so bulleted and numbered lists
 * read the same; a section that writes no list keeps them as prose, the
 * paragraph after its overview being the first.
 */
function collectSteps(content: Nodes[], section: GuideSection): void {
  const lists = content.filter((node) => node.type === "list");
  const paragraphs = content.filter((node) => node.type === "paragraph");
  const steps: Nodes[] =
    lists.length > 0
      ? lists.flatMap((list) => list.children)
      : paragraphs.slice(content[0]?.type === "paragraph" ? 1 : 0);

  for (const step of steps) {
    section.stepTexts.push(getTextContent(step));
    if (section.stepTexts.length === 1) collectDocLinks(step, section.firstStepLinks);
  }
}

function collectDocLinks(node: Nodes, out: string[]): void {
  if (node.type === "link" && isDocLink(node.url)) out.push(node.url);
  if ("children" in node) {
    for (const child of node.children) collectDocLinks(child, out);
  }
}

export function createGlossaryTermLinkingRule(
  snapshotFor: (file: string) => DocsSnapshot | undefined,
): MarkdownRuleDefinition {
  return {
    meta: {
      type: "problem",
      docs: {
        description:
          "A How To section whose steps use glossary terms must link that Reference from the first step, and every block of a shared glossary must be read by one of them.",
        recommended: true,
      },
    },
    create(context) {
      return {
        root(node: Root) {
          const filename = getFilename(context);
          if (!filename.endsWith("-guide.md")) return;

          const snapshot = snapshotFor(filename);
          if (!snapshot) return;

          const docs = snapshot.docs;
          const guideDir = path.dirname(filename);
          const referencesDir = path.join(guideDir, "references");

          // The reference documents owned by this guide, and the glossary among them.
          const guideReferences = docs.filter(
            (doc) => doc.kind === "reference" && path.dirname(doc.filePath) === referencesDir,
          );
          const glossaryReferences = guideReferences.filter((doc) => isGlossary(doc.filePath));

          if (glossaryReferences.length === 0) return;

          const glossaryTerms: GlossaryTerm[] = [];
          for (const ref of glossaryReferences) {
            glossaryTerms.push(...extractGlossaryTerms(ref.filePath, snapshot.sources.get(ref.filePath) ?? ""));
          }

          if (glossaryTerms.length === 0) return;

          const sections = collectSections(node);

          // Every block a glossary is split into has to be read by a section, so
          // a group with no owning workflow is reported where it is declared.
          for (const ref of glossaryReferences) {
            for (const heading of extractBlockHeadings(snapshot.sources.get(ref.filePath) ?? "")) {
              const anchor = headingAnchor(heading);
              const anchored = sections.some((section) =>
                section.firstStepLinks.some((link) => {
                  const fragment = link.split("#")[1] ?? "";
                  if (fragment.toLowerCase() !== anchor) return false;
                  return path.resolve(guideDir, linkTarget(link)) === path.resolve(ref.filePath);
                }),
              );

              if (!anchored) {
                context.report({
                  node,
                  message: `shared glossary block "${heading}" is not read by any How To section's first step`,
                });
              }
            }
          }

          for (const section of sections) {
            const normalizedStepTexts = section.stepTexts.map(normalize);
            const usedTerms = glossaryTerms
              .filter((entry) =>
                entry.names.some((name) => {
                  const needle = normalize(name);
                  return normalizedStepTexts.some((text) => text.includes(needle));
                }),
              )
              .map((entry) => entry.term);

            if (usedTerms.length === 0) continue;

            // The link has to be the glossary itself, in the section's own first step.
            const hasGlossaryLink = section.firstStepLinks.some((link) =>
              glossaryReferences.some((ref) => link.includes(ref.fileName)),
            );

            if (!hasGlossaryLink) {
              context.report({
                node: section.heading,
                message: `guide section "${section.title}" uses glossary terms (${usedTerms.join(", ")}) but its first step does not link the glossary reference`,
              });
            }
          }
        },
      };
    },
  };
}

export const glossaryTermLinkingRule = createGlossaryTermLinkingRule(loadDocsSnapshot);
