import path from "node:path";
import { projectFixture } from "../../rule-tester";
import { projectRule } from "../project-rule";
import { describe, tailwindRuleTester } from "./rule-tester";
import { themeTokenOrder } from "./theme-token-order";

const group = "/* Group: features/home/banner.tsx */";
const consumer = 'const styles = "bg-a bg-b shadow-a shadow-b badge";';

function check(css: string, errors: RegExp[] = [], output?: string, stylesheet = "app/styles/globals.css"): void {
  const sourceRoot = path.resolve("/__pasika_fixture__/src");
  const index = projectFixture(sourceRoot, { [stylesheet]: css, "features/home/banner.tsx": consumer });
  const filename = path.join(sourceRoot, stylesheet);
  const rule = projectRule(themeTokenOrder, () => index);
  tailwindRuleTester.run("theme-token-order", rule, {
    valid: errors.length === 0 ? [{ filename, code: css }] : [],
    invalid:
      errors.length > 0
        ? [{ filename, code: css, errors: errors.map((message) => ({ message })), ...(output ? { output } : {}) }]
        : [],
  });
}

void describe("CSS consumer group comments MUST immediately precede their first definition without blank lines, and consecutive @theme or :root declarations in the same group MUST NOT be separated by blank lines.", () => {
  const headingError = /A CSS consumer group comment must immediately precede its first definition/u;
  const declarationError = /CSS declarations in the same consumer group must not contain separating blank lines/u;

  check(
    `@theme inline {\n  ${group}\n\n  --color-a: red;\n  --color-b: blue;\n}`,
    [headingError],
    `@theme inline {\n  ${group}\n  --color-a: red;\n  --color-b: blue;\n}`,
  );

  check(
    `@theme inline {\n  ${group}\n  --color-a: red;\n\n  --color-b: blue;\n}`,
    [declarationError],
    `@theme inline {\n  ${group}\n  --color-a: red;\n  --color-b: blue;\n}`,
  );

  check(
    `@theme inline {\n  ${group}\n\n  --color-a: red;\n\n  --color-b: blue;\n}`,
    [headingError, declarationError],
    `@theme inline {\n  ${group}\n  --color-a: red;\n  --color-b: blue;\n}`,
  );

  check(
    `@theme inline {\n  ${group}\n  --shadow-a:\n    0 1px 2px red,\n    0 2px 4px blue;\n\n  --shadow-b: 0 4px 8px black;\n}`,
    [declarationError],
    `@theme inline {\n  ${group}\n  --shadow-a:\n    0 1px 2px red,\n    0 2px 4px blue;\n  --shadow-b: 0 4px 8px black;\n}`,
  );

  check(
    `@theme inline {\r\n  ${group}\r\n\r\n  --color-a: red;\r\n  --color-b: blue;\r\n}`,
    [headingError],
    `@theme inline {\r\n  ${group}\r\n  --color-a: red;\r\n  --color-b: blue;\r\n}`,
  );

  check(`${group}\n\n@utility badge { @apply block; }`, [headingError], `${group}\n@utility badge { @apply block; }`);

  check(
    `@theme inline {\n  ${group}\n\n  --color-a: red;\n}`,
    [headingError],
    `@theme inline {\n  ${group}\n  --color-a: red;\n}`,
    "app/styles/home.css",
  );

  // Whitespace surrounding independent groups, comments and nested constructs is meaningful.
  check(
    `@theme inline {\n  ${group}\n  --color-a: red;\n\n  /* Keep this note with the next token. */\n  --color-b: blue;\n}`,
  );
  check(`@theme inline {\n  ${group}\n  /* A note on the first token. */\n  --color-a: red;\n  --color-b: blue;\n}`);
  check(`@theme inline {\n  ${group}\n  --color-a: red;\n\n  /* A separate section. */\n  --color-b: blue;\n}`);
  check(`@theme inline {\n  ${group}\n  --color-a: red;\n  --color-b: blue;\n}`);
  check(
    `@theme inline {\n  ${group}\n  --color-a: var(--color-a);\n  --color-b: var(--color-b);\n}\n:root {\n  ${group}\n\n  --color-a: red;\n\n  --color-b: blue;\n}`,
    [headingError, declarationError],
    `@theme inline {\n  ${group}\n  --color-a: var(--color-a);\n  --color-b: var(--color-b);\n}\n:root {\n  ${group}\n  --color-a: red;\n  --color-b: blue;\n}`,
  );
});
