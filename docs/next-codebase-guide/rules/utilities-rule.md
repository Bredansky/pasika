# Utilities Rule

Pure functions should not be hidden in component files. This rule extracts them to a predictable `utils/` folder and keeps their imports direct.

- A pure function MUST be extracted to `utils/`, even when it has one consumer.
- An extracted utility MUST live in the `utils/` folder at the CCF of its consumers.
- When a utility's CCF is `src/features/`, it MUST move to `src/utils/`.
- A utility used only to implement one configuration file MUST live in that file's `utils/` folder.
- An extracted utility used from `src/app/` MUST count that app entrypoint toward its CCF. An app-only utility or one shared between app and another layer belongs in `src/utils/`.
- An exported utility MUST have an external consumer; an unused export MUST be removed or kept private when used only within its module, and a `utils/` file with no consumers or exports MUST be removed.
- Utilities that are used together MAY be grouped in one file.
- An exported utility's CCF MUST be calculated from that export's direct consumers, not from every export in the file that declares it.
- Exports with different CCFs MUST be split into separately placed utility files.
- A utility MUST be imported directly without a barrel.
- A utility file that exports one function MUST have a name in that function's kebab-case form.

## Incorrect — Pure Function Left Beside Its Consumer

```tsx
// src/features/billing/invoice.tsx
const calculateInvoiceTotal = (items: InvoiceItem[]): number => {
  return items.reduce((total, item) => total + item.amount, 0);
};

export function Invoice({ items }: InvoiceProps): React.JSX.Element {
  const total = calculateInvoiceTotal(items);
  return <InvoiceTotal value={total} />;
}
```

Why: the pure function is mixed into a component file.

## Correct — Pure Function in a Directly Imported Utility File

```ts
// src/features/billing/utils/calculate-invoice-total.ts
export function calculateInvoiceTotal(items: InvoiceItem[]): number {
  return items.reduce((total, item) => total + item.amount, 0);
}
```

```tsx
// src/features/billing/invoice.tsx
import { calculateInvoiceTotal } from "./utils/calculate-invoice-total";

export function Invoice({ items }: InvoiceProps): React.JSX.Element {
  const total = calculateInvoiceTotal(items);
  return <InvoiceTotal value={total} />;
}
```

Why: the function has a focused utility file in the billing feature's `utils/` folder.

## Incorrect — Shared Utility Kept in a Feature

```ts
// src/features/billing/utils/format-retry-delay.ts
export function formatRetryDelay(milliseconds: number): string {
  return `${milliseconds / 1000} seconds`;
}
```

```tsx
// src/features/billing/invoice.tsx
import { formatRetryDelay } from "./utils/format-retry-delay";

// src/compositions/billing-dashboard.tsx
import { formatRetryDelay } from "@/features/billing/utils/format-retry-delay";
```

Why: the utility is imported by both a feature and a composition, so it cannot stay in the billing feature.

## Correct — Shared Utility in `src/utils/`

```ts
// src/utils/format-retry-delay.ts
export function formatRetryDelay(milliseconds: number): string {
  return `${milliseconds / 1000} seconds`;
}
```

```tsx
// src/features/billing/invoice.tsx
import { formatRetryDelay } from "@/utils/format-retry-delay";

// src/compositions/billing-dashboard.tsx
import { formatRetryDelay } from "@/utils/format-retry-delay";
```

Why: the utility's CCF is `src/`, so it lives in `src/utils/`.

## Incorrect — Route-Only Utility in the Feature It Represents

```ts
// src/features/editor/utils/absolutize-media-urls.ts
export function absolutizeMediaUrls(order: RenderOrder): RenderOrder {
  // ...
}
```

```ts
// src/app/api/render-instagram-content/route.ts
import { absolutizeMediaUrls } from "@/features/editor/utils/absolutize-media-urls";
```

Why: support files count app imports, unlike components; a route-only utility belongs at the root rather than in a feature-local support folder.

## Correct — Route-Only Utility in `src/utils/`

```ts
// src/utils/absolutize-media-urls.ts
export function absolutizeMediaUrls(order: RenderOrder): RenderOrder {
  // ...
}
```

```ts
// src/app/api/render-instagram-content/route.ts
import { absolutizeMediaUrls } from "@/utils/absolutize-media-urls";
```

Why: an app route is a valid consumer for support-file CCF, and app entrypoints cannot host support folders. Its location resolves to `src/utils/`.
