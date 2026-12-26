/**
 * Internal declaration ordering helper for pasika/constant-casing.
 * Sort only declarations whose evaluation is independent and side-effect free.
 * Imports, comments, computed initializers and other executable statements are barriers.
 *
 * @see docs/next-codebase-guide/rules/constants-rule.md
 */
import path from "node:path";
import type { Rule } from "eslint";
import ts from "typescript";
import { sourceRootOf } from "./project-root";

const MESSAGE =
  "Order independent declarations as types, private enums and constants, exported enums and constants, then top-level vi.mock calls, functions, then local exports. Alphabetize types and constants within their visibility groups. See docs/next-codebase-guide/rules/constants-rule.md";
const PURE_METHOD_NAMES = new Set([
  "at",
  "concat",
  "join",
  "padEnd",
  "padStart",
  "repeat",
  "replace",
  "replaceAll",
  "slice",
  "split",
  "toLowerCase",
  "toUpperCase",
  "trim",
  "trimEnd",
  "trimStart",
]);

enum DeclarationKind {
  Mock,
  Type,
  Enum,
  Constant,
  Function,
  Export,
}

enum DeclarationOrder {
  PrivateType,
  ExportedType,
  PrivateEnum,
  PrivateConstant,
  ExportedEnum,
  ExportedConstant,
  Mock,
  Function,
  Export,
}

interface Entry {
  node: ts.Statement;
  kind: DeclarationKind;
  name: string;
  dependencies?: readonly string[];
  fixed?: boolean;
}

function isPureMethodCall(node: ts.CallExpression, dependencies: Set<string>): boolean {
  const callee = node.expression;
  if (!ts.isPropertyAccessExpression(callee) || !PURE_METHOD_NAMES.has(callee.name.text)) return false;
  return (
    isSortableExpression(callee.expression, dependencies) &&
    node.arguments.every((argument) => !ts.isSpreadElement(argument) && isSortableExpression(argument, dependencies))
  );
}

function isSortableProperty(property: ts.ObjectLiteralElementLike, dependencies: Set<string>): boolean {
  if (ts.isPropertyAssignment(property)) {
    if (ts.isComputedPropertyName(property.name)) {
      if (!ts.isPropertyAccessExpression(property.name.expression)) return false;
      if (!isSortableExpression(property.name.expression, dependencies)) return false;
    }
    return isSortableExpression(property.initializer, dependencies);
  }
  if (ts.isShorthandPropertyAssignment(property)) {
    dependencies.add(property.name.text);
    return true;
  }
  return false;
}

function isSortableBinaryExpression(node: ts.BinaryExpression, dependencies: Set<string>): boolean {
  switch (node.operatorToken.kind) {
    case ts.SyntaxKind.PlusToken:
    case ts.SyntaxKind.MinusToken:
    case ts.SyntaxKind.AsteriskToken:
    case ts.SyntaxKind.SlashToken:
    case ts.SyntaxKind.PercentToken:
    case ts.SyntaxKind.AsteriskAsteriskToken:
    case ts.SyntaxKind.EqualsEqualsToken:
    case ts.SyntaxKind.ExclamationEqualsToken:
    case ts.SyntaxKind.EqualsEqualsEqualsToken:
    case ts.SyntaxKind.ExclamationEqualsEqualsToken:
    case ts.SyntaxKind.LessThanToken:
    case ts.SyntaxKind.LessThanEqualsToken:
    case ts.SyntaxKind.GreaterThanToken:
    case ts.SyntaxKind.GreaterThanEqualsToken:
    case ts.SyntaxKind.AmpersandAmpersandToken:
    case ts.SyntaxKind.BarBarToken:
    case ts.SyntaxKind.QuestionQuestionToken:
    case ts.SyntaxKind.AmpersandToken:
    case ts.SyntaxKind.BarToken:
    case ts.SyntaxKind.CaretToken:
    case ts.SyntaxKind.LessThanLessThanToken:
    case ts.SyntaxKind.GreaterThanGreaterThanToken:
    case ts.SyntaxKind.GreaterThanGreaterThanGreaterThanToken:
      break;
    case ts.SyntaxKind.CommaToken:
    case ts.SyntaxKind.EqualsToken:
    case ts.SyntaxKind.PlusEqualsToken:
    case ts.SyntaxKind.MinusEqualsToken:
    case ts.SyntaxKind.AsteriskEqualsToken:
    case ts.SyntaxKind.AsteriskAsteriskEqualsToken:
    case ts.SyntaxKind.SlashEqualsToken:
    case ts.SyntaxKind.PercentEqualsToken:
    case ts.SyntaxKind.LessThanLessThanEqualsToken:
    case ts.SyntaxKind.GreaterThanGreaterThanEqualsToken:
    case ts.SyntaxKind.GreaterThanGreaterThanGreaterThanEqualsToken:
    case ts.SyntaxKind.AmpersandEqualsToken:
    case ts.SyntaxKind.BarEqualsToken:
    case ts.SyntaxKind.BarBarEqualsToken:
    case ts.SyntaxKind.AmpersandAmpersandEqualsToken:
    case ts.SyntaxKind.QuestionQuestionEqualsToken:
    case ts.SyntaxKind.CaretEqualsToken:
    case ts.SyntaxKind.InKeyword:
    case ts.SyntaxKind.InstanceOfKeyword:
    default:
      return false;
  }
  return isSortableExpression(node.left, dependencies) && isSortableExpression(node.right, dependencies);
}

