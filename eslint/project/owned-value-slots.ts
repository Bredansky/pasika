/**
 * Detect project-owned primitive parameters backed by a finite set of values.
 * A first-statement exhaustive switch proves an explicit runtime restriction;
 * alternatively, a complete trace of direct calls and local const aliases
 * with only static arguments proves the observed values. Unknown uses and
 * dynamic calls invalidate the proof.
 * Never report third-party or platform declarations.
 *
 * @see docs/next-codebase-guide/rules/constants-rule.md
 */
import path from "node:path";
import ts from "typescript";
import { isProjectSourceFile } from "./source-file-scope";

export interface OwnedValueSlotFinding {
  line: number;
  column: number;
  message: string;
}

const cache = new WeakMap<ts.Program, Map<string, Map<string, OwnedValueSlotFinding[]>>>();

function originalSymbol(checker: ts.TypeChecker, node: ts.Node): ts.Symbol | undefined {
  const symbol = checker.getSymbolAtLocation(node);
  return symbol?.flags === ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
}

function unwrap(node: ts.Expression): ts.Expression {
  let value = node;
  while (ts.isParenthesizedExpression(value) || ts.isAsExpression(value) || ts.isSatisfiesExpression(value)) {
    value = value.expression;
  }
  return value;
}

function staticValue(
  expression: ts.Expression,
  checker: ts.TypeChecker,
  seen = new Set<ts.Symbol>(),
): string | number | undefined {
  const node = unwrap(expression);
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text.replaceAll("_", ""));
  if (ts.isPrefixUnaryExpression(node) && ts.isNumericLiteral(node.operand)) {
    if (node.operator === ts.SyntaxKind.MinusToken) return -Number(node.operand.text);
    if (node.operator === ts.SyntaxKind.PlusToken) return Number(node.operand.text);
  }
  if (!ts.isIdentifier(node) && !ts.isPropertyAccessExpression(node)) return undefined;
  const symbol = originalSymbol(checker, ts.isPropertyAccessExpression(node) ? node.name : node);
  if (!symbol || seen.has(symbol)) return undefined;
  seen.add(symbol);
  const declaration = symbol.valueDeclaration;
  if (declaration && ts.isEnumMember(declaration)) return checker.getConstantValue(declaration);
  if (
    declaration &&
    ts.isVariableDeclaration(declaration) &&
    ts.isVariableDeclarationList(declaration.parent) &&
    declaration.parent.flags === ts.NodeFlags.Const &&
    declaration.initializer
  ) {
    return staticValue(declaration.initializer, checker, seen);
  }
  return undefined;
}

function ownedPrimitiveSlot(
  expression: ts.Expression,
  checker: ts.TypeChecker,
  root: string,
): ts.ParameterDeclaration | ts.PropertySignature | ts.PropertyDeclaration | undefined {
  const node = unwrap(expression);
  const target = ts.isPropertyAccessExpression(node) ? node.name : node;
  if (!ts.isIdentifier(target)) return undefined;
  const declaration = originalSymbol(checker, target)?.valueDeclaration;
  if (
    !declaration ||
    !(ts.isParameter(declaration) || ts.isPropertySignature(declaration) || ts.isPropertyDeclaration(declaration)) ||
    !declaration.type ||
    (declaration.type.kind !== ts.SyntaxKind.StringKeyword && declaration.type.kind !== ts.SyntaxKind.NumberKeyword) ||
    !isProjectSourceFile(declaration.getSourceFile(), root)
  ) {
    return undefined;
  }
  return declaration;
}

function defaultThrows(statement: ts.SwitchStatement): boolean {
  const fallback = statement.caseBlock.clauses.find(ts.isDefaultClause);
  if (!fallback) return false;
  const first = fallback.statements[0];
  if (!first) return false;
  if (ts.isThrowStatement(first)) return true;
  if (!ts.isBlock(first) || first.statements.length !== 1) return false;
  const nested = first.statements[0];
  return nested !== undefined && ts.isThrowStatement(nested);
}

