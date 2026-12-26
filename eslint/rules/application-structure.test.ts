import path from "node:path";
import { buildProjectIndex } from "../project/index";
import { describe, ruleTester } from "../rule-tester";
import { applicationStructure } from "./application-structure";
import { projectRule } from "./project-rule";

const root = path.resolve("/__pasika_fixture__");
const files = new Map<string, string>();
const file = (relativePath: string): string => path.join(root, "src", relativePath);
const write = (relativePath: string, contents: string): void => {
  const filename = file(relativePath);
  files.set(filename, contents);
};

write("features/billing/invoice.tsx", "export function Invoice() { return <span />; }\n");
write("features/billing/utils/format-date.ts", 'export function formatDate() { return ""; }\n');
write("shared/button.tsx", "export function Button() { return <button />; }\n");
write("utils/format-date.ts", 'export function formatDate() { return ""; }\n');
write("app/invoices/page.tsx", "export default function Page() { return <span />; }\n");
write("config/home-feed/index.ts", "export const homeFeedConfig = {};\n");
write("config/home-feed/keys.ts", 'export enum HomeFeedKey { Title = "TITLE", Url = "URL" }\n');
write("config/home-feed/constants/index.ts", "export const forbiddenConfigConstant = 1;\n");
write("config/home-feed/constants/group.ts", "export const forbiddenGroupedConstant = 1;\n");
write("features/billing/helpers/format-date.ts", 'export function formatDate() { return ""; }\n');
write("config/home-feed/helpers/build-url.ts", 'export function buildUrl() { return ""; }\n');
write("features/billing/utils/invoice-row.tsx", "export function InvoiceRow() { return <div />; }\n");
// Mixed-kind support files: a file's folder matches its primary purpose, not
// incidental type exports (zod's inferred types, return-type interfaces, keyof
// types).
write(
  "features/billing/schemas/invoice-schema.ts",
  'import { z } from "zod";\nexport const invoiceSchema = z.object({});\nexport type Invoice = z.infer<typeof invoiceSchema>;\n',
);
write(
  "features/billing/schemas/orders-api-contract.ts",
  'import { defineApiContract } from "pasika/api-contract";\nexport const ordersApiContract = defineApiContract({ method, path, responseSchema });\n',
);
write(
  "features/billing/constants/orders-api-contract.ts",
  'import { defineApiContract } from "pasika/api-contract";\nexport const ordersApiContract = defineApiContract({ method, path, responseSchema });\n',
);
write(
  "features/billing/utils/format-invoice.ts",
  "export interface FormattedInvoice { total: number; }\nexport function formatInvoice(input: FormattedInvoice) { return input; }\n",
);
write(
  "features/billing/constants/status-colors.ts",
  'export const statusColors = { paid: "#000", open: "#fff" };\nexport type StatusColor = keyof typeof statusColors;\n',
);
write("features/billing/types/invoice.ts", "export interface InvoiceRow { id: string; }\n");
write("features/billing/types/mixed-constant.ts", "export type Mixed = string;\nexport const mixed = 1;\n");
// A schema-plus-type file parked in utils/ must still be sent to schemas/.
write(
  "features/billing/utils/misplaced-schema.ts",
  'import { z } from "zod";\nexport const paymentSchema = z.object({});\nexport type Payment = z.infer<typeof paymentSchema>;\n',
);
// A proper nested component folder: same-named component + index that re-exports it.
write("features/billing/InvoicePanel/index.ts", 'export { InvoicePanel } from "./InvoicePanel";\n');
write("features/billing/InvoicePanel/InvoicePanel.tsx", "export function InvoicePanel() { return <main />; }\n");
// A case-mismatched smart owner must not count as the folder owner, even on case-insensitive filesystems.
write("features/billing/poster/index.ts", 'export { Poster } from "./Poster";\n');
write("features/billing/poster/Poster.tsx", "export function Poster() { return <main />; }\n");
// The inverse case mismatch must also fail exact owner matching.
write("features/billing/InvoiceSummary/index.ts", 'export { InvoiceSummary } from "./invoice-summary";\n');
write("features/billing/InvoiceSummary/invoice-summary.tsx", "export function InvoiceSummary() { return <main />; }\n");
// A generic grouping folder is not a component folder because it lacks the
// same-named component and index barrel.
write("features/billing/components/foo.tsx", "export function Foo() { return <main />; }\n");
// A component folder missing its index barrel.
write("features/billing/BarePanel/BarePanel.tsx", "export function BarePanel() { return <main />; }\n");

