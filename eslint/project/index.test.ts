import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildProjectIndex, resolveSpecifier, symbolKey } from "./index";

const sourceRoot = path.resolve("/__pasika_fixture__/src");
const file = (name: string): string => path.join(sourceRoot, name);

describe("project index", () => {
  it("preserves independent direct-import ownership when a different consumer changes", () => {
    const alpha = file("incremental-edges/alpha.ts");
    const beta = file("incremental-edges/beta.ts");
    const alphaConsumer = file("incremental-edges/alpha-consumer.ts");
    const betaConsumer = file("incremental-edges/beta-consumer.ts");
    const texts = new Map([
      [alpha, "export const alpha = 1;"],
      [beta, "export const beta = 2;"],
      [alphaConsumer, 'import { alpha } from "./alpha"; void alpha;'],
      [betaConsumer, 'import { beta } from "./beta"; void beta;'],
    ]);
    const before = buildProjectIndex(sourceRoot, texts);
    texts.set(alphaConsumer, "export const noLongerConsumes = true;");
    const after = buildProjectIndex(sourceRoot, texts, undefined, undefined, undefined, before);

    expect(after.consumers.has(alpha)).toBe(false);
    expect(after.consumers.get(beta)).toBe(before.consumers.get(beta));
    expect(after.directGraph.bySource.get(betaConsumer)).toBe(before.directGraph.bySource.get(betaConsumer));
    expect(after.directGraph.candidatesBySource.get(betaConsumer)).toBe(
      before.directGraph.candidatesBySource.get(betaConsumer),
    );
    expect(after.directGraph.symbolConsumers.get(symbolKey(beta, "beta"))).toBe(
      before.directGraph.symbolConsumers.get(symbolKey(beta, "beta")),
    );
    expect(after.symbolConsumers.get(symbolKey(beta, "beta"))).toBe(
      before.symbolConsumers.get(symbolKey(beta, "beta")),
    );
    expect(before.consumers.get(alpha)).toEqual(new Set([alphaConsumer]));
    expect(before.symbolConsumers.get(symbolKey(alpha, "alpha"))).toEqual(new Set([alphaConsumer]));
    const fresh = buildProjectIndex(sourceRoot, texts);
    expect(after.consumers).toEqual(fresh.consumers);
    expect(after.symbolConsumers).toEqual(fresh.symbolConsumers);
  });

  it("invalidates an unchanged import when an extensionless nonmodule shadows its target", () => {
    const target = file("shadow/value.ts");
    const consumer = file("shadow/consumer.ts");
    const shadow = file("shadow/value");
    const texts = new Map([
      [target, "export const value = 1;"],
      [consumer, 'import { value } from "./value"; void value;'],
    ]);
    const first = buildProjectIndex(sourceRoot, texts);
    expect(first.consumers.get(target)).toEqual(new Set([consumer]));

    const shadowed = buildProjectIndex(
      sourceRoot,
      texts,
      new Set([...texts.keys(), shadow]),
      undefined,
      undefined,
      first,
    );
    expect(shadowed.modules.get(consumer)).toBe(first.modules.get(consumer));
    expect(shadowed.consumers.has(target)).toBe(false);
    expect(shadowed.symbolConsumers.has(symbolKey(target, "value"))).toBe(false);
    const freshShadowed = buildProjectIndex(sourceRoot, texts, new Set([...texts.keys(), shadow]));
    expect(shadowed.consumers).toEqual(freshShadowed.consumers);
    expect(shadowed.symbolConsumers).toEqual(freshShadowed.symbolConsumers);

    const restored = buildProjectIndex(sourceRoot, texts, undefined, undefined, undefined, shadowed);
    expect(restored.modules.get(consumer)).toBe(first.modules.get(consumer));
    expect(restored.consumers.get(target)).toEqual(new Set([consumer]));
    expect(restored.symbolConsumers.get(symbolKey(target, "value"))).toEqual(new Set([consumer]));
  });

  it("preserves other owners of a shared symbol when one importer is removed", () => {
    const target = file("shared/target.ts");
    const firstConsumer = file("shared/first.ts");
    const secondConsumer = file("shared/second.ts");
    const texts = new Map([
      [target, "export const value = 42;"],
      [firstConsumer, 'import { value } from "./target"; void value;'],
      [secondConsumer, 'import { value } from "./target"; void value;'],
    ]);
    const before = buildProjectIndex(sourceRoot, texts);
    texts.set(firstConsumer, "export const noLongerNeedsValue = true;");
    const after = buildProjectIndex(sourceRoot, texts, undefined, undefined, undefined, before);
    expect(after.consumers.get(target)).toEqual(new Set([secondConsumer]));
    expect(after.symbolConsumers.get(symbolKey(target, "value"))).toEqual(new Set([secondConsumer]));
    expect(before.consumers.get(target)).toEqual(new Set([firstConsumer, secondConsumer]));
    expect(before.symbolConsumers.get(symbolKey(target, "value"))).toEqual(new Set([firstConsumer, secondConsumer]));
    expect(after.symbolConsumers).toEqual(buildProjectIndex(sourceRoot, texts).symbolConsumers);
  });

  it("invalidates star reexports when only the target's exported names change", () => {
    const target = file("stars/target.ts");
    const barrel = file("stars/index.ts");
    const consumer = file("stars/consumer.ts");
    const texts = new Map([
      [target, "export const original = 1;"],
      [barrel, 'export * from "./target";'],
      [consumer, 'import { original } from "./index"; void original;'],
    ]);
    const before = buildProjectIndex(sourceRoot, texts);
    expect(before.symbolConsumers.get(symbolKey(target, "original"))).toEqual(new Set([consumer]));

    texts.set(target, "export const renamed = 2;");
    const changed = buildProjectIndex(sourceRoot, texts, undefined, undefined, undefined, before);
    expect(changed.modules.get(barrel)).toBe(before.modules.get(barrel));
    expect(changed.directGraph.bySource.get(barrel)).toBe(before.directGraph.bySource.get(barrel));
    expect(changed.symbolConsumers.has(symbolKey(target, "original"))).toBe(false);
    expect(changed.symbolConsumers.has(symbolKey(target, "renamed"))).toBe(false);
    expect(changed.symbolConsumers).toEqual(buildProjectIndex(sourceRoot, texts).symbolConsumers);

    texts.set(consumer, 'import { renamed } from "./index"; void renamed;');
    const renamed = buildProjectIndex(sourceRoot, texts, undefined, undefined, undefined, changed);
    expect(renamed.symbolConsumers.get(symbolKey(target, "renamed"))).toEqual(new Set([consumer]));
    expect(renamed.symbolConsumers).toEqual(buildProjectIndex(sourceRoot, texts).symbolConsumers);
  });

  it("updates direct imports when an existing inventoried file becomes a parseable module", () => {
    const target = file("availability/target.ts");
    const consumer = file("availability/consumer.ts");
    const inventory = new Set([target, consumer]);
    const texts = new Map([[consumer, 'import { value } from "./target"; void value;']]);
    const absent = buildProjectIndex(sourceRoot, texts, inventory);
    expect(absent.consumers.has(target)).toBe(false);
    texts.set(target, "export const value = true;");
    const available = buildProjectIndex(sourceRoot, texts, inventory, undefined, undefined, absent);
    expect(available.modules.get(consumer)).toBe(absent.modules.get(consumer));
    expect(available.consumers.get(target)).toEqual(new Set([consumer]));
    expect(available.symbolConsumers.get(symbolKey(target, "value"))).toEqual(new Set([consumer]));
    expect(available.symbolConsumers).toEqual(buildProjectIndex(sourceRoot, texts, inventory).symbolConsumers);
  });

  it("keeps independent barrel chains correct across imports, removals and cycles", () => {
    const value = file("chains/value.ts");
    const firstBarrel = file("chains/first.ts");
    const secondBarrel = file("chains/second.ts");
    const consumer = file("chains/consumer.ts");
    const unrelated = file("chains/unrelated.ts");
    const unrelatedConsumer = file("chains/unrelated-consumer.ts");
    const texts = new Map([
      [value, "export const value = 1;"],
      [firstBarrel, 'export { value } from "./value";'],
      [secondBarrel, 'export { value } from "./first";'],
      [consumer, 'import { value } from "./second"; void value;'],
      [unrelated, "export const other = 1;"],
      [unrelatedConsumer, 'import { other } from "./unrelated"; void other;'],
    ]);
    const first = buildProjectIndex(sourceRoot, texts);
    expect(first.symbolConsumers.get(symbolKey(value, "value"))).toEqual(
      new Set([firstBarrel, secondBarrel, consumer]),
    );

    texts.set(consumer, "export const noImport = true;");
    const changed = buildProjectIndex(sourceRoot, texts, undefined, undefined, undefined, first);
    expect(changed.consumers.get(unrelated)).toBe(first.consumers.get(unrelated));
    expect(changed.symbolConsumers.get(symbolKey(unrelated, "other"))).toBe(
      first.symbolConsumers.get(symbolKey(unrelated, "other")),
    );
    expect(changed.directGraph.bySource.get(unrelatedConsumer)).toBe(first.directGraph.bySource.get(unrelatedConsumer));
    expect(changed.symbolConsumers.get(symbolKey(value, "value"))).toEqual(new Set([firstBarrel, secondBarrel]));
    expect(changed.symbolConsumers).toEqual(buildProjectIndex(sourceRoot, texts).symbolConsumers);

    texts.delete(firstBarrel);
    const deleted = buildProjectIndex(sourceRoot, texts, undefined, undefined, undefined, changed);
    expect(deleted.symbolConsumers.has(symbolKey(value, "value"))).toBe(false);
    expect(deleted.consumers.has(firstBarrel)).toBe(false);
    expect(deleted.symbolConsumers).toEqual(buildProjectIndex(sourceRoot, texts).symbolConsumers);

    texts.set(firstBarrel, 'export { value } from "./second";');
    texts.set(consumer, 'import { value } from "./second"; void value;');
    const cycle = buildProjectIndex(sourceRoot, texts, undefined, undefined, undefined, deleted);
    expect(cycle.symbolConsumers).toEqual(buildProjectIndex(sourceRoot, texts).symbolConsumers);
    expect(cycle.symbolConsumers.get(symbolKey(firstBarrel, "value"))?.has(consumer)).toBe(true);
    expect(cycle.symbolConsumers.get(symbolKey(secondBarrel, "value"))?.has(consumer)).toBe(true);
    expect(first.symbolConsumers.get(symbolKey(value, "value"))).toEqual(
      new Set([firstBarrel, secondBarrel, consumer]),
    );
  });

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
