import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import tsParser from "@typescript-eslint/parser";
import { CwdAwareRuleTester, describe } from "../rule-tester";
import { inlineSingleUseStaticDataRule } from "./inline-single-use-static-data";

const root = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-static-typed-")));
process.chdir(root);
writeFileSync(
  path.join(root, "tsconfig.json"),
  JSON.stringify({
    compilerOptions: { strict: true, target: "ES2022", module: "ESNext", moduleDetection: "force", skipLibCheck: true },
    include: ["src/**/*.ts"],
  }),
);

function file(relative: string, code: string): { filename: string; code: string } {
  const filename = path.join(root, "src", relative);
  mkdirSync(path.dirname(filename), { recursive: true });
  writeFileSync(filename, code);
  return { filename, code };
}

const typed = "interface CreateInput { id: number }";
const direct = "declare function create(input: CreateInput): void;";
const generic = "declare function create<T extends CreateInput>(input: T): void;";
const error = { message: /Inline the single-use static data/ };
const tester = new CwdAwareRuleTester({
  languageOptions: {
    parser: tsParser,
    ecmaVersion: 2022,
    sourceType: "module",
    parserOptions: { projectService: true, tsconfigRootDir: root },
  },
});

void describe("Non-exported constants holding side-effect-free, static data MUST be inlined at a proven transparent single-use data position when evaluation scope and typing are preserved, regardless of whether the source is a test, mock, or application module.", () => {
  tester.run("inline-single-use-static-data: typed contracts", inlineSingleUseStaticDataRule, {
    valid: [
      file("features/generic.ts", `${typed} ${generic} const input: CreateInput = { id: 1 }; create(input);`),
      file(
        "features/unknown.ts",
        `${typed} declare function create(input: unknown): void; const input: CreateInput = { id: 1 }; create(input);`,
      ),
      file(
        "features/alias.ts",
        `${typed} ${direct} const input: CreateInput = { id: 1 }; const alias = input; create(alias);`,
      ),
      file("features/no-contract.ts", `${typed} const input: CreateInput = { id: 1 }; consume(input);`),
      file(
        "features/mismatch.ts",
        `interface CreateInput { id: number } declare function create(input: { id: number; extra?: string }): void; const input: CreateInput = { id: 1 }; create(input);`,
      ),
    ],
    invalid: [
      {
        ...file("features/direct.ts", `${typed} ${direct} const input: CreateInput = { id: 1 }; create(input);`),
        errors: [error],
      },
      {
        ...file(
          "features/test-direct.test.ts",
          `${typed} ${direct} const input: CreateInput = { id: 1 }; create(input);`,
        ),
        errors: [error],
      },
    ],
  });
});