write(
  "shared/confirmation-dialog-component.tsx",
  "export interface ConfirmationDialogProps { title: string; }\nexport function ConfirmationDialog() { return <div />; }\n",
);
write("shared/status-badge.tsx", "export function StatusBadge() { return <span />; }\n");
write("shared/dialog-root.tsx", "export function Dialog() { return <div />; }\n");
write("shared/dialog-content.tsx", "export function DialogContent() { return <div />; }\n");
write("shared/public-dialog/index.ts", 'export { PublicDialog } from "./public-dialog";\n');
write("shared/public-dialog/public-dialog.tsx", "export function PublicDialog() { return <div />; }\n");

write("constants/api/index.ts", 'export * from "./donation-progress";\n');
write("constants/api/donation-progress.ts", "export const donationProgressApiContract = 1;\n");
write("constants/orphan/donation-progress.ts", "export const donationProgressApiContract = 1;\n");

const index = buildProjectIndex(path.join(root, "src"), files);
const applicationStructureRule = projectRule(applicationStructure, () => index);

const valid = (relativePath: string): { code: string; filename: string } => ({
  code: "export const value = 1;",
  filename: file(relativePath),
});

void describe("src/ MUST contain only the app/, compositions/, features/, and shared/ folders, the root support folders, config/, locales/, and the files a framework requires at the src root.", () => {
  ruleTester.run("application-structure", applicationStructureRule, {
    valid: [valid("utils/format-date.ts"), valid("features/billing/invoice.tsx")],
    invalid: [
      {
        ...valid("lib/format-date.ts"),
        errors: [
          {
            message:
              'Move this source file under an allowed src/ folder; "src/lib/" is not part of the application structure.',
          },
        ],
      },
    ],
  });
});

void describe("src/features/ MUST contain only feature folders.", () => {
  ruleTester.run("application-structure", applicationStructureRule, {
    valid: [valid("features/billing/invoice.tsx")],
    invalid: [
      {
        ...valid("features/utils/format-date.ts"),
        errors: [
          {
            message:
              'Move this support folder inside a feature folder; "src/features/utils/" does not belong to a feature.',
          },
        ],
      },
    ],
  });
});

void describe("A folder holding support files MUST be named hooks/, types/, schemas/, constants/, or utils/, matching the kind of file it holds. A constants/, types/, or schemas/ folder MAY contain directly nested groups, each with its own index.ts.", () => {
  ruleTester.run("application-structure", applicationStructureRule, {
    valid: [
      valid("features/billing/utils/format-date.ts"),
      valid("features/billing/utils/format-invoice.ts"),
      valid("features/billing/constants/status-colors.ts"),
      valid("features/billing/constants/orders-api-contract.ts"),
      valid("features/billing/types/invoice.ts"),
    ],
    invalid: [
      {
        ...valid("features/billing/helpers/format-date.ts"),
        errors: [{ message: "Move this file to a utils/ folder; helpers/ is not a recognized support folder." }],
      },
      {
        ...valid("features/billing/utils/misplaced-schema.ts"),
        errors: [{ message: "Move this file to a schemas/ folder; utils/ is reserved for schemas." }],
      },
      {
        code: 'import { z } from "zod"; export const invoiceSchema = z.object({}); export type Invoice = z.infer<typeof invoiceSchema>;',
        filename: file("features/billing/schemas/invoice-schema.ts"),
        errors: [
          {
            message:
              "A schemas/ folder must not mix unrelated support kinds; keep types, schemas, and constants in their matching folders.",
          },
        ],
      },
      {
        code: 'import { defineApiContract } from "pasika/api-contract"; export const ordersApiContract = defineApiContract({ method, path, responseSchema });',
        filename: file("features/billing/schemas/orders-api-contract.ts"),
        errors: [{ message: "Move this file to a constants/ folder; schemas/ is reserved for constants." }],
      },
    ],
  });
});

void describe("A support folder MUST NOT contain a component.", () => {
  ruleTester.run("application-structure", applicationStructureRule, {
    valid: [valid("features/billing/utils/format-date.ts")],
    invalid: [
      {
        code: "export function InvoiceRow() { return <div />; }",
        filename: file("features/billing/utils/invoice-row.tsx"),
        errors: [
          {
            message: "A support folder must not contain a component; move invoice-row.tsx beside utils/.",
          },
        ],
      },
    ],
  });
});

