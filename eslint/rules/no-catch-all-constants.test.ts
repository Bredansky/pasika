import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import tsParser from "@typescript-eslint/parser";
import { Linter } from "eslint";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import { clearProjectIndex } from "../project/index";
import { noCatchAllConstantsRule } from "./no-catch-all-constants";
import { repeatedNumericValueRule } from "./repeated-numeric-value";
import { repeatedSemanticLiteralRule } from "./repeated-semantic-literal";

// Each fixture creates a real TypeScript program; CI workers may be contended.
vi.setConfig({ testTimeout: 20_000 });

function lint(files: Record<string, string>, entry: string, rule = noCatchAllConstantsRule, typed = true): string[] {
  const root = mkdtempSync(path.join(tmpdir(), "pasika-domains-"));
  try {
    const names = Object.entries(files).map(([relative, code]) => {
      const file = path.join(root, "src", relative);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, code);
      return file;
    });
    const program = ts.createProgram(names, {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      jsx: ts.JsxEmit.Preserve,
      strict: true,
      types: [],
    });
    const filename = path.join(root, "src", entry);
    const linter = new Linter({ cwd: root });
    clearProjectIndex();
    return linter
      .verify(
        readFileSync(filename, "utf8"),
        [
          {
            files: ["**/*.{ts,tsx}"],
            languageOptions: { parser: tsParser, parserOptions: typed ? { programs: [program] } : {} },
            plugins: { pasika: { rules: { domains: rule } } },
            rules: { "pasika/domains": "error" },
          },
        ],
        { filename },
      )
      .map((message) => message.message);
  } finally {
    clearProjectIndex();
    rmSync(root, { recursive: true, force: true });
  }
}

void describe("Constants from different proven semantic domains MUST NOT be split into separate modules solely because their domains differ.", () => {
  it("allows independently consumed ARIA, HTML and Intl values to share an index without forced splitting", () => {
    const messages = lint(
      {
        "features/editor/constants/index.ts":
          'export const editorA = "group";\nexport const editorB = "file";\nexport const editorC = "numeric";\nexport const editorD = "captions";',
        "features/editor/barrel.ts": 'export * from "./constants";',
        "features/editor/consumer.tsx":
          'import { editorA as a, editorB as b, editorC as c, editorD as d } from "./barrel";\nexport function view() { const options: Intl.DateTimeFormatOptions = { year: c }; return <div role={a}><input type={b} /><track kind={d} />{options.year}</div>; }',
      },
      "features/editor/constants/index.ts",
    );
    expect(messages).toEqual([]);
  });

  it("does not split a shared canonical value just because it serves multiple domains", () => {
    expect(
      lint(
        {
          "constants/index.ts": 'export const sharedValue = "group"; export const inputType = "file";',
          "view.tsx":
            'import { sharedValue, inputType } from "./constants"; export const view = <div role={sharedValue} data-sidebar={sharedValue}><input type={inputType} /></div>;',
        },
        "constants/index.ts",
      ),
    ).toEqual([]);
  });

  it("accepts one proven domain regardless of divergent declaration names", () => {
    expect(
      lint(
        {
          "constants/values.ts":
            'export const apple = "group";\nexport const banana = "region";\nexport const lemon = "textbox";',
          "view.tsx":
            'import { apple, banana, lemon } from "./constants/values"; export const view = <div role={apple}><div role={banana} /><div role={lemon} /></div>;',
        },
        "constants/values.ts",
      ),
    ).toEqual([]);
  });

  it("ignores unknown domains and shadowed identifiers but includes test consumers", () => {
    expect(
      lint(
        {
          "constants/index.ts": 'export const apple = "group";\nexport const banana = "file";',
          "view.tsx":
            'import { apple, banana } from "./constants"; const use = (banana: string) => <input type={banana} />; export const view = <div role={apple}>{banana}{use(apple)}</div>;',
          "view.test.tsx": 'import { banana } from "./constants"; export const view = <input type={banana} />;',
        },
        "constants/index.ts",
      ),
    ).toEqual([]);
  });

  it("allows enum-member and JavaScript-type constants to coexist", () => {
    const messages = lint(
      {
        "constants/anything.ts": 'export enum Role { Group = "group" }\nexport const unrelated = "function";',
        "view.tsx":
          'import * as values from "./constants/anything"; export const view = <div role={values.Role.Group}>{typeof view === values.unrelated}</div>;',
      },
      "constants/anything.ts",
    );
    expect(messages).toEqual([]);
  });

  it("does not treat an unrelated object kind property as a DOM contract", () => {
    expect(
      lint(
        {
          "constants/index.ts": 'export const first = "group";\nexport const second = "file";',
          "view.tsx":
            'import { first, second } from "./constants"; const item = { kind: "file" }; export const view = <div role={first}>{item.kind === second}</div>;',
        },
        "constants/index.ts",
      ),
    ).toEqual([]);
  });

  it("does not guess without type services", () => {
    expect(
      lint(
        {
          "constants/index.ts": 'export const first = "group";\nexport const second = "file";',
          "view.tsx":
            'import { first, second } from "./constants"; export const view = <div role={first}><input type={second} /></div>;',
        },
        "constants/index.ts",
        noCatchAllConstantsRule,
        false,
      ),
    ).toEqual([]);
  });

  it("keeps a pure barrel free of reports", () => {
    expect(
      lint(
        {
          "constants/index.ts": 'export * from "./aria"; export * from "./html";',
          "constants/aria.ts": 'export const first = "group";',
          "constants/html.ts": 'export const second = "file";',
          "view.tsx":
            'import { first, second } from "./constants"; export const view = <div role={first}><input type={second} /></div>;',
        },
        "constants/index.ts",
      ),
    ).toEqual([]);
  });
});

