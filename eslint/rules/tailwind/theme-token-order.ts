/**
 * ESLint rule: pasika/theme-token-order
 *
 * Group CSS definitions by their single consumer or shared feature/layer scopes,
 * with alphabetical order for groups and definitions in each stylesheet.
 *
 * @see docs/next-tailwind-guide/rules/theme-and-utility-definition-rule.md
 */
import path from "node:path";
import type { CSSRuleDefinition } from "@eslint/css";
import type { StyleSheetPlain } from "@eslint/css-tree";
import { sourceRootOf } from "../project-root";
import { inferCssConsumerPaths } from "./css-consumers";
import { buildCssDependencyGraph, type CssSymbol } from "./css-dependency-graph";
import { symbolId } from "./css-ownership";
import { CSS_EXTENSIONS, MODULE_EXTENSIONS, cachedTextReader, findFiles } from "./source-files";

// Recognize legacy src/...tsx and extensionless group comments for diagnostics
// and fixes; single-component labels keep their file extension, relative to src/.
const GROUP_PATH = String.raw`(?:global|src/[\w./-]+\.(?:tsx?|jsx?)|(?:app|features|shared|compositions)(?:/[\w.\[\]()@-]+)*)`;
export const GROUP_RE = new RegExp(
  String.raw`^\s*/\*\s*(?:Group:\s*)?(?<paths>${GROUP_PATH}(?:\s*,\s*${GROUP_PATH})*)\s*\*/\s*$`,
  "u",
);
interface Group {
  label: string;
  line: number;
}
interface Item {
  symbol: CssSymbol;
  group?: Group;
  owner: string;
  section: string;
  scope: string;
}

function normalizeGroup(label: string): string {
  if (label === "global") return "global";
  return [...new Set(label.split(",").map((name) => name.trim()))].sort().join(", ");
}

function sectionOf(symbol: CssSymbol): string {
  if (symbol.kind === "theme-token") return "theme";
  if (symbol.kind === "utility") return "utility";
  if (symbol.kind === "keyframes") return "keyframes";
  return symbol.kind;
}

// Never compare or inherit group headers across different CSS blocks.
// In particular, @layer keyframes and top-level keyframes have separate
// cascade contexts, and each @theme or :root block stands on its own.
function scopeOf(symbol: CssSymbol, sheet: StyleSheetPlain): string {
  const enclosing = [...sheet.children].find(
    (node) => node.loc && node.loc.start.line <= symbol.line && node.loc.end.line >= symbol.line,
  );
  if (!enclosing?.loc) return "top-level";
  if (
    symbol.kind === "theme-token" ||
    symbol.kind === "root-variable" ||
    (enclosing.type === "Atrule" && enclosing.name === "layer")
  ) {
    return `block:${enclosing.loc.start.offset.toString()}`;
  }
  return "top-level";
}

function groupForConsumers(consumers: readonly string[]): string {
  const scopes = new Map<string, string[]>();
  for (const consumer of consumers) {
    const parts = consumer.split("/");
    const scope = parts[0] === "features" ? parts.slice(0, 2).join("/") : (parts[0] ?? "");
    const paths = scopes.get(scope) ?? [];
    paths.push(consumer);
    scopes.set(scope, paths);
  }
  return [...scopes]
    .map(([scope, paths]) => {
      // An implicit app-wide fallback is not an additional component consumer.
      const concretePaths = [...new Set(paths.filter((consumer) => consumer !== scope))];
      return concretePaths.length === 1 ? (concretePaths[0] ?? scope) : scope;
    })
    .sort()
    .join(", ");
}

