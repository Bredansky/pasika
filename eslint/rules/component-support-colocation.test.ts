import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, ruleTester } from "../rule-tester";
import { enumPlacementRule } from "./enum-placement";
import { noMixedConcernsRule } from "./no-mixed-concerns";

const FIXTURE: Record<string, string> = {
  "shared/divider.tsx":
    'export enum DividerVariant { Stars = "Stars", Diamonds = "Diamonds" }; export type DividerProps = { variant?: DividerVariant }; export function Divider({ variant = DividerVariant.Stars }: DividerProps) { return <span>{variant}</span>; }',
  "app/divider/page.tsx":
    'import { Divider, DividerVariant } from "@/shared/divider"; export default function Page() { return <Divider variant={DividerVariant.Diamonds} />; }',

  "shared/divider-variant.test.ts":
    'import { Divider, DividerVariant } from "./divider"; export const values = [Divider, ...Object.values(DividerVariant)];',
  "shared/with-extracted.test.ts":
    'import { extractedVariant } from "@/constants"; export const observed = extractedVariant;',

  "features/home/constants/index.ts": 'export enum RetroCardSurface { Card = "card", Gradient = "gradient" }',
  "features/home/retro-card.tsx":
    'import { RetroCardSurface } from "./constants"; export function RetroCard() { return <div>{RetroCardSurface.Card}</div>; }',
  "features/home/support-section.tsx":
    'import { RetroCardSurface } from "./constants"; import { RetroCard } from "./retro-card"; export function SupportSection() { return <RetroCard />; }',
  "features/home/retro-card-surface.test.ts":
    'import { RetroCardSurface } from "./constants"; import { RetroCard } from "./retro-card"; export const surfaces = [RetroCard, ...Object.values(RetroCardSurface)];',
  "features/home/local-card.tsx":
    'export enum LocalCardSurface { Card = "card", Gradient = "gradient" }; export function LocalCard() { return <div>{LocalCardSurface.Card}</div>; }',
  "features/home/local-support.tsx":
    'import { LocalCardSurface, LocalCard } from "./local-card"; export function LocalSupport() { return <LocalCard />; }',
  "features/home/local-card.test.ts":
    'import { LocalCard, LocalCardSurface } from "./local-card"; export const surfaces = [LocalCard, ...Object.values(LocalCardSurface)];',

  "shared/test-owned-enum.tsx":
    'export enum TestOwnedVariant { A = "a", B = "b" }; export function TestOwned() { return <span />; }',
  "features/independent-enum.test.ts":
    'import { TestOwnedVariant } from "@/shared/test-owned-enum"; export const choice = TestOwnedVariant.A;',
  "shared/standalone.tsx":
    'export enum StandaloneVariant { A = "a", B = "b" }; export function Standalone() { return <span />; }',
  "features/unrelated.ts":
    'import { StandaloneVariant } from "@/shared/standalone"; export const choice = StandaloneVariant.A;',

  "shared/with-extracted.tsx":
    'import { extractedVariant } from "@/constants"; export function WithExtracted() { return <span>{extractedVariant}</span>; }',
  "constants/index.ts": 'export { extractedVariant } from "./extracted";',
  "constants/extracted.ts": 'export const extractedVariant = "Stars";',
  "app/with-extracted/page.tsx":
    'import { WithExtracted } from "@/shared/with-extracted"; import { extractedVariant } from "@/constants"; export default function Page() { return <WithExtracted />; }',

  "shared/test-harness.test.tsx":
    'import { fixtureSize } from "@/constants/fixtures"; function Harness() { return <span>{fixtureSize}</span>; }',
  "constants/fixtures.ts": "export const fixtureSize = 100;",
  "shared/fixture-reader.test.ts":
    'import { fixtureSize } from "@/constants/fixtures"; export const observed = fixtureSize;',
  "shared/form.tsx":
    'import { formSchema } from "@/schemas"; import type { FormState } from "@/types"; export function Form({ state }: { state?: FormState }) { return <form />; }',
  "schemas/index.ts": "export const formSchema = {};",
  "types/index.ts": "export type FormState = { value: string };",
  "app/form/page.tsx":
    'import { Form } from "@/shared/form"; import { formSchema } from "@/schemas"; import type { FormState } from "@/types"; export default function Page() { return <Form />; }',

  "shared/independent-value.tsx":
    'import { sharedValue } from "@/constants/shared"; export function IndependentValue() { return <span>{sharedValue}</span>; }',
  "constants/shared.ts": 'export const sharedValue = "used elsewhere";',
  "features/independent-reader.ts":
    'import { sharedValue } from "@/constants/shared"; export const value = sharedValue;',

  "features/merch/constants/page-values.ts": 'export const pageOnlyStats = [{ value: "42" }];',
  "app/merch/page.tsx":
    'import { pageOnlyStats } from "@/features/merch/constants/page-values"; export default function MerchPage() { return <main>{pageOnlyStats.length}</main>; }',
  "features/merch/constants/index.ts":
    'const products = [{ id: 1 }]; enum FilterType { All = "all", Clothing = "clothing" } export { products, FilterType };',
  "features/merch/merch-product-card.tsx":
    'import type { products } from "./constants"; export function MerchProductCard({ product }: { product: (typeof products)[number] }) { return <div>{product.id}</div>; }',
  "features/merch/merch-filter-button.tsx":
    'import { type FilterType } from "./constants"; export function MerchFilterButton({ value }: { value: FilterType }) { return <button>{value}</button>; }',

  "shared/owned-type.tsx":
    "export type OwnedProps = { active: boolean }; export function OwnedType({ active }: OwnedProps) { return <span>{active}</span>; }",
  "app/owned-type/page.tsx":
    'import { OwnedType, type OwnedProps } from "@/shared/owned-type"; export default function Page() { return <OwnedType active={true} />; }',

  "shared/independent-test-support.tsx":
    'import { testSupportId } from "@/constants/independent-test-support"; import type { TestSupportProps } from "@/types/independent-test-support"; import { testSupportSchema } from "@/schemas/independent-test-support"; export function IndependentTestSupport({ value }: TestSupportProps) { return <span data-id={testSupportId}>{value}{testSupportSchema.value}</span>; }',
  "constants/independent-test-support.ts": 'export const testSupportId = "id";',
  "types/independent-test-support.ts": "export type TestSupportProps = { value: string };",
  "schemas/independent-test-support.ts": 'export const testSupportSchema = { value: "field" };',
  "shared/independent-test-support.test.ts":
    'import { testSupportId } from "@/constants/independent-test-support"; import type { TestSupportProps } from "@/types/independent-test-support"; import { testSupportSchema } from "@/schemas/independent-test-support"; export const values: [string, TestSupportProps] = [testSupportId, { value: testSupportSchema.value }];',

  "shared/paired-test-support.tsx":
    'import { pairedTestId } from "@/constants/paired-test-support"; import type { PairedTestProps } from "@/types/paired-test-support"; import { pairedTestSchema } from "@/schemas/paired-test-support"; export function PairedTestSupport({ value }: PairedTestProps) { return <span data-id={pairedTestId}>{value}{pairedTestSchema.value}</span>; }',
  "constants/paired-test-support.ts": 'export const pairedTestId = "id";',
  "types/paired-test-support.ts": "export type PairedTestProps = { value: string };",
  "schemas/paired-test-support.ts": 'export const pairedTestSchema = { value: "field" };',
  "shared/paired-test-support.test.ts":
    'import { PairedTestSupport } from "./paired-test-support"; import { pairedTestId } from "@/constants/paired-test-support"; import type { PairedTestProps } from "@/types/paired-test-support"; import { pairedTestSchema } from "@/schemas/paired-test-support"; export const values: [typeof PairedTestSupport, string, PairedTestProps] = [PairedTestSupport, pairedTestId, { value: pairedTestSchema.value }];',

  "shared/independent-test-type-export.tsx":
    "export type IndependentTypeProps = { value: string }; export function IndependentTestTypeExport({ value }: IndependentTypeProps) { return <span>{value}</span>; }",
  "shared/independent-test-type-export.test.ts":
    'import type { IndependentTypeProps } from "./independent-test-type-export"; export const example: IndependentTypeProps = { value: "test" };',
  "shared/paired-test-type-export.tsx":
    "export type PairedTypeProps = { value: string }; export function PairedTestTypeExport({ value }: PairedTypeProps) { return <span>{value}</span>; }",
  "shared/paired-test-type-export.test.ts":
    'import { PairedTestTypeExport, type PairedTypeProps } from "./paired-test-type-export"; export const example: [typeof PairedTestTypeExport, PairedTypeProps] = [PairedTestTypeExport, { value: "test" }];',
  "shared/independent-test-interface-export.tsx":
    "export interface IndependentInterfaceProps { value: string }; export function IndependentTestInterfaceExport({ value }: IndependentInterfaceProps) { return <span>{value}</span>; }",
  "shared/independent-test-interface-export.test.ts":
    'import type { IndependentInterfaceProps } from "./independent-test-interface-export"; export const example: IndependentInterfaceProps = { value: "test" };',
};

