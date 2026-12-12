import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, inject, it } from "vitest";

it("keeps test fixtures and child process temporary files within the owned run directory", () => {
  const root = tmpdir();
  const runRoot = inject("fixtureTempRoot");

  expect(path.dirname(root)).toBe(runRoot);
  const fixture = mkdtempSync(path.join(root, "fixture-"));
  expect(existsSync(fixture)).toBe(true);
  expect(path.dirname(fixture)).toBe(root);
  expect(execFileSync(process.execPath, ["-p", "require('node:os').tmpdir()"], { encoding: "utf8" }).trim()).toBe(root);
});
