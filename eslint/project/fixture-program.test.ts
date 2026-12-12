import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import tsParser from "@typescript-eslint/parser";
import { Linter } from "eslint";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import { preferEnumRule } from "../rules/prefer-enum";
import { fixtureProgram } from "./fixture-program";

// Full compiler diagnostics may exceed the default timeout under parallel coverage.
vi.setConfig({ testTimeout: 20_000 });

describe("in-memory TypeScript compiler host", () => {
  it("resolves virtual imports and real standard-library types without reading local repository files", () => {
    const root = path.resolve("/__pasika_fixture__");
    const entry = path.join(root, "src", "entry.ts");
    const dependency = path.join(root, "src", "dependency.ts");
    const realFile = path.resolve("eslint", "project", "index.ts");
    const files = new Map([
      [
        entry,
        'import { mode } from "./dependency"; export const result: PromiseSettledResult<typeof mode> = { status: "fulfilled", value: mode };',
      ],
      [dependency, 'export const mode = "ready";'],
    ]);
    const program = fixtureProgram(root, files, {
      strict: true,
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
    });
    expect(ts.getPreEmitDiagnostics(program)).toEqual([]);
    expect(program.getSourceFile(dependency)?.text).toBe(files.get(dependency));
    expect(
      program.getSourceFiles().some((source) => source.isDeclarationFile && source.fileName.includes("lib.es2022")),
    ).toBe(true);
    expect(program.getCompilerOptions().noEmit).toBe(true);
    const emitted: string[] = [];
    program.emit(undefined, (file) => {
      emitted.push(file);
    });
    expect(emitted).toEqual([]);
    const isolated = fixtureProgram(root, files, {}, [realFile]);
    expect(isolated.getSourceFile(realFile)).toBeUndefined();
    expect(isolated.getRootFileNames()).toEqual([realFile]);
  });

  it("discovers ambient type packages from virtual type roots", () => {
    const root = path.resolve("/__pasika_fixture__");
    const entry = path.join(root, "src", "entry.ts");
    const typeRoot = path.join(root, "node_modules", "@types");
    const declaration = path.join(typeRoot, "fixture", "index.d.ts");
    const program = fixtureProgram(
      root,
      new Map([
        [entry, 'export const mode: FixtureMode = "ready";'],
        [declaration, 'type FixtureMode = "ready" | "pending";'],
      ]),
      {
        types: ["*"],
        typeRoots: [typeRoot],
        strict: true,
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
      },
      [entry],
    );
    expect(
      ts
        .getPreEmitDiagnostics(program)
        .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")),
    ).toEqual([]);
    expect(program.getSourceFile(declaration)).toBeDefined();
  });

  it("matches the real ESLint project service for semantic rule diagnostics", () => {
    const root = mkdtempSync(path.join(tmpdir(), "pasika-parser-integration-"));
    try {
      const sourceRoot = path.join(root, "src");
      mkdirSync(sourceRoot);
      const filename = path.join(sourceRoot, "example.ts");
      const code = 'export {}; function greet(name: string) { return name; } greet("Alice"); greet("Bob");';
      writeFileSync(filename, code);
      writeFileSync(
        path.join(root, "tsconfig.json"),
        JSON.stringify({
          compilerOptions: {
            strict: true,
            noEmit: true,
            target: "ES2022",
            module: "ESNext",
            moduleResolution: "Bundler",
          },
          include: ["src/**/*.ts"],
        }),
      );
      const program = fixtureProgram(root, new Map([[filename, code]]), {
        strict: true,
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
      });
      const lint = (
        parserOptions: NonNullable<Linter.Config["languageOptions"]>["parserOptions"],
      ): Linter.LintMessage[] =>
        new Linter({ cwd: root }).verify(
          code,
          [
            {
              files: ["**/*.ts"],
              languageOptions: { parser: tsParser, parserOptions },
              plugins: { pasika: { rules: { "prefer-enum": preferEnumRule } } },
              rules: { "pasika/prefer-enum": "error" },
            },
          ],
          { filename },
        );
      const physical = lint({ projectService: true, tsconfigRootDir: root });
      expect(physical).toHaveLength(1);
      expect(physical[0]?.message).toContain("parameter name receives multiple distinct fixed values");
      expect(lint({ programs: [program], tsconfigRootDir: root })).toEqual(physical);
    } finally {
      rmSync(root, { force: true, recursive: true });
    }
  });
});
