import path from "node:path";
import { resolveSpecifier } from "../project/index";
import { projectRule, type ProjectRule } from "./project-rule";

export const noUtilBarrel: ProjectRule = {
  meta: {
    schema: [],
    type: "problem",
    docs: {
      description: "Require utilities to be imported directly without a barrel.",
    },
  },
  create(context, index) {
    if (!index) return {};
    const filename = path.resolve(context.filename);

    return {
      Program(node) {
        for (const specifier of importSpecifiers(context.sourceCode.text)) {
          const target = resolveSpecifier(filename, specifier, index);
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

export const noUtilBarrelRule = projectRule(noUtilBarrel);