void describe("A `types/`, `schemas/`, or `constants/` folder MUST NOT mix unrelated support kinds; keep types, schemas, and constants in their matching folders.", () => {
  ruleTester.run("application-structure", applicationStructureRule, {
    valid: [valid("features/billing/types/invoice.ts")],
    invalid: [
      {
        code: "export type Mixed = string; export const mixed = 1;",
        filename: file("features/billing/types/mixed-constant.ts"),
        errors: [
          {
            message:
              "A types/ folder must not mix unrelated support kinds; keep types, schemas, and constants in their matching folders.",
          },
        ],
      },
    ],
  });
});

void describe("All configuration modules MUST live in src/config/.", () => {
  ruleTester.run("application-structure", applicationStructureRule, {
    valid: [valid("config/home-feed/index.ts")],
    invalid: [
      {
        code: "export const homeFeedConfig = {} as Record<string, unknown>;",
        filename: file("lib/home-feed-config.ts"),
        errors: [
          {
            message:
              'Move this source file under an allowed src/ folder; "src/lib/" is not part of the application structure.',
          },
        ],
      },
    ],
  });
});

void describe("A configuration module MUST be one src/config/<config-name>/ folder with index.ts as its entry point.", () => {
  ruleTester.run("application-structure", applicationStructureRule, {
    valid: [valid("config/home-feed/index.ts")],
    invalid: [
      {
        ...valid("config/home-feed.ts"),
        errors: [
          {
            message:
              "A configuration module must be a src/config/<config-name>/ folder with index.ts as its entry point.",
          },
        ],
      },
    ],
  });
});

void describe("Configuration-owned constants and enums MUST live in `index.ts` or a meaningful direct sibling `<group>.ts`.", () => {
  const forbidden =
    "Keep configuration constants in src/config/home-feed/index.ts or a named .ts file; do not use a constants/ folder.";
  ruleTester.run("application-structure", applicationStructureRule, {
    valid: [
      valid("config/home-feed/index.ts"),
      { filename: file("config/home-feed/keys.ts"), code: 'export enum HomeFeedKey { Title = "TITLE", Url = "URL" }' },
    ],
    invalid: [
      { ...valid("config/home-feed/constants/index.ts"), errors: [{ message: forbidden }] },
      { ...valid("config/home-feed/constants/group.ts"), errors: [{ message: forbidden }] },
    ],
  });
});

void describe("An extracted configuration type, schema, or utility MUST live in its matching dedicated folder under src/config/<config-name>/.", () => {
  ruleTester.run("application-structure", applicationStructureRule, {
    valid: [valid("config/home-feed/utils/build-url.ts")],
    invalid: [
      {
        ...valid("config/home-feed/helpers/build-url.ts"),
        errors: [
          {
            message: "Move this file to a utils/ folder; helpers/ is not a recognized support folder.",
          },
        ],
      },
    ],
  });
});

void describe("A feature folder, src/compositions/, src/shared/, and a nested component folder MAY each contain support folders, and any other folder in these scopes MUST be a component folder containing a .tsx file with the same name and an index.ts that named-re-exports that component.", () => {
  ruleTester.run("application-structure", applicationStructureRule, {
    valid: [
      {
        code: "export function InvoicePanel() { return <main />; }",
        filename: file("features/billing/InvoicePanel/InvoicePanel.tsx"),
      },
    ],
    invalid: [
      {
        code: "export function Foo() { return <main />; }",
        filename: file("features/billing/components/foo.tsx"),
        errors: [
          {
            message:
              'A folder that is not a support folder must be a component folder; add "components.tsx" to src/features/billing/components/ or move its files into a support folder.',
          },
        ],
      },
      {
        code: "export function Poster() { return <main />; }",
        filename: file("features/billing/poster/Poster.tsx"),
        errors: [
          {
            message:
              'A folder that is not a support folder must be a component folder; add "poster.tsx" to src/features/billing/poster/ or move its files into a support folder.',
          },
        ],
      },
      {
        code: "export function InvoiceSummary() { return <main />; }",
        filename: file("features/billing/InvoiceSummary/invoice-summary.tsx"),
        errors: [
          {
            message:
              'A folder that is not a support folder must be a component folder; add "InvoiceSummary.tsx" to src/features/billing/InvoiceSummary/ or move its files into a support folder.',
          },
        ],
      },
      {
        code: "export function BarePanel() { return <main />; }",
        filename: file("features/billing/BarePanel/BarePanel.tsx"),
        errors: [
          {
            message:
              "A component folder must have an index.ts that named-re-exports its component; add index.ts to src/features/billing/BarePanel/.",
          },
        ],
      },
    ],
  });
});