void describe("Distinct semantic domains MAY share one canonical string constant.", () => {
  const files = {
    "constants/aria.ts": 'export const role = "group";',
    "features/sidebar/marker.ts": 'export const marker = "group";',
    "view.tsx":
      'import { role } from "./constants/aria"; import { marker } from "./features/sidebar/marker"; export const view = <div role={role} data-sidebar={marker} />;',
  };
  it("does not enforce semantic-only reuse when the general const rule owns equality", () => {
    expect(lint(files, "features/sidebar/marker.ts", repeatedSemanticLiteralRule)).toEqual([]);
  });
  it("retains canonical reuse inside the same known domain", () => {
    const same = {
      ...files,
      "view.tsx":
        'import { role } from "./constants/aria"; import { marker } from "./features/sidebar/marker"; export const view = <div role={role}><div role={marker} /></div>;',
    };
    expect(lint(same, "features/sidebar/marker.ts", repeatedSemanticLiteralRule).join("\n")).toContain("Reuse role");
  });
});

void describe("Typed domains are inferred from contracts without a manual API registry.", () => {
  it("does not split values of distinct named type aliases solely for domain differences", () => {
    const messages = lint(
      {
        "constants/index.ts": 'export const first = "ready";\nexport const second = "waiting";',
        "contracts.ts":
          'export type JobState = "ready" | "waiting";\nexport type ConnectionState = "ready" | "waiting";',
        "consumer.ts":
          'import { first, second } from "./constants"; import type { JobState, ConnectionState } from "./contracts"; declare function job(x: JobState): void; declare function connection(x: ConnectionState): void; job(first); connection(second);',
      },
      "constants/index.ts",
    );
    expect(messages).toEqual([]);
  });

  it("allows one canonical value to serve unrelated named domains", () => {
    const messages = lint(
      {
        "constants/index.ts": 'export const value = "ready";',
        "consumer.ts":
          'import { value } from "./constants"; type JobState = "ready" | "waiting"; type ConnectionState = "ready" | "waiting"; declare function job(x: JobState): void; declare function connection(x: ConnectionState): void; job(value); connection(value);',
      },
      "constants/index.ts",
    );
    expect(messages).toEqual([]);
  });

  it("follows alias chains and recognizes interface properties and parameters as one named domain", () => {
    expect(
      lint(
        {
          "constants/index.ts": 'export const first = "ready";\nexport const second = "waiting";',
          "contracts.ts":
            'export type JobState = "ready" | "waiting"; export type Alias = JobState; export interface Job { status: JobState }',
          "consumer.ts":
            'import { first, second } from "./constants"; import type { Job, Alias } from "./contracts"; declare function use(x: Alias): void; use(first); export const job: Job = { status: second };',
        },
        "constants/index.ts",
      ),
    ).toEqual([]);
  });

  it("permits different proven interface contracts in one constants module", () => {
    const messages = lint(
      {
        "constants/index.ts": 'export const first = "ready";\nexport const second = "waiting";',
        "consumer.ts":
          'import { first, second } from "./constants"; interface Job { status: "ready" | "waiting" } interface Connection { status: "ready" | "waiting" } export const job: Job = { status: first }; export const connection: Connection = { status: second };',
      },
      "constants/index.ts",
    );
    expect(messages).toEqual([]);
  });

  it("does not assume co-located enums are unrelated merely because they have distinct identities", () => {
    const messages = lint(
      {
        "constants/index.ts":
          'export enum Job { Ready = "ready", Waiting = "waiting" } export enum Connection { Ready = "ready", Waiting = "waiting" }',
        "consumer.ts":
          'import { Job, Connection } from "./constants"; declare function job(x: Job): void; declare function connection(x: Connection): void; job(Job.Ready); connection(Connection.Ready);',
      },
      "constants/index.ts",
    );
    expect(messages).toEqual([]);
  });

  it("does not infer a domain from generic inference, broad types, or unknown calls", () => {
    expect(
      lint(
        {
          "constants/index.ts": 'export const first = "ready";\nexport const second = "waiting";',
          "consumer.ts":
            'import { first, second } from "./constants"; declare function generic<T extends string>(x: T): void; declare function broad(x: string): void; generic(first); broad(second);',
        },
        "constants/index.ts",
      ),
    ).toEqual([]);
  });

  it("preserves independent typed domains when the consumer is a test or a mock", () => {
    expect(
      lint(
        {
          "constants/job.ts": 'export const readyJob = "ready";',
          "features/mocks/connection.ts": 'export const readyConnection = "ready";',
          "consumer.test.ts":
            'import { readyJob } from "./constants/job"; import { readyConnection } from "./features/mocks/connection"; type JobState = "ready" | "waiting"; type ConnectionState = "ready" | "waiting"; declare function job(x: JobState): void; declare function connection(x: ConnectionState): void; job(readyJob); connection(readyConnection);',
        },
        "features/mocks/connection.ts",
        repeatedSemanticLiteralRule,
      ),
    ).toEqual([]);
  });

  it("does not deduplicate equal literals belonging to independent typed contracts", () => {
    expect(
      lint(
        {
          "constants/job.ts": 'export const readyJob = "ready";',
          "features/connection/state.ts": 'export const readyConnection = "ready";',
          "consumer.ts":
            'import { readyJob } from "./constants/job"; import { readyConnection } from "./features/connection/state"; type JobState = "ready" | "waiting"; type ConnectionState = "ready" | "waiting"; declare function job(x: JobState): void; declare function connection(x: ConnectionState): void; job(readyJob); connection(readyConnection);',
        },
        "features/connection/state.ts",
        repeatedSemanticLiteralRule,
      ),
    ).toEqual([]);
  });
});

