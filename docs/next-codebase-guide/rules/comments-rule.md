# Comments Rule

Comments quickly become stale and obscure intent. Keep source code self-explanatory while preserving annotations required by tooling.

- Comments MUST NOT appear anywhere in project source code, except executable hashbangs, JSDoc type annotations (`@type`, `@satisfies`, `@import`), and comments required by other applicable rules.

## Incorrect — Describing Obvious Behavior

```ts
// Get the next event.
const nextEvent = events.at(0);
```

Why: the comment only paraphrases the assignment and risks becoming inaccurate.

## Correct — Self-Explanatory Code

```ts
const nextEvent = events.at(0);
```

Why: the identifier communicates the intent without a separate explanation.

## Incorrect — Ordinary JSDoc Description

```ts
/** Format the date in Kyiv timezone. */
export function formatStreamTime(date: Date): string {
  return formatInTimeZone(date, kyivTimezone, fullStreamDateFormat, { locale: uk });
}
```

Why: the JSDoc block describes ordinary code instead of a type annotation required by tooling.

## Correct — Tooling Type Annotation

```ts
/** @type {import('postcss-load-config').Config} */
const config = { plugins: {} };
```

Why: JSDoc `@type`, `@satisfies`, and `@import` annotations tell TypeScript tooling the type of JavaScript values.
