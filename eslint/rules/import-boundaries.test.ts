import path from "node:path";
import { buildProjectIndex } from "../project/index";
import { describe, ruleTester } from "../rule-tester";
import { importBoundaries } from "./import-boundaries";
import { projectRule } from "./project-rule";

const BOUNDARY_MESSAGE = "This import violates the src layer boundary.";

const choice = (preferred: string, other: string): string => `Use "${preferred}" instead of "${other}".`;

const root = path.resolve("/__pasika_fixture__");
const files = new Map<string, string>();
const srcFile = (relative: string): string => path.join(root, "src", relative);
function createNestedComponentFixture(): { root: string; consumer: string; owner: string } {
  const componentDir = path.join(root, "src", "shared", "carousel");
  const consumer = path.join(root, "src", "features", "editor", "media-preview.tsx");

  files.set(path.join(componentDir, "index.ts"), 'export { Carousel } from "./carousel";\n');
  files.set(path.join(componentDir, "carousel.tsx"), "export function Carousel() { return <section />; }\n");
  files.set(path.join(componentDir, "carousel-item.tsx"), "export function CarouselItem() { return <article />; }\n");
  files.set(consumer, "export function MediaPreview() { return <div />; }\n");
  return { root, consumer, owner: path.join(componentDir, "carousel.tsx") };
}

const nestedComponentFixture = createNestedComponentFixture();
const index = buildProjectIndex(path.join(root, "src"), files);
const importBoundariesRule = projectRule(importBoundaries, () => index);

void describe("An import from a root support folder (config/, constants/, hooks/, locales/, schemas/, types/, utils/) into a different root support folder MUST use the @/* alias.", () => {
  ruleTester.run("import-boundaries:root-support-alias", importBoundariesRule, {
    valid: [
      {
        code: 'import { locales } from "@/locales";',
        filename: srcFile("utils/storage.ts"),
      },
      {
        code: 'import { localeValue } from "./locale-value";',
        filename: srcFile("utils/format-date.ts"),
      },
      {
        code: 'import { localeValue } from "./locale-value";',
        filename: srcFile("locales/index.ts"),
      },
    ],
    invalid: [
      {
        code: 'import { locales } from "../locales";',
        filename: srcFile("utils/storage.ts"),
        errors: [{ message: choice("@/locales", "../locales") }],
      },
      {
        code: 'import { locales } from "../config/auth";',
        filename: srcFile("utils/storage.ts"),
        errors: [{ message: choice("@/config/auth", "../config/auth") }],
      },
    ],
  });
});

void describe("An import within the same architectural layer whose target is in the current directory or its direct parent directory MUST use a relative path with ./ or ../, except when the target belongs to a different support folder.", () => {
  ruleTester.run("import-boundaries", importBoundariesRule, {
    valid: [
      {
        code: 'import { InvoiceRow } from "./invoice-row";',
        filename: srcFile("features/billing/invoice.tsx"),
      },
      {
        code: 'import { buildSchedule } from "../schedule-builder";',
        filename: srcFile("features/stream/StreamBoard/schedule.ts"),
      },
    ],
    invalid: [
      {
        code: 'import { InvoiceRow } from "@/features/billing/invoice-row";',
        filename: srcFile("features/billing/invoice.tsx"),
        errors: [{ message: choice("./invoice-row", "@/features/billing/invoice-row") }],
      },
      {
        code: 'import { buildSchedule } from "@/features/stream/schedule-builder";',
        filename: srcFile("features/stream/StreamBoard/schedule.ts"),
        errors: [{ message: choice("../schedule-builder", "@/features/stream/schedule-builder") }],
      },
    ],
  });
});