void describe("Typed contract identity preserves enum projections and does not confuse package ownership with identity.", () => {
  it("recognizes enum projections as the original domain", () => {
    expect(
      lint(
        {
          "constants/index.ts":
            'export enum Action { Expand = "expand", Shorten = "shorten", Translate = "translate" }',
          "consumer.ts":
            'import { Action } from "./constants"; type LimitAction = Action.Expand | Action.Shorten; type ExtendedAction = Action | "custom"; declare function use(x: Action): void; declare function limit(x: LimitAction): void; declare function extended(x: ExtendedAction): void; use(Action.Expand); limit(Action.Expand); extended(Action.Expand);',
        },
        "constants/index.ts",
      ),
    ).toEqual([]);
  });

  it("preserves enum identity through a finite indexed access contract", () => {
    expect(
      lint(
        {
          "constants/index.ts":
            'export enum Platform { Telegram = "telegram", Twitter = "twitter" } export enum Media { Image = "image", Video = "video" }',
          "consumer.ts":
            'import { Platform, Media } from "./constants"; type Row = { platform: "telegram" | "twitter" }; interface Input { platform: Row["platform"] } declare function save(x: Input): void; declare function use(p: Platform, m: Media): void; save({platform: Platform.Telegram}); use(Platform.Telegram, Media.Image);',
        },
        "constants/index.ts",
      ),
    ).toEqual([]);
  });

  it("does not split a constant explicitly referenced by two union contracts", () => {
    expect(
      lint(
        {
          "constants/index.ts":
            'export const tweet = "tweet"; export enum Status { Ready = "ready", Waiting = "waiting" }',
          "consumer.ts":
            'import { tweet, Status } from "./constants"; type Variant = typeof tweet | "photo"; type Post = "photo" | typeof tweet; declare function variant(x: Variant): void; declare function post(x: Post): void; declare function status(x: Status): void; variant(tweet); post(tweet); status(Status.Ready);',
        },
        "constants/index.ts",
      ),
    ).toEqual([]);
  });

  it("does not treat different views of a library vocabulary as a proven conflict", () => {
    expect(
      lint(
        {
          "constants/index.ts": 'export const first = "hex";\nexport const second = "utf8";',
          "node_modules/example/index.d.ts":
            'export type BinaryEncoding = "hex" | "base64"; export type Encoding = BinaryEncoding | "utf8"; export function binary(x: BinaryEncoding): void; export function text(x: Encoding): void;',
          "consumer.ts":
            'import { first, second } from "./constants"; import { binary, text } from "example"; binary(first); text(first); text(second);',
        },
        "constants/index.ts",
      ),
    ).toEqual([]);
  });

  it("still distinguishes library contract identities for literal deduplication", () => {
    expect(
      lint(
        {
          "constants/job.ts": 'export const readyJob = "ready";',
          "features/connection/state.ts": 'export const readyConnection = "ready";',
          "node_modules/example/index.d.ts":
            'export type JobState = "ready" | "waiting"; export type ConnectionState = "ready" | "waiting"; export function job(x: JobState): void; export function connection(x: ConnectionState): void;',
          "consumer.ts":
            'import { readyJob } from "./constants/job"; import { readyConnection } from "./features/connection/state"; import { job, connection } from "example"; job(readyJob); connection(readyConnection);',
        },
        "features/connection/state.ts",
        repeatedSemanticLiteralRule,
      ),
    ).toEqual([]);
  });
});

