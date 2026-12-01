# Configuration Rule

Configuration modules centralize values that control application behavior. This rule keeps each module and the files that only support it together in `src/config/`.

- All configuration modules MUST live in `src/config/`.
- A configuration module MUST be one `src/config/<config-name>/` folder with `index.ts` as its entry point.
- A consumer outside a configuration module MUST import its exports through its `index.ts` entry point.
- Configuration-owned constants and enums MUST live in `index.ts` or a meaningful direct sibling `<group>.ts`.
- Configuration constants and enums exported by `index.ts` MUST be defined there; internal-only ones MAY stay in sibling files.
- A configuration support file MUST NOT import its module's `index.ts`, even for types.
- A configuration type, schema, or utility used by another file MUST be extracted, even with one consumer. Private file-local types MAY stay local.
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
