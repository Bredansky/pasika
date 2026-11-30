/**
 * Cross-file fixture reuse with explicit semantic identity.
 *
 * The same fixture name and literal value within a feature is evidence of
 * one fixture; unrelated equal literals are not. Prefer an existing exported
 * constant, otherwise report sibling tests that independently define it.
 */
import fs from "node:fs";
import path from "node:path";
import type { Rule } from "eslint";
import ts from "typescript";
import type { ProjectIndex } from "../project/index";

const DOC = "See docs/next-codebase-guide/rules/constants-rule.md";
const fixtureName = /^fixture[A-Z]/u;
const testFileName = /\.(?:test|spec)\.[cm]?[jt]sx?$/u;

interface Fixture {
  file: string;
  folder: string;
  feature: string;
  name: string;
  value: string | number;
  line: number;
  column: number;
  canonical: boolean;
  test: boolean;
}

interface Finding {
  line: number;
  column: number;
  message: string;
}

const cached = new WeakMap<ProjectIndex, Map<string, Finding[]>>();

function literal(node: ts.Expression | undefined): string | number | undefined {
  if (!node) return undefined;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text.replaceAll("_", ""));
  return undefined;
}

function fixturesIn(file: string, root: string): Fixture[] {
  const relative = path.relative(root, file).split(path.sep);
  if (relative[0] !== "features" || !relative[1]) return [];
  const feature = relative.slice(0, 2).join("/");
  const isTest = testFileName.test(file);
  const isCanonical = relative.includes("constants") && !isTest;
  if (!isTest && !isCanonical) return [];

  const source = ts.createSourceFile(
    file,
    fs.readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const results: Fixture[] = [];
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    // eslint-disable-next-line no-bitwise -- TypeScript uses bitmask flags.
    if ((statement.declarationList.flags & ts.NodeFlags.Const) === 0) continue;
    const exported = statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) ?? false;
    if (isCanonical && !exported) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || !fixtureName.test(declaration.name.text)) continue;
      const value = literal(declaration.initializer);
      if (value === undefined) continue;
      const position = source.getLineAndCharacterOfPosition(declaration.getStart(source));
      results.push({
        file,
        folder: path.dirname(file),
        feature,
        name: declaration.name.text,
        value,
        line: position.line + 1,
        column: position.character,
        canonical: isCanonical,
        test: isTest,
      });
    }
  }
  return results;
}

function build(root: string, project: ProjectIndex): Map<string, Finding[]> {
  const groups = new Map<string, Fixture[]>();
  for (const file of project.modules.keys()) {
    for (const item of fixturesIn(file, root)) {
      const key = JSON.stringify([item.feature, item.name, item.value]);
      const group = groups.get(key) ?? [];
      group.push(item);
      groups.set(key, group);
    }
  }
  const findings = new Map<string, Finding[]>();
  for (const group of groups.values()) {
    const canonicals = group.filter((entry) => entry.canonical);
    const canonical = canonicals.length === 1 ? canonicals[0] : undefined;
    const tests = group.filter((entry) => entry.test);
    for (const site of tests) {
      const siblings = tests.filter((entry) => entry.folder === site.folder);
      if (!canonical && siblings.length < 2) continue;
      const location = canonical
        ? `Reuse ${site.name} from src/${path.relative(root, canonical.file).replaceAll(path.sep, "/")} instead of redefining it.`
        : `${site.name} is defined in ${String(siblings.length)} sibling test files with the same value. Extract one shared fixture at their consumers' CCF and import it.`;
      const entries = findings.get(site.file) ?? [];
      entries.push({ line: site.line, column: site.column, message: `${location} ${DOC}` });
      findings.set(site.file, entries);
    }
  }
  return findings;
}

/** Report repeated, identically named fixture definitions inside one feature. */
export function reportSharedTestFixtureReuse(context: Rule.RuleContext, root: string, project: ProjectIndex): void {
  let index = cached.get(project);
  if (!index) {
    index = build(root, project);
    cached.set(project, index);
  }
  for (const finding of index.get(path.resolve(context.filename)) ?? []) {
    context.report({
      loc: { line: finding.line, column: finding.column },
      message: finding.message,
    });
  }
}
