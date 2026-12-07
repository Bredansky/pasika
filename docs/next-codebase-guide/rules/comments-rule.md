# Comments Rule

Comments quickly become stale and obscure intent. Keep source code self-explanatory while preserving annotations required by tooling.

- Comments MUST NOT appear in JavaScript, TypeScript, JSX, TSX, or CSS, except executable hashbangs and Pasika-required CSS annotations (consumer groups, Tailwind defaults, and external providers) in their prescribed syntax and placement.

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