function isSortableExpression(node: ts.Expression, dependencies: Set<string>): boolean {
  if (
    ts.isStringLiteralLike(node) ||
    ts.isNumericLiteral(node) ||
    ts.isBigIntLiteral(node) ||
    node.kind === ts.SyntaxKind.TrueKeyword ||
    node.kind === ts.SyntaxKind.FalseKeyword ||
    node.kind === ts.SyntaxKind.NullKeyword
  ) {
    return true;
  }
  if (ts.isIdentifier(node)) {
    dependencies.add(node.text);
    return true;
  }
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isTypeAssertionExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node)
  ) {
    return isSortableExpression(node.expression, dependencies);
  }
  if (ts.isPropertyAccessExpression(node)) return isSortableExpression(node.expression, dependencies);
  if (ts.isElementAccessExpression(node)) {
    return (
      isSortableExpression(node.expression, dependencies) && isSortableExpression(node.argumentExpression, dependencies)
    );
  }
  if (ts.isTemplateExpression(node)) {
    return node.templateSpans.every((span) => isSortableExpression(span.expression, dependencies));
  }
  if (ts.isArrayLiteralExpression(node)) {
    return node.elements.every((element) => {
      if (ts.isOmittedExpression(element)) return true;
      if (ts.isSpreadElement(element)) return isSortableExpression(element.expression, dependencies);
      return isSortableExpression(element, dependencies);
    });
  }
  if (ts.isObjectLiteralExpression(node)) {
    return node.properties.every((property) => isSortableProperty(property, dependencies));
  }
  if (ts.isCallExpression(node)) return isPureMethodCall(node, dependencies);
  if (ts.isNewExpression(node)) {
    return (
      ts.isIdentifier(node.expression) &&
      node.expression.text === "Date" &&
      (!node.arguments ||
        node.arguments.every(
          (argument) => !ts.isSpreadElement(argument) && isSortableExpression(argument, dependencies),
        ))
    );
  }
  if (ts.isPrefixUnaryExpression(node)) {
    return isSortableExpression(node.operand, dependencies);
  }
  if (ts.isTypeOfExpression(node)) return isSortableExpression(node.expression, dependencies);
  if (ts.isBinaryExpression(node)) return isSortableBinaryExpression(node, dependencies);
  if (ts.isConditionalExpression(node)) {
    return (
      isSortableExpression(node.condition, dependencies) &&
      isSortableExpression(node.whenTrue, dependencies) &&
      isSortableExpression(node.whenFalse, dependencies)
    );
  }
  return false;
}

function isConstVariableStatement(node: ts.Statement): boolean {
  return ts.isVariableStatement(node) && node.declarationList.flags === ts.NodeFlags.Const;
}

function isVitestMockCall(node: ts.Statement): boolean {
  if (!ts.isExpressionStatement(node) || !ts.isCallExpression(node.expression)) return false;
  const callee = node.expression.expression;
  return (
    ts.isPropertyAccessExpression(callee) &&
    ts.isIdentifier(callee.expression) &&
    callee.expression.text === "vi" &&
    callee.name.text === "mock"
  );
}

function hasExportModifier(node: ts.Statement): boolean {
  return (
    ts.canHaveModifiers(node) &&
    Boolean(ts.getModifiers(node)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword))
  );
}

