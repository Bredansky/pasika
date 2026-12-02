import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import tsParser from "@typescript-eslint/parser";
import { vi } from "vitest";
import { CwdAwareRuleTester, describe } from "../rule-tester";
import { preferEnumRule } from "./prefer-enum";

vi.setConfig({ testTimeout: 45_000 });

const root = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-owned-enum-slots-")));
process.chdir(root);
writeFileSync(
  path.join(root, "tsconfig.json"),
  JSON.stringify({
    compilerOptions: { noEmit: true, target: "ES2022", module: "ESNext", moduleResolution: "Bundler" },
    include: ["src/**/*"],
  }),
);

function file(relative: string, code: string): { filename: string; code: string } {
  const filename = path.join(root, "src", relative);
  mkdirSync(path.dirname(filename), { recursive: true });
  writeFileSync(filename, code);
  return { filename, code };
}

const provedParameter = file(
  "features/status/update.ts",
  `const pending = "pending";
const completed = "completed";
export function updateStatus(status: string): number {
  switch (status) {
    case pending: return 1;
    case completed: return 2;
    default: throw new Error("Unknown status");
  }
}`,
);
const provedProperty = file(
  "features/card/card.ts",
  `interface CardProps { variant: string }
const primary = "primary";
const secondary = "secondary";
export function renderCard(props: CardProps): number {
  switch (props.variant) {
    case primary: return 1;
    case secondary: return 2;
    default: throw new Error("Unknown variant");
  }
}`,
);
const unclosedCalls = file(
  "features/greeting/greet.ts",
  `const alice = "Alice";
const bob = "Bob";
export function greet(name: string): string { return name; }
greet(alice);
greet(bob);
console.log(alice);
console.log(bob);`,
);
const uncheckedSwitch = file(
  "features/message/format.ts",
  `const first = "first";
const second = "second";
export function format(message: string): string {
  switch (message) {
    case first: return "one";
    case second: return "two";
  }
  return message;
}`,
);
const nonExhaustiveControlFlow = file(
  "features/mixed/check.ts",
  `const first = "first";
const second = "second";
export function check(input: string): number {
  if (input.length === 0) return 0;
  switch (input) {
    case first: return 1;
    case second: return 2;
    default: throw new Error("Unknown");
  }
}`,
);
const dynamicSwitch = file(
  "features/dynamic/check.ts",
  `const first = "first";
declare const another: string;
export function check(input: string): number {
  switch (input) {
    case first: return 1;
    case another: return 2;
    default: throw new Error("Unknown");
  }
}`,
);

const tester = new CwdAwareRuleTester({
  languageOptions: {
    parser: tsParser,
    ecmaVersion: 2022,
    sourceType: "module",
    parserOptions: { projectService: true, tsconfigRootDir: root },
  },
});

void describe("A project-owned value slot with a mechanically proven closed set of at least two alternatives MUST use a TypeScript `enum`; observed call values or naming patterns alone are insufficient.", () => {
  tester.run("prefer-enum: owned exhaustive slots", preferEnumRule, {
    valid: [unclosedCalls, uncheckedSwitch, dynamicSwitch, nonExhaustiveControlFlow],
    invalid: [
      {
        ...provedParameter,
        errors: [{ message: /Project-owned value slot status rejects all but multiple fixed alternatives/ }],
      },
      {
        ...provedProperty,
        errors: [{ message: /Project-owned value slot variant rejects all but multiple fixed alternatives/ }],
      },
    ],
  });
});
