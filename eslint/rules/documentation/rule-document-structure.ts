/**
 * @fileoverview Enforce the complete Rule document structure in one pass:
 * title, overview, requirement bullets, then Incorrect/Correct example pairs.
 */
import type { MarkdownRuleDefinition } from "@eslint/markdown";
import type { Nodes, Root } from "mdast";
import { containsRfcKeyword, getFilename, getLine, getTextContent } from "./helpers";

function countSentences(text: string): number {
  return text.split(/[.!?](?:\s+|$)/u).filter((part) => part.trim() !== "").length;
}

function containsLink(node: Nodes): boolean {
  if (node.type === "link") return true;
  return "children" in node && node.children.some(containsLink);
}

export const ruleDocumentStructureRule: MarkdownRuleDefinition = {
  meta: {
    type: "problem",
    docs: {
      description: "Validate a Rule's title, single overview, uninterrupted requirements, and paired examples.",
      recommended: true,
    },
  },
  create(context) {
    return {
      root(node: Root) {
        if (!getFilename(context).endsWith("-rule.md")) return;

        const children = node.children;
        const title = children[0];
        if (title?.type !== "heading" || title.depth !== 1) {
          context.report({ node, message: "Rule must begin with a level-1 title" });
          return;
        }

        const overview = children[1];
        if (overview?.type !== "paragraph" || getTextContent(overview).trim() === "") {
          context.report({ node: title, message: "no overview follows the title" });
          return;
        }

        if (containsLink(overview)) {
          context.report({ node: overview, message: "overview links another document" });
          return;
        }

        const sentenceCount = countSentences(getTextContent(overview).trim());
        if (sentenceCount < 1 || sentenceCount > 2) {
          context.report({
            node: overview,
            message: `overview uses ${String(sentenceCount)} sentences, at most two are allowed`,
          });
          return;
        }

        const requirements = children[2];
        if (requirements?.type !== "list" || requirements.ordered) {
          const subsequentList = children.slice(3).some((child) => child.type === "list" && !child.ordered);
          context.report({
            node: requirements ?? title,
            message: subsequentList
              ? "Rule requirement bullets must follow the overview directly"
              : "rule document states no requirement",
          });
          return;
        }

        const hasRequirement = requirements.children.some((item) => containsRfcKeyword(getTextContent(item)) !== null);
        if (!hasRequirement) {
          context.report({ node: requirements, message: "rule document states no requirement" });
          return;
        }

        if (requirements.spread) {
          context.report({
            node: requirements,
            message: "Rule requirement bullets must form one uninterrupted list without blank lines",
          });
          return;
        }

        // Indented prose following a complete sentence parses as part of a
        // bullet, even when another requirement bullet follows it. Inspect
        // every item rather than only the last one.
        const lines = context.sourceCode.lines;
        for (const item of requirements.children) {
          const firstParagraph = item.children[0];
          if (firstParagraph?.type !== "paragraph") continue;
          const startLine = getLine(firstParagraph);
          const endLine = firstParagraph.position?.end.line ?? startLine;
          for (let line = startLine + 1; line <= endLine; line++) {
            const previous = lines[line - 2]?.trimEnd() ?? "";
            const continued = lines[line - 1] ?? "";
            if (/[.!?][`*_]*$/u.test(previous) && /^[ \t]{2,}\S/u.test(continued)) {
              context.report({
                node: firstParagraph,
                message: "Rule requirements must be followed directly by the first Incorrect/Correct example",
              });
              return;
            }
          }
        }

        const exampleHeadings = children.filter((child) => child.type === "heading" && child.depth === 2);
        const incorrect = exampleHeadings.filter((heading) => getTextContent(heading).trim().startsWith("Incorrect"));
        const correct = exampleHeadings.filter((heading) => getTextContent(heading).trim().startsWith("Correct"));

        if (incorrect.length === 0 || incorrect.length !== correct.length) {
          context.report({
            node,
            message: `${String(incorrect.length)} Incorrect and ${String(correct.length)} Correct examples`,
          });
          return;
        }

        const firstExample = children[3];
        if (firstExample?.type !== "heading" || firstExample.depth !== 2) {
          context.report({
            node: firstExample ?? requirements,
            message: "Rule requirements must be followed directly by the first Incorrect/Correct example",
          });
          return;
        }

        // Every heading after the requirement list belongs to an example pair.
        for (const child of children.slice(3)) {
          if (child.type !== "heading") continue;
          const name = getTextContent(child).trim();
          if (child.depth !== 2) {
            context.report({ node: child, message: `Rule examples cannot contain additional headings: ${name}` });
            return;
          }
          if (!/^(?:Incorrect|Correct)\b/u.test(name)) {
            context.report({
              node: child,
              message: `Rule level-2 heading must be an Incorrect/Correct example: ${name}`,
            });
            return;
          }
        }

        const misplaced = exampleHeadings.find(
          (heading, index) =>
            !getTextContent(heading)
              .trim()
              .startsWith(index % 2 === 0 ? "Incorrect" : "Correct"),
        );
        if (misplaced) {
          context.report({
            node,
            message: `Rule examples must alternate Incorrect then Correct; found "${getTextContent(misplaced).trim()}" at line ${String(getLine(misplaced))}.`,
          });
          return;
        }

        // After an example's final Why paragraph, only a new example may follow.
        let afterWhy = false;
        for (const child of children.slice(3)) {
          if (child.type === "heading") {
            afterWhy = false;
          } else if (afterWhy) {
            context.report({ node: child, message: "A Why explanation must be the final block of its example" });
            return;
          } else if (child.type === "paragraph" && getTextContent(child).trim().startsWith("Why:")) {
            afterWhy = true;
          }
        }
      },
    };
  },
};
