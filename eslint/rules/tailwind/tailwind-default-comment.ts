/**
 * ESLint rule: pasika/tailwind-default-comment
 *
 * After --*: initial, re-declared Tailwind default tokens are intentional.
 * Mark exact default values with a trailing comment to distinguish them
 * from design overrides. Defaults come from the consumer's Tailwind package.
 */
import type { CSSRuleDefinition } from "@eslint/css";
import { generate } from "@eslint/css-tree";
import type { StyleSheetPlain } from "@eslint/css-tree";
import { atrulesNamed, blockChildren } from "./helpers";
import { loadTailwindDefaults, matchesTailwindDefault } from "./tailwind-defaults";

const COMMENT = /;\s*\/\*\s*Tailwind default\s*\*\/\s*$/u;

export function createTailwindDefaultCommentRule(
  defaultsFor: (file: string) => ReadonlyMap<string, string>,
): CSSRuleDefinition {
  return {
    meta: {
      schema: [],
      type: "problem",
      docs: {
        description:
          "Require an inline Tailwind default comment on re-declared theme tokens matching installed Tailwind defaults.",
      },
    },
    create(context) {
      const defaults = defaultsFor(context.filename);
      const lines = context.sourceCode.text.split(/\r?\n/u);
      return {
        "StyleSheet:exit"(sheet: StyleSheetPlain) {
          for (const theme of atrulesNamed(sheet, "theme")) {
            for (const child of blockChildren(theme)) {
              if (child.type !== "Declaration" || !child.loc) continue;
              if (!matchesTailwindDefault(defaults, child.property, generate(child.value))) continue;
              const line = lines[child.loc.end.line - 1] ?? "";
              if (COMMENT.test(line)) continue;
              context.report({
                node: child,
                message: `Tailwind default token ${child.property} MUST end with /* Tailwind default */ on the declaration line.`,
              });
            }
          }
        },
      };
    },
  };
}

export const tailwindDefaultCommentRule = createTailwindDefaultCommentRule(loadTailwindDefaults);
