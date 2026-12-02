# Constants Rule

Unnamed runtime values hide their intent and make changes harder to audit.

### Mechanical Reuse and Enum Inference

The reuse rule compares the **actual runtime string value** of named `const` declarations across the entire `src/` tree. It never uses variable names, file ownership, `Status`/`Mode`-style suffixes, or guesses about semantic similarity. Opaque CSS colors written as hexadecimal, `rgb(...)`, or `hsl(...)` are normalized to RGB when the formats are statically recognized. Other strings are compared exactly. When a matching enum member already exists, consumers should use that member rather than creating a parallel `const`. Compiler-required Next.js image-metadata exports are treated separately.

Enums are compared as **complete sets of `member name → literal value` pairs**, independent of declaration order and enum type name. A complete duplicate is redundant. A strict subset or a partially overlapping set is allowed: consolidating a subset into a superset could accidentally accept additional states. Every member within a single enum needs a distinct value.

The `prefer-enum` rule instead asks whether **a writable contract in first-party source** has a mechanically established finite domain. It uses resolved TypeScript symbols and explicit evidence such as a literal union, a Zod enum/discriminated union, or a switch on a project-owned `string`/`number` slot with at least two statically resolved cases and a throwing default. The current switch analysis is deliberately conservative; it does not attempt unrestricted whole-program inference. A few call sites passing different values to a `string` parameter cannot prove that the parameter excludes future or dynamic values.

For example, `setStatus(pending)` and `setStatus(completed)` **alone** are not proof of a closed status domain; `console.log(pending)` and `console.log(completed)` are not first-party writable contracts at all. A verified first-party function that exhaustively handles those cases and throws on the default is evidence that its broad parameter should become a proper enum type.

The linter produces deterministic errors, not mandatory permanent `eslint-disable` comments. Suppressions remain temporary escape hatches for migration or genuine tooling defects, not the way to express independent domains.