function entryFor(
  node: ts.Statement,
  overloadedNames: ReadonlySet<string>,
  constVisibility: ReadonlyMap<string, boolean>,
  enumNames: ReadonlySet<string>,
): Entry | undefined {
  if (isVitestMockCall(node)) return { node, kind: DeclarationKind.Mock, name: "" };
  if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) {
    return { node, kind: DeclarationKind.Type, name: node.name.text };
  }
  if (
    ts.isEnumDeclaration(node) &&
    node.members.every(
      (member) =>
        !ts.isComputedPropertyName(member.name) &&
        (!member.initializer || isSortableExpression(member.initializer, new Set())),
    )
  ) {
    return { node, kind: DeclarationKind.Enum, name: node.name.text };
  }
  if (ts.isVariableStatement(node) && node.declarationList.flags === ts.NodeFlags.Const) {
    const [declaration] = node.declarationList.declarations;
    if (
      node.declarationList.declarations.length === 1 &&
      declaration &&
      ts.isIdentifier(declaration.name) &&
      declaration.initializer
    ) {
      const dependencies = new Set<string>();
      if (isSortableExpression(declaration.initializer, dependencies)) {
        const exported = hasExportModifier(node);
        const crossVisibility = [...dependencies].some(
          (dependency) =>
            enumNames.has(dependency) ||
            (constVisibility.has(dependency) && constVisibility.get(dependency) !== exported),
        );
        if (!crossVisibility) {
          return {
            node,
            kind: DeclarationKind.Constant,
            name: declaration.name.text,
            dependencies: [...dependencies],
          };
        }
      }
    }
  }
  if (ts.isFunctionDeclaration(node) && node.body && node.name && !overloadedNames.has(node.name.text)) {
    return { node, kind: DeclarationKind.Function, name: node.name.text };
  }
  if (
    ts.isExportDeclaration(node) &&
    !node.moduleSpecifier &&
    node.exportClause &&
    ts.isNamedExports(node.exportClause)
  ) {
    return { node, kind: DeclarationKind.Export, name: "" };
  }
  return undefined;
}

function isExportedDeclaration(entry: Entry): boolean {
  return (
    (entry.kind === DeclarationKind.Type ||
      entry.kind === DeclarationKind.Enum ||
      entry.kind === DeclarationKind.Constant) &&
    hasExportModifier(entry.node)
  );
}

function declarationRank(entry: Entry): number {
  const exported = isExportedDeclaration(entry);
  switch (entry.kind) {
    case DeclarationKind.Mock:
      return DeclarationOrder.Mock;
    case DeclarationKind.Type:
      return exported ? DeclarationOrder.ExportedType : DeclarationOrder.PrivateType;
    case DeclarationKind.Enum:
      return exported ? DeclarationOrder.ExportedEnum : DeclarationOrder.PrivateEnum;
    case DeclarationKind.Constant:
      return exported ? DeclarationOrder.ExportedConstant : DeclarationOrder.PrivateConstant;
    case DeclarationKind.Function:
      return DeclarationOrder.Function;
    case DeclarationKind.Export:
      return DeclarationOrder.Export;
  }
}

function compareEntries(first: Entry, second: Entry): number {
  const groupOrder = declarationRank(first) - declarationRank(second);
  if (groupOrder) return groupOrder;
  if (first.fixed || second.fixed) {
    if (first.fixed && second.fixed) return 0;
    return first.fixed ? 1 : -1;
  }
  if (
    first.kind === DeclarationKind.Mock ||
    first.kind === DeclarationKind.Enum ||
    first.kind === DeclarationKind.Function ||
    first.kind === DeclarationKind.Export
  ) {
    return 0;
  }
  if (first.name === second.name) return 0;
  return first.name < second.name ? -1 : 1;
}

function orderConstants(block: readonly Entry[]): Entry[] {
  const names = new Set(block.map((entry) => entry.name));
  const remaining = [...block];
  const ordered: Entry[] = [];
  const placed = new Set<string>();
  while (remaining.length > 0) {
    const ready = remaining.filter((entry) =>
      (entry.dependencies ?? []).every((dependency) => !names.has(dependency) || placed.has(dependency)),
    );
    if (ready.length === 0) return [...block];
    ready.sort(compareEntries);
    const [next] = ready;
    if (!next) return [...block];
    ordered.push(next);
    remaining.splice(remaining.indexOf(next), 1);
    placed.add(next.name);
  }
  return ordered;
}

