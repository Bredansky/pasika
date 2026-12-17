import ts from "typescript";

/** Use the schema's real Zod base type, not a hardcoded method or factory vocabulary. */
export function isZodSchemaType(type: ts.Type, checker: ts.TypeChecker, visited = new Set<ts.Type>()): boolean {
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
