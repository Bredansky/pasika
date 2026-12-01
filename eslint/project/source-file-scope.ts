import path from "node:path";
import type ts from "typescript";

/**
 * Collect every TS/JS module belonging to the linted project's src/ tree.
 * Filename roles (tests, specs, mocks, production) never alter rule coverage.
 * Declarations and files outside the source root are excluded.
 */
export function isProjectSourceFile(source: ts.SourceFile, sourceRoot: string): boolean {
  if (source.isDeclarationFile) return false;
  const relative = path.relative(path.resolve(sourceRoot), path.resolve(source.fileName));
  return relative !== "" && relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}
