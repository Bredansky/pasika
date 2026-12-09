import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import { getConstantDomains } from "./constant-domains";

// These fixtures build real TypeScript programs and can run alongside coverage workers.
vi.setConfig({ testTimeout: 20_000 });

function provenGroups(files: Record<string, string>, entry: string): string[][] {
  const project = mkdtempSync(path.join(tmpdir(), "pasika-contract-domains-"));
  const root = path.join(project, "src");
  try {
    const sources = Object.entries(files).map(([name, text]) => {
      const file = path.join(root, name);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, text);
      return file;
    });
    const program = ts.createProgram(sources, {
      strict: true,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.Preserve,
      types: [],
    });
    return (getConstantDomains(program, root).repeatedValues.get(path.join(root, entry)) ?? []).map((group) =>
      group.map((item) => item.name ?? JSON.stringify(item.value)),
    );
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
}

void describe("Semantic domains MUST come from TypeScript contracts or language-defined operators, not hardcoded API names.", () => {
  it("finds repetitions through an arbitrary named union contract, including across modules", () => {
    const groups = provenGroups(
      {
        "contracts.ts": 'export type Phase = "created" | "running"; export function transition(phase: Phase): void {}',
        "one.ts": 'import { transition } from "./contracts"; transition("created");',
        "two.ts": 'import { transition } from "./contracts"; transition("created");',
      },
      "one.ts",
    );
    expect(groups).toEqual([['"created"', '"created"']]);
  });

  it("treats unrelated named contracts with equal values as distinct domains", () => {
    const groups = provenGroups(
      {
        "contracts.ts":
          'export type Job = "ready" | "waiting"; export type Network = "ready" | "waiting"; export function job(x: Job): void {} export function network(x: Network): void {}',
        "one.ts": 'import { job } from "./contracts"; job("ready");',
        "two.ts": 'import { network } from "./contracts"; network("ready");',
      },
      "one.ts",
    );
    expect(groups).toEqual([]);
  });

  it("does not claim canonical ownership when one constant serves two independently declared contracts", () => {
    const groups = provenGroups(
      {
        "contracts.ts":
          'export type Job = "ready" | "waiting"; export type Connection = "ready" | "offline"; export declare function job(value: Job): void; export declare function connection(value: Connection): void;',
        "values.ts": 'export const sharedReady = "ready";',
        "consumer.ts":
          'import { job, connection } from "./contracts"; import { sharedReady } from "./values"; job(sharedReady); connection(sharedReady); job("ready"); connection("ready");',
      },
      "consumer.ts",
    );
    expect(groups).toEqual([]);
  });

  it("does not interpret API-looking property names and open strings as semantic contracts", () => {
    const groups = provenGroups(
      {
        "one.ts":
          'declare function perform(x: string): void; const config: { role: string; type: string; kind: string; key: string } = { role: "dialog", type: "file", kind: "captions", key: "shared" }; perform("shared"); void config;',
        "two.ts":
          'declare function perform(x: string): void; const config: { role: string; type: string; kind: string; key: string } = { role: "dialog", type: "file", kind: "captions", key: "shared" }; perform("shared"); void config;',
      },
      "one.ts",
    );
    expect(groups).toEqual([]);
  });

  it("recognizes typeof comparisons through the language operator but not other equal strings", () => {
    const groups = provenGroups(
      {
        "one.ts":
          'const extra = "function"; const value: unknown = {}; void extra; export const isFn = typeof value === "function";',
        "two.ts":
          'const extra = "function"; const value: unknown = {}; void extra; export const isFn = typeof value === "function";',
      },
      "one.ts",
    );
    expect(groups).toEqual([['"function"', '"function"']]);
  });

  it("recognizes contextual contracts on object literal properties without relying on property names", () => {
    const groups = provenGroups(
      {
        "contracts.ts": 'export interface Envelope { phase: "queued" | "running" }',
        "consumer.ts":
          'import type { Envelope } from "./contracts"; const one: Envelope = { phase: "queued" }; const two: Envelope = { phase: "queued" }; void one; void two;',
      },
      "consumer.ts",
    );
    expect(groups).toEqual([['"queued"', '"queued"']]);
  });

  it("does not invent a JSX domain when the compiler cannot resolve the destination contract", () => {
    const groups = provenGroups(
      {
        "contracts.ts": 'export type Mode = "compact" | "expanded"; export interface Props { mode: Mode }',
        "consumer.tsx":
          'import type { Props } from "./contracts"; declare function Widget(props: Props): any; export const view = <><Widget mode={"compact"} /><Widget mode={"compact"} /></>;',
      },
      "consumer.tsx",
    );
    expect(groups).toEqual([]);
  });

  it("resolves numeric literals with a sign through finite type contracts", () => {
    const groups = provenGroups(
      {
        "contracts.ts": "export type Priority = -1 | 0 | 1; export function schedule(value: Priority): void {}",
        "consumer.ts": 'import { schedule } from "./contracts"; schedule(-1); schedule(-1);',
      },
      "consumer.ts",
    );
    expect(groups).toEqual([["-1", "-1"]]);
  });

  it("recognizes optional alias contracts while excluding null and undefined from the value vocabulary", () => {
    const groups = provenGroups(
      {
        "contracts.ts":
          'export type Stage = "cold" | "warm"; export type OptionalStage = Stage | null | undefined; export function transition(value: OptionalStage): void {}',
        "consumer.ts": 'import { transition } from "./contracts"; transition("cold"); transition("cold");',
      },
      "consumer.ts",
    );
    expect(groups).toEqual([['"cold"', '"cold"']]);
  });

  it("recognizes constructor parameter contracts instead of only function-call parameters", () => {
    const groups = provenGroups(
      {
        "contracts.ts":
          'export type Action = "create" | "update"; export class Command { constructor(_action: Action) {} }',
        "consumer.ts": 'import { Command } from "./contracts"; new Command("create"); new Command("create");',
      },
      "consumer.ts",
    );
    expect(groups).toEqual([['"create"', '"create"']]);
  });

  it("recognizes both sides and all equality operators when typeof establishes the contract", () => {
    const groups = provenGroups(
      {
        "consumer.ts":
          'declare const value: unknown; export const checks = [typeof value === "undefined", "undefined" !== typeof value, typeof value == "undefined", "undefined" != typeof value];',
      },
      "consumer.ts",
    );
    expect(groups).toEqual([['"undefined"', '"undefined"', '"undefined"', '"undefined"']]);
  });

  it("does not infer browser storage contracts from names when key parameters are open strings", () => {
    const groups = provenGroups(
      {
        "consumer.ts":
          'declare const localStorage: { getItem(key: string): void; setItem(key: string, value: string): void }; localStorage.getItem("flag"); localStorage.setItem("flag", "on");',
      },
      "consumer.ts",
    );
    expect(groups).toEqual([]);
  });

  it("follows a named const and a direct literal into one independent contract", () => {
    const groups = provenGroups(
      {
        "contracts.ts": 'export type Scope = "public" | "private"; export function setScope(value: Scope): void {}',
        "consumer.ts":
          'import { setScope } from "./contracts"; const named = "public" as const; setScope(named); setScope("public");',
      },
      "consumer.ts",
    );
    expect(groups).toEqual([["named", '"public"']]);
  });

  it("follows named type aliases to the same contract without relying on similar type names", () => {
    const groups = provenGroups(
      {
        "contracts.ts":
          'export type Mode = "alpha" | "beta"; export type Alias = Mode; export function accept(value: Alias): void {}',
        "consumer.ts": 'import { accept } from "./contracts"; accept("alpha"); accept("alpha");',
      },
      "consumer.ts",
    );
    expect(groups).toEqual([['"alpha"', '"alpha"']]);
  });

  it("does not infer a finite contract from generic function inference or unrelated equal literals", () => {
    const groups = provenGroups(
      {
        "consumer.ts":
          'function identity<T extends string>(value: T): T { return value; } identity("same"); identity("same");',
      },
      "consumer.ts",
    );
    expect(groups).toEqual([]);
  });

  it("preserves a named contract through parenthesized generic type aliases", () => {
    const groups = provenGroups(
      {
        "contracts.ts":
          'export type Palette = "mint" | "plum"; export type Box<T> = T; export type Wrapped = Box<(Palette)>; export function choose(value: Wrapped): void {}',
        "consumer.ts": 'import { choose } from "./contracts"; choose("mint"); choose("mint");',
      },
      "consumer.ts",
    );
    expect(groups).toEqual([['"mint"', '"mint"']]);
  });

  it("uses an explicitly declared object type as the semantic owner of its properties", () => {
    const groups = provenGroups(
      {
        "contracts.ts": 'export type Packet = { code: "accept" | "reject" };',
        "consumer.ts":
          'import type { Packet } from "./contracts"; const one: Packet = { code: "accept" }; const two: Packet = { code: "accept" }; void one; void two;',
      },
      "consumer.ts",
    );
    expect(groups).toEqual([['"accept"', '"accept"']]);
  });

  it("resolves property contracts declared on a class rather than a type alias", () => {
    const groups = provenGroups(
      {
        "contracts.ts": 'export class Session { phase!: "loading" | "ready"; }',
        "consumer.ts":
          'import type { Session } from "./contracts"; const first: Session = { phase: "loading" }; const second: Session = { phase: "loading" }; void first; void second;',
      },
      "consumer.ts",
    );
    expect(groups).toEqual([['"loading"', '"loading"']]);
  });

  it("retains the canonical enum member as the owner of its usages", () => {
    const groups = provenGroups(
      {
        "contracts.ts":
          'export enum Movement { Left = "left", Right = "right" } export function move(value: Movement): void {}',
        "consumer.ts": 'import { Movement, move } from "./contracts"; move(Movement.Left); move(Movement.Left);',
      },
      "consumer.ts",
    );
    expect(groups).toEqual([]);
  });

  it("rejects a mixed literal and open number union as an independently proven finite vocabulary", () => {
    const groups = provenGroups(
      {
        "contracts.ts": 'export type Flexible = "left" | number; export function move(value: Flexible): void {}',
        "consumer.ts": 'import { move } from "./contracts"; move("left"); move("left");',
      },
      "consumer.ts",
    );
    expect(groups).toEqual([]);
  });

  it("recognizes a shared named contract across independent variable declarations", () => {
    const groups = provenGroups(
      {
        "consumer.ts":
          'type Quality = "draft" | "published"; const first: Quality = "draft"; const second: Quality = "draft"; void first; void second;',
      },
      "consumer.ts",
    );
    expect(groups).toEqual([["first", "second"]]);
  });

  it("does not guess at the property domain of a computed object key", () => {
    const groups = provenGroups(
      {
        "consumer.ts":
          'interface Outcome { signal: "yes" | "no" }; const key = "signal" as const; const a: Outcome = { [key]: "yes" }; const b: Outcome = { [key]: "yes" }; void a; void b;',
      },
      "consumer.ts",
    );
    expect(groups).toEqual([]);
  });

  it("does not invent a parameter contract for an argument with no matching parameter", () => {
    const groups = provenGroups(
      {
        "consumer.ts": 'declare function process(value: "accept" | "reject"): void; process("accept", "accept");',
      },
      "consumer.ts",
    );
    expect(groups).toEqual([]);
  });
});