void describe("Typed numeric reuse requires a shared contract, independently of unconditional string const reuse.", () => {
  const contract = "export type Level = 0 | 1 | 2; export function setLevel(_level: Level) {}";
  it("reuses a numeric value from the same declared vocabulary", () => {
    const files = {
      "contracts.ts": contract,
      "constants/levels.ts": "export const initialLevel = 1;",
      "consumer.ts":
        'import { initialLevel } from "./constants/levels"; import { setLevel } from "./contracts"; const duplicate = 1; setLevel(initialLevel); setLevel(duplicate);',
    };
    expect(lint(files, "consumer.ts", repeatedNumericValueRule)).toEqual([
      expect.stringContaining("Reuse initialLevel from src/constants/levels.ts instead of redefining 1"),
    ]);
  });

  it("detects repeated numeric literals passed to the same declared vocabulary", () => {
    const files = {
      "contracts.ts": contract,
      "one.ts": 'import { setLevel } from "./contracts"; setLevel(1);',
      "two.ts": 'import { setLevel } from "./contracts"; setLevel(1);',
    };
    expect(lint(files, "one.ts", repeatedNumericValueRule)).toEqual([
      expect.stringContaining("same proven semantic domain"),
    ]);
  });

  it("does not collapse independent numeric properties or numeric aliases", () => {
    const files = {
      "consumer.ts":
        "type Width = 100 | 200; type SampleCount = 100 | 200; declare function width(x: Width): void; declare function sample(x: SampleCount): void; const first = 100; const second = 100; width(first); sample(second);",
      "geometry.ts": "export const avatar = { width: 100 }; export const canvas = { width: 100 };",
    };
    expect(lint(files, "consumer.ts", repeatedNumericValueRule)).toEqual([]);
    expect(lint(files, "geometry.ts", repeatedNumericValueRule)).toEqual([]);
  });

  it("recognizes the same numeric domain in tests and other source files", () => {
    const files = {
      "contracts.ts": contract,
      "one.ts": 'import { setLevel } from "./contracts"; setLevel(1);',
      "two.test.ts": 'import { setLevel } from "./contracts"; setLevel(1);',
    };
    expect(lint(files, "one.ts", repeatedNumericValueRule)).toEqual([
      expect.stringContaining("same proven semantic domain"),
    ]);
    expect(lint(files, "two.test.ts", repeatedNumericValueRule)).toEqual([
      expect.stringContaining("same proven semantic domain"),
    ]);
  });

  it("does not infer semantics from generic collections or the same broad number type", () => {
    const files = {
      "one.ts":
        "declare function use<T>(value: T): void; const samples = new Set([100]); use(samples); const width = 100; use(width);",
      "two.ts":
        "declare function use<T>(value: T): void; const samples = [100]; use(samples); const width = 100; use(width);",
    };
    expect(lint(files, "one.ts", repeatedNumericValueRule)).toEqual([]);
  });
});

