import path from "node:path";
import { describe, expect, it } from "vitest";
import { hasComponentOwner, hasExactEntry } from "./ccf";
import { buildProjectIndex } from "./index";

const dir = path.resolve("/__pasika_fixture__/src");
const index = buildProjectIndex(
  dir,
  new Map([[path.join(dir, "Poster.tsx"), "export function Poster() { return null; }"]]),
);

describe("component folder owner casing", () => {
  it("matches directory entries by exact case", () => {
    expect(hasExactEntry(index, dir, "Poster.tsx")).toBe(true);
    expect(hasExactEntry(index, dir, "poster.tsx")).toBe(false);
    expect(hasComponentOwner(index, dir, "Poster")).toBe(true);
    expect(hasComponentOwner(index, dir, "poster")).toBe(false);
  });

  it("returns false when the directory cannot be read", () => {
    expect(hasExactEntry(index, path.join(dir, "missing"), "Poster.tsx")).toBe(false);
  });
});
