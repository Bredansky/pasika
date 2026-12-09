import path from "node:path";
import { describe, expect, it } from "vitest";
import { isProductionSource } from "./source-kind";

void describe("Only production files can establish feature ownership.", () => {
  it("recognizes source files without treating test and mock directories as owners", () => {
    const root = path.resolve("src");
    expect(isProductionSource(path.join(root, "features/editor/uses.ts"), root)).toBe(true);
    for (const relative of [
      "features/editor/uses.test.ts",
      "features/editor/uses.spec.ts",
      "features/editor/uses.mock.ts",
      "features/__tests__/hidden.ts",
      "features/__mocks__/hidden.ts",
      "features/mocks/hidden.ts",
    ]) {
      expect(isProductionSource(path.join(root, relative), root)).toBe(false);
    }
  });
});
