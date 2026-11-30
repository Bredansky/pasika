import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, ruleTester } from "../rule-tester";
import { repeatedSemanticLiteralRule } from "./repeated-semantic-literal";

const root = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-all-source-literals-")));
process.chdir(root);

function file(relative: string, code: string): { filename: string; code: string } {
  const filename = path.join(root, relative);
  mkdirSync(path.dirname(filename), { recursive: true });
  writeFileSync(filename, code);
  return { filename, code };
}

const canonical = file("src/constants/text-format.ts", 'export const emptyText = "";');
const duplicates = [
  "src/features/mocks/utils/ai-text-edit-mock.ts",
  "src/features/editor/editor.test.ts",
  "src/features/editor/editor.spec.tsx",
  "src/features/editor/editor.mock.ts",
  "src/features/editor/__tests__/fixture.ts",
  "src/features/editor/__mocks__/fixture.ts",
  "src/features/editor/fixtures/text.ts",
].map((relative) => file(relative, 'const emptyText = ""; use(emptyText);'));
const reused = file(
  "src/features/mocks/utils/reused.ts",
  'import { emptyText } from "../../../constants/text-format"; use(emptyText);',
);
const outside = file("tests/outside.test.ts", 'const emptyText = ""; use(emptyText);');

void describe("Equal string or numeric values MUST reuse one canonical definition when their shared semantic domain is proven; equality alone does not establish reuse.", () => {
  ruleTester.run("repeated-semantic-literal: independent source files", repeatedSemanticLiteralRule, {
    valid: [canonical, reused, outside],
    invalid: duplicates.map((entry) => ({
      ...entry,
      errors: [{ message: /Reuse emptyText from src\/constants\/text-format\.ts/ }],
    })),
  });
});
