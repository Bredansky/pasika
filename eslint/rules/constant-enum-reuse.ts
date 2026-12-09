/**
 * ESLint rule: pasika/constant-enum-reuse
 *
 * String constants reuse canonical declarations across project-owned files
 * and scopes, with a conservative exception for single-character punctuation
 * across files where equal values alone cannot establish domain identity.
 * Enum member values supersede string const declarations regardless of names.
 *
 * @see docs/next-codebase-guide/rules/constants-rule.md
 */
import fs from "node:fs";
import path from "node:path";
import type { Rule } from "eslint";
import ts from "typescript";
import { sourceRootOf } from "./project-root";
import { reportRepeatedCssTransforms } from "./repeated-css-transforms";

const DOC = "See docs/next-codebase-guide/rules/constants-rule.md";

interface Definition {
  file: string;
  line: number;
  column: number;
  name: string;
  value: string;
  kind: "const" | "member";
  enumName?: string;
  frameworkOwned: boolean;
}

interface EnumDefinition {
  file: string;
  line: number;
  column: number;
  name: string;
  members: readonly { name: string; value: string }[];
}

interface Finding {
  line: number;
  column: number;
  message: string;
}

const SOURCE_EXTENSIONS = /\.[cm]?[jt]sx?$/u;
const IGNORED_DIRECTORIES = new Set([
  ".git",
  ".next",
  ".turbo",
  ".cache",
  ".tmp",
  ".vercel",
  ".vulyk",
  "node_modules",
  "coverage",
  "dist",
  "build",
  "out",
]);
const REVALIDATE_AFTER_MS = 2_000;

interface CachedFindings {
  checkedAt: number;
  fingerprint: string;
  findings: Map<string, Finding[]>;
}

const cache = new Map<string, CachedFindings>();

/** Runtime source files throughout this repository, excluding generated/dependency trees. */
function projectSources(root: string): { files: string[]; fingerprint: string } {
  const files: string[] = [];
  function visit(directory: string): void {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(directory, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!IGNORED_DIRECTORIES.has(entry.name)) visit(path.join(directory, entry.name));
      } else if (entry.isFile() && SOURCE_EXTENSIONS.test(entry.name) && !/\.d\.[cm]?ts$/u.test(entry.name)) {
        files.push(path.join(directory, entry.name));
      }
    }
  }
  visit(root);
  files.sort((a, b) => a.localeCompare(b));
  const fingerprint = files
    .map((file) => {
      try {
        const stat = fs.statSync(file);
        return `${path.relative(root, file)}:${String(stat.mtimeMs)}:${String(stat.size)}`;
      } catch {
        return `${path.relative(root, file)}:missing`;
      }
    })
    .join("|");
  return { files, fingerprint };
}

function findingsFor(root: string): Map<string, Finding[]> {
  const now = Date.now();
  const cached = cache.get(root);
  if (cached && now - cached.checkedAt < REVALIDATE_AFTER_MS) return cached.findings;
  const { files, fingerprint } = projectSources(root);
  if (cached?.fingerprint === fingerprint) {
    cached.checkedAt = now;
    return cached.findings;
  }
  const findings = build(files, root);
  cache.set(root, { checkedAt: Date.now(), fingerprint, findings });
  return findings;
}

function rgb(r: number, g: number, b: number): string {
  return `color:${[r, g, b].map((part) => Math.round(part).toString(16).padStart(2, "0")).join("")}`;
}

/** Normalize equivalent opaque CSS colors; leave all other strings exact. */
function normalizedString(value: string): string {
  const hex = /^#(?<digits>[\da-f]{3}|[\da-f]{6})$/iu.exec(value);
  const body = hex?.groups?.digits?.toLowerCase();
  if (body !== undefined) {
    const expanded =
      body.length === 3 ? body.charAt(0).repeat(2) + body.charAt(1).repeat(2) + body.charAt(2).repeat(2) : body;
    return `color:${expanded}`;
  }
  const rgbMatch = /^rgb\(\s*(?<red>\d{1,3})\s*[, ]\s*(?<green>\d{1,3})\s*[, ]\s*(?<blue>\d{1,3})\s*\)$/iu.exec(value);
  if (rgbMatch?.groups) {
    const { red, green, blue } = rgbMatch.groups;
    const channels = [Number(red), Number(green), Number(blue)];
    if (channels.every((part) => part >= 0 && part <= 255)) {
      return rgb(channels[0] ?? 0, channels[1] ?? 0, channels[2] ?? 0);
    }
  }
  const hsl =
    /^hsl\(\s*(?<hue>\d+(?:\.\d+)?)(?:deg)?\s*[, ]\s*(?<saturation>\d+(?:\.\d+)?)%\s*[, ]\s*(?<lightness>\d+(?:\.\d+)?)%\s*\)$/iu.exec(
      value,
    );
  if (hsl?.groups) {
    const hue = Number(hsl.groups.hue);
    const saturation = Number(hsl.groups.saturation) / 100;
    const lightness = Number(hsl.groups.lightness) / 100;
    if (hue <= 360 && saturation <= 1 && lightness <= 1) {
      const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
      const second = chroma * (1 - Math.abs(((hue / 60) % 2) - 1));
      const match = lightness - chroma / 2;
      const segments: [number, number, number][] = [
        [chroma, second, 0],
        [second, chroma, 0],
        [0, chroma, second],
        [0, second, chroma],
        [second, 0, chroma],
        [chroma, 0, second],
      ];
      const [r, g, b] = segments[Math.min(5, Math.floor(hue / 60))] ?? [0, 0, 0];
      return rgb((r + match) * 255, (g + match) * 255, (b + match) * 255);
    }
  }
  return `string:${value}`;
}