export const themeTokenOrderRule: CSSRuleDefinition = {
  meta: {
    schema: [],
    type: "problem",
    fixable: "code",
    docs: {
      description: "Group CSS definitions by the narrowest consumer paths and alphabetical order.",
    },
  },
  create(context) {
    const root = sourceRootOf(context);
    const current = path.normalize(path.resolve(context.filename));
    const textOf = cachedTextReader();
    const cssFiles = new Set([...findFiles(root, CSS_EXTENSIONS).map((file) => path.normalize(file)), current]);
    const css = [...cssFiles].map((file) => ({
      path: file,
      content: path.normalize(file) === current ? context.sourceCode.text : textOf(file),
    }));
    const modules = findFiles(root, MODULE_EXTENSIONS).map((file) => ({ path: file, content: textOf(file) }));
    const graph = buildCssDependencyGraph({ sourceRoot: root, css, modules });
    const consumers = inferCssConsumerPaths({ graph, css, modules, sourceRoot: root });
    const lines = context.sourceCode.text.split(/\r?\n/u);
    const groups: Group[] = [];
    for (const [index, line] of lines.entries()) {
      const match = GROUP_RE.exec(line);
      if (match?.groups?.paths) groups.push({ label: normalizeGroup(match.groups.paths), line: index + 1 });
    }
    const items: Item[] = graph.definitions
      .filter((symbol) => symbol.file === current && symbol.name !== "--*")
      .filter((symbol) =>
        ["theme-token", "utility", "keyframes", "root-variable", "selector", "font-face"].includes(symbol.kind),
      )
      .map((symbol) => ({
        symbol,
        owner: groupForConsumers(consumers.get(symbolId(symbol)) ?? []),
        section: sectionOf(symbol),
        scope: scopeOf(symbol, context.sourceCode.ast),
      }))
      .sort((a, b) => a.symbol.line - b.symbol.line);

    // Group headings belong to the following run of one definition kind.
    // A new kind resets the heading; globally owned definitions need none.
    let activeGroup: Group | undefined;
    let previousItem: Item | undefined;
    for (const item of items) {
      const previousLine = previousItem?.symbol.line ?? 0;
      const intervening = groups.filter((group) => group.line > previousLine && group.line < item.symbol.line).at(-1);
      const previousScope = previousItem?.scope;
      if (item.section !== previousItem?.section || item.scope !== previousScope) activeGroup = intervening;
      else if (intervening) activeGroup = intervening;
      item.group = activeGroup;
      previousItem = item;
    }

    return {
      "StyleSheet:exit"(node: StyleSheetPlain) {
        const offsetAtLine = (line: number): number => context.sourceCode.getIndexFromLoc({ line, column: 1 });

        // A consumer group heading belongs directly to its first definition.
        // Only fix whitespace-only gaps; never remove intervening comments.
        for (const group of groups) {
          const first = items.find((item) => item.group === group);
          if (!first) continue;
          const gap = lines.slice(group.line, first.symbol.line - 1);
          if (gap.length === 0 || !gap.every((line) => line.trim().length === 0)) continue;
          context.report({
            node,
            loc: { start: { line: first.symbol.line, column: 1 }, end: { line: first.symbol.line, column: 2 } },
            message: "A CSS consumer group comment must immediately precede its first definition.",
            fix(fixer) {
              return fixer.removeRange([offsetAtLine(group.line + 1), offsetAtLine(first.symbol.line)]);
            },
          });
        }

        // Theme and :root declarations in one consumer group form a compact run.
        // Find the actual declaration terminator so multiline values are safe;
        // never remove whitespace around intervening comments or nested blocks.
        let preceding: Item | undefined;
        for (const item of items) {
          if (
            preceding?.group &&
            preceding.group === item.group &&
            preceding.section === item.section &&
            preceding.scope === item.scope &&
            (item.symbol.kind === "theme-token" || item.symbol.kind === "root-variable") &&
            preceding.symbol.kind === item.symbol.kind
          ) {
            const intermediate = lines.slice(preceding.symbol.line, item.symbol.line - 1);
            let lastNonempty = -1;
            for (let index = intermediate.length - 1; index >= 0; index -= 1) {
              if (intermediate[index]?.trim()) {
                lastNonempty = index;
                break;
              }
            }
            const lastLine = lastNonempty >= 0 ? intermediate[lastNonempty] : lines[preceding.symbol.line - 1];
            const blankCount = intermediate.length - lastNonempty - 1;
            if (blankCount > 0 && lastLine && /;\s*(?:\/\*[^\r\n]*\*\/\s*)?$/u.test(lastLine)) {
              const firstBlankLine = preceding.symbol.line + lastNonempty + 2;
              context.report({
                node,
                loc: { start: { line: item.symbol.line, column: 1 }, end: { line: item.symbol.line, column: 2 } },
                message: "CSS declarations in the same consumer group must not contain separating blank lines.",
                fix(fixer) {
                  return fixer.removeRange([offsetAtLine(firstBlankLine), offsetAtLine(item.symbol.line)]);
                },
              });
            }
          }
          preceding = item;
        }

        for (const group of groups) {
          const next = lines.slice(group.line).find((line) => line.trim().length > 0);
          if (next !== undefined && !next.trimStart().startsWith("}") && !GROUP_RE.test(next)) continue;
          context.report({
            node,
            loc: { start: { line: group.line, column: 1 }, end: { line: group.line, column: 2 } },
            message: "CSS consumer group comment has no associated definition; remove the orphaned comment.",
          });
        }

        let previous: Item | undefined;
        for (const item of items) {
          const currentGroup = item.group;
          const actual = currentGroup?.label;
          const reportedGroup = actual ?? "none";
          let message: string | undefined;
          if (!item.owner) {
            message = `CSS definition "${item.symbol.name}" has no traceable consumer; reference it or remove it.`;
          } else if (!currentGroup) {
            message = `CSS definition "${item.symbol.name}" requires group "${item.owner}" (no consumer-path group comment found).`;
          } else if (actual !== item.owner) {
            message = `CSS definition "${item.symbol.name}" belongs to group "${item.owner}", not "${reportedGroup}".`;
          } else if (previous?.section === item.section && previous.scope === item.scope) {
            if (previous.owner !== item.owner && previous.owner.localeCompare(item.owner) > 0) {
              message = `CSS consumer groups in ${item.section} must be ordered alphabetically by path.`;
            } else if (previous.owner === item.owner && previous.symbol.name.localeCompare(item.symbol.name) > 0) {
              message = `CSS definitions in group "${item.owner}" must be alphabetical: "${item.symbol.name}" comes before "${previous.symbol.name}".`;
            }
          }
          if (message) {
            const line = item.symbol.line;
            context.report({
              node,
              loc: { start: { line, column: 1 }, end: { line, column: 2 } },
              message,
              ...(item.owner &&
              currentGroup &&
              actual !== item.owner &&
              items.filter((candidate) => candidate.group === currentGroup).length === 1
                ? {
                    fix(fixer) {
                      const start = context.sourceCode.getIndexFromLoc({ line: currentGroup.line, column: 1 });
                      const end = start + (lines[currentGroup.line - 1] ?? "").length;
                      const indentation = /^\s*/u.exec(lines[currentGroup.line - 1] ?? "")?.[0] ?? "";
                      return fixer.replaceTextRange([start, end], `${indentation}/* Group: ${item.owner} */`);
                    },
                  }
                : {}),
            });
          }
          previous = item;
        }
      },
    };
  },
};
