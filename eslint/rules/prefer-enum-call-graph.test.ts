import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import tsParser from "@typescript-eslint/parser";
import { Linter } from "eslint";
import ts from "typescript";
import { afterAll, describe, expect, it } from "vitest";
import { ownedClosedValueSlots } from "../project/owned-value-slots";
import { preferEnumRule } from "./prefer-enum";

const project = mkdtempSync(path.join(tmpdir(), "pasika-enum-call-graph-"));
const sourceRoot = path.join(project, "src");
mkdirSync(sourceRoot, { recursive: true });

function addFile(name: string, content: string): string {
  const filename = path.join(sourceRoot, name);
  writeFileSync(filename, content, "utf8");
  return filename;
}

const acceptedFile = addFile(
  "known.ts",
  `
export {};

function greet(name: string) { return name; }
greet("Alice");
greet("Bob");

function multiply(value: number) { return value * 2; }
multiply(2);
multiply(3);

const friend = "Alice";
const other = "Bob";
const greetFriend = (name: string) => name;
greetFriend(friend);
greetFriend(other);

function aliased(name: string) { return name; }
const handler = aliased;
const finalHandler = handler;
finalHandler("Alice");
handler("Bob");
`,
);

const rejectedFile = addFile(
  "unknown.ts",
  `
export {};

const dynamic: string = Math.random() > 0.5 ? "Alice" : "Bob";
function dynamicArgument(name: string) { return name; }
dynamicArgument("Alice");
dynamicArgument("Bob");
dynamicArgument(dynamic);

function callbackUse(name: string) { return name; }
callbackUse("Alice");
callbackUse("Bob");
[1].map(() => callbackUse);

function aliasUse(name: string) { return name; }
aliasUse("Alice");
aliasUse("Bob");
const secondReference = aliasUse;
const returnedCallback = () => secondReference;
returnedCallback();

function singleValue(name: string) { return name; }
singleValue("Alice");
singleValue("Alice");

function allNamesAreSimilar(name: string) { return name; }
const nameOne = "Alice";
const nameTwo = "Bob";

function shadowed(name: string) { return name; }
shadowed("Alice");
{
  function shadowed(name: string) { return name; }
  shadowed("Bob");
}

function indirect(name: string) { return name; }
indirect("Alice");
indirect("Bob");
indirect.call(null, "Charlie");

const namedExpression = function recurse(name: string) {
  if (Math.random() > 0.5) return recurse(dynamic);
  return name;
};
namedExpression("Alice");
namedExpression("Bob");

function spreadCall(name: string) { return name; }
spreadCall("Alice");
spreadCall("Bob");
const parameters = ["Charlie"] as [string];
spreadCall(...parameters);

function aliasedDynamic(name: string) { return name; }
const dynamicHandler = aliasedDynamic;
dynamicHandler("Alice");
dynamicHandler("Bob");
dynamicHandler(dynamic);

let mutable = (name: string) => name;
mutable("Alice");
mutable("Bob");
mutable = (name: string) => name;

function singleMemberEnumAlreadyTyped(value: "a" | "b") { return value; }
singleMemberEnumAlreadyTyped("a");
singleMemberEnumAlreadyTyped("b");
`,
);

const exportedFile = addFile(
  "exported.ts",
  `
export function exportedFunction(name: string) { return name; }
exportedFunction("Alice");
exportedFunction("Bob");

export const exportedArrow = (name: string) => name;
exportedArrow("Alice");
exportedArrow("Bob");

function reexportedFunction(name: string) { return name; }
reexportedFunction("Alice");
reexportedFunction("Bob");
export { reexportedFunction };

function indirectlyExported(name: string) { return name; }
const publicAlias = indirectlyExported;
publicAlias("Alice");
publicAlias("Bob");
export { publicAlias };
`,
);

const scriptFile = addFile(
  "global.ts",
  `
function globalFunction(name: string) { return name; }
globalFunction("Alice");
globalFunction("Bob");
const globalArrow = (name: string) => name;
globalArrow("Alice");
globalArrow("Bob");
`,
);

const program = ts.createProgram([acceptedFile, rejectedFile, exportedFile, scriptFile], {
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.ESNext,
  strict: true,
  noEmit: true,
});

afterAll(() => {
  rmSync(project, { recursive: true, force: true });
});

void describe("A parameter, variable, or property MUST use a TypeScript `enum` when a static contract or exhaustive analysis of its usages establishes at least two distinct fixed values; an enum member MUST NOT be reused in a demonstrably incompatible semantic domain merely because its literal value matches.", () => {
  it("reports all static primitive alternatives, including numeric parameters and local const aliases", () => {
    const findings = ownedClosedValueSlots(program, sourceRoot).get(path.resolve(acceptedFile)) ?? [];
    expect(findings).toHaveLength(4);
    expect(findings.map((item) => item.message)).toEqual([
      expect.stringContaining("name receives multiple distinct fixed values"),
      expect.stringContaining("value receives multiple distinct fixed values"),
      expect.stringContaining("name receives multiple distinct fixed values"),
      expect.stringContaining("name receives multiple distinct fixed values"),
    ]);
    expect(findings.every((item) => item.line > 0 && item.column >= 0)).toBe(true);
  });

  it("skips dynamic, escaped, partially observed, shadowed, or non-primitive-type call graphs", () => {
    const findings = ownedClosedValueSlots(program, sourceRoot).get(path.resolve(rejectedFile)) ?? [];
    expect(findings).toHaveLength(0);
  });

  it("does not narrow exported APIs or top-level globals with potentially unknown consumers", () => {
    expect(ownedClosedValueSlots(program, sourceRoot).get(path.resolve(exportedFile)) ?? []).toHaveLength(0);
    expect(ownedClosedValueSlots(program, sourceRoot).get(path.resolve(scriptFile)) ?? []).toHaveLength(0);
  });

  it("reports the observed-value diagnostics through ESLint with a type-aware parser", () => {
    const tsconfig = path.join(project, "tsconfig.json");
    writeFileSync(
      tsconfig,
      JSON.stringify({
        compilerOptions: { strict: true, module: "ESNext", target: "ESNext", noEmit: true },
        include: ["src/**/*.ts"],
      }),
      "utf8",
    );
    const linter = new Linter({ configType: "flat", cwd: project });
    const findings = linter.verify(
      readFileSync(acceptedFile, "utf8"),
      [
        {
          files: ["**/*.ts"],
          languageOptions: {
            parser: tsParser,
            parserOptions: { project: tsconfig, tsconfigRootDir: project },
          },
          plugins: { pasika: { rules: { "prefer-enum": preferEnumRule } } },
          rules: { "pasika/prefer-enum": "error" },
        },
      ],
      { filename: acceptedFile },
    );
    expect(findings.map((finding) => finding.message)).toEqual([
      expect.stringContaining("parameter name receives multiple distinct fixed values"),
      expect.stringContaining("parameter value receives multiple distinct fixed values"),
      expect.stringContaining("parameter name receives multiple distinct fixed values"),
      expect.stringContaining("parameter name receives multiple distinct fixed values"),
    ]);
  });

  it("returns stable cached results for the same project", () => {
    expect(ownedClosedValueSlots(program, sourceRoot)).toBe(ownedClosedValueSlots(program, sourceRoot));
  });
});
