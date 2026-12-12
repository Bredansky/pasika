import path from "node:path";
import type { Rule } from "eslint";
import { resolveFileSpecifier as resolveSpecifier } from "../project/load-project";

export const noUtilBarrelRule: Rule.RuleModule = {
  meta: {
    schema: [],
    type: "problem",
    docs: {
      description: "Require utilities to be imported directly without a barrel.",
    },
  },
  create(context) {
    const filename = path.resolve(context.filename);
    const sourceRoot = sourceRootOf(context, filename);

    return {
      Program(node) {
        for (const specifier of importSpecifiers(context.sourceCode.text)) {
          const target = resolveSpecifier(filename, specifier, sourceRoot);
          if (!target) continue;
          const segments = target.replace(/\\/g, "/").split("/");
          const utilsIndex = segments.lastIndexOf("utils");
          if (utilsIndex < 0 || !path.basename(target).startsWith("index.")) continue;
          context.report({
            node,
            message:
              `Import utilities directly instead of through "${specifier}". ` +
              "See docs/next-codebase-guide/rules/utilities-rule.md",
          });
        }
      },
    };
  },
};

function importSpecifiers(source: string): string[] {
  const specifiers: string[] = [];
  const pattern = /\bimport\s+(?:(?:type\s+)?[\s\S]*?\sfrom\s+)?["'](?<specifier>[^"']+)["']/g;
  for (const match of source.matchAll(pattern)) {
    const specifier = match.groups?.specifier;
    if (specifier) specifiers.push(specifier);
  }
  return specifiers;
}

function sourceRootOf(context: { cwd?: string }, filename: string): string {
  const marker = `${path.sep}src${path.sep}`;
  const srcIndex = filename.lastIndexOf(marker);
  // Prefer the src root implied by the linted file's own path, which is immune
  // to cwd entirely; fall back to ESLint's cwd rather than the process cwd.
  if (srcIndex >= 0) return filename.slice(0, srcIndex + marker.length - 1);
  return path.resolve(context.cwd ?? process.cwd(), "src");
}
