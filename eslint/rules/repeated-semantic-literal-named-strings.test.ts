import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, ruleTester } from "../rule-tester";
import { repeatedSemanticLiteralRule } from "./repeated-semantic-literal";

const root = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-repeated-named-strings-")));
process.chdir(root);

function file(relative: string, code: string): { filename: string; code: string } {
  const filename = path.join(root, "src", relative);
  mkdirSync(path.dirname(filename), { recursive: true });
  writeFileSync(filename, code);
  return { filename, code };
}

const first = file("features/home/empty-text.ts", 'const emptyText = ""; use(emptyText);');
const second = file("features/editor/empty-text.ts", 'const emptyText = ""; use(emptyText);');
const shortA = file("features/editor/short-a.ts", 'const tinyModeMarker = "x"; use(tinyModeMarker);');
const shortB = file("features/editor/short-b.ts", 'const tinyModeMarker = "x"; use(tinyModeMarker);');
const localDuplicates = file(
  "features/home/local-blanks.ts",
  'function a() { const localBlank = ""; use(localBlank); }\nfunction b() { const localBlank = ""; use(localBlank); }',
);
const wrappedA = file("features/home/wrapped-a.ts", 'const sharedBlank = "" as const; use(sharedBlank);');
const wrappedB = file("features/editor/wrapped-b.ts", "const sharedBlank = ``; use(sharedBlank);");
const tsxA = file(
  "features/home/card.tsx",
  'const emptyCardLabel = ""; export function Card() { return <span>{emptyCardLabel}</span>; }',
);
const tsxB = file(
  "features/editor/card.tsx",
  'const emptyCardLabel = ""; export function Card() { return <span>{emptyCardLabel}</span>; }',
);
const semanticA = file("features/editor/semantic-a.ts", 'const eventName = "draft:created"; use(eventName);');
const semanticB = file("features/editor/semantic-b.ts", 'const eventName = "draft:created"; use(eventName);');
const canonical = file("constants/text.ts", 'export const canonicalBlank = "\\t";');
const redundantCanonical = file(
  "features/home/redundant-blank.ts",
  'const otherCanonicalName = "\\t"; use(otherCanonicalName);',
);
const unrelatedA = file("features/home/unrelated-a.ts", 'const emptyPrompt = ""; use(emptyPrompt);');
const unrelatedB = file("features/editor/unrelated-b.ts", 'const emptyCaption = ""; use(emptyCaption);');
const genericA = file("features/home/generic-a.ts", 'const value = ""; use(value);');
const genericB = file("features/editor/generic-b.ts", 'const value = ""; use(value);');
const differentA = file("features/home/different-a.ts", 'const uniqueIndicator = "q"; use(uniqueIndicator);');
const differentB = file("features/editor/different-b.ts", 'const uniqueIndicator = "z"; use(uniqueIndicator);');
const mutable = file("features/editor/mutable.ts", 'let emptyText = ""; use(emptyText);');
const fixture = file("features/home/example.test.ts", 'const emptyText = ""; use(emptyText);');

const newlineA = file("features/home/newline.ts", 'const newline = "\\n"; use(newline);');
const newlineB = file("features/editor/newline.ts", 'const lineBreak = "\\n"; use(lineBreak);');

void describe("Equal strings without proven common semantics MUST NOT force reuse.", () => {
  ruleTester.run("repeated-semantic-literal", repeatedSemanticLiteralRule, {
    valid: [
      canonical,
      differentA,
      differentB,
      mutable,
      second,
      localDuplicates,
      wrappedA,
      wrappedB,
      tsxA,
      tsxB,
      unrelatedA,
      unrelatedB,
      genericA,
      genericB,
      newlineA,
      newlineB,
      redundantCanonical,
    ],
    invalid: [
      ...[first, fixture].map((entry) => ({
        ...entry,
        errors: [{ message: /emptyText has the same value in 2 files under features\/home/ }],
      })),
      ...[shortA, shortB].map((entry) => ({
        ...entry,
        errors: [{ message: /tinyModeMarker has the same value in 2 files under features\/editor/ }],
      })),
      ...[semanticA, semanticB].map((entry) => ({
        ...entry,
        errors: [{ message: /eventName has the same value in 2 files under features\/editor/ }],
      })),
    ],
  });
});
