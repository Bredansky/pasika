import path from "node:path";
import ts from "typescript";

/** Type-check virtual sources with the real compiler, reading only its bundled standard library from disk. */
export function fixtureProgram(
  root: string,
  files: ReadonlyMap<string, string>,
  options: ts.CompilerOptions = {},
  rootNames: readonly string[] = [...files.keys()],
): ts.Program {
  const compilerOptions: ts.CompilerOptions = { types: [], ...options, noEmit: true };
  const host = ts.createCompilerHost(compilerOptions);
  const canonical = (file: string): string => host.getCanonicalFileName(path.resolve(root, file));
  const sources = new Map([...files].map(([file, text]) => [canonical(file), text]));
  const directories = new Set<string>();
  for (const file of sources.keys()) {
    let directory = path.dirname(file);
    while (!directories.has(directory)) {
      directories.add(directory);
      const parent = path.dirname(directory);
      if (parent === directory) break;
      directory = parent;
    }
  }
  const libraryRoot = canonical(path.dirname(host.getDefaultLibFileName(compilerOptions)));
  const isLibrary = (file: string): boolean => canonical(file).startsWith(libraryRoot + path.sep);
  const readFile = (file: string): string | undefined =>
    sources.get(canonical(file)) ?? (isLibrary(file) ? host.readFile(file) : undefined);

  return ts.createProgram({
    rootNames: [...rootNames],
    options: compilerOptions,
    host: {
      ...host,
      getCurrentDirectory: () => root,
      fileExists: (file) => sources.has(canonical(file)) || (isLibrary(file) && host.fileExists(file)),
      readFile,
      directoryExists: (directory) =>
        directories.has(canonical(directory)) ||
        ((canonical(directory) === libraryRoot || isLibrary(directory)) && host.directoryExists?.(directory) === true),
      getDirectories: (directory) =>
        [...directories]
          .filter((entry) => entry !== canonical(directory) && path.dirname(entry) === canonical(directory))
          .map((entry) => path.basename(entry)),
      realpath: (file) => path.resolve(root, file),
      writeFile: () => {
        throw new Error("The fixture compiler must never emit files");
      },
      getSourceFile: (file, languageVersion) => {
        const text = readFile(file);
        return text === undefined ? undefined : ts.createSourceFile(file, text, languageVersion, true);
      },
    },
  });
}