void describe("src/app/ MUST contain Next.js App Router framework-convention files and assets, plus styles required by routing files, but MUST NOT contain ordinary components or support folders.", () => {
  ruleTester.run("application-structure", applicationStructureRule, {
    valid: [
      { code: "export default function Page() { return <span />; }", filename: file("app/invoices/page.tsx") },
      { code: 'import { expect, it } from "vitest";', filename: file("app/invoices/page.test.tsx") },
      { code: 'import { expect, it } from "vitest";', filename: file("app/global-error.test.tsx") },
      { code: 'import { expect, it } from "vitest";', filename: file("app/api/media-analytics/route.test.ts") },

      // Framework-convention files keep their Next.js-mandated names in src/app/.
      { code: "export default function GlobalError() { return <html />; }", filename: file("app/global-error.tsx") },
      { code: "export default function Icon() { return <svg />; }", filename: file("app/icon.tsx") },
      { code: "export default function AppleIcon() { return <svg />; }", filename: file("app/apple-icon.tsx") },
      { code: 'export default function Robots() { return "robots"; }', filename: file("app/robots.ts") },
      { code: 'export default function Sitemap() { return "sitemap"; }', filename: file("app/sitemap.ts") },
      // A route handler under src/app/api/ keeps its folder: the route exports a
      // function, but Next.js dictates the location, not the support-folder rule.
      {
        code: "export async function GET() { return Response.json({}); }\n",
        filename: file("app/api/donation-progress/route.ts"),
      },
    ],
    invalid: [
      {
        code: "export function InvoicePanel() { return <span />; }",
        filename: file("app/invoices/invoice-panel.tsx"),
        errors: [
          {
            message:
              "src/app/ may contain routing files and framework assets, but ordinary components and support files must live outside src/app/.",
          },
        ],
      },
    ],
  });
});

void describe("A non-index .ts module MUST NOT merely forward a sibling component instead of using its public .tsx path.", () => {
  ruleTester.run("application-structure", applicationStructureRule, {
    valid: [
      {
        code: 'export { PublicDialog } from "./public-dialog";',
        filename: file("shared/public-dialog/index.ts"),
      },
      {
        code: 'export { StatusBadge } from "./status-badge";\nexport const name = "badge";',
        filename: file("shared/status-badge-exports.ts"),
      },
      {
        code: 'export type { ConfirmationDialogProps } from "./confirmation-dialog-component";',
        filename: file("shared/confirmation-dialog-types.ts"),
      },
    ],
    invalid: [
      {
        code: 'export { Dialog } from "./dialog-root";\nexport { DialogContent } from "./dialog-content";',
        filename: file("shared/dialog.ts"),
        errors: [
          {
            message:
              "Avoid a forwarding .ts file for a sibling component: move the implementation from dialog-root.tsx to dialog.tsx and remove the .ts facade.",
          },
        ],
      },
      {
        code: 'export { ConfirmationDialog } from "./confirmation-dialog-component";\nexport type { ConfirmationDialogProps } from "./confirmation-dialog-component";',
        filename: file("shared/confirmation-dialog.ts"),
        errors: [
          {
            message:
              "Avoid a forwarding .ts file for a sibling component: move the implementation from confirmation-dialog-component.tsx to confirmation-dialog.tsx and remove the .ts facade.",
          },
        ],
      },
    ],
  });
});

void describe("Indexed subgroups under constants/ MAY hold API contracts without leaking them through the root barrel.", () => {
  ruleTester.run("application-structure", applicationStructureRule, {
    valid: [
      { code: "export const donationProgressApiContract = 1;", filename: file("constants/api/donation-progress.ts") },
    ],
    invalid: [
      {
        code: "export const donationProgressApiContract = 1;",
        filename: file("constants/orphan/donation-progress.ts"),
        errors: 1,
      },
    ],
  });
});
