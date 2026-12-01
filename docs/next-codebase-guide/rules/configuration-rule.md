# Configuration Rule

Configuration modules centralize values that control application behavior. This rule keeps each module and the files that only support it together in `src/config/`.

- All configuration modules MUST live in `src/config/`.
- A configuration module MUST be one `src/config/<config-name>/` folder with `index.ts` as its entry point.
- A consumer outside a configuration module MUST import its exports through its `index.ts` entry point.
- Configuration-owned constants and enums MUST live in `index.ts` or a meaningful direct sibling `<group>.ts`.
- A configuration entry point MUST declare an enum or constant directly when it both uses and publicly exports it, rather than importing and re-exporting the same definition.
- A configuration support file MUST NOT import from its own configuration entry point, including type-only imports; entry points may import from their support files.
- A type, schema, or utility imported by another file only to implement one configuration module MUST be extracted even with one consumer; private file-local types MAY remain in their declaring configuration file.
- An extracted configuration type, schema, or utility MUST live in its matching dedicated folder under `src/config/<config-name>/`.
- An extracted configuration schema or utility MUST move to its matching root support folder when a consumer outside its configuration module imports it.

## Incorrect — Supporting Schema Outside Its Configuration Module

```text
src/config/
├── home-feed/
│   └── index.ts
└── home-feed-schema.ts
```

Why: the schema sits outside the `home-feed/` configuration module.

## Correct — Configuration Module with Its Supporting Schema

```text
src/config/
└── home-feed/
    ├── index.ts
    └── schemas/
        └── index.ts
```

```ts
// src/config/home-feed/index.ts
import { homeFeedConfigSchema } from "./schemas";

export const homeFeedConfig = homeFeedConfigSchema.parse({
  freshVideoMaxAgeDays: 7,
});
```

Why: the supporting schema lives inside the configuration module that owns it.
