/** The only physical ESLint configuration boundary of the dogfood CLI. */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** Use a temporary, standalone ESLint config and always remove it after linting. */
export async function withDogfoodConfig<T>(source: string, run: (file: string) => Promise<T>): Promise<T> {
  const directory = mkdtempSync(path.join(tmpdir(), "pasika-dogfood-"));
  try {
    const configFile = path.join(directory, "eslint.config.mjs");
    writeFileSync(configFile, source);
    return await run(configFile);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