function stringInitializer(node: ts.Expression | undefined): string | undefined {
  if (!node) return undefined;
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) {
    return stringInitializer(node.expression);
  }
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  return undefined;
}

function enumInitializer(node: ts.Expression | undefined): string | undefined {
  const literal = stringInitializer(node);
  if (literal !== undefined) return normalizedString(literal);
  if (!node) return undefined;
  if (ts.isNumericLiteral(node)) return `number:${String(Number(node.text.replaceAll("_", "")))}`;
  if (ts.isPrefixUnaryExpression(node) && ts.isNumericLiteral(node.operand)) {
    if (node.operator === ts.SyntaxKind.MinusToken) return `number:${String(-Number(node.operand.text))}`;
    if (node.operator === ts.SyntaxKind.PlusToken) return `number:${String(Number(node.operand.text))}`;
  }
  return undefined;
}

function sourceLocation(source: ts.SourceFile, node: ts.Node): Pick<Definition, "line" | "column"> {
  const loc = source.getLineAndCharacterOfPosition(node.getStart(source));
  return { line: loc.line + 1, column: loc.character };
}

/** Compiler-owned metadata exports must be redeclared by Next.js in each route. */
function isFrameworkOwnedMetadata(file: string, name: string): boolean {
  return (
    name === "contentType" &&
    /[\\/]app[\\/](?:.*[\\/])?(?:icon|apple-icon|opengraph-image|twitter-image)\.[jt]sx?$/u.test(file)
  );
}

