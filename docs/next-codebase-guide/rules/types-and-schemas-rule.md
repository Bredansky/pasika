# Types and Schemas Rule

Types and schemas are easy to bury in component files or scatter across the project. This rule keeps them close to one component and gives independently used ones a consistent location.

- Application source MUST NOT use `as const` assertions; use an explicit type, `satisfies`, a named constant, or a TypeScript enum instead.
- Application source MUST NOT use the broad TypeScript `object` type, including nested generic positions such as `Record<string, object>`; declare the required fields with an explicit interface or a specific type instead. Object literals, `typeof value === "object"` runtime checks, and schema constructors such as `z.object(...)` are unaffected.
- A type alias MUST NOT derive a union from an object's values through `(typeof value)[keyof typeof value]`; use an existing enum type or `typeof` a single named constant instead.
- A type or schema declared in a component MUST stay in that component file until another file imports it without the component where it is defined.
- A type or schema declared outside a component MUST stay in its file until another file needs it without using the code in that file.
- Extracted types and schemas MUST live in their matching `types/` or `schemas/` folder at the CCF of their consumers.
- When a type or schema's CCF is `src/features/`, it MUST move to `src/types/` or `src/schemas/`.
- A `types/` or `schemas/` folder with no sibling file MUST define its exports directly in `index.ts`; with exactly one sibling file, it MUST define that file's exports directly in `index.ts`; with several sibling files, it MUST group related types and schemas in files that `index.ts` re-exports.
- A file in `types/` or `schemas/` MUST calculate each exported type or schema's CCF from that item's direct consumers and MUST split exports whose CCFs differ.
- Client-safe extracted types and schemas MUST be imported through their folder's `index.ts`.
- A type or schema used only to implement one configuration file MUST live in that file's `types/` or `schemas/` folder.
- A type MAY stay in `src/config/<config-name>/` when its meaning is derived from the configuration that it parameterizes, even when consumers exist outside the configuration file.
- A schema's name MUST be `camelCase`.
- A type or schema used by one feature, including through its `src/app/` entrypoints, MUST live in that feature's matching `types/` or `schemas/` folder; one used by multiple features belongs at root.

## Incorrect — Feature and Composition Type Kept in a Feature

```text
src/
├── compositions/
│   └── BillingDashboard.tsx
├── features/
│   └── billing/
│       ├── invoice.tsx
│       └── types/
│           ├── billing.ts
│           └── index.ts
```

```tsx
// src/features/billing/invoice.tsx
import type { InvoiceDetails } from "./types";

// src/compositions/BillingDashboard.tsx
import type { InvoiceDetails } from "@/features/billing/types";
```

Why: the feature and composition have `src/` as their CCF, but the type remains in the billing feature.

## Correct — Feature and Composition Type in `src/types/`

```text
src/
├── compositions/
│   └── BillingDashboard.tsx
├── features/
│   └── billing/
│       └── invoice.tsx
└── types/
    └── index.ts
```

```ts
// src/types/index.ts
export type InvoiceDetails = {
  id: string;
  totalCents: number;
};
```

```tsx
// src/features/billing/invoice.tsx
import type { InvoiceDetails } from "@/types";

// src/compositions/BillingDashboard.tsx
import type { InvoiceDetails } from "@/types";
```

Why: the feature and composition have `src/` as their CCF, so the type lives in `src/types/`.

## Incorrect — Type Imported Independently from a Component

```tsx
// src/features/billing/invoice.tsx
export type DateRange = { from: Date; to: Date };

export function Invoice({ range }: { range: DateRange }): React.JSX.Element {
  return <InvoiceView range={range} />;
}
```

```ts
// src/features/billing/hooks/use-billing-filter.ts
import type { DateRange } from "../invoice";
```

Why: the hook reaches into a component file for a type it uses independently.

## Correct — Independently Used Type Extracted

```ts
// src/features/billing/types/index.ts
export type DateRange = { from: Date; to: Date };

// src/features/billing/hooks/use-billing-filter.ts
import { type DateRange } from "../types";
```

Why: the component and hook can use the billing feature's types index independently.

## Incorrect — Schema Named in PascalCase

```ts
// src/schemas/index.ts
import { z } from "zod";

export const InvoiceSchema = z.object({
  amount: z.number().positive(),
});
```

Why: `InvoiceSchema` is PascalCase, which this rule reserves for types.

## Correct — Schema Named in camelCase

```ts
// src/schemas/index.ts
import { z } from "zod";

export const invoiceSchema = z.object({
  amount: z.number().positive(),
});
```

Why: `invoiceSchema` is `camelCase`, matching the naming convention for constants.

## Incorrect — Route-Only Schema in the Feature It Represents

```ts
// src/features/editor/schemas/index.ts
import { z } from "zod";

export const githubErrorResponseSchema = z.object({
  message: z.string().optional(),
});
```

```ts
// src/app/api/render-instagram-content/route.ts
import { githubErrorResponseSchema } from "@/features/editor/schemas";
```

Why: support files count app imports, unlike components; a route-only schema belongs at the root rather than in a feature-local support folder.

## Correct — Route-Only Schema in `src/schemas/`

```ts
// src/schemas/index.ts
import { z } from "zod";

export const githubErrorResponseSchema = z.object({
  message: z.string().optional(),
});
```

```ts
// src/app/api/render-instagram-content/route.ts
import { githubErrorResponseSchema } from "@/schemas";
```

Why: an app route is a valid consumer for support-file CCF, and app entrypoints cannot host support folders. Its location resolves to `src/schemas/`.
