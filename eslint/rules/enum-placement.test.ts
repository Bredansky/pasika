import path from "node:path";
import { describe, projectFixture, ruleTester } from "../rule-tester";
import { enumPlacement } from "./enum-placement";
import { projectRule } from "./project-rule";

const root = path.resolve("/__pasika_fixture__");
const files: Record<string, string> = {};
const file = (name: string, code: string): { filename: string; code: string } => {
  const filename = path.join(root, "src", name);
  files[name] = code;
  return { filename, code };
};

const DOC = "See docs/next-codebase-guide/rules/constants-rule.md";
const SHARED = `An enum imported independently of its component must live in constants/ at its CCF; keep component-owned enums beside their component. ${DOC}`;
const OWNER = `The enum "CardChoice" is consumed only alongside component "Card"; keep it beside that component and expose it on the component instead of constants/. ${DOC}`;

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
file(
  "features/billing/card.tsx",
  'import { CardTitle } from "./card-title"; export function Card() { return <CardTitle />; }\n\nCard.Title = CardTitle;',
);
file(
  "features/billing/card-title.tsx",
  'import { CardChoice } from "./constants/card-choice"; export function CardTitle() { return <div className={CardChoice.Compact} />; }',
);
file(
  "features/billing/use-card.tsx",
  'import { CardChoice } from "./constants/card-choice"; import { Card } from "./card"; export function Page() { return <Card title={CardChoice.Default} />; }',
);
file(
  "features/billing/use-card.test.tsx",
  'import { CardChoice } from "./constants/card-choice"; import { Card } from "./card"; export const page = Card; export const cls = CardChoice.Default;',
);
file("features/billing/constants/unrelated-choice.ts", 'export enum UnrelatedChoice { One = "one", Two = "two" }');
file(
  "features/billing/unrelated-helper.ts",
  'import { UnrelatedChoice } from "./constants/unrelated-choice"; export const choice = UnrelatedChoice.One;',
);
file(
  "features/billing/unrelated-panel.tsx",
  'import { UnrelatedChoice } from "./constants/unrelated-choice"; import { Card } from "./card"; export function Panel() { return <Card title={UnrelatedChoice.Two} />; }',
);
file(
  "features/billing/menu.tsx",
  'import { MenuType } from "./constants/menu-choice"; import { menuLayout } from "./menu-layout"; export function Menu() { return <div data-type={MenuType.Button}>{menuLayout()}</div>; }',
);
file(
  "features/billing/menu-layout.ts",
  'import { MenuType } from "./constants/menu-choice"; export function menuLayout() { return MenuType.Dropdown; }',
);
file("features/billing/constants/menu-choice.ts", 'export enum MenuType { Button = "button", Dropdown = "dropdown" }');
file(
  "features/billing/panel.tsx",
  'import { PanelChoice } from "./constants/panel-choice"; export function Panel() { return <div className={PanelChoice.Default} />; }',
);
file(
  "features/billing/panel.test.tsx",
  'import { PanelChoice } from "./constants/panel-choice"; import { Panel } from "./panel"; export const observed = [Panel, PanelChoice.Default];',
);
file("features/billing/constants/panel-choice.ts", 'export enum PanelChoice { Default = "default" }');

const rule = projectRule(enumPlacement, () => projectFixture(path.join(root, "src"), files));

void describe("Constants and enums MUST remain local unless they are independently consumed or must be shared to avoid duplicate definitions.", () => {
  ruleTester.run("enum-placement", rule, {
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
      file("features/billing/one-const.ts", 'const publishRoute = "/api/publish"; export const send = publishRoute;'),
      file("features/billing/numeric-const.ts", "const width = 360; export const dimension = width;"),
      file("features/billing/utils/one-value.ts", 'enum SingleRoute { Publish = "/api/publish" }'),
      file("features/billing/constants/one-value.ts", "export enum SingleNumber { Width = 360 }"),
      file("features/billing/constants/unrelated-css.ts", 'export enum CssPositionEnum { Arbitrary = "whatever" }'),
      file("features/billing/constants/non-keyword-color.ts", 'export enum CssColorEnum { Custom = "#aabbcc" }'),
      file("features/billing/constants/misnamed-css-color.ts", 'export enum CssColorEnum { Opaque = "transparent" }'),
      file(
        "features/billing/constants/menu-choice.ts",
        'export enum MenuType { Button = "button", Dropdown = "dropdown" }',
      ),
      file("features/billing/constants/panel-choice.ts", 'export enum PanelChoice { Default = "default" }'),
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
      {
        ...file(
          "features/billing/constants/card-choice.ts",
          'export enum CardChoice { Default = "default", Compact = "compact" }',
        ),
        errors: [{ message: OWNER }],
      },
    ],
  });
});
