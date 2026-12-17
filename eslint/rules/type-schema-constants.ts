/**
 * ESLint rule: pasika/type-schema-constants
 *
 * Exported module-level constants in schemas/ must be Zod schemas; types/ files
 * must contain only TypeScript type declarations and type-only imports/exports.
 *
 * @see docs/next-codebase-guide/rules/types-and-schemas-rule.md
 */
import path from "node:path";
import type { Rule } from "eslint";
import ts from "typescript";
import { typedParserServices } from "./contract-ownership";
import { sourceRootOf } from "./project-root";

/** Use the schema's real Zod base type, not a hardcoded method or factory vocabulary. */
function isZodSchemaType(type: ts.Type, checker: ts.TypeChecker, visited = new Set<ts.Type>()): boolean {
  if (visited.has(type) || type.flags === ts.TypeFlags.Any || type.flags === ts.TypeFlags.Unknown) return false;
  if (type.getConstructSignatures().length > 0) return false;
  visited.add(type);

  if (type.isUnion()) return type.types.every((part) => isZodSchemaType(part, checker, visited));
  if (type.isIntersection()) return type.types.some((part) => isZodSchemaType(part, checker, visited));

  const symbol = type.getSymbol();
  if (
    (symbol?.name === "ZodType" || symbol?.name === "$ZodType") &&
    symbol.declarations?.some((declaration) =>
      /(?:^|\/)node_modules\/zod\//u.test(declaration.getSourceFile().fileName.replaceAll("\\", "/")),
    )
  ) {
    return true;
  }

  // Follow both Zod's inheritance hierarchy and user-defined Zod subclasses.
  const declared = symbol ? checker.getDeclaredTypeOfSymbol(symbol) : type;
  if (!declared.isClassOrInterface()) return false;
  return declared.getBaseTypes()?.some((base) => isZodSchemaType(base, checker, visited)) ?? false;
}

/** Module-scope const lists, not `let` or `var` bindings. */
function isConstStatement(statement: ts.Statement, source: ts.SourceFile): statement is ts.VariableStatement {
  return ts.isVariableStatement(statement) && /^const\s/u.test(statement.declarationList.getText(source));
}

/** Local names bound by a declaration, including destructuring patterns. */
function bindingNames(name: ts.BindingName): string[] {
  if (ts.isIdentifier(name)) return [name.text];
  const elements: readonly ts.ArrayBindingElement[] = name.elements;
  return elements.flatMap((element) => (ts.isOmittedExpression(element) ? [] : bindingNames(element.name)));
}

function isExportedConst(
  source: ts.SourceFile,
  statement: ts.VariableStatement,
  declaration: ts.VariableDeclaration,
): boolean {
  if (ts.getModifiers(statement)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) {
    return true;
  }
  const localNames = new Set(bindingNames(declaration.name));
  return source.statements.some((candidate) => {
    if (
      ts.isExportDeclaration(candidate) &&
      !candidate.moduleSpecifier &&
      candidate.exportClause &&
      ts.isNamedExports(candidate.exportClause)
    ) {
      return candidate.exportClause.elements.some((element) =>
        localNames.has((element.propertyName ?? element.name).text),
      );
    }
    return (
      ts.isExportAssignment(candidate) &&
      ts.isIdentifier(candidate.expression) &&
      localNames.has(candidate.expression.text)
    );
  });
}

/** Imports and re-exports of types do not declare runtime values. */
function isTypeOnlyStatement(statement: ts.Statement): boolean {
  if (ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)) return true;
  if (ts.isModuleDeclaration(statement)) {
    return (
      Boolean(statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.DeclareKeyword)) &&
      statement.body !== undefined &&
      ts.isModuleBlock(statement.body) &&
      statement.body.statements.every(isTypeOnlyStatement)
    );
  }
  if (ts.isImportDeclaration(statement)) {
    const clause = statement.importClause;
    if (!clause) return false;
    if (clause.phaseModifier === ts.SyntaxKind.TypeKeyword) return true;
    const named = clause.namedBindings;
    return (
      !clause.name &&
      named !== undefined &&
      ts.isNamedImports(named) &&
      named.elements.length > 0 &&
      named.elements.every((element) => element.isTypeOnly)
    );
  }
  if (ts.isExportDeclaration(statement)) {
    if (statement.isTypeOnly) return true;
    return (
      statement.exportClause !== undefined &&
      ts.isNamedExports(statement.exportClause) &&
      statement.exportClause.elements.every((element) => element.isTypeOnly)
    );
  }
  return ts.isEmptyStatement(statement);
}

export const typeSchemaConstantsRule: Rule.RuleModule = {
  meta: {
    schema: [],
    type: "problem",
    docs: {
      description:
        "Require exported Zod schemas in schemas/ and only type declarations and type-only imports or exports in types/.",
    },
  },
  create(context) {
    const filename = path.resolve(context.filename);
    const relative = path.relative(sourceRootOf(context), filename);
    if (relative.startsWith("..") || path.isAbsolute(relative)) return {};
    const segments = relative.split(path.sep);
    const supportFolder = segments
      .slice(0, -1)
      .reverse()
      .find((segment) => segment === "schemas" || segment === "types");
    if (!supportFolder || /\.(?:test|spec)\.[cm]?[jt]sx?$/u.test(filename)) return {};

    return {
      Program() {
        const services = typedParserServices(context.sourceCode.parserServices);
        const source =
          services?.program.getSourceFile(filename) ??
          ts.createSourceFile(
            filename,
            context.sourceCode.text,
            ts.ScriptTarget.Latest,
            true,
            filename.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
          );
        if (supportFolder === "types") {
          for (const statement of source.statements) {
            if (isTypeOnlyStatement(statement)) continue;
            const start = source.getLineAndCharacterOfPosition(statement.getStart(source));
            context.report({
              loc: { line: start.line + 1, column: start.character },
              message:
                "types/ files must contain only TypeScript type declarations and type-only imports or exports. " +
                "See docs/next-codebase-guide/rules/types-and-schemas-rule.md",
            });
          }
          return;
        }
        const checker = services?.program.getTypeChecker();
        for (const statement of source.statements) {
          if (!isConstStatement(statement, source)) continue;
          for (const declaration of statement.declarationList.declarations) {
            if (
              checker &&
              declaration.initializer &&
              isZodSchemaType(checker.getTypeAtLocation(declaration), checker)
            ) {
              continue;
            }
            if (!isExportedConst(source, statement, declaration)) continue;
            const start = source.getLineAndCharacterOfPosition(declaration.getStart(source));
            const name = bindingNames(declaration.name).join(", ");
            const message =
              `${name} is exported but is not a Zod schema. Exported constants in schemas/ must be Zod-valued; ` +
              "keep supporting values private to this file or move shared values into their owning config or constants module. " +
              "See docs/next-codebase-guide/rules/types-and-schemas-rule.md";
            context.report({
              loc: { line: start.line + 1, column: start.character },
              message,
            });
          }
        }
      },
    };
  },
};
