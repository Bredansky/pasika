import { mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import { afterAll, inject } from "vitest";

const originalCwd = process.cwd();
const originalTemp = process.env.TEMP;
const originalTmp = process.env.TMP;
const originalTmpdir = process.env.TMPDIR;
const root = mkdtempSync(path.join(inject("fixtureTempRoot"), "suite-"));

// os.tmpdir() uses TEMP/TMP on Windows and TMPDIR/TMP/TEMP on POSIX.
// Child processes inherit the same isolated location.
process.env.TEMP = root;
process.env.TMP = root;
process.env.TMPDIR = root;

// RuleTester fixtures can be created during collection and used by multiple
// tests. Do not remove them until the entire file has finished.
afterAll(() => {
  process.chdir(originalCwd);
  if (originalTemp === undefined) delete process.env.TEMP;
  else process.env.TEMP = originalTemp;
  if (originalTmp === undefined) delete process.env.TMP;
  else process.env.TMP = originalTmp;
  if (originalTmpdir === undefined) delete process.env.TMPDIR;
  else process.env.TMPDIR = originalTmpdir;
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});
