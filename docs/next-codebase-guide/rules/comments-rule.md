# Comments Rule

Routine comments repeat what the code already says and quickly become stale. Keep application code self-explanatory while preserving annotations required by enforceable CSS contracts.

- JavaScript and TypeScript source files MUST NOT contain line, block, JSDoc, or JSX comments.
- Executable script hashbangs MUST remain permitted as interpreter directives, not prose comments.
- Application CSS MUST NOT contain comments except annotations required by Pasika's CSS consumer-group, Tailwind-default, and external-provider rules.
- Permitted CSS annotations MUST follow the exact syntax and placement of their corresponding CSS rules.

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

## Incorrect — Arbitrary Stylesheet Annotation

```css
/* Make this look nice */
@utility frame {
  @apply rounded-md;
}
```

Why: the comment is not an ownership or provider annotation recognized by Pasika.

## Correct — Required CSS Ownership Annotation

```css
/* Group: features/editor/editor-panel.tsx */
@utility editor-frame {
  @apply rounded-md;
}
```

Why: the group header identifies the CSS consumer in the format enforced by Pasika.
