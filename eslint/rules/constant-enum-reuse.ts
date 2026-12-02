/**
 * ESLint rule: pasika/constant-enum-reuse
 *
 * Value identity is mechanical: names, file ownership, and inferred semantic
 * domains never change whether two string constants are duplicates. Distinct
 * enums may share individual member values, but identical complete enums
 * cannot be declared twice.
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

function preferCanonical(left: Definition, right: Definition): number {
  const score = (value: Definition): number =>
    (value.frameworkOwned ? 100 : 0) +
    (/[\\/]constants[\\/]/u.test(value.file) ? -10 : 0) +
    (/\.(?:test|spec)\.[jt]sx?$/u.test(value.file) ? 10 : 0);
  return score(left) - score(right) || left.file.localeCompare(right.file) || left.line - right.line;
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

  // Different enums are independent unless their COMPLETE member-name/value sets match.
  const byShape = new Map<string, EnumDefinition[]>();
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
        message: `Enum ${duplicate.name} is identical to ${canonical.name} in src/${relative}. Reuse the existing enum. ${DOC}`,
      });
    }
  }

  const enumValues = new Map<string, Definition[]>();
  const stringConstants = new Map<string, Definition[]>();
  for (const item of definitions) {
    const target = item.kind === "member" ? enumValues : stringConstants;
    // Enum numeric identities are separate; globally deduplicate only strings.
    if (item.kind === "member" && !item.value.startsWith("string:") && !item.value.startsWith("color:")) continue;
    const peers = target.get(item.value) ?? [];
    peers.push(item);
    target.set(item.value, peers);
  }
  for (const [value, raw] of stringConstants) {
    const peers = raw.filter((item) => !item.frameworkOwned);
    const candidates = enumValues.get(value) ?? [];
    if (candidates.length) {
      const candidate = candidates.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)[0];
      if (!candidate) continue;
      for (const item of peers) {
        const relative = path.relative(root, candidate.file).replaceAll(path.sep, "/");
        add(findings, {
          ...item,
          message: `Constant ${item.name} duplicates ${String(candidate.enumName)}.${candidate.name} in src/${relative}. Reuse the enum member. ${DOC}`,
        });
      }
      continue;
    }
    if (peers.length < 2) continue;
    peers.sort(preferCanonical);
    const canonical = peers[0];
    if (!canonical) continue;
    for (const duplicate of peers.slice(1)) {
      const relative = path.relative(root, canonical.file).replaceAll(path.sep, "/");
      add(findings, {
        ...duplicate,
        message: `Constant ${duplicate.name} duplicates ${canonical.name} in src/${relative} (same string value). Reuse the existing constant. ${DOC}`,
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
      description: "Deduplicate string constants by value and reject identical enums without semantic-name guesses.",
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
