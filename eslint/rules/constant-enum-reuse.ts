/**
 * ESLint rule: pasika/constant-enum-reuse
 *
 * String constants reuse canonical declarations across project-owned files
 * and scopes, except independent test fixtures and proven distinct roles.
 * Matching enum members also supersede duplicate const declarations.
 * Independent enums remain separate when only their values coincide.
 *
 * @see docs/next-codebase-guide/rules/constants-rule.md
 */
import fs from "node:fs";
import path from "node:path";
import type { Rule } from "eslint";
import ts from "typescript";
import { getProjectIndex, isTestConsumer, symbolKey, type ProjectIndex } from "../project/index";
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

/** Consumer context is stronger evidence than equal literal values. */
function useRole(node: ts.Identifier): string | undefined {
  const parent = node.parent;
  if (ts.isArrayLiteralExpression(parent) && ts.isArrayLiteralExpression(parent.parent)) {
    const table = parent.parent.parent;
    if (ts.isVariableDeclaration(table) && ts.isIdentifier(table.name)) {
      return `tuple:${table.name.text}:${String(parent.elements.indexOf(node))}`;
    }
  }
  if (
    ts.isBinaryExpression(parent) &&
    parent.right === node &&
    parent.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    ts.isPropertyAccessExpression(parent.left) &&
    ts.isPropertyAccessExpression(parent.left.expression) &&
    parent.left.expression.name.text === "style"
  ) {
    return `css:${parent.left.name.text}`;
  }
  if (ts.isPropertyAssignment(parent) && parent.initializer === node && ts.isIdentifier(parent.name)) {
    const object = parent.parent;
    if (!ts.isObjectLiteralExpression(object)) return undefined;
    const container = object.parent;
    const typedStyle =
      ts.isVariableDeclaration(container) &&
      container.type &&
      ts.isTypeReferenceNode(container.type) &&
      container.type.typeName.getText() === "CSSProperties";
    const jsxStyle =
      ts.isJsxExpression(container) &&
      ts.isJsxAttribute(container.parent) &&
      ts.isIdentifier(container.parent.name) &&
      container.parent.name.text === "style";
    if (typedStyle || jsxStyle) return `css:${parent.name.text}`;
  }
  return undefined;
}

