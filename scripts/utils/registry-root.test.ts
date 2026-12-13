import path from "node:path";
import { describe, expect, it } from "vitest";
import { findRegistryRoot, REGISTRY_RELATIVE_PATH } from "./registry-root";

describe("coverage registry resolution from an in-memory path inventory", () => {
  it("walks upward to the nearest registry without probing the filesystem", () => {
    const repository = path.resolve("/__pasika_virtual_coverage_repository__");
    const nested = path.join(repository, "src", "feature");
    const registry = path.join(repository, REGISTRY_RELATIVE_PATH);
    const visited: string[] = [];
    const root = findRegistryRoot(nested, (file) => {
      visited.push(file);
      return file === registry;
    });
    expect(root).toBe(repository);
    expect(visited).toEqual([
      path.join(nested, REGISTRY_RELATIVE_PATH),
      path.join(repository, "src", REGISTRY_RELATIVE_PATH),
      registry,
    ]);
  });

  it("terminates at the filesystem root when no registry exists", () => {
    const repository = path.resolve("/__pasika_virtual_coverage_repository__");
    expect(findRegistryRoot(repository, () => false)).toBeUndefined();
  });
});