void describe("Typed reuse of raw strings complements unconditional string const reuse.", () => {
  it("detects same-domain named strings without a pre-existing shared module", () => {
    const files = {
      "contracts.ts": 'export type State = "ready" | "waiting"; export function setState(_state: State) {}',
      "one.ts": 'import { setState } from "./contracts"; const first = "ready"; setState(first);',
      "two.ts": 'import { setState } from "./contracts"; const second = "ready"; setState(second);',
    };
    expect(lint(files, "one.ts", repeatedSemanticLiteralRule)).toEqual([
      expect.stringContaining("same proven semantic domain"),
    ]);
  });

  it("does not combine distinct fields with equal inline vocabularies", () => {
    const files = {
      "one.ts":
        'interface Options { job: "ready" | "waiting"; connection: "ready" | "waiting" } export const options: Options = { job: "ready", connection: "ready" };',
    };
    expect(lint(files, "one.ts", repeatedSemanticLiteralRule)).toEqual([]);
  });

  it("recognizes raw literals belonging to a canonical value's typed domain", () => {
    const files = {
      "contracts.ts": 'export type State = "ready" | "waiting"; export function setState(_state: State) {}',
      "constants/state.ts": 'export const ready = "ready";',
      "one.ts": 'import { ready } from "./constants/state"; import { setState } from "./contracts"; setState(ready);',
      "two.ts": 'import { setState } from "./contracts"; setState("ready");',
    };
    expect(lint(files, "two.ts", repeatedSemanticLiteralRule)).toEqual([
      expect.stringContaining('Reuse ready from src/constants/state.ts instead of raw "ready"'),
    ]);
  });

  it("reuses a canonical value in tests with the same proven domain", () => {
    const files = {
      "contracts.ts": 'export type State = "ready" | "waiting"; export function setState(_state: State) {}',
      "constants/state.ts": 'export const ready = "ready";',
      "one.ts": 'import { ready } from "./constants/state"; import { setState } from "./contracts"; setState(ready);',
      "two.test.ts": 'import { setState } from "./contracts"; setState("ready");',
    };
    expect(lint(files, "two.test.ts", repeatedSemanticLiteralRule)).toEqual([
      expect.stringContaining('Reuse ready from src/constants/state.ts instead of raw "ready"'),
    ]);
    expect(lint(files, "constants/state.ts", repeatedSemanticLiteralRule)).toEqual([]);
  });
});