void describe("An import between architectural layers MUST use the @/* alias, even when a relative path would require only one parent traversal.", () => {
  ruleTester.run("import-boundaries:cross-layer-alias", importBoundariesRule, {
    valid: [
      {
        code: 'import { RetroButton } from "@/shared/retro-button";',
        filename: srcFile("compositions/donation-milestone.tsx"),
      },
      {
        code: 'import { locales } from "@/locales";',
        filename: srcFile("compositions/dashboard-view.tsx"),
      },
      {
        code: 'import { formatDate } from "@/utils/format-date";',
        filename: srcFile("shared/status-badge.tsx"),
      },
      {
        code: 'import { Feature } from "@/features/home/feature";',
        filename: srcFile("app/layout.tsx"),
      },
      {
        code: 'import { GET } from "./route";',
        filename: srcFile("app/api/media-analytics/route.test.ts"),
      },
      {
        code: 'import { register } from "./instrumentation";',
        filename: srcFile("instrumentation.test.ts"),
      },
      {
        code: 'import { metadata } from "@/app/layout";',
        filename: srcFile("app/api/media-analytics/route.test.ts"),
      },
      {
        code: 'import { ordersApiContract } from "@/constants/orders-api-contract.server";',
        filename: srcFile("features/orders/load-orders.ts"),
      },
      {
        code: 'export * from "@/shared/retro-button";',
        filename: srcFile("compositions/donation-milestone.tsx"),
      },
    ],
    invalid: [
      {
        code: 'import { RetroButton } from "../shared/retro-button";',
        filename: srcFile("compositions/donation-milestone.tsx"),
        errors: [{ message: choice("@/shared/retro-button", "../shared/retro-button") }],
      },
      {
        code: 'import { round } from "../utils/round";',
        filename: srcFile("constants/format.ts"),
        errors: [{ message: choice("@/utils/round", "../utils/round") }],
      },
      {
        code: 'import { ordersApiContract } from "../constants/orders-api-contract.server";',
        filename: srcFile("utils/stream-api.ts"),
        errors: [
          { message: choice("@/constants/orders-api-contract.server", "../constants/orders-api-contract.server") },
        ],
      },
      {
        code: 'import { locales } from "../locales";',
        filename: srcFile("compositions/dashboard-view.tsx"),
        errors: [{ message: choice("@/locales", "../locales") }],
      },
      {
        code: 'import { formatDate } from "../utils/format-date";',
        filename: srcFile("shared/status-badge.tsx"),
        errors: [{ message: choice("@/utils/format-date", "../utils/format-date") }],
      },
      {
        code: 'import { Feature } from "../features/home/feature";',
        filename: srcFile("app/layout.tsx"),
        errors: [{ message: choice("@/features/home/feature", "../features/home/feature") }],
      },
      {
        code: 'import { metadata } from "@/app/layout";',
        filename: srcFile("app/error.tsx"),
        errors: [{ message: BOUNDARY_MESSAGE }],
      },
      {
        code: 'export { RetroButton } from "../shared/retro-button";',
        filename: srcFile("compositions/donation-milestone.tsx"),
        errors: [{ message: choice("@/shared/retro-button", "../shared/retro-button") }],
      },
      {
        code: 'export * from "../shared/retro-button";',
        filename: srcFile("compositions/donation-milestone.tsx"),
        errors: [{ message: choice("@/shared/retro-button", "../shared/retro-button") }],
      },
      {
        code: 'async function load() { return import("../shared/retro-button"); }',
        filename: srcFile("compositions/donation-milestone.tsx"),
        errors: [{ message: choice("@/shared/retro-button", "../shared/retro-button") }],
      },
      {
        code: 'const Button = require("../shared/retro-button");',
        filename: srcFile("compositions/donation-milestone.tsx"),
        errors: [{ message: choice("@/shared/retro-button", "../shared/retro-button") }],
      },
    ],
  });
});

void describe("An import from one support folder into a different support folder MUST use the @/* alias, even when the target is a direct parent or sibling folder.", () => {
  ruleTester.run("import-boundaries:support-folder-alias", importBoundariesRule, {
    valid: [
      {
        code: 'import { draftRevisionRowSchema } from "@/features/telegram/schemas";',
        filename: srcFile("features/telegram/utils/append-revision.ts"),
      },
      {
        code: 'import { telegramPostSchema } from "@/schemas";',
        filename: srcFile("utils/stream-api.ts"),
      },
      {
        code: 'import { currencySymbol } from "./currency";',
        filename: srcFile("features/billing/utils/format.ts"),
      },
      {
        code: 'import { InvoiceRow } from "../invoice-row";',
        filename: srcFile("features/billing/utils/format.ts"),
      },
    ],
    invalid: [
      {
        code: 'import { draftRevisionRowSchema } from "../schemas";',
        filename: srcFile("features/telegram/utils/append-revision.ts"),
        errors: [{ message: choice("@/features/telegram/schemas", "../schemas") }],
      },
      {
        code: 'import { ingestedMessageRowSchema } from "../schemas";',
        filename: srcFile("features/telegram/types/index.ts"),
        errors: [{ message: choice("@/features/telegram/schemas", "../schemas") }],
      },
      {
        code: 'import { telegramBotDownloadMaxBytes } from "../constants";',
        filename: srcFile("features/telegram/utils/ingested-messages.ts"),
        errors: [{ message: choice("@/features/telegram/constants", "../constants") }],
      },
      {
        code: 'import { formatDate } from "../utils/format-date";',
        filename: srcFile("constants/format.ts"),
        errors: [{ message: choice("@/utils/format-date", "../utils/format-date") }],
      },
    ],
  });
});

