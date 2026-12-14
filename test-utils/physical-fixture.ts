/**
 * Own a uniquely named physical fixture beneath Vitest's isolated temporary
 * directory. These fixtures are ONLY for filesystem and process integrations;
 * rules and project analysis should use in-memory snapshots instead.
 */
import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export interface PhysicalFixture {
  root: string;
  cleanup: () => void;
}

export function physicalFixture(label: string): PhysicalFixture {
  const root = path.join(tmpdir(), `pasika-${label}-${randomUUID()}`);
  mkdirSync(root, { mode: 0o700 });
  return {
    root,
    cleanup: () => {
      rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
  };
}

export function withPhysicalFixture<T>(label: string, run: (root: string) => T): T {
  const fixture = physicalFixture(label);
  try {
    return run(fixture.root);
  } finally {
    fixture.cleanup();
  }
}
