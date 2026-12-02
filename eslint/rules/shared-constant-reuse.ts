/**
 * Cross-file reuse of named constants with a shared architectural owner.
 *
 * Equal values alone are not evidence of shared meaning. Matching declaration
 * names and values within one owner, a uniquely exported root constant, a shared
 * Next.js metadata field, or an unambiguous platform-origin / enum domain
 * establishes a concrete candidate for reuse.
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
  kind: "const" | "enum";
  metadataRole?: string;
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

/** Only framework-owned metadata slots establish cross-layout equivalence. */
function metadataRoles(source: ts.SourceFile): Map<string, string> {
  const roles = new Map<string, string>();
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    if (!statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || declaration.name.text !== "metadata") continue;
      const initializer = declaration.initializer;
      if (!initializer || !ts.isObjectLiteralExpression(initializer)) continue;
      for (const section of initializer.properties) {
        if (!ts.isPropertyAssignment(section) || !ts.isIdentifier(section.name)) continue;
        let fields: Set<string> | undefined;
        if (section.name.text === "openGraph") {
          fields = new Set(["locale", "type"]);
        } else if (section.name.text === "twitter") {
          fields = new Set(["card"]);
        }
        if (!fields || !ts.isObjectLiteralExpression(section.initializer)) continue;
        for (const property of section.initializer.properties) {
          if (
            ts.isPropertyAssignment(property) &&
            (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) &&
            fields.has(property.name.text) &&
            ts.isIdentifier(property.initializer)
          ) {
            roles.set(property.initializer.text, `${section.name.text}.${property.name.text}`);
          }
        }
      }
    }
  }
  return roles;
}

/** A bare HTTPS origin with a platform label is more specific than an arbitrary matching URL. */
function platformOfOrigin(value: string | number): string | undefined {
  if (typeof value !== "string") return undefined;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  if (
    url.protocol !== "https:" ||
    url.pathname !== "/" ||
    url.search !== "" ||
    url.hash !== "" ||
    url.username !== "" ||
    url.password !== ""
  ) {
    return undefined;
  }
  return url.hostname.split(".").find((label) => label.length >= 4 && label !== "www" && label !== "api");
}

function declaresPlatformOrigin(item: Constant, platform: string): boolean {
  if (item.kind === "enum") {
    const [domain, member] = item.name.split(".");
    return (
      typeof domain === "string" &&
      typeof member === "string" &&
      /(?:Origin|Origins|Url|Urls)$/u.test(domain) &&
      member.toLowerCase() === platform
    );
  }
  return item.name.toLowerCase().includes(platform) && /(?:Origin|(?:Base|Home|Channel)?Url)$/u.test(item.name);
}

function nameWords(name: string): string {
  return (name.match(/[A-Z]?[a-z]+|[A-Z]+(?![a-z])|[0-9]+/gu) ?? [])
    .map((word) => word.toLowerCase())
    .sort()
    .join(":");
}

/** An exact declaration-domain match is stronger evidence than identical enum values. */
function matchingEnum(item: Constant, canonicals: Constant[]): Constant | undefined {
  if (item.kind !== "const") return undefined;
  const tokens = nameWords(item.name);
  const matches = canonicals.filter(
    (candidate) =>
      candidate.kind === "enum" &&
      candidate.file !== item.file &&
      candidate.value === item.value &&
      nameWords(candidate.name) === tokens,
  );
  return matches.length === 1 ? matches[0] : undefined;
}

function reportOnce(findings: Map<string, Finding[]>, item: Constant, message: string): void {
  if ((findings.get(item.file) ?? []).some((entry) => entry.line === item.line && entry.column === item.column)) {
    return;
  }
  report(findings, item, message);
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
  const roles = metadataRoles(source);
  for (const statement of source.statements) {
    if (ts.isEnumDeclaration(statement)) {
      const exported = statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) ?? false;
      for (const member of statement.members) {
        if (!ts.isIdentifier(member.name) && !ts.isStringLiteral(member.name)) continue;
        const value = literal(member.initializer);
        if (value === undefined) continue;
        const position = source.getLineAndCharacterOfPosition(member.name.getStart(source));
        results.push({
          file,
          owner,
          name: `${statement.name.text}.${member.name.text}`,
          value,
          line: position.line + 1,
          column: position.character,
          canonical: inConstants && exported,
          rootCanonical: segments[0] === "constants" && exported,
          kind: "enum",
        });
      }
      continue;
    }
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
        kind: "const",
        metadataRole: roles.get(declaration.name.text),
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
  const all = [...definitions.values()].flat();
  const byMetadata = new Map<string, Constant[]>();
  const byOrigin = new Map<string, Constant[]>();
  const enumCanonicals = all.filter((item) => item.kind === "enum" && item.canonical);

  for (const item of all) {
    if (
      item.kind === "const" &&
      item.metadataRole &&
      path.relative(root, item.file).split(path.sep)[0] === "app" &&
      /^layout\.[jt]sx?$/u.test(path.basename(item.file))
    ) {
      const key = JSON.stringify([item.metadataRole, item.value]);
      const peers = byMetadata.get(key) ?? [];
      peers.push(item);
      byMetadata.set(key, peers);
    }
    const platform = platformOfOrigin(item.value);
    if (platform && declaresPlatformOrigin(item, platform)) {
      const key = JSON.stringify([platform, item.value]);
      const peers = byOrigin.get(key) ?? [];
      peers.push(item);
      byOrigin.set(key, peers);
    }
  }

  for (const peers of byMetadata.values()) {
    if (new Set(peers.map((peer) => peer.file)).size < 2) continue;
    const role = peers[0]?.metadataRole;
    if (!role) continue;
    for (const item of peers) {
      reportOnce(
        findings,
        item,
        `The ${role} metadata value is duplicated across Next.js layouts. Extract one shared definition at the consumers' CCF and import it.`,
      );
    }
  }

  for (const peers of byOrigin.values()) {
    if (new Set(peers.map((peer) => peer.file)).size < 2) continue;
    const canonicals = peers.filter((peer) => peer.canonical);
    const canonical = canonicals.length === 1 ? canonicals[0] : undefined;
    for (const item of peers) {
      if (item === canonical) continue;
      const message = canonical
        ? `Reuse ${canonical.name} from src/${path.relative(root, canonical.file).replaceAll(path.sep, "/")} instead of redefining this platform origin.`
        : `The platform origin ${JSON.stringify(item.value)} is repeated across modules. Extract one shared origin at the consumers' CCF and import it.`;
      reportOnce(findings, item, message);
    }
  }

  for (const item of all) {
    const canonical = matchingEnum(item, enumCanonicals);
    if (!canonical) continue;
    reportOnce(
      findings,
      item,
      `Reuse ${canonical.name} from src/${path.relative(root, canonical.file).replaceAll(path.sep, "/")} instead of redefining it.`,
    );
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
