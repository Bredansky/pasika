/**
 * ESLint rule: pasika/schema-local-constants
 *
 * A private module-level constant used only by schemas in one file MUST stay in
 * that schema file instead of being exported from another module.
 *
 * @see docs/next-codebase-guide/rules/types-and-schemas-rule.md
 */
import path from "node:path";
import ts from "typescript";
import { describeConsumers, folderSegmentsOf, segmentsOf } from "../project/ccf";
import { symbolKey } from "../project/index";
import { projectRule, type ProjectRule } from "./project-rule";

const isTestFile = (file: string): boolean => /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(path.basename(file));

function bindingIdentifiers(name: ts.BindingName): ts.Identifier[] {
  if (ts.isIdentifier(name)) return [name];
  const identifiers: ts.Identifier[] = [];
  for (const element of name.elements) {
    if (ts.isOmittedExpression(element)) continue;
    identifiers.push(...bindingIdentifiers(element.name));
  }
  return identifiers;
}

/** Exported module-level `const` names, excluding enums and other exported values. */
function exportedConstNames(file: string, text: string): Set<string> {
  const sourceFile = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const localConsts = new Set<string>();
  for (const statement of sourceFile.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    if (!/^const\s/u.test(statement.declarationList.getText(sourceFile))) continue;
    for (const declaration of statement.declarationList.declarations) {
      for (const identifier of bindingIdentifiers(declaration.name)) localConsts.add(identifier.text);
    }
  }

  const exported = new Set<string>();
  for (const statement of sourceFile.statements) {
    if (ts.isVariableStatement(statement)) {
      const exportedDirect = (ts.getModifiers(statement) ?? []).some(
        (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
      );
      if (!exportedDirect) continue;
      for (const declaration of statement.declarationList.declarations) {
        for (const identifier of bindingIdentifiers(declaration.name)) {
          if (localConsts.has(identifier.text)) exported.add(identifier.text);
        }
      }
    } else if (
      ts.isExportDeclaration(statement) &&
      !statement.moduleSpecifier &&
      statement.exportClause &&
      ts.isNamedExports(statement.exportClause)
    ) {
      for (const element of statement.exportClause.elements) {
        const localName = (element.propertyName ?? element.name).text;
        if (localConsts.has(localName)) exported.add(element.name.text);
      }
    }
  }
  return exported;
}

export const schemaLocalConstants: ProjectRule = {
  meta: {
    schema: [],
    type: "problem",
    docs: {
      description: "Require constants used only by one schema file to stay in that schema file.",
    },
  },
  create(context, index) {
    if (!index) return {};
    const sourceRoot = index.sourceRoot;
    const file = path.resolve(context.filename);
    if (isTestFile(file)) return {};
    if (segmentsOf(file, sourceRoot).length === 0) return {};
    // A file already inside schemas/ is classified by its exported kinds.
    if (folderSegmentsOf(file, sourceRoot).includes("schemas")) return {};

    const module = index.modules.get(file);
    if (!module) return {};
    const constNames = exportedConstNames(file, context.sourceCode.text);
    const candidates = module.exports.filter((entry) => entry.kind === "constant" && constNames.has(entry.name));
    if (candidates.length === 0) return {};

    const findings: { line: number; message: string }[] = [];
    for (const entry of candidates) {
      if (module.localValueReferences.includes(entry.name)) continue;
      const consumers = [...(index.symbolConsumers.get(symbolKey(file, entry.name)) ?? [])];
      if (consumers.length !== 1) continue;
      const [consumer] = consumers;
      if (consumer === undefined || isTestFile(consumer)) continue;
      if (!folderSegmentsOf(consumer, sourceRoot).includes("schemas")) continue;
      findings.push({
        line: entry.line,
        message:
          `${entry.name} is used only by the schema file ${describeConsumers([consumer], sourceRoot)}; ` +
          "declare it privately in that file instead of exporting it from here. " +
          "See docs/next-codebase-guide/rules/types-and-schemas-rule.md",
      });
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

export const schemaLocalConstantsRule = projectRule(schemaLocalConstants);