void describe("A relative import MUST NOT traverse more than one parent directory; use the @/* alias instead of ../../ or deeper paths.", () => {
  ruleTester.run("import-boundaries", importBoundariesRule, {
    valid: [
      {
        code: 'import { format } from "@/features/billing/utils/format";',
        filename: srcFile("features/billing/InvoiceCard/rows/row.tsx"),
      },
      {
        code: 'import { format } from "@/features/billing/InvoiceCard/format";',
        filename: srcFile("features/billing/InvoiceCard/rows/cells/cell.tsx"),
      },
      {
        code: 'import { debounce } from "@/utils/debounce";',
        filename: srcFile("features/stream/StreamBoard/schedule.ts"),
      },
    ],
    invalid: [
      {
        code: 'import { format } from "../../utils/format";',
        filename: srcFile("features/billing/InvoiceCard/rows/row.tsx"),
        errors: [{ message: choice("@/features/billing/utils/format", "../../utils/format") }],
      },
      {
        code: 'import { format } from "../../format";',
        filename: srcFile("features/billing/InvoiceCard/rows/cells/cell.tsx"),
        errors: [{ message: choice("@/features/billing/InvoiceCard/format", "../../format") }],
      },
      {
        code: 'import { debounce } from "../../../utils/debounce";',
        filename: srcFile("features/stream/StreamBoard/schedule.ts"),
        errors: [{ message: choice("@/utils/debounce", "../../../utils/debounce") }],
      },
      {
        code: 'import { getTextLayerBoxStyle } from "../../../utils/text-layer-styles";',
        filename: srcFile("features/editor/Poster/preview-card/instagram-editor/utils/text-layer-styles.test.ts"),
        errors: [
          {
            message: choice("@/features/editor/Poster/utils/text-layer-styles", "../../../utils/text-layer-styles"),
          },
        ],
      },
    ],
  });
});

void describe("A file under src/compositions/ MUST NOT import from src/app/.", () => {
  ruleTester.run("import-boundaries", importBoundariesRule, {
    valid: [
      {
        code: 'import { Invoice } from "@/features/billing/invoice";',
        filename: srcFile("compositions/checkout.tsx"),
      },
    ],
    invalid: [
      {
        code: 'import { metadata } from "@/app/layout";',
        filename: srcFile("compositions/checkout.tsx"),
        errors: [{ message: BOUNDARY_MESSAGE }],
      },
    ],
  });
});

void describe("A file in a feature folder MUST NOT import from another feature folder, src/compositions/, or src/app/.", () => {
  ruleTester.run("import-boundaries", importBoundariesRule, {
    valid: [
      {
        code: 'import { StatusBadge } from "@/shared/status-badge";',
        filename: srcFile("features/billing/invoice.tsx"),
      },
      {
        code: 'import { formatDate } from "@/utils/format-date";',
        filename: srcFile("features/billing/invoice.tsx"),
      },
    ],
    invalid: [
      {
        code: 'import { HomeBanner } from "@/features/home/HomeBanner";',
        filename: srcFile("features/billing/invoice.tsx"),
        errors: [{ message: BOUNDARY_MESSAGE }],
      },
      {
        code: 'import { Checkout } from "@/compositions/checkout";',
        filename: srcFile("features/billing/invoice.tsx"),
        errors: [{ message: BOUNDARY_MESSAGE }],
      },
      {
        code: 'import { metadata } from "@/app/layout";',
        filename: srcFile("features/billing/invoice.tsx"),
        errors: [{ message: BOUNDARY_MESSAGE }],
      },
    ],
  });
});

void describe("A file under src/shared/ MUST NOT import from src/app/, src/compositions/, or a feature folder.", () => {
  ruleTester.run("import-boundaries", importBoundariesRule, {
    valid: [
      {
        code: 'import { formatDate } from "@/utils/format-date";',
        filename: srcFile("shared/status-badge.tsx"),
      },
    ],
    invalid: [
      {
        code: 'import { Invoice } from "@/features/billing/invoice";',
        filename: srcFile("shared/status-badge.tsx"),
        errors: [{ message: BOUNDARY_MESSAGE }],
      },
      {
        code: 'import { Checkout } from "@/compositions/checkout";',
        filename: srcFile("shared/status-badge.tsx"),
        errors: [{ message: BOUNDARY_MESSAGE }],
      },
    ],
  });
});

