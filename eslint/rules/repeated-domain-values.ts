/** Report only literals whose shared domain has been established by the type checker. */
import path from "node:path";
import type { Rule } from "eslint";
import { getConstantDomains } from "../project/constant-domains";
import { typedParserServices } from "./contract-ownership";

export function reportRepeatedDomainValues(context: Rule.RuleContext, root: string, kind: "number" | "string"): void {
  const services = typedParserServices(context.sourceCode.parserServices);
  if (!services) return;
  const file = path.resolve(context.filename);
  const groups = getConstantDomains(services.program, root).repeatedValues.get(file) ?? [];
  for (const group of groups) {
    if (typeof group[0]?.value !== kind) continue;
    const canonicals = group.filter((entry) => entry.canonical);
    if (canonicals.length > 1) continue;
    const canonical = canonicals[0];
    const count = new Set(group.map((entry) => entry.file)).size;
    for (const entry of group) {
      if (entry.file !== file || entry === canonical) continue;
      const message = canonical?.name
        ? `Reuse ${canonical.name} from src/${path.relative(root, canonical.file).replaceAll(path.sep, "/")} instead of ${entry.name ? "redefining" : "raw"} ${JSON.stringify(entry.value)}.`
        : `The value ${JSON.stringify(entry.value)} repeats in the same proven semantic domain. ${count === 1 ? "Declare one file-local const and reuse it." : "Extract one shared const at the consumers' CCF and import it."}`;
      context.report({
        loc: { line: entry.line, column: entry.column },
        message: `${message} See docs/next-codebase-guide/rules/constants-rule.md`,
      });
    }
  }
}