function build(program: ts.Program, root: string): Map<string, OwnedValueSlotFinding[]> {
  const checker = program.getTypeChecker();
  const findings = new Map<string, OwnedValueSlotFinding[]>();
  const reported = new Set<ts.Node>();

  function visit(node: ts.Node): void {
    // Only an unconditional, first-statement switch proves that no other
    // values can escape through earlier returns or conditional branches.
    if (ts.isSwitchStatement(node)) {
      const parentBlock = node.parent;
      if (ts.isBlock(parentBlock) && parentBlock.statements[0] === node) {
        const functionOwner = parentBlock.parent;
        const firstUnconditionalSwitch =
          (ts.isFunctionDeclaration(functionOwner) ||
            ts.isFunctionExpression(functionOwner) ||
            ts.isArrowFunction(functionOwner) ||
            ts.isMethodDeclaration(functionOwner)) &&
          functionOwner.body === parentBlock;
        if (firstUnconditionalSwitch && defaultThrows(node)) {
          const declaration = ownedPrimitiveSlot(node.expression, checker, root);
          if (declaration && !reported.has(declaration)) {
            const cases = node.caseBlock.clauses.filter(ts.isCaseClause);
            const values = cases.map((entry) => staticValue(entry.expression, checker));
            if (
              cases.length >= 2 &&
              values.every((value) => typeof value === "string" || typeof value === "number") &&
              new Set(values.map((value) => JSON.stringify([typeof value, value]))).size >= 2
            ) {
              reported.add(declaration);
              const source = declaration.getSourceFile();
              const name = declaration.name.getText(source);
              const at = declaration.type ?? declaration;
              const location = source.getLineAndCharacterOfPosition(at.getStart(source));
              const file = path.resolve(source.fileName);
              const entries = findings.get(file) ?? [];
              entries.push({
                line: location.line + 1,
                column: location.character,
                message: `Project-owned value slot ${name} rejects all but multiple fixed alternatives. Replace its broad string/number contract with an enum. See docs/next-codebase-guide/rules/constants-rule.md`,
              });
              findings.set(file, entries);
            }
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  }

  for (const source of program.getSourceFiles()) {
    if (isProjectSourceFile(source, root)) visit(source);
  }
  return findings;
}

/**
 * A local function's parameter can be narrowed when all reachable calls,
 * including calls through stable local const aliases, use static arguments.
 * Exports, unresolved callbacks and dynamic arguments invalidate the proof.
 * Only explicitly typed primitive parameters are eligible.
 */
function observedCallValueSlots(program: ts.Program, root: string): Map<string, OwnedValueSlotFinding[]> {
  const checker = program.getTypeChecker();
  interface Candidate {
    declaration: ts.ParameterDeclaration;
    index: number;
    values: Set<string>;
    callCount: number;
    escaped: boolean;
    declarationName: ts.Identifier;
  }
  const candidates = new Map<ts.Symbol, Candidate[]>();

  for (const source of program.getSourceFiles()) {
    if (!isProjectSourceFile(source, root)) continue;

    function collect(node: ts.Node): void {
      let name: ts.Identifier | undefined;
      let fn: ts.FunctionLikeDeclarationBase | undefined;
      if (ts.isFunctionDeclaration(node) && node.name && node.body && !node.asteriskToken) {
        name = node.name;
        fn = node;
      } else if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.initializer &&
        ts.isVariableDeclarationList(node.parent) &&
        node.parent.flags === ts.NodeFlags.Const &&
        (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer)) &&
        !node.initializer.asteriskToken &&
        (!ts.isFunctionExpression(node.initializer) || !node.initializer.name)
      ) {
        name = node.name;
        fn = node.initializer;
      }

      if (name && fn && !fn.typeParameters?.length) {
        const owner = ts.isFunctionDeclaration(node) ? node : node.parent.parent;
        const directlyExported =
          ts.canHaveModifiers(owner) &&
          (ts.getModifiers(owner)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) ?? false);
        // An unexported top-level name in a script (rather than a module)
        // is global, so callers outside the program may still reference it.
        const globalScript =
          !ts.isExternalModule(source) &&
          (ts.isSourceFile(node.parent) ||
            (ts.isVariableDeclaration(node) &&
              ts.isVariableStatement(node.parent.parent) &&
              ts.isSourceFile(node.parent.parent.parent)));
        const symbol = originalSymbol(checker, name);
        const sourceSymbol = checker.getSymbolAtLocation(source);
        const publiclyExported =
          symbol !== undefined &&
          sourceSymbol !== undefined &&
          checker.getExportsOfModule(sourceSymbol).some((entry) => {
            const original = entry.flags === ts.SymbolFlags.Alias ? checker.getAliasedSymbol(entry) : entry;
            return original === symbol;
          });

        if (symbol && !directlyExported && !publiclyExported && !globalScript && symbol.declarations?.length === 1) {
          const slots = fn.parameters.flatMap((parameter, index) => {
            if (
              !ts.isIdentifier(parameter.name) ||
              !parameter.type ||
              (parameter.type.kind !== ts.SyntaxKind.StringKeyword &&
                parameter.type.kind !== ts.SyntaxKind.NumberKeyword) ||
              parameter.questionToken ||
              parameter.initializer ||
              parameter.dotDotDotToken
            ) {
              return [];
            }
            return [
              {
                declaration: parameter,
                index,
                values: new Set<string>(),
                callCount: 0,
                escaped: false,
                declarationName: name,
              },
            ];
          });
          if (slots.length > 0) candidates.set(symbol, slots);
        }
      }
      ts.forEachChild(node, collect);
    }
    collect(source);
  }

  // A const alias preserves a function's identity. Follow chains of local
  // aliases, but only when their declarations cannot expose or reassign it.
  // Any other reference to the function or one of its aliases invalidates
  // the complete-call proof.
  const possibleAliases: {
    symbol: ts.Symbol;
    name: ts.Identifier;
    target: ts.Symbol;
    initializer: ts.Identifier;
  }[] = [];
  for (const source of program.getSourceFiles()) {
    if (!isProjectSourceFile(source, root)) continue;
    function collectAliases(node: ts.Node): void {
      if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.initializer &&
        ts.isVariableDeclarationList(node.parent) &&
        node.parent.flags === ts.NodeFlags.Const
      ) {
        const initializer = unwrap(node.initializer);
        const owner = node.parent.parent;
        const directlyExported =
          ts.canHaveModifiers(owner) &&
          (ts.getModifiers(owner)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) ?? false);
        if (ts.isIdentifier(initializer) && !directlyExported) {
          const symbol = originalSymbol(checker, node.name);
          const target = originalSymbol(checker, initializer);
          if (symbol && target && symbol !== target && symbol.declarations?.length === 1) {
            possibleAliases.push({ symbol, name: node.name, target, initializer });
          }
        }
      }
      ts.forEachChild(node, collectAliases);
    }
    collectAliases(source);
  }

  const tracedSymbols = new Map<ts.Symbol, Candidate[]>(candidates);
  const knownAliasDeclarations = new Set<ts.Identifier>();
  const knownAliasInitializers = new Set<ts.Identifier>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const alias of possibleAliases) {
      const slots = tracedSymbols.get(alias.target);
      if (!slots || tracedSymbols.has(alias.symbol)) continue;
      tracedSymbols.set(alias.symbol, slots);
      knownAliasDeclarations.add(alias.name);
      knownAliasInitializers.add(alias.initializer);
      changed = true;
    }
  }

  const tracedNames = new Set([...candidates.values()].map((slots) => slots[0]?.declarationName.text));
  for (const declaration of knownAliasDeclarations) tracedNames.add(declaration.text);

  for (const source of program.getSourceFiles()) {
    if (!isProjectSourceFile(source, root)) continue;

    function visit(node: ts.Node): void {
      if (ts.isIdentifier(node) && tracedNames.has(node.text)) {
        const symbol = originalSymbol(checker, node);
        const slots = symbol ? tracedSymbols.get(symbol) : undefined;
        if (
          slots &&
          slots[0]?.declarationName !== node &&
          !knownAliasDeclarations.has(node) &&
          !knownAliasInitializers.has(node)
        ) {
          const parent = node.parent;
          if (ts.isCallExpression(parent) && parent.expression === node) {
            for (const slot of slots) {
              slot.callCount++;
              const argument = parent.arguments[slot.index];
              if (!argument || ts.isSpreadElement(argument)) {
                slot.escaped = true;
                continue;
              }
              const value = staticValue(argument, checker);
              const type = slot.declaration.type?.kind === ts.SyntaxKind.StringKeyword ? "string" : "number";
              if (typeof value !== type) {
                slot.escaped = true;
              } else {
                slot.values.add(JSON.stringify([type, value]));
              }
            }
          } else {
            // Callback passing, returning, exporting and dynamic invocation
            // prevent us from claiming that every possible call is known.
            for (const slot of slots) slot.escaped = true;
          }
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }

  const findings = new Map<string, OwnedValueSlotFinding[]>();
  for (const slots of candidates.values()) {
    for (const slot of slots) {
      if (slot.escaped || slot.callCount < 2 || slot.values.size < 2) continue;
      const declaration = slot.declaration;
      const source = declaration.getSourceFile();
      const position = source.getLineAndCharacterOfPosition((declaration.type ?? declaration).getStart(source));
      const filename = path.resolve(source.fileName);
      const existing = findings.get(filename) ?? [];
      existing.push({
        line: position.line + 1,
        column: position.character,
        message: `Project-owned parameter ${declaration.name.getText(source)} receives multiple distinct fixed values at every known call site. Use a TypeScript enum for its string/number contract. See docs/next-codebase-guide/rules/constants-rule.md`,
      });
      findings.set(filename, existing);
    }
  }
  return findings;
}

export function ownedClosedValueSlots(program: ts.Program, sourceRoot: string): Map<string, OwnedValueSlotFinding[]> {
  const root = path.resolve(sourceRoot);
  const roots = cache.get(program) ?? new Map<string, Map<string, OwnedValueSlotFinding[]>>();
  const existing = roots.get(root);
  if (existing) return existing;
  const result = build(program, root);
  for (const [file, observed] of observedCallValueSlots(program, root)) {
    const current = result.get(file) ?? [];
    const positions = new Set(current.map((finding) => `${String(finding.line)}:${String(finding.column)}`));
    current.push(...observed.filter((finding) => !positions.has(`${String(finding.line)}:${String(finding.column)}`)));
    result.set(file, current);
  }
  roots.set(root, result);
  cache.set(program, roots);
  return result;
}