function scan(file: string): { definitions: Definition[]; enums: EnumDefinition[]; roles: Map<string, Set<string>> } {
  const source = ts.createSourceFile(
    file,
    fs.readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    /\.[jt]sx$/iu.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const definitions: Definition[] = [];
  const enums: EnumDefinition[] = [];
  const roles = new Map<string, Set<string>>();
  function visit(node: ts.Node): void {
    if (ts.isIdentifier(node)) {
      const role = useRole(node);
      if (role) {
        const uses = roles.get(node.text) ?? new Set<string>();
        uses.add(role);
        roles.set(node.text, uses);
      }
    }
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
  return { definitions, enums, roles };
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
  const usesByName = new Map<string, Set<string>>();
  for (const file of project.modules.keys()) {
    try {
      const result = scan(file);
      definitions.push(...result.definitions);
      enums.push(...result.enums);
      for (const [name, roles] of result.roles) {
        const key = JSON.stringify([file, name]);
        const uses = usesByName.get(key) ?? new Set<string>();
        for (const role of roles) uses.add(role);
        usesByName.set(key, uses);
      }
    } catch {
      // Broken or removed source files are handled by ESLint/parser itself.
    }
  }

  // Equal enum shapes alone cannot prove a common semantic contract.
  // Require the same declared enum name as well as an identical member set;
  // independently named domains may legitimately have the same values.
  const byShape = new Map<string, EnumDefinition[]>();
  for (const item of enums) {
    const domain = isTestConsumer(item.file) ? item.file : "production";
    const shape = JSON.stringify([domain, item.name, [...item.members].sort((a, b) => a.name.localeCompare(b.name))]);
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

  // Compare identical string values project-wide. Consumer evidence can
  // exempt declarations with different meanings, regardless of location.
  const stringConstants = new Map<string, Definition[]>();
  for (const item of definitions) {
    if (item.kind !== "const") continue;
    const domain = isTestConsumer(item.file) ? item.file : "production";
    const key = JSON.stringify([domain, item.value]);
    const peers = stringConstants.get(key) ?? [];
    peers.push(item);
    stringConstants.set(key, peers);
  }
  const enumMembers = definitions.filter((item) => item.kind === "member");
  const nameCount = new Map<string, number>();
  const definitionKey = (item: Definition): string => JSON.stringify([item.file, item.name]);
  for (const definition of definitions.filter((item) => item.kind === "const")) {
    const key = definitionKey(definition);
    nameCount.set(key, (nameCount.get(key) ?? 0) + 1);
  }
  function independentlyOwned(left: Definition, right: Definition): boolean {
    // Use roles only for unambiguous declarations, not shadowed names.
    if (nameCount.get(definitionKey(left)) !== 1 || nameCount.get(definitionKey(right)) !== 1) return false;
    function consumerRoles(item: Definition): Set<string> {
      const roles = new Set(usesByName.get(definitionKey(item)) ?? []);
      for (const consumer of project.symbolConsumers.get(symbolKey(item.file, item.name)) ?? []) {
        for (const role of usesByName.get(JSON.stringify([consumer, item.name])) ?? []) roles.add(role);
      }
      return roles;
    }
    const leftUses = consumerRoles(left);
    const rightUses = consumerRoles(right);
    if (leftUses.size !== 1 || rightUses.size !== 1) return false;
    const a = [...leftUses][0];
    const b = [...rightUses][0];
    if (!a || !b || a === b) return false;
    if (a.startsWith("css:") && b.startsWith("css:")) return true;
    if (a.startsWith("tuple:") && b.startsWith("tuple:")) {
      return a.slice(0, a.lastIndexOf(":")) === b.slice(0, b.lastIndexOf(":"));
    }
    return false;
  }
  for (const raw of stringConstants.values()) {
    const peers = raw.filter((item) => !item.frameworkOwned);
    if (peers.length === 0) continue;
    const unanchored: Definition[] = [];
    for (const item of peers) {
      // A matching member name and value can establish identity across files.
      // Prefer a member in the declaring file; ambiguous cross-file matches
      // never force reuse between unrelated enum domains.
      const members = enumMembers.filter(
        (member) =>
          member.value === item.value &&
          member.name.toLowerCase() === item.name.toLowerCase() &&
          (isTestConsumer(member.file) ? member.file : "production") ===
            (isTestConsumer(item.file) ? item.file : "production"),
      );
      const localMembers = members.filter((member) => member.file === item.file);
      let member: Definition | undefined;
      if (localMembers.length === 1) member = localMembers[0];
      else if (members.length === 1) member = members[0];
      if (!member) {
        unanchored.push(item);
        continue;
      }
      const reference = `${String(member.enumName)}.${member.name}`;
      const relative = path.relative(root, member.file).replaceAll(path.sep, "/");
      add(findings, {
        ...item,
        message: `Constant ${item.name} duplicates ${reference} in src/${relative}. Reuse ${reference}. ${DOC}`,
      });
    }
    if (unanchored.length < 2) continue;
    unanchored.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column);
    for (const duplicate of unanchored.slice(1)) {
      const candidates = unanchored
        .slice(0, unanchored.indexOf(duplicate))
        .filter((candidate) => !independentlyOwned(candidate, duplicate));
      const reuse = candidates.find((candidate) => candidate.file === duplicate.file) ?? candidates[0];
      if (!reuse) continue;
      const relative = path.relative(root, reuse.file).replaceAll(path.sep, "/");
      add(findings, {
        ...duplicate,
        message: `Constant ${duplicate.name} duplicates ${reuse.name} in src/${relative} (same string value across project-owned sources). Reuse ${reuse.name}. ${DOC}`,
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
      description: "Reuse identical string constants and matching enum members across project-owned files.",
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
