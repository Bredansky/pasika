/**
 * Cross-file reuse of named constants with a shared architectural owner.
 *
 * Equal values alone are not evidence of shared meaning. Matching declaration
 * names and values within one owner, or a uniquely exported root constant,
 * establish a concrete candidate for reuse regardless of consumer file type.
 */
import fs from "node:fs";
import path from "node:path";
import type { Rule } from "eslint";
import ts from "typescript";
import type { ProjectIndex } from "../project/index";

const DOC = "See docs/next-codebase-guide/rules/constants-rule.md";
const OWNER_FOLDERS = new Set(["features", "config", "compositions"]);

interface Constant {
  file: string;
  owner: string;
  name: string;
  value: string | number;
  line: number;
  column: number;
  canonical: boolean;
  rootCanonical: boolean;
}

interface Finding {
  line: number;
  column: number;
  message: string;
}

const cached = new WeakMap<ProjectIndex, Map<string, Finding[]>>();

function literal(node: ts.Expression | undefined): string | number | undefined {
  if (!node) return undefined;
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) {
    return literal(node.expression);
  }
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text.replaceAll("_", ""));
  if (
    ts.isPrefixUnaryExpression(node) &&
    node.operator === ts.SyntaxKind.MinusToken &&
    ts.isNumericLiteral(node.operand)
  ) {
    return -Number(node.operand.text.replaceAll("_", ""));
  }
  return undefined;
}

function ownerOf(relative: string[]): string {
  const [layer, owner] = relative;
  if (layer && owner && OWNER_FOLDERS.has(layer)) return `${layer}/${owner}`;
  // Root utility and shared modules have their own bounded owner. Unrelated
  // feature/configuration owners are never merged by literal equality.
  return relative.slice(0, -1).join("/");
}

/** Next.js image routes expose their own statically declared MIME metadata. */
function isNextImageContentTypeExport(segments: string[], name: string, exported: boolean): boolean {
  const file = segments.at(-1);
  return (
    exported &&
    name === "contentType" &&
    segments[0] === "app" &&
    typeof file === "string" &&
    /^(?:icon|apple-icon|opengraph-image|twitter-image)\.(?:js|jsx|ts|tsx)$/u.test(file)
  );
}

function constantsIn(file: string, root: string): Constant[] {
  const relative = path.relative(root, file);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) return [];
  const segments = relative.split(path.sep);
  const owner = ownerOf(segments);
  const inConstants = segments.includes("constants");
  const source = ts.createSourceFile(
    file,
    fs.readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") || file.endsWith(".jsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const results: Constant[] = [];
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    // eslint-disable-next-line no-bitwise -- TypeScript declaration flags are a bitmask.
    if ((statement.declarationList.flags & ts.NodeFlags.Const) === 0) continue;
    const exported = statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) ?? false;
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name)) continue;
      const value = literal(declaration.initializer);
      if (value === undefined) continue;
      if (isNextImageContentTypeExport(segments, declaration.name.text, exported)) continue;
      const position = source.getLineAndCharacterOfPosition(declaration.getStart(source));
      results.push({
        file,
        owner,
        name: declaration.name.text,
        value,
        line: position.line + 1,
        column: position.character,
        canonical: inConstants && exported,
        rootCanonical: segments[0] === "constants" && exported,
      });
    }
  }
  return results;
}

function report(findings: Map<string, Finding[]>, item: Constant, message: string): void {
  const entries = findings.get(item.file) ?? [];
  entries.push({ line: item.line, column: item.column, message: `${message} ${DOC}` });
  findings.set(item.file, entries);
}

function build(root: string, project: ProjectIndex): Map<string, Finding[]> {
  const definitions = new Map<string, Constant[]>();
  for (const file of project.modules.keys()) {
    for (const item of constantsIn(file, root)) {
      const key = JSON.stringify([item.name, item.value]);
      const group = definitions.get(key) ?? [];
      group.push(item);
      definitions.set(key, group);
    }
  }

  const findings = new Map<string, Finding[]>();
  for (const group of definitions.values()) {
    if (new Set(group.map((item) => item.file)).size < 2) continue;
    const global = group.filter((item) => item.rootCanonical);
    if (global.length === 1) {
      const canonical = global[0];
      if (!canonical) continue;
      const location = path.relative(root, canonical.file).replaceAll(path.sep, "/");
      for (const item of group) {
        if (item === canonical) continue;
        report(findings, item, `Reuse ${item.name} from src/${location} instead of redefining it.`);
      }
      continue;
    }

    const owners = new Map<string, Constant[]>();
    for (const item of group) {
      const peers = owners.get(item.owner) ?? [];
      peers.push(item);
      owners.set(item.owner, peers);
    }
    for (const peers of owners.values()) {
      if (new Set(peers.map((item) => item.file)).size < 2) continue;
      const definitionsInOwner = peers.filter((item) => item.canonical);
      const canonical = definitionsInOwner.length === 1 ? definitionsInOwner[0] : undefined;
      const location = canonical ? path.relative(root, canonical.file).replaceAll(path.sep, "/") : "";
      for (const item of peers) {
        if (item === canonical) continue;
        const message = canonical
          ? `Reuse ${item.name} from src/${location} instead of redefining it.`
          : `The constant ${item.name} has the same value in ${String(
              new Set(peers.map((peer) => peer.file)).size,
            )} files under ${item.owner}. Extract one shared definition at their consumers' CCF and import it.`;
        report(findings, item, message);
      }
    }
  }
  return findings;
}

/** Report independently declared constants with matching identity and ownership. */
export function reportSharedConstantReuse(context: Rule.RuleContext, root: string, project: ProjectIndex): void {
  let index = cached.get(project);
  if (!index) {
    index = build(root, project);
    cached.set(project, index);
  }
  for (const finding of index.get(path.resolve(context.filename)) ?? []) {
    context.report({ loc: { line: finding.line, column: finding.column }, message: finding.message });
  }
}