function scan(file: string): { definitions: Definition[]; enums: EnumDefinition[] } {
  const source = ts.createSourceFile(
    file,
    fs.readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    /\.[jt]sx$/iu.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const definitions: Definition[] = [];
  const enums: EnumDefinition[] = [];
  function visit(node: ts.Node): void {
    if (ts.isEnumDeclaration(node)) {
      const members: { name: string; value: string }[] = [];
      let complete = node.members.length >= 1;
      let nextNumericValue: number | undefined = 0;
      for (const member of node.members) {
        const name = member.name.getText(source);
        let value: string | undefined;
        if (member.initializer) {
          value = enumInitializer(member.initializer);
        } else if (nextNumericValue !== undefined) {
          value = `number:${String(nextNumericValue)}`;
        }
        nextNumericValue = value?.startsWith("number:") ? Number(value.slice(7)) + 1 : undefined;
        if (value === undefined) {
          complete = false;
          continue;
        }
        const { line, column } = sourceLocation(source, member.name);
        definitions.push({
          file,
          line,
          column,
          name,
          value,
          kind: "member",
          enumName: node.name.text,
          frameworkOwned: false,
        });
        members.push({ name, value });
      }
      if (complete) {
        const { line, column } = sourceLocation(source, node.name);
        enums.push({ file, line, column, name: node.name.text, members });
      }
      // Never traverse enum initializers as constant definitions.
      return;
    }
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      ts.isVariableDeclarationList(node.parent) &&
      node.parent.flags === ts.NodeFlags.Const
    ) {
      const raw = stringInitializer(node.initializer);
      if (raw !== undefined) {
        const { line, column } = sourceLocation(source, node.name);
        definitions.push({
          file,
          line,
          column,
          name: node.name.text,
          value: normalizedString(raw),
          kind: "const",
          frameworkOwned: isFrameworkOwnedMetadata(file, node.name.text),
        });
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return { definitions, enums };
}

/** Single-character punctuation is often shared by unrelated protocols and UI domains. */
function isAmbiguousSymbol(value: string): boolean {
  return /^string:[^\p{L}\p{N}\s]$/u.test(value);
}

function add(findings: Map<string, Finding[]>, item: Finding & { file: string }): void {
  const entries = findings.get(item.file) ?? [];
  entries.push({ line: item.line, column: item.column, message: item.message });
  findings.set(item.file, entries);
}

/** Value-only matches require a distinctive multi-member string domain, not generic status/boolean values. */
function descriptiveValueShape(item: EnumDefinition): string | undefined {
  const values = item.members.map((member) => member.value);
  if (values.length < 3 || new Set(values).size !== values.length) return undefined;
  if (values.some((value) => !value.startsWith("string:"))) return undefined;
  const descriptiveCount = values.filter((value) => /[\s/_-]/u.test(value.slice("string:".length))).length;
  if (descriptiveCount < 2) return undefined;
  return JSON.stringify([...values].sort());
}

function build(files: readonly string[], root: string): Map<string, Finding[]> {
  const findings = new Map<string, Finding[]>();
  const definitions: Definition[] = [];
  const enums: EnumDefinition[] = [];
  for (const file of files) {
    try {
      const result = scan(file);
      definitions.push(...result.definitions);
      enums.push(...result.enums);
    } catch {
      // Broken or removed source files are handled by ESLint/parser itself.
    }
  }

  // Identical complete member-name/value sets constitute duplicate enums,
  // even when the declarations have different names or consumers.
  const byShape = new Map<string, EnumDefinition[]>();
  const reportedEnums = new Set<EnumDefinition>();
  for (const item of enums) {
    const shape = JSON.stringify([...item.members].sort((a, b) => a.name.localeCompare(b.name)));
    const peers = byShape.get(shape) ?? [];
    peers.push(item);
    byShape.set(shape, peers);
  }
  for (const peers of byShape.values()) {
    if (peers.length < 2) continue;
    peers.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
    const canonical = peers[0];
    if (!canonical) continue;
    for (const duplicate of peers.slice(1)) {
      const relative = path.relative(root, canonical.file).replaceAll(path.sep, "/");
      add(findings, {
        ...duplicate,
        message: `Enum ${duplicate.name} is identical to ${canonical.name} in ${relative}. Reuse the existing enum. ${DOC}`,
      });
      reportedEnums.add(duplicate);
    }
  }

  // Renamed members can conceal the same closed domain. Require three unique
  // literal strings and at least two descriptive values to avoid treating
  // generic statuses, booleans, and enum aliases as proof of shared identity.
  const byValues = new Map<string, EnumDefinition[]>();
  for (const item of enums) {
    const shape = descriptiveValueShape(item);
    if (shape === undefined) continue;
    const peers = byValues.get(shape) ?? [];
    peers.push(item);
    byValues.set(shape, peers);
  }
  for (const peers of byValues.values()) {
    if (peers.length < 2) continue;
    peers.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
    const canonical = peers[0];
    if (!canonical) continue;
    for (const duplicate of peers.slice(1)) {
      if (reportedEnums.has(duplicate)) continue;
      const relative = path.relative(root, canonical.file).replaceAll(path.sep, "/");
      add(findings, {
        ...duplicate,
        message: `Enum ${duplicate.name} has the same complete value set as ${canonical.name} in ${relative}. Reuse the existing enum. ${DOC}`,
      });
    }
  }

  // Compare identical string values project-wide, including test fixtures.
  const stringConstants = new Map<string, Definition[]>();
  for (const item of definitions) {
    if (item.kind !== "const") continue;
    const key = item.value;
    const peers = stringConstants.get(key) ?? [];
    peers.push(item);
    stringConstants.set(key, peers);
  }
  const enumMembers = definitions.filter((item) => item.kind === "member");
  for (const raw of stringConstants.values()) {
    const peers = raw.filter((item) => !item.frameworkOwned);
    if (peers.length === 0) continue;
    const unanchored: Definition[] = [];
    for (const item of peers) {
      const members = enumMembers.filter(
        (member) => member.value === item.value && (!isAmbiguousSymbol(item.value) || item.file === member.file),
      );
      if (members.length === 0) {
        unanchored.push(item);
        continue;
      }
      // A single string value can belong to multiple enums. Prefer a local
      // example for the diagnostic, without treating any enum as authoritative.
      const choices = members.filter((member) => member.file === item.file);
      const candidates = choices.length > 0 ? choices : members;
      candidates.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column);
      const member = candidates[0];
      if (!member) continue;
      const reference = `${String(member.enumName)}.${member.name}`;
      const relative = path.relative(root, member.file).replaceAll(path.sep, "/");
      add(findings, {
        ...item,
        message: `Constant ${item.name} duplicates enum member value (e.g. ${reference} in ${relative}). Reuse an enum member instead. ${DOC}`,
      });
    }
    if (unanchored.length < 2) continue;
    unanchored.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column);
    for (const duplicate of unanchored.slice(1)) {
      const reuse = unanchored[0];
      if (!reuse) continue;
      const relative = path.relative(root, reuse.file).replaceAll(path.sep, "/");
      add(findings, {
        ...duplicate,
        message: `Constant ${duplicate.name} duplicates ${reuse.name} in ${relative} (same string value across project-owned sources). Reuse ${reuse.name}. ${DOC}`,
      });
    }
  }
  return findings;
}

export const constantEnumReuseRule: Rule.RuleModule = {
  meta: {
    schema: [],
    type: "problem",
    docs: {
      description: "Reuse identical string constants and reject any string const that duplicates an enum member value.",
    },
  },
  create(context) {
    const sourceRoot = sourceRootOf(context);
    const root = path.dirname(sourceRoot);
    const file = path.resolve(context.filename);
    if (!file.startsWith(root + path.sep)) return {};
    const current = findingsFor(root).get(file) ?? [];
    return {
      Program(node) {
        if (file.startsWith(sourceRoot + path.sep)) reportRepeatedCssTransforms(context, sourceRoot);
        for (const finding of current) {
          context.report({
            node,
            loc: { line: finding.line, column: finding.column },
            message: finding.message,
          });
        }
      },
    };
  },
};