void describe("Constants from the same proven semantic domain, at the same ownership level, MUST be grouped in one module.", () => {
  const files = {
    "contracts.ts": 'export type State = "ready" | "waiting"; export function setState(_state: State) {}',
    "constants/a.ts": 'export const ready = "ready";',
    "constants/b.ts": 'export const waiting = "waiting";',
    "one.ts":
      'import { ready } from "./constants/a"; import { waiting } from "./constants/b"; import { setState } from "./contracts"; setState(ready); setState(waiting);',
  };
  it("reports the redundant sibling, not both modules", () => {
    expect(lint(files, "constants/a.ts")).toEqual([]);
    expect(lint(files, "constants/b.ts")).toEqual([expect.stringContaining("Group them in constants/a.ts")]);
  });

  void describe("When a domain-specific constants module already exists at an ownership level, constants belonging to that proven domain MUST be grouped in that module.", () => {
    it("moves a proven constant to its established domain module even if unrelated values stay behind", () => {
      expect(
        lint(
          { ...files, "constants/b.ts": 'export const waiting = "waiting"; export const unrelated = 100;' },
          "constants/b.ts",
        ),
      ).toEqual([expect.stringContaining("Group them in constants/a.ts")]);
    });

    it("moves only the matching constant from a mixed module into an existing domain module", () => {
      const mixed = {
        "constants/aria.ts": 'export const dialogRole = "dialog";',
        "constants/ui.ts": 'export const alertRole = "alert"; export const emailInputType = "email";',
        "view.tsx":
          'import { dialogRole } from "./constants/aria"; import { alertRole, emailInputType } from "./constants/ui"; export const view = <div role={dialogRole}><div role={alertRole}><input type={emailInputType} /></div></div>;',
      };
      expect(lint(mixed, "constants/aria.ts")).toEqual([]);
      const messages = lint(mixed, "constants/ui.ts");
      expect(messages).toEqual([expect.stringContaining("Constants alertRole share a proven semantic domain")]);
      expect(messages[0]).toContain("Group them in constants/aria.ts");
    });

    it("keeps different proven domains together when neither has an established module", () => {
      expect(
        lint(
          {
            "constants/ui.ts": 'export const alertRole = "alert"; export const emailInputType = "email";',
            "view.tsx":
              'import { alertRole, emailInputType } from "./constants/ui"; export const view = <div role={alertRole}><input type={emailInputType} /></div>;',
          },
          "constants/ui.ts",
        ),
      ).toEqual([]);
    });

    it("groups each proven domain with its existing module without extracting unproven constants", () => {
      const grouped = {
        "constants/aria.ts": 'export const dialogRole = "dialog";',
        "constants/html.ts": 'export const fileInputType = "file";',
        "constants/ui.ts":
          'export const alertRole = "alert"; export const emailInputType = "email"; export const unknownValue = 500;',
        "view.tsx":
          'import { dialogRole } from "./constants/aria"; import { fileInputType } from "./constants/html"; import { alertRole, emailInputType } from "./constants/ui"; export const view = <div role={dialogRole}><div role={alertRole}><input type={emailInputType} /><input type={fileInputType} /></div></div>;',
      };
      const messages = lint(grouped, "constants/ui.ts");
      expect(messages).toHaveLength(2);
      expect(messages).toContainEqual(expect.stringContaining("Constants alertRole share a proven semantic domain"));
      expect(messages).toContainEqual(expect.stringContaining("Group them in constants/aria.ts"));
      expect(messages).toContainEqual(expect.stringContaining("Group them in constants/html.ts"));
      expect(messages.every((message) => !message.includes("unknownValue"))).toBe(true);
    });

    it("does not merge definitions at different ownership levels", () => {
      const { "constants/b.ts": waiting, ...other } = files;
      const scoped = {
        ...other,
        "features/job/constants/b.ts": waiting,
        "one.ts":
          'import { ready } from "./constants/a"; import { waiting } from "./features/job/constants/b"; import { setState } from "./contracts"; setState(ready); setState(waiting);',
      };
      expect(lint(scoped, "features/job/constants/b.ts")).toEqual([]);
    });
  });
});
