# Constants Rule

Unnamed runtime values hide their intent and make changes harder to audit.

- String and numeric literals MUST use named constants or enum members, except in type declarations, Tailwind class expressions, static `data-component` markers, locale dictionaries, Vitest test titles, and module specifiers.
- When specified, static Next.js [`config.matcher`](https://nextjs.org/docs/app/api-reference/file-conventions/proxy#matcher) values and string or numeric options passed directly to [`next/font/google`](https://nextjs.org/docs/app/api-reference/components/font#google-fonts) or [`next/font/local`](https://nextjs.org/docs/app/api-reference/components/font#local-fonts) loaders MUST be written as inline literals for build-time analysis; these are compiler requirements, not exceptions based on file type.
- A parameter, variable, or property with a proven closed set of two or more values MUST use a TypeScript `enum`; enum members MUST NOT be reused across incompatible semantic domains.
- Two complete TypeScript enums with identical member names and values MUST reuse one canonical enum throughout the project.
- Identical string values declared as `const` MUST reuse one canonical `const` definition throughout the project.
- A string `const` MUST NOT duplicate the value of any TypeScript enum member anywhere in the project; reuse an enum member instead.
- Identical numeric values MUST reuse one canonical definition when a shared typed contract proves their identity.
- Repeated construction of the same supported CSS transform function in intrinsic JSX style objects MUST reuse a shared utility instead of individual syntax fragments.
- A constant's name MUST be `camelCase`, except when a framework requires an exact export name.
- Next.js image metadata files (`icon`, `apple-icon`, `opengraph-image`, and `twitter-image` under `app/`) MAY each declare their own named `contentType` constant. These are independent [framework metadata exports](https://nextjs.org/docs/app/api-reference/file-conventions/metadata/app-icons#contenttype), so identical MIME values in separate image routes MUST NOT trigger cross-file constant reuse.
- Constants and enums MUST remain local unless they are independently consumed or must be shared to avoid duplicate definitions.
- Outside configuration modules, shared constants and enums MUST live in `constants/` at their direct consumers' CCF, using `src/constants/` when the CCF is `src/features/`.
- A support constant used by one feature, including through its `src/app/` entrypoints, MUST live in that feature's `constants/`; one used by multiple features belongs in `src/constants/`.
- A `constants/` file MUST split exported constants whose direct consumers have different CCFs.
- Constants from the same proven semantic domain, at the same ownership level, MUST be grouped in one module.
- Constants from different proven semantic domains MUST NOT be split into separate modules solely because their domains differ.
- When a domain-specific constants module already exists at an ownership level, constants belonging to that proven domain MUST be grouped in that module.
- A `constants/` folder MUST expose shared constants through `index.ts`, defining them there when it has at most one public sibling file and re-exporting grouped public constants otherwise; imports between sibling files MUST be direct.

## Incorrect — Inline Runtime Values

```ts
fetch("/api/drafts");
localStorage.setItem("theme", value);
setTimeout(refresh, 5000);
const dimensions = { width: 360 };
```

Why: Hardcoded URLs, storage keys, and numeric values hide their purpose. Named constants make their intent explicit, even when used only once.

## Correct — Named Runtime Values

```ts
const draftsUrl = "/api/drafts";
const themeStorageKey = "theme";
const refreshDelayMs = 5000;
const previewWidth = 360;

fetch(draftsUrl);
localStorage.setItem(themeStorageKey, value);
setTimeout(refresh, refreshDelayMs);
const dimensions = { width: previewWidth };
```

Why: each runtime value has one named definition that consumers reuse directly.

## Incorrect — Defining the Same Storage Key Twice

```ts
// src/features/drafts/load-draft.ts
const draftStorageKey = "draft-autosave";

export function loadDraft() {
  return localStorage.getItem(draftStorageKey);
}
```

```ts
// src/features/drafts/clear-draft.ts
const autosaveKey = "draft-autosave";

export function clearDraft() {
  localStorage.removeItem(autosaveKey);
}
```

Why: loading and clearing the same saved draft rely on two duplicate definitions; changing one key without the other breaks the workflow.

## Correct — Share One Storage Key Across Files

```ts
// src/features/drafts/constants/index.ts
export const draftAutosaveKey = "draft-autosave";
```

```ts
// src/features/drafts/load-draft.ts
import { draftAutosaveKey } from "./constants";

export function loadDraft() {
  return localStorage.getItem(draftAutosaveKey);
}
```

```ts
// src/features/drafts/clear-draft.ts
import { draftAutosaveKey } from "./constants";

export function clearDraft() {
  localStorage.removeItem(draftAutosaveKey);
}
```

Why: both operations import the same key, so changing its definition updates loading and clearing together.

## Incorrect — Duplicating a Single-Member Enum Value

```ts
enum SyncState {
  Idle = "idle",
}

const initialState = "idle";
```

Why: `initialState` duplicates `SyncState.Idle` by value, regardless of its name. A single-member enum is valid and must be reused.

## Correct — Reuse a Single-Member Enum Directly

```ts
enum SyncState {
  Idle = "idle",
}

beginSync(SyncState.Idle);
```

Why: consumers use the enum member directly rather than recreating its string value. Distinct protocol meanings for one-character punctuation, such as a robots user-agent wildcard and a cursor-star glyph, may retain separate constants.

## Incorrect — Identical Enums With Different Names

```ts
enum TaskStatus {
  Pending = "pending",
  Complete = "complete",
}

enum JobStatus {
  Pending = "pending",
  Complete = "complete",
}
```

Why: the complete member names and values are identical, so these two enums must reuse one definition regardless of their names.

## Correct — Reuse an Enum and Allow Partial Value Overlap

```ts
enum TaskStatus {
  Pending = "pending",
  Complete = "complete",
}

enum DeliveryStatus {
  Pending = "pending",
  Delivered = "delivered",
}

updateTask(TaskStatus.Pending);
finishTask(TaskStatus.Complete);
updateDelivery(DeliveryStatus.Pending);
```

Why: the same enum is reused wherever its complete definition is needed; distinct enums may still share individual member values.

## Incorrect — Separate Constants for a Closed External Status Contract

```ts
const resolved = "fulfilled";
const failed = "rejected";

function didResolve(result: PromiseSettledResult<unknown>): boolean {
  return result.status === resolved;
}

function didFail(result: PromiseSettledResult<unknown>): boolean {
  return result.status === failed;
}
```

Why: the project-owned constants exhaust the two possible `PromiseSettledResult.status` values. Their shared semantic domain follows from the static property contract, not the names chosen for the constants.

## Correct — One Enum for the Closed External Status Contract

```ts
enum PromiseSettledStatus {
  Fulfilled = "fulfilled",
  Rejected = "rejected",
}

function isFulfilled<T>(result: PromiseSettledResult<T>): result is PromiseFulfilledResult<T> {
  return Object.is(result.status, PromiseSettledStatus.Fulfilled);
}

function isRejected<T>(result: PromiseSettledResult<T>): result is PromiseRejectedResult {
  return Object.is(result.status, PromiseSettledStatus.Rejected);
}
```

Why: the enum is canonical across consumers. A type guard using `Object.is` bridges the standard library's string-literal discriminant and the app enum without `as` casts or unsafe direct enum/string comparisons.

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

## Incorrect — Comma-Joined Constants and Blank Lines

```ts
const chestS2 = '36"';

const lengthS = '27"',
  sleeveS = '33"',
  chestM = '40"';
```

Why: a single `const` keyword declares multiple variables, and a blank line interrupts a sequence of ordinary constants.

## Correct — One Keyword Per Constant

```ts
const chestS2 = '36"';
const lengthS = '27"';
const sleeveS = '33"';
const chestM = '40"';
```

Why: each constant has its own declaration, without unnecessary blank lines.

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
const publicationState = {
  Draft: "draft",
  Scheduled: "scheduled",
  Published: "published",
} as const;

setPublicationState(publicationState.Scheduled);
```

Why: `publicationState` is a closed set of alternative runtime states, not a lookup table with independent keys and labels.

## Correct — `enum` for a Fixed Set of Values

```ts
// src/constants/index.ts
enum PublicationState {
  Draft = "draft",
  Scheduled = "scheduled",
  Published = "published",
}

setPublicationState(PublicationState.Scheduled);
```

Why: the enum preserves the original member-to-value mapping while giving the closed set a named runtime type.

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

## Incorrect — Splitting Ungrouped Constants Just Because Their Domains Differ

```ts
// src/features/editor/constants/job-state.ts
export const jobQueued = "queued";

// src/features/editor/constants/display-mode.ts
export const displayCompact = "compact";
```

Why: separate declared state and display-mode contracts alone do not justify introducing separate modules before either domain has an established grouping.

## Correct — Keep Different Contracts Together Before Grouping Is Established

```ts
// src/features/editor/constants/editor-values.ts
export const jobQueued = "queued";
export const displayCompact = "compact";
```

Why: the two independent values can coexist without forcing one-file-per-domain organization.

## Incorrect — Leaving a Constant Outside an Established Domain Module

```ts
// src/features/editor/constants/job-states.ts
export const jobQueued = "queued";

// src/features/editor/constants/editor-values.ts
export const jobRunning = "running";
export const displayCompact = "compact";
```

```tsx
// src/features/editor/contracts.ts
export type JobState = "queued" | "running";
export type DisplayMode = "compact" | "expanded";
export declare function updateJob(state: JobState): void;
export declare function updateDisplay(mode: DisplayMode): void;

// src/features/editor/update.ts
import { jobQueued, jobRunning, displayCompact } from "./constants";
import { updateJob, updateDisplay } from "./contracts";
updateJob(jobQueued);
updateJob(jobRunning);
updateDisplay(displayCompact);
```

Why: `job-states.ts` already owns the domain proven by the `JobState` contract, so leaving `jobRunning` in the mixed module fragments that established grouping.

## Correct — Consolidate the Existing Domain Without Splitting Other Values

```ts
// src/features/editor/constants/job-states.ts
export const jobQueued = "queued";
export const jobRunning = "running";

// src/features/editor/constants/editor-values.ts
export const displayCompact = "compact";

// src/features/editor/constants/index.ts
export * from "./job-states";
export * from "./editor-values";
```

Why: values in the same declared job-status contract share their established module, while the unrelated display-mode value stays where it already belongs.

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

## Incorrect — Route-Only Constant in the Feature It Represents

```ts
// src/features/editor/constants/index.ts
export const maxRenderJobs = 10;
```

```ts
// src/app/api/render-instagram-content/route.ts
import { maxRenderJobs } from "@/features/editor/constants";
```

Why: support files count app imports, unlike components; a route-only constant belongs at the root rather than in a feature-local support folder.

## Correct — Route-Only Constant in `src/constants/`

```ts
// src/constants/max-render-jobs.ts
export const maxRenderJobs = 10;
```

```ts
// src/app/api/render-instagram-content/route.ts
import { maxRenderJobs } from "@/constants/max-render-jobs";
```

Why: an app route is a valid consumer for support-file CCF, and app entrypoints cannot host support folders. Its location resolves to `src/constants/`.

## Incorrect — Known Static Call Values Without an Enum

```ts
function multiply(value: number) {
  return value * 2;
}

multiply(2);
multiply(3);
```

Why: every call is known and uses one of two fixed numeric values, so the broad number parameter is unnecessarily permissive.

## Correct — Known Static Call Values With an Enum

```ts
enum Multiplier {
  Two = 2,
  Three = 3,
}

function multiply(value: Multiplier) {
  return value * 2;
}

multiply(Multiplier.Two);
multiply(Multiplier.Three);
```

Why: the parameter uses one enum for the two statically proven alternatives, without introducing a redundant function alias.