const root = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-component-owned-support-")));
for (const [name, code] of Object.entries(FIXTURE)) {
  const file = path.join(root, "src", name);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, code);
}
process.chdir(root);
const fixture = (name: string): { code: string; filename: string } => ({
  code: FIXTURE[name] ?? "",
  filename: path.join(root, "src", name),
});

const doc = "See docs/next-codebase-guide/rules/no-mixed-concerns-rule.md";
const message = (kind: string, name: string, component: string): string =>
  `Supporting ${kind} "${name}" is consumed only with component "${component}". Define it in the component file; extract it into a support folder only when consumed independently. ${doc}`;

void describe("A constant, enum, type, or schema imported only by a component and consumers that also import the component MUST be defined in its `.tsx` file, not in a separate support module. Independently consumed values MUST remain in their matching `constants/`, `types/`, or `schemas/` folder.", () => {
  ruleTester.run("no-mixed-concerns:component-owned-support", noMixedConcernsRule, {
    valid: [
      fixture("shared/divider.tsx"),
      fixture("shared/with-extracted.tsx"),
      fixture("shared/test-harness.test.tsx"),
      fixture("shared/independent-value.tsx"),
      fixture("shared/owned-type.tsx"),
      fixture("shared/independent-test-support.tsx"),
      fixture("shared/paired-test-type-export.tsx"),
      fixture("features/merch/merch-product-card.tsx"),
      fixture("features/merch/merch-filter-button.tsx"),
      fixture("app/merch/page.tsx"),
    ],
    invalid: [
      {
        ...fixture("features/home/retro-card.tsx"),
        errors: [{ message: message("constant", "RetroCardSurface", "RetroCard") }],
      },
      {
        ...fixture("shared/form.tsx"),
        errors: [
          { message: message("schema", "formSchema", "Form") },
          { message: message("type", "FormState", "Form") },
        ],
      },
      {
        ...fixture("shared/paired-test-support.tsx"),
        errors: [
          { message: message("constant", "pairedTestId", "PairedTestSupport") },
          { message: message("type", "PairedTestProps", "PairedTestSupport") },
          { message: message("schema", "pairedTestSchema", "PairedTestSupport") },
        ],
      },
      {
        ...fixture("shared/independent-test-type-export.tsx"),
        errors: [
          {
            message: `Supporting export "IndependentTypeProps" is imported without its component "IndependentTestTypeExport". Import them together or extract the supporting value to its appropriate module. ${doc}`,
          },
        ],
      },
      {
        ...fixture("shared/independent-test-interface-export.tsx"),
        errors: [
          {
            message: `Supporting export "IndependentInterfaceProps" is imported without its component "IndependentTestInterfaceExport". Import them together or extract the supporting value to its appropriate module. ${doc}`,
          },
        ],
      },
    ],
  });
});

void describe("An enum colocated with its component MUST NOT require extraction when every external consumer imports both.", () => {
  ruleTester.run("enum-placement:component-owned", enumPlacementRule, {
    valid: [fixture("shared/divider.tsx"), fixture("features/home/local-card.tsx")],
    invalid: [
      {
        ...fixture("shared/test-owned-enum.tsx"),
        errors: [
          {
            message:
              "An enum imported independently of its component must live in constants/ at its CCF; keep component-owned enums beside their component. See docs/next-codebase-guide/rules/constants-rule.md",
          },
        ],
      },
      {
        ...fixture("shared/standalone.tsx"),
        errors: [
          {
            message:
              "An enum imported independently of its component must live in constants/ at its CCF; keep component-owned enums beside their component. See docs/next-codebase-guide/rules/constants-rule.md",
          },
        ],
      },
    ],
  });
});
