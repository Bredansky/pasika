import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, inject, it } from "vitest";
import { physicalFixture } from "../test-utils/physical-fixture";

it("keeps test fixtures and child process temporary files within the owned run directory", () => {
  const root = tmpdir();
  const runRoot = inject("fixtureTempRoot");

  expect(path.dirname(root)).toBe(runRoot);
  const fixture = physicalFixture("temp-isolation");
  try {
    expect(existsSync(fixture.root)).toBe(true);
    expect(path.dirname(fixture.root)).toBe(root);
    expect(execFileSync(process.execPath, ["-p", "require('node:os').tmpdir()"], { encoding: "utf8" }).trim()).toBe(
      root,
    );
  } finally {
    fixture.cleanup();
  }
});
