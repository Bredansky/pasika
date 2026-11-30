import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import tsParser from "@typescript-eslint/parser";
import { vi } from "vitest";
import { CwdAwareRuleTester, describe } from "../rule-tester";
import { repeatedSemanticLiteralRule } from "./repeated-semantic-literal";

vi.setConfig({ testTimeout: 20_000 });
const zod = path.resolve("node_modules/zod/index.d.cts");
const root = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-test-enum-reuse-")));
process.chdir(root);
function file(name: string, code: string): { filename: string; code: string } {
  const filename = path.join(root, "src", name);
  mkdirSync(path.dirname(filename), { recursive: true });
  writeFileSync(filename, code);
  return { filename, code };
}
writeFileSync(
  path.join(root, "tsconfig.json"),
  JSON.stringify({
    compilerOptions: {
      strict: true,
      target: "ES2022",
      module: "ESNext",
      moduleResolution: "Bundler",
      paths: { zod: [zod] },
      skipLibCheck: true,
    },
    include: ["src/**/*.ts"],
  }),
);
file("constants/platform.ts", 'export enum PlatformEnum { Instagram = "instagram", Telegram = "telegram" }');
file("constants/format.ts", 'export enum FormatEnum { Post = "post_45", Reel = "reel" }');
file(
  "schemas/row.ts",
  [
    'import { z } from "zod";',
    'import { PlatformEnum } from "../constants/platform";',
    'import { FormatEnum } from "../constants/format";',
    "export const schema = z.object({ platform: z.enum(PlatformEnum), targets: z.array(z.enum(PlatformEnum)), format: z.enum(FormatEnum), otherFormat: z.enum(FormatEnum), openFormat: z.string(), transformed: z.string().transform(() => PlatformEnum.Instagram), note: z.string(), id: z.number() });",
  ].join("\n"),
);
const schemaImport = 'import { schema } from "../schemas/row";';
const platformImport = 'import { PlatformEnum } from "../constants/platform";';
const formatImport = 'import { FormatEnum } from "../constants/format";';
const tester = new CwdAwareRuleTester({
  languageOptions: {
    parser: tsParser,
    ecmaVersion: 2022,
    sourceType: "module",
    parserOptions: { projectService: true, tsconfigRootDir: root },
  },
});
const instagram = { message: /Reuse PlatformEnum.Instagram/ };
const post = { message: /Reuse FormatEnum.Post/ };

void describe("Equal string or numeric values MUST reuse one canonical definition when their shared semantic domain is proven; equality alone does not establish reuse.", () => {
  tester.run("repeated-semantic-literal: test enum reuse", repeatedSemanticLiteralRule, {
    valid: [
      file(
        "features/reused.test.ts",
        [
          schemaImport,
          platformImport,
          formatImport,
          'const cases = [{ schema, validRow: { platform: PlatformEnum.Instagram, targets: [PlatformEnum.Instagram], format: FormatEnum.Post, otherFormat: FormatEnum.Post, openFormat: "post_45", transformed: "instagram", note: "instagram", id: 42 } }];',
        ].join("\n"),
      ),
      file(
        "features/invalid.test.ts",
        [
          schemaImport,
          'const invalid = "not-a-platform";',
          'const cases = [{ schema, validRow: { platform: invalid, note: "instagram" }, wrongTypeRow: { platform: 42 }, badEnumRow: { platform: "instagram" } }];',
        ].join("\n"),
      ),
      file(
        "features/untyped.test.ts",
        [
          "const schema = { safeParse: () => true };",
          'const value = "instagram"; const cases = [{ schema, validRow: { platform: value, note: value } }];',
          "const email = 42; const messageId = 42; use(email, messageId);",
        ].join("\n"),
      ),
      file(
        "features/explicit-wire.test.ts",
        [schemaImport, 'schema.safeParse({ platform: "instagram", format: "post_45" });'].join("\n"),
      ),
    ],
    invalid: [
      {
        ...file(
          "features/typed-source.ts",
          [platformImport, 'const platform = "instagram"; const row: { platform: PlatformEnum } = { platform };'].join(
            "\n",
          ),
        ),
        errors: [instagram],
      },
      {
        ...file(
          "features/duplicate.test.ts",
          [
            schemaImport,
            'const platform = "instagram"; const target = "instagram"; const format = "post_45"; const otherFormat = "post_45";',
            'const cases = [{ schema, validRow: { platform, targets: [target], format, otherFormat, openFormat: "post_45", transformed: "instagram", note: "instagram", id: 42 } }];',
          ].join("\n"),
        ),
        errors: [instagram, instagram, post, post],
      },
      {
        ...file(
          "features/raw.test.ts",
          [schemaImport, 'const cases = [{ schema, validRow: { platform: "instagram", format: "post_45" } }];'].join(
            "\n",
          ),
        ),
        errors: [instagram, post],
      },
      {
        ...file(
          "features/typed.test.ts",
          [
            platformImport,
            'const platform = "instagram"; const fixture: { platform: PlatformEnum } = { platform };',
          ].join("\n"),
        ),
        errors: [instagram],
      },
    ],
  });
});
