/** Detect repeated CSS transform construction at intrinsic JSX style sinks. */
import path from "node:path";
import type { Rule } from "eslint";
import ts from "typescript";
import { isTestConsumer } from "../project/index";
import { typedParserServices } from "./contract-ownership";

const hole = "\uE000";
const DOC = "See docs/next-codebase-guide/rules/constants-rule.md";
const transformPatterns = new Map<string, readonly (readonly string[])[]>([
  ["translate", [["length"], ["length", "length"]]],
  ["translateX", [["length"]]],
  ["translateY", [["length"]]],
  ["translateZ", [["depth"]]],
  ["translate3d", [["length", "length", "depth"]]],
  ["scale", [["number"], ["number", "number"]]],
  ["scaleX", [["number"]]],
  ["scaleY", [["number"]]],
  ["scaleZ", [["number"]]],
  ["scale3d", [["number", "number", "number"]]],
  ["rotate", [["angle"]]],
  ["rotateX", [["angle"]]],
  ["rotateY", [["angle"]]],
  ["rotateZ", [["angle"]]],
  ["skew", [["angle"], ["angle", "angle"]]],
  ["skewX", [["angle"]]],
  ["skewY", [["angle"]]],
]);

interface Construction {
  node: ts.Expression;
  keys: Set<string>;
}

const cache = new WeakMap<ts.Program, Map<string, Map<ts.SourceFile, Construction[]>>>();

function unwrap(expression: ts.Expression): ts.Expression {
  let node = expression;
  while (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node)
  ) {
    node = node.expression;
  }
  return node;
}

