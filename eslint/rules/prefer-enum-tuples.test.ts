import path from "node:path";
import tsParser from "@typescript-eslint/parser";
import ts from "typescript";
import { vi } from "vitest";
import { fixtureProgram } from "../project/fixture-program";
import { CwdAwareRuleTester, describe, fixtureRuleTester } from "../rule-tester";
import { preferEnumRule } from "./prefer-enum";

// Typed parser-service fixture initialization can exceed 5 seconds under CI coverage.
vi.setConfig({ testTimeout: 20_000 });

const root = path.resolve("/__pasika_fixture__");
const ruleTester = fixtureRuleTester(root);

const file = (relativePath: string): string => path.join(root, "src", relativePath);
const diagnostic =
  "A const tuple used as a named enum domain must be replaced with a TypeScript enum. See docs/next-codebase-guide/rules/constants-rule.md";

void describe("A reusable, closed set of two or more related string or numeric values MUST be represented by a TypeScript `enum`.", () => {
  ruleTester.run("prefer-enum: const tuple domain uses", preferEnumRule, {
    valid: [
      {
        code: 'const ordering = ["latest", "oldest"] as const; ordering.map((x) => x);',
        filename: file("utils/order.ts"),
      },
      { code: "const coordinates = [4, 12] as const;", filename: file("utils/coordinates.ts") },
      { code: 'const options = ["small", "large"] as const; buildSelect(options);', filename: file("ui/options.ts") },
      { code: 'const mixed = ["ready", false] as const; z.enum(mixed);', filename: file("schemas/mixed.ts") },
      { code: 'const singleton = ["only"] as const; z.enum(singleton);', filename: file("schemas/single.ts") },
      {
        code: 'enum Status { Pending = "pending", Stored = "stored" } z.enum(Status);',
        filename: file("schemas/status.ts"),
      },
      { code: 'z.enum(["pending", "stored"]);', filename: file("schemas/inline.ts") },
      {
        code: 'type First = (typeof ordering)[0]; const ordering = ["first", "second"] as const;',
        filename: file("types/first.ts"),
      },
      {
        code: 'const statuses = ["pending", "stored"] as const; unrelated(statuses);',
        filename: file("utils/other.ts"),
      },
    ],
    invalid: [
      {
        code: 'const statuses = ["pending", "stored", "failed"] as const; z.enum(statuses);',
        filename: file("schemas/statuses.ts"),
        errors: [{ message: diagnostic }],
      },
      {
        code: 'z.enum(statuses); const statuses = ["pending", "stored"] as const;',
        filename: file("schemas/statuses-later.ts"),
        errors: [{ message: diagnostic }],
      },
      {
        code: "const retryCounts = [1, 2, 3] as const; type RetryCount = (typeof retryCounts)[number];",
        filename: file("types/retries.ts"),
        errors: [{ message: diagnostic }],
      },
      {
        code: 'export const mediaKinds = ["image", "video"] as const; export type Kind = (typeof mediaKinds)[number];',
        filename: file("types/media.ts"),
        errors: [{ message: diagnostic }],
      },
      {
        code: 'const statuses = ["pending", "stored"] as const; z.enum(statuses); type Status = (typeof statuses)[number];',
        filename: file("schemas/both.ts"),
        errors: [{ message: diagnostic }],
      },
    ],
  });

  // An imported tuple, including one re-exported through a constants barrel,
  // is the real-world M02 pattern. Typed parser services resolve that symbol.
  const files = new Map<string, string>();
  files.set(
    file("constants/media-statuses.ts"),
    'export const mediaStatuses = ["pending", "stored", "too_large"] as const;',
  );
  files.set(file("constants/index.ts"), 'export { mediaStatuses } from "./media-statuses";');

  const importSchema = 'import { mediaStatuses } from "../constants"; const schema = z.enum(mediaStatuses);';
  const importAliasedSchema =
    'import { mediaStatuses as statuses } from "../constants"; const schema = z.enum(statuses);';
  const importedType =
    'import { mediaStatuses } from "../constants"; export type Status = (typeof mediaStatuses)[number];';
  const harmlessImport = 'import { mediaStatuses } from "../constants"; mediaStatuses.map((status) => status);';
  files.set(file("schemas/imported.ts"), importSchema);
  files.set(file("schemas/aliased.ts"), importAliasedSchema);
  files.set(file("types/imported.ts"), importedType);
  files.set(file("schemas/harmless.ts"), harmlessImport);

  const program = fixtureProgram(root, files, {
    strict: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
  });
  const typedTester = new CwdAwareRuleTester(
    {
      languageOptions: {
        parser: tsParser,
        ecmaVersion: 2022,
        sourceType: "module",
        parserOptions: { programs: [program], tsconfigRootDir: root },
      },
    },
    root,
  );

  typedTester.run("prefer-enum: imported domain tuples", preferEnumRule, {
    valid: [{ code: harmlessImport, filename: file("schemas/harmless.ts") }],
    invalid: [
      { code: importSchema, filename: file("schemas/imported.ts"), errors: [{ message: diagnostic }] },
      { code: importAliasedSchema, filename: file("schemas/aliased.ts"), errors: [{ message: diagnostic }] },
      { code: importedType, filename: file("types/imported.ts"), errors: [{ message: diagnostic }] },
    ],
  });
});
