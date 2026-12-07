# Hook Extraction Rule

Keeping every hook inline makes components bloated, while extracting every hook adds indirection without benefit. This rule defines concrete reuse and imperative-complexity triggers for extraction.

- A custom hook MUST be extracted to its own file when two or more consumers use it.
- Single-consumer hook logic MUST be extracted when its extraction score reaches two.
- An extracted custom hook MUST live in a `hooks/` folder at the CCF of its consumers.
- When a custom hook's CCF is `src/features/`, it MUST move to `src/hooks/`.
- A custom hook with one consumer whose extraction score is below two MUST NOT remain as a custom hook abstraction; its built-in hooks, state, effects, and handlers MUST be declared directly in the consumer.
- An exported hook MUST have an external consumer; an unused export MUST be removed or kept private when used only within its module, and a `hooks/` file with no consumers or exports MUST be removed.

## Incorrect — Two Imperative Categories Left Inline

```tsx
// src/features/player/player.tsx
export function Player({ src }: PlayerProps): React.JSX.Element {
  useEffect(() => {
    player.on("play", handlePlay);
    player.on("pause", handlePause);
    player.load(src);

    return () => {
      player.off("play", handlePlay);
      player.off("pause", handlePause);
      player.destroy();
    };
  }, [src]);

  return <PlayerView />;
}
```

Why: the hook combines two distinct kinds of work beyond `useEffect` — subscribing to player events and managing resource lifecycle — reaching an extraction score of 2.

## Correct — Complex Single-Use Hook Extracted

```ts
// src/features/player/hooks/use-player-setup.ts
export function usePlayerSetup(src: string): void {
  useEffect(() => {
    player.on("play", handlePlay);
    player.on("pause", handlePause);
    player.load(src);

    return () => {
      player.off("play", handlePlay);
      player.off("pause", handlePause);
      player.destroy();
    };
  }, [src]);
}
```

```tsx
// src/features/player/player.tsx
import { usePlayerSetup } from "./hooks/use-player-setup";

export function Player({ src }: PlayerProps): React.JSX.Element {
  usePlayerSetup(src);
  return <PlayerView />;
}
```

Why: the extracted hook still combines the same two kinds of work, keeping the component focused on rendering.

## Incorrect — Reused Hook Kept Inline

```tsx
// src/features/billing/invoice.tsx
const useInvoiceSort = (invoices: Invoice[]): Invoice[] => {
  return useMemo(() => invoices.toSorted(byDate), [invoices]);
};

// src/features/billing/invoice-summary.tsx
const useInvoiceSort = (invoices: Invoice[]): Invoice[] => {
  return useMemo(() => invoices.toSorted(byDate), [invoices]);
};
```

Why: two components use the same hook behavior, so keeping it inline duplicates it.

## Correct — Reused Hook Extracted

```ts
// src/features/billing/hooks/use-invoice-sort.ts
export function useInvoiceSort(invoices: Invoice[]): Invoice[] {
  return useMemo(() => invoices.toSorted(byDate), [invoices]);
}
```

```tsx
// src/features/billing/invoice.tsx
import { useInvoiceSort } from "./hooks/use-invoice-sort";

// src/features/billing/invoice-summary.tsx
import { useInvoiceSort } from "./hooks/use-invoice-sort";
```

Why: the hook has two consumers, so it has its own file.

## Incorrect — Simple Single-Use Hook Extracted

```ts
// src/features/billing/hooks/use-invoice-sort.ts
export function useInvoiceSort(invoices: Invoice[]): Invoice[] {
  return useMemo(() => invoices.toSorted(byDate), [invoices]);
}
```

```tsx
// src/features/billing/invoice.tsx
import { useInvoiceSort } from "./hooks/use-invoice-sort";

export function Invoice({ invoices }: InvoiceProps): React.JSX.Element {
  const sortedInvoices = useInvoiceSort(invoices);
  return <InvoiceList invoices={sortedInvoices} />;
}
```

Moving the hook beside its only consumer does not fix the problem either:

```tsx
// src/features/billing/invoice.tsx
function useInvoiceSort(invoices: Invoice[]): Invoice[] {
  return useMemo(() => invoices.toSorted(byDate), [invoices]);
}

export function Invoice({ invoices }: InvoiceProps): React.JSX.Element {
  const sortedInvoices = useInvoiceSort(invoices);
  return <InvoiceList invoices={sortedInvoices} />;
}
```

Why: the hook has one consumer and calls only `useMemo`, scoring zero. A separate file adds indirection, while moving the same abstraction beside its consumer only removes the file boundary; neither has an extraction trigger.

## Correct — Simple Single-Use Logic Inlined

```tsx
// src/features/billing/invoice.tsx
export function Invoice({ invoices }: InvoiceProps): React.JSX.Element {
  const sortedInvoices = useMemo(() => invoices.toSorted(byDate), [invoices]);
  return <InvoiceList invoices={sortedInvoices} />;
}
```

Why: the React primitive and its derived state live directly in the sole consumer until reuse or imperative complexity provides a mechanical extraction trigger.

## Incorrect — Two Distinct Hooks Extracted Before They're Enough

```ts
// src/features/player/hooks/use-player-volume.ts
export function usePlayerVolume(src: string): RefObject<HTMLVideoElement | null> {
  const playerRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    console.log("volume src changed", src);
  }, [src]);

  return playerRef;
}
```

Why: `useRef` and `useEffect` are two distinct hooks, worth one point no matter how many are called, and neither call subscribes, does external I/O, manipulates the DOM, or manages a resource's lifecycle — any of which would add a second point.

## Correct — Two Distinct Hooks Inline

```tsx
// src/features/player/player.tsx
export function Player({ src }: PlayerProps): React.JSX.Element {
  const playerRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    console.log("volume src changed", src);
  }, [src]);

  return <PlayerView ref={playerRef} />;
}
```

Why: scoring 1, the hook stays inline until a side-effect category — a subscription, external I/O, DOM manipulation, or resource lifecycle — or a second consumer gives it a mechanical extraction trigger.
