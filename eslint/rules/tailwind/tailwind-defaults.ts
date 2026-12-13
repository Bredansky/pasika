/** The installed Tailwind theme is external input, not a project source snapshot. */
import { readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";

const cache = new Map<string, { modified: number; size: number; tokens: ReadonlyMap<string, string> }>();
const EMPTY_DEFAULTS: ReadonlyMap<string, string> = new Map();

function normalized(value: string): string {
  return value.replace(/\s+/gu, " ").trim();
}

/** Parse a captured theme.css without consulting node_modules or the filesystem. */
export function parseTailwindDefaults(css: string): ReadonlyMap<string, string> {
  const tokens = new Map<string, string>();
  const uncommented = css.replace(/\/\*[\s\S]*?\*\//gu, (comment) => comment.replace(/[^\r\n]/gu, " "));
  for (const match of uncommented.matchAll(/^\s*(?<token>--[\w-]+):\s*(?<value>[^;\r\n]+);/gmu)) {
    const { token, value } = match.groups ?? {};
    if (token && value) tokens.set(token, normalized(value));
  }
  return tokens;
}

export function matchesTailwindDefault(defaults: ReadonlyMap<string, string>, token: string, value: string): boolean {
  const expected = defaults.get(token);
  return expected !== undefined && normalized(value) === expected;
}

/** Read the consumer's installed Tailwind theme, revalidating its metadata. */
export function loadTailwindDefaults(filename: string): ReadonlyMap<string, string> {
  try {
    const file = createRequire(filename).resolve("tailwindcss/theme.css");
    const stat = statSync(file);
    const existing = cache.get(file);
    if (existing?.modified === stat.mtimeMs && existing.size === stat.size) return existing.tokens;
    const tokens = parseTailwindDefaults(readFileSync(file, "utf8"));
    cache.set(file, { modified: stat.mtimeMs, size: stat.size, tokens });
    return tokens;
  } catch {
    // Missing or unreadable optional Tailwind installations establish no defaults.
    return EMPTY_DEFAULTS;
  }
}