function sortEntries(group: readonly Entry[]): Entry[] {
  const sorted = [...group].sort(compareEntries);
  let start = 0;
  while (start < sorted.length) {
    const first = sorted[start];
    if (first?.kind !== DeclarationKind.Constant) {
      start += 1;
      continue;
    }
    let end = start + 1;
    while (end < sorted.length) {
      const candidate = sorted[end];
      if (
        candidate?.kind !== DeclarationKind.Constant ||
        isExportedDeclaration(candidate) !== isExportedDeclaration(first)
      ) {
        break;
      }
      end += 1;
    }
    const block = sorted.slice(start, end);
    sorted.splice(start, block.length, ...orderConstants(block));
    start = end;
  }
  return sorted;
}

function checkGroup(context: Rule.RuleContext, file: ts.SourceFile, group: readonly Entry[]): void {
  if (group.length < 2) return;
  const ordered = sortEntries(group);
  if (ordered.every((entry, index) => entry === group[index])) return;
  const first = group[0];
  const last = group[group.length - 1];
  if (!first || !last) return;
  const start = first.node.getStart(file);
  const end = last.node.getEnd();
  const source = context.sourceCode;
  const newline = source.text.includes("\r\n") ? "\r\n" : "\n";
  const replacement = ordered
    .map((entry, index) => {
      const previous = ordered[index - 1];
      const sameGroup =
        previous?.kind === entry.kind && isExportedDeclaration(previous) === isExportedDeclaration(entry);
      const interfaceBoundary =
        ts.isInterfaceDeclaration(entry.node) || Boolean(previous && ts.isInterfaceDeclaration(previous.node));
      const separator = sameGroup && !interfaceBoundary ? newline : newline + newline;
      return (index === 0 ? "" : separator) + source.text.slice(entry.node.getStart(file), entry.node.getEnd());
    })
    .join("");
  context.report({
    loc: { start: source.getLocFromIndex(start), end: source.getLocFromIndex(end) },
    message: MESSAGE,
    fix(fixer) {
      return fixer.replaceTextRange([start, end], replacement);
    },
  });
}

export const declarationOrderRule: Rule.RuleModule = {
  meta: {
    schema: [],
    type: "layout",
    fixable: "code",
    docs: {
      description:
        "Group private and exported enums separately, and alphabetize private and exported types and constants.",
    },
  },
  create(context) {
    if (!path.resolve(context.filename).startsWith(sourceRootOf(context) + path.sep)) return {};
    return {
      Program() {
        const source = context.sourceCode;
        const file = ts.createSourceFile(context.filename, source.text, ts.ScriptTarget.Latest, false);
        const comments = source.getAllComments();
        const overloadedNames = new Set(
          file.statements.flatMap((node) =>
            ts.isFunctionDeclaration(node) && !node.body && node.name ? [node.name.text] : [],
          ),
        );
        const constVisibility = new Map<string, boolean>();
        const enumNames = new Set(
          file.statements.flatMap((node) => (ts.isEnumDeclaration(node) ? [node.name.text] : [])),
        );
        for (const node of file.statements) {
          if (!ts.isVariableStatement(node) || node.declarationList.flags !== ts.NodeFlags.Const) continue;
          for (const declaration of node.declarationList.declarations) {
            if (ts.isIdentifier(declaration.name)) constVisibility.set(declaration.name.text, hasExportModifier(node));
          }
        }
        let group: Entry[] = [];
        for (const [index, node] of file.statements.entries()) {
          const previous = file.statements[index - 1];
          const next = file.statements[index + 1];
          const start = previous?.getEnd() ?? 0;
          const end = next?.getStart(file) ?? source.text.length;
          // Pin both sides of a comment: it may document either declaration.
          const hasComment = comments.some(
            (comment) => comment.range && comment.range[0] >= start && comment.range[1] <= end,
          );
          let entry = hasComment ? undefined : entryFor(node, overloadedNames, constVisibility, enumNames);
          if (
            !entry &&
            !hasComment &&
            isConstVariableStatement(node) &&
            group.some((candidate) => candidate.kind === DeclarationKind.Mock)
          ) {
            entry = { node, kind: DeclarationKind.Constant, name: "", fixed: true };
          }
          if (!entry) {
            checkGroup(context, file, group);
            group = [];
            continue;
          }
          group.push(entry);
        }
        checkGroup(context, file, group);
      },
    };
  },
};
