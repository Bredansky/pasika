import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    fixtureTempRoot: string;
  }
}

// Keep every fixture from this run under one owned directory. The teardown
// also covers failed test collection and worker failures.
export default function setup(project: TestProject): () => void {
  const root = mkdtempSync(path.join(tmpdir(), "pasika-run-"));
  project.provide("fixtureTempRoot", root);

  return () => {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  };
}
