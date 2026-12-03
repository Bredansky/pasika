/**
 * ESLint rule: pasika/constant-enum-reuse
 *
 * Equal values alone do not prove reusable identity across declarations.
 * String constants in the same const declaration list may share a value;
 * independent statements remain separate. Identical enum shapes are only
 * duplicates when declared in the same lexical scope.
 *
 * @see docs/next-codebase-guide/rules/constants-rule.md
 */
import fs from "node:fs";
import path from "node:path";
import type { Rule } from "eslint";
import ts from "typescript";
import { getProjectIndex, type ProjectIndex } from "../project/index";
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
  declarationStart?: number;
}

interface EnumDefinition {
  file: string;
  line: number;
  column: number;
  name: string;
  members: readonly { name: string; value: string }[];
  scopeStart: number;
}

interface Finding {
  line: number;
  column: number;
  message: string;
}

const cache = new WeakMap<ProjectIndex, Map<string, Finding[]>>();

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

/** The nearest lexical block is where a declaration can share a local constant. */
function lexicalScopeStart(node: ts.Node, source: ts.SourceFile): number {
  let current = node.parent;
  while (!ts.isSourceFile(current) && !ts.isBlock(current) && !ts.isModuleBlock(current) && !ts.isCaseBlock(current)) {
    current = current.parent;
  }
  return current.getStart(source);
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
      let complete = node.members.length >= 2;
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
        enums.push({ file, line, column, name: node.name.text, members, scopeStart: lexicalScopeStart(node, source) });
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
          declarationStart: node.parent.getStart(source),
        });
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return { definitions, enums };
}

function add(findings: Map<string, Finding[]>, item: Finding & { file: string }): void {
  const entries = findings.get(item.file) ?? [];
  entries.push({ line: item.line, column: item.column, message: item.message });
  findings.set(item.file, entries);
}

function build(project: ProjectIndex, root: string): Map<string, Finding[]> {
  const findings = new Map<string, Finding[]>();
  const definitions: Definition[] = [];
  const enums: EnumDefinition[] = [];
  for (const file of project.modules.keys()) {
    try {
      const result = scan(file);
      definitions.push(...result.definitions);
      enums.push(...result.enums);
    } catch {
      // Broken or removed source files are handled by ESLint/parser itself.
    }
  }

  // Duplicate member values are illegal only inside their own enum.
  const byEnum = new Map<string, Definition[]>();
  for (const item of definitions.filter((entry) => entry.kind === "member")) {
    const key = JSON.stringify([item.file, item.enumName]);
    const peers = byEnum.get(key) ?? [];
    peers.push(item);
    byEnum.set(key, peers);
  }
  for (const members of byEnum.values()) {
    const first = new Map<string, Definition>();
    for (const member of members) {
      const previous = first.get(member.value);
      if (previous) {
        add(findings, {
          ...member,
          message: `Enum ${String(member.enumName)} repeats the value of ${previous.name} in ${member.name}. Each enum member must have a unique value. ${DOC}`,
        });
      } else {
        first.set(member.value, member);
      }
    }
  }

  // Independently declared enums may describe unrelated concepts even when
  // their complete shapes match. Compare enums only inside one lexical scope.
  const byShape = new Map<string, EnumDefinition[]>();
  for (const item of enums) {
    const shape = JSON.stringify([
      item.file,
      item.scopeStart,
      [...item.members].sort((a, b) => a.name.localeCompare(b.name)),
    ]);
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
        message: `Enum ${duplicate.name} is identical to ${canonical.name} in src/${relative}. Reuse the existing enum. ${DOC}`,
      });
    }
  }

  // A const declaration list is a single local group. Equal strings in
  // separate const statements are independent, even within one block.
  // A plain const also never has to reuse an enum member.
  const stringConstants = new Map<string, Definition[]>();
  for (const item of definitions) {
    if (item.kind !== "const") continue;
    const key = JSON.stringify([item.file, item.declarationStart, item.value]);
    const peers = stringConstants.get(key) ?? [];
    peers.push(item);
    stringConstants.set(key, peers);
  }
  for (const raw of stringConstants.values()) {
    const peers = raw.filter((item) => !item.frameworkOwned);
    if (peers.length < 2) continue;
    peers.sort((a, b) => a.line - b.line || a.column - b.column);
    const canonical = peers[0];
    if (!canonical) continue;
    for (const duplicate of peers.slice(1)) {
      const relative = path.relative(root, canonical.file).replaceAll(path.sep, "/");
      add(findings, {
        ...duplicate,
        message: `Constant ${duplicate.name} duplicates ${canonical.name} in src/${relative} (same string value in one const declaration). Reuse the existing constant. ${DOC}`,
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
      description: "Deduplicate strings in one const declaration and identical enum shapes in one lexical scope.",
    },
  },
  create(context) {
    const root = sourceRootOf(context);
    const file = path.resolve(context.filename);
    if (!file.startsWith(root + path.sep)) return {};
    const project = getProjectIndex(root);
    if (!project?.modules.has(file)) return {};
    let findings = cache.get(project);
    if (!findings) {
      findings = build(project, root);
      cache.set(project, findings);
    }
    const current = findings.get(file) ?? [];
    return {
      Program(node) {
        reportRepeatedCssTransforms(context, root);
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
