import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildProjectIndex, resolveSpecifier, symbolKey } from "./index";

const sourceRoot = path.resolve("/__pasika_fixture__/src");
const file = (name: string): string => path.join(sourceRoot, name);

describe("project index", () => {
  it("reuses unchanged parsed modules but rebuilds consumer edges when an import changes", () => {
    const definition = file("incremental/definition.ts");
    const client = file("incremental/client.ts");
    const first = buildProjectIndex(
      sourceRoot,
      new Map([
        [definition, "export const original = 1;"],
        [client, 'import { original } from "./definition"; void original;'],
      ]),
    );
    const second = buildProjectIndex(
      sourceRoot,
      new Map([
        [definition, "export const original = 1;"],
        [client, 'import { original } from "./definition"; void original; export const updated = true;'],
      ]),
      undefined,
      undefined,
      undefined,
      first,
    );
    expect(second.modules.get(definition)).toBe(first.modules.get(definition));
    expect(second.modules.get(client)).not.toBe(first.modules.get(client));
    expect(second.symbolConsumers.get(symbolKey(definition, "original"))).toEqual(new Set([client]));

    const third = buildProjectIndex(
      sourceRoot,
      new Map([
        [definition, "export const original = 1;"],
        [client, "export const updated = true;"],
      ]),
      undefined,
      undefined,
      undefined,
      second,
    );
    expect(third.modules.get(definition)).toBe(first.modules.get(definition));
    expect(third.modules.get(client)).not.toBe(second.modules.get(client));
    expect(third.consumers.has(definition)).toBe(false);
    expect(third.symbolConsumers.has(symbolKey(definition, "original"))).toBe(false);
    expect(first.symbolConsumers.get(symbolKey(definition, "original"))).toEqual(new Set([client]));
  });

  it("rebuilds barrel propagation when targets appear or disappear without reparsing consumers", () => {
    const definition = file("barrels/value.ts");
    const barrel = file("barrels/index.ts");
    const consumer = file("barrels/consumer.ts");
    const texts = new Map([
      [barrel, 'export { value } from "./value";'],
      [consumer, 'import { value } from "./index"; void value;'],
    ]);
    const before = buildProjectIndex(sourceRoot, texts);
    expect(before.symbolConsumers.has(symbolKey(definition, "value"))).toBe(false);

    texts.set(definition, "export const value = 42;");
    const added = buildProjectIndex(sourceRoot, texts, undefined, undefined, undefined, before);
    expect(added.modules.get(barrel)).toBe(before.modules.get(barrel));
    expect(added.modules.get(consumer)).toBe(before.modules.get(consumer));
    expect(added.modules.get(definition)).toBeDefined();
    expect(added.symbolConsumers.get(symbolKey(definition, "value"))).toEqual(new Set([consumer, barrel]));
    const freshAdded = buildProjectIndex(sourceRoot, texts);
    expect(added.modules).toEqual(freshAdded.modules);
    expect(added.consumers).toEqual(freshAdded.consumers);
    expect(added.symbolConsumers).toEqual(freshAdded.symbolConsumers);

    texts.delete(definition);
    const removed = buildProjectIndex(sourceRoot, texts, undefined, undefined, undefined, added);
    expect(removed.modules.get(barrel)).toBe(added.modules.get(barrel));
    expect(removed.modules.get(definition)).toBeUndefined();
    expect(removed.symbolConsumers.has(symbolKey(definition, "value"))).toBe(false);
    expect(removed.symbolConsumers.get(symbolKey(barrel, "value"))).toEqual(new Set([consumer]));
    const freshRemoved = buildProjectIndex(sourceRoot, texts);
    expect(removed.modules).toEqual(freshRemoved.modules);
    expect(removed.consumers).toEqual(freshRemoved.consumers);
    expect(removed.symbolConsumers).toEqual(freshRemoved.symbolConsumers);
  });

  it("tracks symbols consumed through namespace imports", () => {
    const schemaFile = file("schemas.ts");
    const clientFile = file("client.ts");
    const index = buildProjectIndex(
      sourceRoot,
      new Map([
        [schemaFile, "export const ordersApiContract = {};\nexport const usersApiContract = {};\n"],
        [
          clientFile,
          [
            'import * as apiContracts from "./schemas";',
            "void apiContracts.ordersApiContract;",
            "const { usersApiContract: usersContract } = apiContracts;",
            "void usersContract;",
          ].join("\n"),
        ],
      ]),
    );
    expect(index.symbolConsumers.get(symbolKey(schemaFile, "ordersApiContract"))).toEqual(new Set([clientFile]));
    expect(index.symbolConsumers.get(symbolKey(schemaFile, "usersApiContract"))).toEqual(new Set([clientFile]));
  });

  it("resolves only the captured files with exact candidate precedence", () => {
    const index = buildProjectIndex(
      sourceRoot,
      new Map([
        [file("consumer.ts"), 'import { value } from "@/constants";'],
        [file("constants.ts"), "export const value = 1;"],
        [file("constants/index.ts"), "export const value = 2;"],
        [file("style.css"), ":root {}"],
      ]),
    );
    expect(resolveSpecifier(file("consumer.ts"), "@/constants", index)).toBe(file("constants.ts"));
    expect(resolveSpecifier(file("consumer.ts"), "./constants/index", index)).toBe(file("constants/index.ts"));
    expect(resolveSpecifier(file("consumer.ts"), "./style.css", index)).toBe(file("style.css"));
    expect(resolveSpecifier(file("consumer.ts"), "./missing", index)).toBeUndefined();
    expect(resolveSpecifier(file("consumer.ts"), "react", index)).toBeUndefined();
    expect(index.modules.has(file("style.css"))).toBe(false);
  });

  it("captures source text and directory inventory independently of later input mutations", () => {
    const sources = new Map([[file("nested/value.ts"), "export const original = 1;"]]);
    const inventory = new Set([file("nested/value.ts"), file("opaque")]);
    const directories = new Set([file("empty")]);
    const index = buildProjectIndex(sourceRoot, sources, inventory, directories);
    sources.set(file("nested/value.ts"), "export const changed = 2;");
    inventory.clear();
    directories.clear();
    expect(index.sources.get(file("nested/value.ts"))).toBe("export const original = 1;");
    expect(index.modules.get(file("nested/value.ts"))?.exports[0]?.name).toBe("original");
    expect(index.files.has(file("opaque"))).toBe(true);
    expect(index.directories.has(file("nested"))).toBe(true);
    expect(index.directories.has(file("empty"))).toBe(true);
  });

  it("does not bypass an existing non-module file when resolving an extensionless import", () => {
    const index = buildProjectIndex(
      sourceRoot,
      new Map([
        [file("consumer.ts"), 'import { value } from "./value";'],
        [file("value.ts"), "export const value = 1;"],
      ]),
      new Set([file("value")]),
    );
    expect(resolveSpecifier(file("consumer.ts"), "./value", index)).toBe(file("value"));
    expect(index.consumers.has(file("value.ts"))).toBe(false);
  });
});