void describe("A file in the `root` layer, including framework-required files directly under `src/`, MUST NOT import from `src/app/`, `src/compositions/`, a feature folder, or `src/shared/`.", () => {
  ruleTester.run("import-boundaries", importBoundariesRule, {
    valid: [
      {
        code: 'import { round } from "./round";',
        filename: srcFile("utils/format-retry-delay.ts"),
      },
    ],
    invalid: [
      {
        code: 'import { StatusBadge } from "@/shared/status-badge";',
        filename: srcFile("utils/format-retry-delay.ts"),
        errors: [{ message: BOUNDARY_MESSAGE }],
      },
      {
        code: 'import { Invoice } from "@/features/billing/invoice";',
        filename: srcFile("hooks/use-search.ts"),
        errors: [{ message: BOUNDARY_MESSAGE }],
      },
    ],
  });
});

void describe("A framework-required file directly under src/ MUST follow root-layer import boundaries.", () => {
  ruleTester.run("import-boundaries", importBoundariesRule, {
    valid: [
      {
        code: 'import { ApiRoute } from "./constants";',
        filename: srcFile("middleware.ts"),
      },
      {
        code: 'import { ApiRoute } from "./constants";',
        filename: srcFile("proxy.ts"),
      },
    ],
    invalid: [
      {
        code: 'import { ApiRoute } from "@/constants";',
        filename: srcFile("middleware.ts"),
        errors: [{ message: choice("./constants", "@/constants") }],
      },
      {
        code: 'import { auth } from "./features/auth";',
        filename: srcFile("middleware.ts"),
        errors: [{ message: BOUNDARY_MESSAGE }],
      },
      {
        code: 'import { Sidebar } from "./shared/sidebar";',
        filename: srcFile("proxy.ts"),
        errors: [{ message: BOUNDARY_MESSAGE }],
      },
    ],
  });
});

void describe("A configuration module MUST import only from root support folders and its own files.", () => {
  ruleTester.run("import-boundaries", importBoundariesRule, {
    valid: [
      {
        code: 'import { homeFeedConfigSchema } from "./schemas";',
        filename: srcFile("config/home-feed/index.ts"),
      },
      {
        code: 'import { formatDate } from "@/utils/format-date";',
        filename: srcFile("config/home-feed/index.ts"),
      },
    ],
    invalid: [
      {
        code: 'import { Invoice } from "@/features/billing/invoice";',
        filename: srcFile("config/home-feed/index.ts"),
        errors: [{ message: BOUNDARY_MESSAGE }],
      },
      {
        code: 'import { Checkout } from "../compositions/checkout.server";',
        filename: srcFile("utils/stream-api.ts"),
        errors: [{ message: BOUNDARY_MESSAGE }],
      },
      {
        code: 'import { Checkout } from "@/compositions/checkout";',
        filename: srcFile("config/home-feed/index.ts"),
        errors: [{ message: BOUNDARY_MESSAGE }],
      },
    ],
  });
});

void describe("A nested component folder's `index.ts` MUST export only the nested component, and any file needed outside that folder MUST move to the CCF of its consumers.", () => {
  ruleTester.run("import-boundaries", importBoundariesRule, {
    valid: [
      {
        code: 'import { Carousel } from "@/shared/carousel";',
        filename: nestedComponentFixture.consumer,
      },
      {
        code: 'import { CarouselItem } from "./carousel-item";',
        filename: nestedComponentFixture.owner,
      },
    ],
    invalid: [
      {
        code: 'import { Carousel } from "@/shared/carousel/carousel";',
        filename: nestedComponentFixture.consumer,
        errors: 1,
      },
      {
        code: 'import { CarouselItem } from "@/shared/carousel/carousel-item";',
        filename: nestedComponentFixture.consumer,
        errors: 1,
      },
    ],
  });
});

void describe("Import boundaries MUST apply to every static and dynamic module-loading syntax.", () => {
  ruleTester.run("import-boundaries", importBoundariesRule, {
    valid: [
      {
        code: 'export * from "./invoice-row";',
        filename: srcFile("features/billing/invoice.tsx"),
      },
      {
        code: 'export { InvoiceRow } from "./invoice-row";',
        filename: srcFile("features/billing/invoice.tsx"),
      },
      {
        code: "export { InvoiceRow };",
        filename: srcFile("features/billing/invoice.tsx"),
      },
      {
        code: 'async function load() { return import("./invoice-row"); }',
        filename: srcFile("features/billing/invoice.tsx"),
      },
      {
        code: 'const row = require("./invoice-row");',
        filename: srcFile("features/billing/invoice.tsx"),
      },
      {
        code: "load(moduleName);",
        filename: srcFile("features/billing/invoice.tsx"),
      },
    ],
    invalid: [],
  });
});