function sourceWithin(root: string, file: string): boolean {
  const relative = path.relative(root, file);
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

function isNumeric(type: ts.Type): boolean {
  return type.isUnion()
    ? type.types.every(isNumeric)
    : [ts.TypeFlags.Number, ts.TypeFlags.NumberLiteral].includes(type.flags);
}

function isString(type: ts.Type): boolean {
  return type.isUnion()
    ? type.types.every(isString)
    : [
        ts.TypeFlags.String,
        ts.TypeFlags.StringLiteral,
        ts.TypeFlags.TemplateLiteral,
        ts.TypeFlags.StringMapping,
      ].includes(type.flags);
}

function argumentMatches(value: string, kind: string): boolean {
  const match = /^(?:\uE000|[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(?<unit>[a-z%]*)$/i.exec(value);
  if (!match) return false;
  const unit = match.groups?.unit ?? "";
  if (kind === "number") return unit === "";
  if (kind === "angle") return ["deg", "rad", "grad", "turn"].includes(unit);
  if (kind === "depth") return unit === "px";
  return unit === "px" || unit === "%";
}

/** Parse a complete supported transform list; never infer a shape from names or partial string fragments. */
function transformKeys(text: string): Set<string> {
  const keys = new Set<string>();
  let rest = text.trim();
  while (rest.length > 0) {
    const match = /^(?<name>[a-zA-Z][a-zA-Z0-9]*)\((?<args>[^()]*)\)(?=\s|$)/.exec(rest);
    if (!match) return new Set();
    const name = match.groups?.name ?? "";
    const args = (match[2] ?? "").split(",").map((arg) => arg.trim());
    const patterns = transformPatterns.get(name);
    if (
      !patterns?.some(
        (pattern) =>
          pattern.length === args.length && pattern.every((kind, index) => argumentMatches(args[index] ?? "", kind)),
      )
    ) {
      return new Set();
    }
    if (args.some((arg) => arg.includes(hole))) keys.add(JSON.stringify([name, ...args]));
    rest = rest.slice(match[0].length).trimStart();
  }
  return keys;
}

function indexConstructions(program: ts.Program, root: string): Map<ts.SourceFile, Construction[]> {
  const checker = program.getTypeChecker();
  function constantInitializer(symbol: ts.Symbol | undefined): ts.Expression | undefined {
    const resolved = symbol?.flags === ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
    const declaration = resolved?.valueDeclaration;
    if (
      !declaration ||
      !ts.isVariableDeclaration(declaration) ||
      !ts.isIdentifier(declaration.name) ||
      !ts.isVariableDeclarationList(declaration.parent) ||
      declaration.parent.flags !== ts.NodeFlags.Const ||
      !sourceWithin(root, declaration.getSourceFile().fileName)
    ) {
      return undefined;
    }
    return declaration.initializer;
  }

  function numericStringArgument(node: ts.Expression): ts.Expression | undefined {
    if (
      !ts.isCallExpression(node) ||
      !ts.isIdentifier(node.expression) ||
      node.expression.text !== "String" ||
      node.arguments.length !== 1
    ) {
      return undefined;
    }
    const argument = node.arguments[0];
    const symbol = checker.getSymbolAtLocation(node.expression);
    return argument &&
      isNumeric(checker.getTypeAtLocation(argument)) &&
      symbol?.declarations?.some((declaration) => program.isSourceFileDefaultLibrary(declaration.getSourceFile()))
      ? argument
      : undefined;
  }

  /** Expand only literal fragments, immutable aliases, and proven numeric slots. */
  function flatten(expression: ts.Expression, seen = new Set<ts.Node>()): string | undefined {
    const node = unwrap(expression);
    if (seen.has(node) || seen.size >= 32) return undefined;
    const next = new Set(seen).add(node);
    if (ts.isStringLiteralLike(node)) return node.text.includes(hole) ? undefined : node.text;
    if (ts.isNumericLiteral(node)) return String(Number(node.text));
    const initializer = ts.isIdentifier(node) ? constantInitializer(checker.getSymbolAtLocation(node)) : undefined;
    if (initializer) return flatten(initializer, next);
    if (ts.isTemplateExpression(node)) {
      if (node.head.text.includes(hole)) return undefined;
      let text = node.head.text;
      for (const span of node.templateSpans) {
        const part = flatten(span.expression, next);
        if (part === undefined || span.literal.text.includes(hole)) return undefined;
        text += part + span.literal.text;
      }
      return text;
    }
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.PlusToken &&
      isString(checker.getTypeAtLocation(node))
    ) {
      const left = flatten(node.left, next);
      const right = flatten(node.right, next);
      return left === undefined || right === undefined ? undefined : left + right;
    }
    const numeric = numericStringArgument(node);
    if (numeric) return flatten(numeric, next);
    return isNumeric(checker.getTypeAtLocation(node)) ? hole : undefined;
  }

  // Follow a named transform value to its single construction, not each consumer.
  function origin(expression: ts.Expression): ts.Expression {
    let node = unwrap(expression);
    const seen = new Set<ts.Node>();
    while (!seen.has(node) && ts.isIdentifier(node)) {
      seen.add(node);
      const initializer = constantInitializer(checker.getSymbolAtLocation(node));
      if (initializer?.getSourceFile() !== node.getSourceFile()) break;
      node = unwrap(initializer);
    }
    return node;
  }

  const constructions = new Map<ts.Expression, Construction>();
  function visit(node: ts.Node): void {
    if (
      ts.isJsxAttribute(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === "style" &&
      node.initializer &&
      ts.isJsxExpression(node.initializer) &&
      node.initializer.expression
    ) {
      const tag = node.parent.parent.tagName;
      const style = unwrap(node.initializer.expression);
      if (ts.isIdentifier(tag) && /^[a-z]/.test(tag.text) && ts.isObjectLiteralExpression(style)) {
        for (const property of style.properties) {
          if (!ts.isPropertyAssignment(property) && !ts.isShorthandPropertyAssignment(property)) continue;
          if (
            !(ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) ||
            property.name.text !== "transform"
          ) {
            continue;
          }
          const initializer = ts.isShorthandPropertyAssignment(property)
            ? constantInitializer(checker.getShorthandAssignmentValueSymbol(property))
            : property.initializer;
          if (initializer?.getSourceFile() !== property.getSourceFile()) continue;
          const target = origin(initializer);
          if (constructions.has(target)) continue;
          if (
            !ts.isTemplateExpression(target) &&
            !(ts.isBinaryExpression(target) && target.operatorToken.kind === ts.SyntaxKind.PlusToken)
          ) {
            continue;
          }
          const text = flatten(target);
          if (text === undefined) continue;
          const keys = transformKeys(text);
          if (keys.size > 0) constructions.set(target, { node: target, keys });
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  for (const source of program.getSourceFiles()) {
    if (
      !source.isDeclarationFile &&
      sourceWithin(root, source.fileName) &&
      !isTestConsumer(source.fileName) &&
      /\.[jt]sx$/i.test(source.fileName)
    ) {
      visit(source);
    }
  }
  const occurrences = new Map<string, number>();
  for (const construction of constructions.values()) {
    for (const key of construction.keys) occurrences.set(key, (occurrences.get(key) ?? 0) + 1);
  }
  const result = new Map<ts.SourceFile, Construction[]>();
  for (const construction of constructions.values()) {
    const repeated = new Set([...construction.keys].filter((key) => (occurrences.get(key) ?? 0) > 1));
    if (repeated.size === 0) continue;
    const source = construction.node.getSourceFile();
    const entries = result.get(source) ?? [];
    entries.push({ node: construction.node, keys: repeated });
    result.set(source, entries);
  }
  return result;
}

export function reportRepeatedCssTransforms(context: Rule.RuleContext, root: string): void {
  if (isTestConsumer(context.filename)) return;
  const services = typedParserServices(context.sourceCode.parserServices);
  if (!services) return;
  const source = services.esTreeNodeToTSNodeMap.get(context.sourceCode.ast);
  if (!source || !ts.isSourceFile(source)) return;
  let roots = cache.get(services.program);
  if (!roots) {
    roots = new Map();
    cache.set(services.program, roots);
  }
  let index = roots.get(root);
  if (!index) {
    index = indexConstructions(services.program, root);
    roots.set(root, index);
  }
  for (const construction of index.get(source) ?? []) {
    const start = source.getLineAndCharacterOfPosition(construction.node.getStart(source));
    const names = [...construction.keys].map((key) => key.replaceAll(hole, "?"));
    context.report({
      node: context.sourceCode.ast,
      loc: { line: start.line + 1, column: start.character },
      message: `Repeated CSS transform construction ${names.join(", ")}. Extract a shared utility instead of reusing individual syntax fragments. ${DOC}`,
    });
  }
}