- String and numeric literals MUST use named constants or enum members, except in type declarations, Tailwind class expressions, static `data-component` markers, locale dictionaries, Vitest test titles, and module specifiers.
- When specified, static Next.js [`config.matcher`](https://nextjs.org/docs/app/api-reference/file-conventions/proxy#matcher) values and string or numeric options passed directly to [`next/font/google`](https://nextjs.org/docs/app/api-reference/components/font#google-fonts) or [`next/font/local`](https://nextjs.org/docs/app/api-reference/components/font#local-fonts) loaders MUST be written as inline literals for build-time analysis; these are compiler requirements, not exceptions based on file type.
- A one-member TypeScript enum MUST be replaced with a named `const`; names alone cannot justify an enum domain.
- A project-owned value slot with a mechanically proven closed set of at least two alternatives MUST use a TypeScript `enum`; observed call values or naming patterns alone are insufficient.
- Two complete TypeScript enums with identical member names and values MUST reuse one canonical enum; strict subsets and partial overlaps MAY remain independent.
- Each member of a TypeScript enum MUST have a unique value; duplicate values within one enum are forbidden.
- Identical string values declared as `const` MUST reuse one canonical definition project-wide, including matching enum members; numbers only require reuse when their typed contract proves identity.
- Repeated construction of the same supported CSS transform function in intrinsic JSX style objects MUST reuse a shared utility instead of individual syntax fragments.
- A constant's name MUST be `camelCase`, except when a framework requires an exact export name.
- Next.js image metadata files (`icon`, `apple-icon`, `opengraph-image`, and `twitter-image` under `app/`) MAY each declare their own named `contentType` constant. These are independent [framework metadata exports](https://nextjs.org/docs/app/api-reference/file-conventions/metadata/app-icons#contenttype), so identical MIME values in separate image routes MUST NOT trigger cross-file constant reuse.
- A constant or enum MUST remain in its declaring file while it is only used locally or imported together with its owning component; only independent consumers require extraction.
- Outside configuration modules, shared constants and enums MUST live in `constants/` at their direct consumers' CCF, using `src/constants/` when the CCF is `src/features/`.
- A constant with no consumer outside `src/app/` MUST live under `src/features/<feature>/`. If no existing feature applies, it MUST introduce a new feature folder.
- A `constants/` file MUST split exported constants whose direct consumers have different CCFs.
- A constants module with exported values proven to belong to distinct semantic domains MUST be split into cohesive, domain-named modules.
- Constants modules at the same CCF MUST be grouped when all their exports belong to the same proven domain.
- A `constants/` folder MUST expose shared constants through `index.ts`, defining them there when it has at most one public sibling file and re-exporting grouped public constants otherwise; imports between sibling files MUST be direct.

## Incorrect — Inline Runtime Values

```tsx
function Card() {
  return <section title="Draft">Draft</section>;
}

fetch("/api/drafts");
localStorage.setItem("theme", value);
setTimeout(refresh, 5000);
const dimensions = { width: 360, height: 640 };
```

Why: UI copy, API URLs, storage keys and numeric values are runtime values, even when they are used only once. This includes `-1`, `0`, and `1`.

## Correct — Named Runtime Values and Direct Class Strings

```tsx
const draftTitle = "Draft";
const themeStorageKey = "theme";
const refreshDelayMs = 5000;
const previewWidth = 360;
const previewHeight = 640;

enum ApiRoute {
  Drafts = "/api/drafts",
  Post = "/api/post",
}

const cardVariants = cva("border p-4", {
  variants: {
    selected: {
      true: "border-primary",
      false: "border-divider",
    },
  },
});

type CardProps = VariantProps<typeof cardVariants> & { loading: boolean };

function Card({ selected, loading }: CardProps) {
  return (
    <section className={cn(cardVariants({ selected }), loading && "opacity-50")} title={draftTitle}>
      <span className="font-medium">{draftTitle}</span>
    </section>
  );
}

fetch(ApiRoute.Drafts);
localStorage.setItem(themeStorageKey, value);
setTimeout(refresh, refreshDelayMs);
const dimensions = { width: previewWidth, height: previewHeight };
```

Why: runtime data has named definitions, while the styling literals remain directly in JSX, `cn()`, and CVA.

## Incorrect — Extracting Next.js Font Loader Options

```tsx
import { Inter } from "next/font/google";

const fontSubsets = ["latin", "cyrillic"];
const inter = Inter({ subsets: fontSubsets });
```

Why: Next.js requires a literal array directly in the font loader call and cannot extract it from an identifier at build time.

## Correct — Compiler-Required Next.js Font Literals

```tsx
import { Inter, Inconsolata } from "next/font/google";
import localFont from "next/font/local";

const inter = Inter({ subsets: ["latin", "cyrillic"], display: "swap" });
const mono = Inconsolata({ subsets: ["latin"] });
const brand = localFont({ src: [{ path: "./fonts/brand.woff2", weight: "400" }] });
```

Why: Next.js's font loader requires these values in the static call-site AST, so referencing named constants breaks the build. The exception is limited to static configuration of directly imported Next.js font-loader functions; other runtime literals still require names.

## Incorrect — Screaming-Case Constant for an Ordinary Value

```ts
// src/constants/index.ts
export const MAX_FILE_SIZE = 20_971_520;
```

Why: `MAX_FILE_SIZE` is a plain value with no framework requirement on its name, so it must be `camelCase`.

## Correct — camelCase Constant

```ts
// src/constants/index.ts
export const maxFileSize = 20_971_520;
```

Why: `maxFileSize` has a descriptive camelCase name and stores the precomputed value.

## Incorrect — Literal String Concatenation

```ts
const fullName = "first" + "second";
```

Why: a static string is assembled from multiple literals instead of being defined as one value.

## Correct — Precomputed String

```ts
const fullName = "firstsecond";
showName(fullName);
```

Why: the value is precomputed, not assembled from redundant literal fragments.

## Incorrect — Coupling Independent Numeric Values

```ts
const maxRetryCount = 3;

retryRequest(maxRetryCount);
setMaximumAttachments(maxRetryCount);
```

Why: changing the retry limit would also change the unrelated attachment limit.

## Correct — Independent Equal Numeric Values

```ts
const maxRetryCount = 3;
const maxAttachmentCount = 3;

retryRequest(maxRetryCount);
setMaximumAttachments(maxAttachmentCount);
```

Why: retry limits and attachment limits represent independent requirements.

## Incorrect — `as const` Object for a Fixed Set of Values

```ts
// src/constants/index.ts
const languageLabels = { ua: "UA", pl: "PL", en: "EN" } as const;
```

Why: `languageLabels` maps fixed keys to literal string values, which is exactly what an `enum` expresses; an `as const` object hides that intent behind a generic literal type.

## Correct — `enum` for a Fixed Set of Values

```ts
// src/constants/index.ts
enum LanguageLabel {
  Ukrainian = "UA",
  Polish = "PL",
  English = "EN",
}
```

Why: `LanguageLabel` states its closed set of values as an `enum`, matching the constant's actual shape.

## Incorrect — Literal Union for a Fixed Named Set

```ts
export type AlignmentGuideId = "center-x" | "center-y" | "top" | "bottom" | "left" | "right";
```

Why: the alias introduces a named closed set of primitive values but provides no enum members for consumers to reference.

## Correct — Enum for a Fixed Named Set

```ts
export enum AlignmentGuideId {
  CenterX = "center-x",
  CenterY = "center-y",
  Top = "top",
  Bottom = "bottom",
  Left = "left",
  Right = "right",
}
```

Why: the enum gives the closed set one canonical runtime and type-level representation.

## Incorrect — Const Tuple Used as a Named Enum Domain

```ts
export const draftMediaStatuses = ["pending", "stored", "too_large", "failed"] as const;
export type DraftMediaStatus = (typeof draftMediaStatuses)[number];
const draftMediaRowSchema = z.object({ status: z.enum(draftMediaStatuses) });
```

Why: the tuple defines a reusable domain in both the type system and runtime validation. Maintain one named TypeScript enum instead; this also lets different features import the same definition without duplicating string arrays.

## Correct — Named Enum Used by Zod

```ts
export enum DraftMediaStatusEnum {
  Pending = "pending",
  Stored = "stored",
  TooLarge = "too_large",
  Failed = "failed",
}

const draftMediaRowSchema = z.object({ status: z.enum(DraftMediaStatusEnum) });
```

Why: the enum is the single source of truth for runtime and type-level values. Ordinary tuples used for ordering, positional data, or options are unaffected unless they define an enum-like domain.

## Incorrect — Inline Literal Union for a Property

```ts
interface AlignmentGuide {
  axis: "horizontal" | "vertical";
  kind: "center" | "edge";
}
```

Why: each property declares a reusable closed domain with raw literals instead of giving that domain canonical enum members.

## Correct — Enum Types for Closed Property Domains

```ts
enum AlignmentGuideAxis {
  Horizontal = "horizontal",
  Vertical = "vertical",
}

enum AlignmentGuideKind {
  Center = "center",
  Edge = "edge",
}

interface AlignmentGuide {
  axis: AlignmentGuideAxis;
  kind: AlignmentGuideKind;
}
```

Why: callers use canonical enum members instead of repeating domain literals.

## Incorrect — Enum for Structural Key Selection

```ts
enum PositionKey {
  X = "x",
  Y = "y",
  Width = "width",
  Height = "height",
}

type LayerBox = Pick<Position, PositionKey>;
```

Why: the enum invents a runtime domain only to select keys from an existing type.

## Correct — Literal Union as Structural Key Selection

```ts
type LayerBox = Pick<Position, "x" | "y" | "width" | "height">;
```

Why: these literals select keys from an existing type; they do not declare a new domain of runtime values.

## Incorrect — Renaming a Framework-Required Export

```ts
// src/app/api/posts/route.ts
export const httpGet = withResponse(postsApiContract, async () => ({ data: [] }));
```

Why: Next.js requires the exact name `GET` for this export to be recognized as a route handler.

## Correct — Framework-Required Name Kept As Is

```ts
// src/app/api/posts/route.ts
export const GET = withResponse(postsApiContract, async () => ({ data: [] }));
```

Why: `GET` is the required Next.js export name; `withResponse` also preserves the route-handler boundary. Other constants use `camelCase`.

## Incorrect — Constant Imported Without `constants/index.ts`

```ts
// src/features/billing/constants/max-retries.ts
export const maxRetries = 3;
```

```ts
// src/features/billing/hooks/use-retry-payment.ts
import { maxRetries } from "../constants/max-retries";
```

Why: the consumer bypasses the feature's `constants/index.ts`.

## Correct — Constants Defined in `constants/index.ts`

```ts
// src/features/billing/constants/index.ts
export const maxRetries = 3;
export const retryDelayMs = 1_000;
```

```ts
// src/features/billing/hooks/use-retry-payment.ts
import { maxRetries } from "../constants";
```

Why: the constants are available through the feature's `constants/index.ts`.

## Incorrect — Feature and Composition Constant Kept in a Feature

```ts
// src/features/billing/constants/index.ts
export const paymentRetryDelayMs = 1_000;

// src/features/billing/hooks/use-retry-payment.ts
import { paymentRetryDelayMs } from "../constants";

// src/compositions/BillingDashboard.tsx
import { paymentRetryDelayMs } from "@/features/billing/constants";
```

Why: the feature and composition have `src/` as their CCF, but the constant remains in the billing feature.

## Correct — Feature and Composition Constant in `src/constants/`

```ts
// src/constants/index.ts
export const paymentRetryDelayMs = 1_000;
```

```tsx
// src/features/billing/hooks/use-retry-payment.ts
import { paymentRetryDelayMs } from "@/constants";

// src/compositions/BillingDashboard.tsx
import { paymentRetryDelayMs } from "@/constants";
```

Why: the feature and composition have `src/` as their CCF, so the constant lives in `src/constants/`.

## Incorrect — Route-Only Constant in `src/constants/`

```ts
// src/constants/max-render-jobs.ts
export const maxRenderJobs = 10;
```

```ts
// src/app/api/render-instagram-content/route.ts
import { maxRenderJobs } from "@/constants/max-render-jobs";
```

Why: the constant's only consumer is a route under `src/app/`, which never counts toward a CCF, so `src/constants/` has not been earned by any real reuse.

## Correct — Route-Only Constant in the Feature It Represents

```ts
// src/features/editor/constants/index.ts
export const maxRenderJobs = 10;
```

```ts
// src/app/api/render-instagram-content/route.ts
import { maxRenderJobs } from "@/features/editor/constants";
```

Why: with no consumer outside `src/app/`, the constant belongs in the feature it represents, the same way a component with no outside consumer does.
