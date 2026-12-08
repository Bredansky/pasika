/**
 * ESLint rule: pasika/no-cva-variant-as-aria-role
 *
 * CVA variants describe component appearance, not an element's accessible
 * role. Trace enum symbols across imports rather than comparing their values.
 *
 * @see docs/next-tailwind-guide/rules/component-variant-rule.md
 */
import path from "node:path";
import type { Rule } from "eslint";
import ts from "typescript";
import { isProjectSourceFile } from "../project/source-file-scope";
import { typedParserServices } from "./contract-ownership";
import { sourceRootOf } from "./project-root";

interface Finding {
  line: number;
  column: number;
}

const cache = new WeakMap<ts.Program, Map<string, Map<string, Finding[]>>>();
const DOC = "See docs/next-tailwind-guide/rules/component-variant-rule.md";
const MESSAGE = `A CVA variant enum describes visual styling, not an ARIA role. Query with an accessibility-role enum or constant instead. ${DOC}`;

function enumDeclaration(expression: ts.Expression, checker: ts.TypeChecker): ts.EnumDeclaration | undefined {
  if (!ts.isPropertyAccessExpression(expression)) return undefined;
  const symbol = checker.getSymbolAtLocation(expression.expression);
  const resolved = symbol?.flags === ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
  return resolved?.declarations?.find(ts.isEnumDeclaration);
}

function enumKey(declaration: ts.EnumDeclaration): string {
  return `${path.resolve(declaration.getSourceFile().fileName)}:${String(declaration.pos)}`;
}

function importedNames(source: ts.SourceFile, moduleName: string): Map<string, string> {
  const names = new Map<string, string>();
  for (const statement of source.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      statement.moduleSpecifier.text !== moduleName ||
      !statement.importClause?.namedBindings ||
      !ts.isNamedImports(statement.importClause.namedBindings)
    ) {
      continue;
    }
    for (const element of statement.importClause.namedBindings.elements) {
      names.set(element.name.text, element.propertyName?.text ?? element.name.text);
    }
  }
  return names;
}

function objectValue(object: ts.ObjectLiteralExpression, name: string): ts.Expression | undefined {
  const entry = object.properties.find(
    (property) =>
      ts.isPropertyAssignment(property) &&
      (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) &&
      property.name.text === name,
  );
  return entry && ts.isPropertyAssignment(entry) ? entry.initializer : undefined;
}

function variantEnums(program: ts.Program, sourceRoot: string): Set<string> {
  const checker = program.getTypeChecker();
  const variants = new Set<string>();
  for (const source of program.getSourceFiles()) {
    if (!isProjectSourceFile(source, sourceRoot)) continue;
    const factories = new Set(
      [...importedNames(source, "class-variance-authority")]
        .filter(([, imported]) => imported === "cva")
        .map(([local]) => local),
    );
    if (factories.size === 0) continue;

    function visit(node: ts.Node): void {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        factories.has(node.expression.text) &&
        node.arguments.length > 1
      ) {
        const options = node.arguments[1];
        const choices = options && ts.isObjectLiteralExpression(options) ? objectValue(options, "variants") : undefined;
        if (choices && ts.isObjectLiteralExpression(choices)) {
          for (const choice of choices.properties) {
            if (!ts.isPropertyAssignment(choice) || !ts.isObjectLiteralExpression(choice.initializer)) continue;
            for (const entry of choice.initializer.properties) {
              if (!ts.isPropertyAssignment(entry) || !ts.isComputedPropertyName(entry.name)) continue;
              const declaration = enumDeclaration(entry.name.expression, checker);
              if (declaration) variants.add(enumKey(declaration));
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  return variants;
}

function isTestingLibraryQuery(call: ts.CallExpression, imported: Map<string, string>): boolean {
  if (!ts.isPropertyAccessExpression(call.expression) || call.expression.name.text !== "getByRole") return false;
  const receiver = call.expression.expression;
  if (ts.isIdentifier(receiver)) return imported.get(receiver.text) === "screen";
  if (ts.isCallExpression(receiver) && ts.isIdentifier(receiver.expression)) {
    return imported.get(receiver.expression.text) === "within";
  }
  return false;
}

function build(program: ts.Program, sourceRoot: string): Map<string, Finding[]> {
  const checker = program.getTypeChecker();
  const variants = variantEnums(program, sourceRoot);
  const findings = new Map<string, Finding[]>();
  if (variants.size === 0) return findings;

  for (const source of program.getSourceFiles()) {
    if (!isProjectSourceFile(source, sourceRoot)) continue;
    const imported = new Map([
      ...importedNames(source, "@testing-library/react"),
      ...importedNames(source, "@testing-library/dom"),
    ]);
    if (![...imported.values()].some((value) => value === "screen" || value === "within")) continue;

    function visit(node: ts.Node): void {
      if (ts.isCallExpression(node) && isTestingLibraryQuery(node, imported)) {
        const argument = node.arguments[0];
        const declaration = argument ? enumDeclaration(argument, checker) : undefined;
        if (argument && declaration && variants.has(enumKey(declaration))) {
          const position = source.getLineAndCharacterOfPosition(argument.getStart(source));
          const file = path.resolve(source.fileName);
          const entries = findings.get(file) ?? [];
          entries.push({ line: position.line + 1, column: position.character });
          findings.set(file, entries);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  return findings;
}

export const noCvaVariantAsAriaRoleRule: Rule.RuleModule = {
  meta: {
    schema: [],
    type: "problem",
    docs: { description: "Do not reuse component styling variants as accessibility roles in DOM queries." },
  },
  create(context) {
    const services = typedParserServices(context.sourceCode.parserServices);
    if (!services) return {};
    const { program } = services;
    const sourceRoot = sourceRootOf(context);
    const filename = path.resolve(context.filename);

    let roots = cache.get(program);
    if (!roots) {
      roots = new Map();
      cache.set(program, roots);
    }
    let findings = roots.get(sourceRoot);
    if (!findings) {
      findings = build(program, sourceRoot);
      roots.set(sourceRoot, findings);
    }

    return {
      "Program:exit"() {
        for (const finding of findings.get(filename) ?? []) {
          context.report({
            node: context.sourceCode.ast,
            loc: { line: finding.line, column: finding.column },
            message: MESSAGE,
          });
        }
      },
    };
  },
};
