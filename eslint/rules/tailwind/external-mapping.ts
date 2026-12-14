import { parse, walk } from "@eslint/css-tree";
import type { CssSource } from "./css-dependency-graph";

/** Index variables authored in captured project CSS, including the unsaved current buffer. */
export function authoredCssVariables(stylesheets: readonly CssSource[]): ReadonlySet<string> {
  const authored = new Set<string>();
  for (const stylesheet of stylesheets) {
    try {
      walk(parse(stylesheet.content, { parseAtrulePrelude: false }), {
        enter(node) {
          if (node.type === "Declaration" && node.property.startsWith("--")) authored.add(node.property);
        },
      });
    } catch {
      // Unparseable stylesheets cannot establish an authored variable.
    }
  }
  return authored;
}

/** External providers own referenced CSS variables, not other project tokens. */
export function externalMapping(value: string, token: string, authoredVariables: ReadonlySet<string>): boolean {
  const match = /^var\s*\(\s*(?<source>--[a-z][\w-]*)\s*(?:,\s*(?<fallback>[\s\S]*))?\)$/u.exec(value.trim());
  const source = match?.groups?.source;
  const fallback = match?.groups?.fallback?.trim();
  return Boolean(
    source &&
    source !== token &&
    !authoredVariables.has(source) &&
    (fallback === undefined ||
      (fallback.length > 0 && !/\b(?:var|env|attr|calc|min|max|clamp|color-mix|light-dark)\s*\(/iu.test(fallback))),
  );
}
