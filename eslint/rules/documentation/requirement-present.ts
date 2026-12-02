/**
 * @fileoverview Policies must state at least one requirement.
 * Rule requirements are owned by rule-document-structure.
 */
import type { MarkdownRuleDefinition } from "@eslint/markdown";
import type { Nodes, Root } from "mdast";
import { containsRfcKeyword, getFilename, getTextContent } from "./helpers";

/** Check whether a subtree contains a bullet with RFC vocabulary. */
function hasRequirement(node: Nodes): boolean {
  if (node.type === "listItem") {
    if (containsRfcKeyword(getTextContent(node))) return true;
  }
  if ("children" in node) {
    for (const child of node.children) {
      if (hasRequirement(child)) return true;
    }
  }
  return false;
}

export const requirementPresentRule: MarkdownRuleDefinition = {
  meta: {
    type: "problem",
    docs: {
      description: "Policies must state at least one requirement; Rule requirements have one structural owner.",
      recommended: true,
    },
  },
  create(context) {
    return {
      root(node: Root) {
        const filename = getFilename(context);
        if (!filename.endsWith("-policy.md")) {
          return;
        }

        if (!hasRequirement(node)) {
          context.report({
            node,
            message: "policy document states no requirement",
          });
        }
      },
    };
  },
};
