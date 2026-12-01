import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, ruleTester } from "../rule-tester";
import { enumPlacementRule } from "./enum-placement";

const root = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-enum-placement-")));
process.chdir(root);
const file = (name: string, code: string): { filename: string; code: string } => {
  const filename = path.join(root, "src", name);
  mkdirSync(path.dirname(filename), { recursive: true });
  writeFileSync(filename, code);
  return { filename, code };
};

const DOC = "See docs/next-codebase-guide/rules/constants-rule.md";
const SHARED = `An enum imported independently of its component must live in constants/ at its CCF; keep component-owned enums beside their component. ${DOC}`;
const SINGLE = `A single named string or number value must be a const, not a one-member enum, unless it represents a property with multiple supported values. ${DOC}`;

file(
  "features/billing/invoice.ts",
  'import { InvoiceStatus } from "./types/invoice-status"; export const status = InvoiceStatus.Draft;',
);
file("features/billing/view.ts", 'import { ViewMode } from "./view-mode"; export const viewMode = ViewMode.Grid;');
file("features/auth/login.ts", 'import { EnvKey } from "@/config/env"; export const key = EnvKey.ClientId;');
file(
  "features/stream/video.ts",
  'import { StreamKey } from "@/config/stream/stream-key"; export const key = StreamKey.Channel;',
);
file(
  "features/billing/order.ts",
  'import { OrderStatus } from "./constants/order-status"; export const orderStatus = OrderStatus.Draft;',
);

void describe("A constant or enum MUST remain in its declaring file while it is only used locally or imported together with its owning component; only independent consumers require extraction.", () => {
  ruleTester.run("enum-placement", enumPlacementRule, {
    valid: [
      file(
        "features/billing/utils/status-label.ts",
        'enum InternalStatus { Draft = "draft", Ready = "ready" } export function label() { return InternalStatus.Draft; }',
      ),
      file(
        "features/billing/local-export.ts",
        'export enum LocalMode { Grid = "grid", List = "list" } export const current = LocalMode.Grid;',
      ),
      file("config/env/index.ts", 'export enum EnvKey { ClientId = "CLIENT_ID", Secret = "SECRET" }'),
      file("config/stream/stream-key.ts", 'export enum StreamKey { Channel = "CHANNEL", Token = "TOKEN" }'),
      file(
        "features/billing/constants/order-status.ts",
        'export enum OrderStatus { Draft = "draft", Ready = "ready" }',
      ),
    ],
    invalid: [
      {
        ...file(
          "features/billing/types/invoice-status.ts",
          'export enum InvoiceStatus { Draft = "draft", Ready = "ready" }',
        ),
        errors: [{ message: SHARED }],
      },
      {
        ...file("features/billing/view-mode.ts", 'export const enum ViewMode { Grid = "grid", List = "list" }'),
        errors: [{ message: SHARED }],
      },
    ],
  });
});

void describe("A single named string or number value MUST be represented by a `const`, unless it belongs to a known, fixed domain with multiple possible values.", () => {
  ruleTester.run("enum-placement", enumPlacementRule, {
    valid: [
      file("features/billing/one-const.ts", 'const publishRoute = "/api/publish"; export const send = publishRoute;'),
      file("features/billing/numeric-const.ts", "const width = 360; export const dimension = width;"),
      file("features/billing/constants/css-position.ts", 'export enum CssPositionEnum { Absolute = "absolute" }'),
      file("features/billing/constants/css-visibility.ts", 'export enum CssVisibilityEnum { Hidden = "hidden" }'),
      file("features/billing/constants/css-overflow.ts", 'export enum CssOverflowEnum { Hidden = "hidden" }'),
      file("features/billing/constants/css-font-style.ts", 'export enum CssFontStyleEnum { Normal = "normal" }'),
      file("features/billing/constants/css-color.ts", 'export enum CssColorEnum { Transparent = "transparent" }'),
    ],
    invalid: [
      {
        ...file("features/billing/utils/one-value.ts", 'enum SingleRoute { Publish = "/api/publish" }'),
        errors: [{ message: SINGLE }],
      },
      {
        ...file("features/billing/constants/one-value.ts", "export enum SingleNumber { Width = 360 }"),
        errors: [{ message: SINGLE }],
      },
      {
        ...file(
          "features/billing/constants/unrelated-css.ts",
          'export enum CssPositionEnum { Arbitrary = "whatever" }',
        ),
        errors: [{ message: SINGLE }],
      },
      {
        ...file("features/billing/constants/non-keyword-color.ts", 'export enum CssColorEnum { Custom = "#aabbcc" }'),
        errors: [{ message: SINGLE }],
      },
      {
        ...file(
          "features/billing/constants/misnamed-css-color.ts",
          'export enum CssColorEnum { Opaque = "transparent" }',
        ),
        errors: [{ message: SINGLE }],
      },
    ],
  });
});
