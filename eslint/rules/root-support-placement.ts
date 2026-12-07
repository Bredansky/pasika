/**
 * ESLint rule: pasika/root-support-placement
 *
 * Unconsumed support exports and unowned files are invalid in every support
 * folder, including those underneath features.
 *
 * @see docs/next-codebase-guide/rules/utilities-rule.md
 * @see docs/next-codebase-guide/rules/constants-rule.md
 * @see docs/next-codebase-guide/rules/types-and-schemas-rule.md
 * @see docs/next-codebase-guide/rules/hook-extraction-rule.md
 */

import path from "node:path";
import type { Rule } from "eslint";
import { folderSegmentsOf } from "../project/ccf";
import { getProjectIndex, symbolKey } from "../project/index";
import type { ExportKind } from "../project/parse-module";
import { sourceRootOf } from "./project-root";

type SupportFolder = "utils" | "types" | "schemas" | "constants" | "hooks";

function isSupportFolder(value: string | undefined): value is SupportFolder {
  return value === "utils" || value === "types" || value === "schemas" || value === "constants" || value === "hooks";
}

// Each support folder's exported kind, label, and ownership requirement.
const KIND_FOR_SUPPORT_FOLDER: Record<SupportFolder, ExportKind> = {
  utils: "function",
  types: "type",
  schemas: "schema",
  constants: "constant",
  hooks: "hook",
};

const LABEL_FOR_SUPPORT_FOLDER: Record<SupportFolder, string> = {
  utils: "Function",
  types: "Type",
  schemas: "Schema",
  constants: "Constant",
  hooks: "Hook",
};

const DOC_FOR_SUPPORT_FOLDER: Record<SupportFolder, string> = {
  utils: "docs/next-codebase-guide/rules/utilities-rule.md",
  types: "docs/next-codebase-guide/rules/types-and-schemas-rule.md",
  schemas: "docs/next-codebase-guide/rules/types-and-schemas-rule.md",
  constants: "docs/next-codebase-guide/rules/constants-rule.md",
  hooks: "docs/next-codebase-guide/rules/hook-extraction-rule.md",
};

export const rootSupportPlacementRule: Rule.RuleModule = {
  meta: {
    schema: [],
    type: "problem",
    docs: {
      description: "Reject unconsumed support exports and orphaned support modules in every application scope.",
    },
  },
  create(context) {
    const sourceRoot = sourceRootOf(context);
    const file = path.resolve(context.filename);
    const folderSegments = folderSegmentsOf(file, sourceRoot);

    // Only support files participate in the project-wide liveness check.
    const supportFolder = folderSegments[folderSegments.length - 1];
    if (!isSupportFolder(supportFolder)) return {};

    const expectedKind = KIND_FOR_SUPPORT_FOLDER[supportFolder];
    const doc = DOC_FOR_SUPPORT_FOLDER[supportFolder];
    const label = LABEL_FOR_SUPPORT_FOLDER[supportFolder];

    const index = getProjectIndex(sourceRoot);
    if (!index) return {};

    const module = index.modules.get(file);
    if (!module) return {};

    const findings: { line: number; message: string }[] = [];

    const importedByFile = (index.consumers.get(file)?.size ?? 0) > 0;
    const importedBySymbol = [...index.symbolConsumers].some(
      ([key, consumers]) => key.startsWith(symbolKey(file, "")) && consumers.size > 0,
    );
    if (module.exports.length === 0 && !importedByFile && !importedBySymbol) {
      findings.push({
        line: 1,
        message: `Support file has no consumers or exports; remove this orphaned module. See ${doc}`,
      });
    }

    for (const exp of module.exports) {
      if (exp.kind !== expectedKind) continue;

      const consumers = [...(index.symbolConsumers.get(symbolKey(file, exp.name)) ?? [])];
      if (consumers.length === 0) {
        findings.push({
          line: exp.line,
          message:
            `${label} "${exp.name}" has no consumers; remove the unused export or keep the declaration private if ` +
            `this module uses it. See ${doc}`,
        });
      }
    }

    if (findings.length === 0) return {};

    return {
      Program(node) {
        for (const finding of findings) {
          context.report({ node, loc: { line: finding.line, column: 0 }, message: finding.message });
        }
      },
    };
  },
};
