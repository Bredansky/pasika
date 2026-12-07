# Support Ownership Rule

A support file must have a real owner, not merely a plausible directory. Dead exports and files create misleading abstractions.

- Every exported support value MUST have an external consumer, and every support file without consumers or exported values MUST be removed; a value used only within its defining module MUST remain private.

## Incorrect — Orphaned Feature Utility

```ts
// src/features/billing/utils/calculate-unused-total.ts
export function calculateUnusedTotal() {
  return 0;
}
```

Why: no production or test file consumes the exported function, so moving it to a feature folder does not justify keeping it.

## Correct — Utility With a Real Consumer

```ts
// src/features/billing/utils/calculate-invoice-total.ts
export function calculateInvoiceTotal(items: InvoiceItem[]) {
  return items.reduce((total, item) => total + item.amount, 0);
}
```

```ts
// src/features/billing/prepare-invoice.ts
import { calculateInvoiceTotal } from "./utils/calculate-invoice-total";

export const total = calculateInvoiceTotal(items);
```

Why: the utility is consumed by the feature that owns it.
