# Exports and Imports Rule

Without consistent exports, import paths, and layer boundaries, it is harder to tell what a file contains and which files may depend on it. This rule gives each file a predictable export style and keeps imports consistent with the application structure.

- A file that exports values MUST use named exports unless a framework or third-party package requires a different export style for that file.
- Imports MUST use named imports instead of namespace imports.
- An internal application export with no consumers MUST be removed or kept private when locally used.
- A `constants/`, `types/`, or `schemas/` `index.ts` or `server.ts` MUST re-export local sibling modules with `export * from` or `export type * from`, not named re-exports.
- A file MUST NOT create a circular dependency through an `index.ts` entry point.
- An `index.ts` or support-folder `server.ts` MUST NOT re-export modules from outside its own folder.
- Server-only runtime dependencies from `constants/`, `types/`, or `schemas/` MUST be imported through the folder's `server.ts` entry point.
- Consecutive import declarations MUST NOT be separated by a blank line unless the preceding import is `import "server-only";`.
- A `server-only` marker MUST be separated from the next import declaration by a blank line.
- An import within the same architectural layer whose target is in the current directory or its direct parent directory MUST use a relative path with `./` or `../`, except when the target belongs to a different support folder.
- An import from one support folder into a different support folder MUST use the `@/*` alias, even when the target is a direct parent or sibling folder.
- An import from a root support folder (`config/`, `constants/`, `hooks/`, `locales/`, `schemas/`, `types/`, `utils/`) into a different root support folder MUST use the `@/*` alias.
- An import between architectural layers MUST use the `@/*` alias, even when a relative path would require only one parent traversal.
- A relative import MUST NOT traverse more than one parent directory; use the `@/*` alias instead of `../../` or deeper paths.
- A file under `src/compositions/` MUST NOT import from `src/app/`.
- A file in a feature folder MUST NOT import from another feature folder, `src/compositions/`, or `src/app/`.
- A file under `src/shared/` MUST NOT import from `src/app/`, `src/compositions/`, or a feature folder.
- A file in the `root` layer, including framework-required files directly under `src/`, MUST NOT import from `src/app/`, `src/compositions/`, a feature folder, or `src/shared/`.
- A configuration module MUST import only from root support folders and its own files.

## Incorrect — Support Barrel Filters A Local Module

```ts
// src/features/editor/Poster/types/index.ts
export type { CanvasPayload, Layer } from "./canvas";
```

Why: the barrel chooses a subset of the local module's exports, creating a second place that controls the module's public surface.

## Correct — Support Barrel Mirrors The Local Module

```ts
// src/features/editor/Poster/types/index.ts
export type * from "./canvas";
```

Why: the barrel mirrors the local module exactly. If a declaration should not be public, remove its `export` in `canvas.ts`; if its name is wrong, rename the declaration at its source rather than in the barrel.

## Incorrect — Single-Export Utility Uses a Default Export

```ts
// src/utils/format-duration.ts
export default function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}
```

Why: files use named exports even when they expose one item.

## Correct — Single-Export Utility Uses a Named Export

```ts
// src/utils/format-duration.ts
export function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}
```

Why: the utility uses the same named-export form as every other file that does not have a package-required export contract.

## Incorrect — Relative Path Traverses Multiple Parents

```ts
// src/features/billing/InvoiceCard/rows/row.tsx
import { format } from "../../utils/format";
```

Why: relative imports may traverse at most one parent directory. A `../../` path must use the `@/*` alias instead.

## Correct — Alias For Deep Import

```ts
// src/features/billing/InvoiceCard/rows/row.tsx
import { format } from "@/features/billing/utils/format";
```

Why: imports requiring multiple parent traversals use the `@/*` alias.

## Incorrect — Alias For A Direct Parent Import

```ts
// src/features/stream/StreamBoard/schedule.ts
import { buildSchedule } from "@/features/stream/schedule-builder";
```

Why: the target belongs to the same feature layer and is in the importer's direct parent directory, so the import must use `../`.

## Correct — Relative Path To The Direct Parent

```ts
// src/features/stream/StreamBoard/schedule.ts
import { buildSchedule } from "../schedule-builder";
```

Why: one parent traversal within the same layer is allowed and must remain relative.

## Incorrect — Relative Import Between Support Folders

```ts
// src/features/telegram/utils/append-revision.ts
import { draftRevisionRowSchema } from "../schemas";
```

Why: `utils/` and `schemas/` are different support folders, so the import uses the `@/*` alias even though the path needs only one parent traversal.

## Correct — Alias Between Support Folders

```ts
// src/features/telegram/utils/append-revision.ts
import { draftRevisionRowSchema } from "@/features/telegram/schemas";
```

Why: imports between different support folders always use the root alias.

## Incorrect — Relative Import Across Layers

```ts
// src/compositions/donation-milestone.tsx
import { RetroButton } from "../shared/retro-button";
```

Why: the relative import crosses from the compositions layer to the shared layer.

## Correct — Alias For Cross-Layer Import

```ts
// src/compositions/donation-milestone.tsx
import { RetroButton } from "@/shared/retro-button";
```

Why: cross-layer dependencies use the root alias even when the relative path would be short.

## Incorrect — Next.js Page Uses a Named Export

```tsx
// src/app/contact/page.tsx
import { locales } from "@/locales";

export function Page(): React.JSX.Element {
  return <main>{locales.contactUs}</main>;
}
```

Why: Next.js requires a `page.tsx` file to default-export its page component.

## Correct — Next.js Page Uses a Default Export

```tsx
// src/app/contact/page.tsx
import { locales } from "@/locales";

export default function Page(): React.JSX.Element {
  return <main>{locales.contactUs}</main>;
}
```

Why: the page follows the export contract Next.js requires.
