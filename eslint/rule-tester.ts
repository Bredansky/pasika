/**
 * Shared RuleTester wiring for the rule fixture tests.
 *
 * Each `describe` title in a rule test is the exact text of the requirement the
 * case pins, which is how `pasika coverage` verifies that a requirement recorded
 * as lint-enforced has a test behind it.
 */
import path from "node:path";
import tsParser from "@typescript-eslint/parser";
import { Linter, RuleTester } from "eslint";
import { describe, it } from "vitest";
import { buildProjectIndex, type ProjectIndex } from "./project/index";

RuleTester.describe = describe;
RuleTester.it = it;

/**
 * A RuleTester that captures ESLint's `cwd` at run time.
 *
 * Parika's cross-file rules resolve `src/` against ESLint's `cwd` option
 * (`context.cwd`). ESLint's Linter captures that value once, in its constructor;
 * a plain RuleTester constructs its Linter eagerly at import time. Fixture tests
 * `chdir` to a temp tree *after* importing the harness, so a Linter born at
 * import time would have its `cwd` frozen to the wrong directory. Recreating the
 * Linter on every `run()` lets it read the current `process.cwd()` (our fixture
 * root) instead, matching how rules behave when ESLint is launched from the repo.
 */
export class CwdAwareRuleTester extends RuleTester {
  // The base RuleTester constructor creates this Linter; the public type omits it.
  declare linter: Linter;
  private readonly fixtureCwd: string | undefined;

  constructor(config: ConstructorParameters<typeof RuleTester>[0], fixtureCwd?: string) {
    super(config);
    this.fixtureCwd = fixtureCwd;
  }

  override run(...args: Parameters<RuleTester["run"]>): void {
    const [ruleName, rule, tests] = args;
    // A fresh Linter captures the current process.cwd() (our fixture root) on
    // every run, instead of the one frozen at import time before the chdir.
    this.linter = new Linter({ configType: "flat", cwd: this.fixtureCwd });
    super.run(ruleName, rule, tests);
  }
}

export function fixtureRuleTester(root?: string): CwdAwareRuleTester {
  return new CwdAwareRuleTester(
    {
      languageOptions: {
        parser: tsParser,
        ecmaVersion: 2022,
        sourceType: "module",
        parserOptions: {
          ecmaFeatures: { jsx: true },
        },
      },
    },
    root,
  );
}

export const ruleTester = fixtureRuleTester();

/** Absolute path inside the repository's notional `src/`, which the path-based rules resolve against. */
export function srcFile(relativePath: string): string {
  return path.resolve("src", relativePath);
}

/** Construct the same analysis input as production without creating files. */
export function projectFixture(
  sourceRoot: string,
  files: Readonly<Record<string, string>>,
  packageManifest?: string,
): ProjectIndex {
  return buildProjectIndex(
    sourceRoot,
    new Map(Object.entries(files).map(([name, code]) => [path.join(sourceRoot, name), code])),
    undefined,
    undefined,
    packageManifest,
  );
}

export { describe };
