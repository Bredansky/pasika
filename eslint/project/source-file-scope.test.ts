import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { isProjectSourceFile } from "./source-file-scope";

describe("The semantic source index treats production, test, spec and mock modules identically.", () => {
  it("includes each source filename role but excludes declarations and other trees", () => {
    const project = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-source-scope-")));
    const root = path.join(project, "src");
    function source(relative: string): ts.SourceFile {
      return ts.createSourceFile(path.join(project, relative), "", ts.ScriptTarget.Latest, true);
    }
    for (const relative of [
      "src/features/auth/index.ts",
      "src/features/auth/options.test.ts",
      "src/features/auth/options.spec.ts",
      "src/features/auth/options.mock.ts",
      "src/features/auth/options.dom.test.tsx",
      "src/features/auth/options.spec.tsx",
      "src/features/auth/options.mock.tsx",
    ]) {
      expect(isProjectSourceFile(source(relative), root)).toBe(true);
    }
    expect(isProjectSourceFile(source("src/features/auth/types.d.ts"), root)).toBe(false);
    expect(isProjectSourceFile(source("src-sibling/features/auth/index.ts"), root)).toBe(false);
    expect(isProjectSourceFile(source("node_modules/example/index.ts"), root)).toBe(false);
  });
});
