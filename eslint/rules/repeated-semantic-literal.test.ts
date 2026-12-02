import { mkdirSync, mkdtempSync, realpathSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, ruleTester } from "../rule-tester";
import { repeatedSemanticLiteralRule } from "./repeated-semantic-literal";

const root = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-semantic-literals-")));
process.chdir(root);
const file = (name: string, code: string): { filename: string; code: string } => {
  const filename = path.join(root, "src", name);
  mkdirSync(path.dirname(filename), { recursive: true });
  writeFileSync(filename, code);
  return { filename, code };
};

const DOC = "See docs/next-codebase-guide/rules/constants-rule.md";
const reused = (name: string, value: string, source: string): string =>
  `Reuse ${name} from src/${source} instead of raw ${value}. ${DOC}`;
const addRoute = (value: string): string =>
  `The route ${value} repeats; add a member to existing ApiRoute in src/constants/routes.ts and reuse it. ${DOC}`;
const local = (kind: string, value: string): string =>
  `The ${kind} literal ${value} repeats in the same semantic role in this file. Extract a file-local const. ${DOC}`;

const newRoute = (value: string): string =>
  `The route ${value} belongs to existing ApiRoute; add a member in src/constants/routes.ts and reuse it. ${DOC}`;
file("constants/routes.ts", 'export enum ApiRoute { Existing = "/api/existing", Other = "/api/other" }');
file("constants/timers.ts", "export const retryDelayMs = 5000;");
file(
  "constants/api-contracts.ts",
  'defineApiContract({ path: "/api/credentials/[id]" }); defineApiContract({ path: "/api/credentials/[id]" });',
);
file("constants/columns.ts", 'export enum DraftColumnEnum { ChannelSourceId = "channel_source_id" }');
file(
  "features/publishing/route-a.ts",
  'fetch("/api/publish"); fetch("/api/drafts"); fetch("/api/existing"); fetch("https://example.com");',
);
file("features/publishing/route-b.ts", 'fetch("/api/publish"); fetch("/api/drafts");');
file("features/publishing/timers-a.ts", "setTimeout(handler, 9000); setTimeout(handler, 5000);");
file("features/publishing/timers-b.ts", "setTimeout(handler, 9000);");
file("features/publishing/status-a.ts", 'export const state = { status: "queued" };');
file("features/publishing/status-b.ts", 'export const draft = { status: "queued" };');
file("features/payments/status.ts", 'export const payment = { status: "queued" };');
file(
  "features/publishing/imported-route.ts",
  'import { ApiRoute } from "@/constants"; const data = { path: "/api/existing" };',
);
file("features/publishing/column.ts", 'query.eq("channel_source_id", "x"); query.eq("id", "x");');
file("features/publishing/copy.ts", 'const message = "user not found"; const label = "success";');
file("features/publishing/unrelated.ts", 'const onlyOnce = "unique-value";');
file("features/publishing/one-off-route.ts", 'const route = { path: "/api/new-route" };');
file("features/publishing/mixed-events.ts", 'eventBus.emit("draft:queued"); eventBus.on("draft:deleted", callback);');
file(
  "features/publishing/mixed-storage.ts",
  'localStorage.getItem("draft:alpha"); localStorage.setItem("draft:beta", "x");',
);
file("features/publishing/example.test.ts", 'fetch("/api/publish");');
file(
  "features/publishing/storage.ts",
  'localStorage.getItem("draft:key"); localStorage.setItem("draft:key", "value");',
);
file("features/publishing/events.ts", 'eventBus.emit("draft:stored"); eventBus.on("draft:stored", handler);');

file(
  "constants/dom-values.ts",
  'export const externalLinkTarget = "_blank"; export const externalLinkRel = "noopener noreferrer";',
);
file(
  "features/social/duplicate-links.ts",
  'const externalLinkTarget = "_blank"; const externalLinkRel = "noopener noreferrer";',
);
file("features/home/duplicate-link.ts", 'export const externalLinkTarget = "_blank";');
file(
  "features/social/other-link.ts",
  'const externalLinkTarget = "_self"; const otherLinkRel = "noopener noreferrer";',
);
file(
  "features/social/nested-link.ts",
  'function getLink() { const externalLinkTarget = "_blank"; return externalLinkTarget; }',
);
file(
  "app/layout.tsx",
  'const openGraphWebsiteType = "website"; const ukrainianOpenGraphLocale = "uk_UA"; export const metadata = { openGraph: { type: openGraphWebsiteType, locale: ukrainianOpenGraphLocale } };',
);
file(
  "app/mod/layout.tsx",
  'const modOpenGraphType = "website"; const ukrainianOpenGraphLocale = "uk_UA"; export const metadata = { openGraph: { type: modOpenGraphType, locale: ukrainianOpenGraphLocale } };',
);
file(
  "app/platform-origins.tsx",
  'const youtubeOrigin = "https://www.youtube.com"; const twitchOrigin = "https://www.twitch.tv";',
);
file(
  "utils/get-stream-platform-url.ts",
  'const youtubeChannelUrl = "https://www.youtube.com"; const twitchHomeUrl = "https://www.twitch.tv";',
);
file(
  "constants/social-platform-origins.ts",
  'export enum SocialPlatformOrigin { Instagram = "https://www.instagram.com", Patreon = "https://www.patreon.com" }',
);
file("features/social/instagram.ts", 'const instagramOrigin = "https://www.instagram.com";');
file(
  "features/showcase/constants/text-alignment.ts",
  'export enum TextAlignment { Center = "center", Start = "start" }',
);
file("features/showcase/text-align.ts", 'const textCenterAlignment = "center";');
file(
  "features/brand-icon/constants/icon-background.ts",
  'export enum IconBackground { Dark = "#0f0915", Transparent = "transparent" }',
);
file("app/browser-theme.tsx", 'const browserChromeThemeColor = "#0f0915";');
file("features/payments/unrelated-origin.ts", 'const receiptServiceUrl = "https://www.instagram.com";');

void describe("Equal string or numeric values MUST reuse one canonical definition when their shared semantic domain is proven; equality alone does not establish reuse.", () => {
  void describe("Known, fixed sets of two or more related string or numeric values MUST use a shared TypeScript `enum`, even if each value appears only once.", () => {
    ruleTester.run("repeated-semantic-literal", repeatedSemanticLiteralRule, {
      valid: [
        {
          filename: path.join(root, "src/app/browser-theme.tsx"),
          code: 'const browserChromeThemeColor = "#0f0915";',
        },
        {
          filename: path.join(root, "src/features/payments/unrelated-origin.ts"),
          code: 'const receiptServiceUrl = "https://www.instagram.com";',
        },
        file("app/icon.tsx", 'export const contentType = "image/png"; export default function Icon() { return null; }'),
        file(
          "app/apple-icon.tsx",
          'export const contentType = "image/png"; export default function AppleIcon() { return null; }',
        ),
        file(
          "app/(shop)/opengraph-image.tsx",
          'export const contentType = "image/png"; export default function OpenGraphImage() { return null; }',
        ),
        file(
          "app/items/[id]/twitter-image.tsx",
          'export const contentType = "image/png"; export default function TwitterImage() { return null; }',
        ),
        file(
          "constants/dom-values.ts",
          'export const externalLinkTarget = "_blank"; export const externalLinkRel = "noopener noreferrer";',
        ),
        file("features/publishing/unrelated.ts", 'const onlyOnce = "unique-value";'),
        file("features/payments/status.ts", 'export const payment = { status: "queued" };'),
        file("features/publishing/copy.ts", 'const message = "user not found"; const label = "success";'),
        ...[
          "features/social/other-link.ts",
          "features/social/nested-link.ts",
          "features/publishing/mixed-events.ts",
          "features/publishing/mixed-storage.ts",
          "features/publishing/timers-a.ts",
          "features/publishing/timers-b.ts",
          "features/publishing/status-a.ts",
          "features/publishing/status-b.ts",
          "features/publishing/column.ts",
          "features/publishing/events.ts",
        ].map((relative) => ({
          filename: path.join(root, "src", relative),
          code: readFileSync(path.join(root, "src", relative), "utf8"),
        })),
      ],
      invalid: [
        {
          filename: path.join(root, "src/app/layout.tsx"),
          code: 'const openGraphWebsiteType = "website"; const ukrainianOpenGraphLocale = "uk_UA"; export const metadata = { openGraph: { type: openGraphWebsiteType, locale: ukrainianOpenGraphLocale } };',
          errors: [
            { message: /The openGraph.type metadata value is duplicated across Next.js layouts/ },
            { message: /The openGraph.locale metadata value is duplicated across Next.js layouts/ },
          ],
        },
        {
          filename: path.join(root, "src/app/mod/layout.tsx"),
          code: 'const modOpenGraphType = "website"; const ukrainianOpenGraphLocale = "uk_UA"; export const metadata = { openGraph: { type: modOpenGraphType, locale: ukrainianOpenGraphLocale } };',
          errors: [
            { message: /The openGraph.type metadata value is duplicated across Next.js layouts/ },
            { message: /The openGraph.locale metadata value is duplicated across Next.js layouts/ },
          ],
        },
        {
          filename: path.join(root, "src/app/platform-origins.tsx"),
          code: 'const youtubeOrigin = "https://www.youtube.com"; const twitchOrigin = "https://www.twitch.tv";',
          errors: [
            { message: /The platform origin "https:\/\/www.youtube.com" is repeated across modules/ },
            { message: /The platform origin "https:\/\/www.twitch.tv" is repeated across modules/ },
          ],
        },
        {
          filename: path.join(root, "src/utils/get-stream-platform-url.ts"),
          code: 'const youtubeChannelUrl = "https://www.youtube.com"; const twitchHomeUrl = "https://www.twitch.tv";',
          errors: [
            { message: /The platform origin "https:\/\/www.youtube.com" is repeated across modules/ },
            { message: /The platform origin "https:\/\/www.twitch.tv" is repeated across modules/ },
          ],
        },
        {
          filename: path.join(root, "src/features/social/instagram.ts"),
          code: 'const instagramOrigin = "https://www.instagram.com";',
          errors: [{ message: /Reuse SocialPlatformOrigin.Instagram from src\/constants\/social-platform-origins.ts/ }],
        },
        {
          filename: path.join(root, "src/features/showcase/text-align.ts"),
          code: 'const textCenterAlignment = "center";',
          errors: [
            { message: /Reuse TextAlignment.Center from src\/features\/showcase\/constants\/text-alignment.ts/ },
          ],
        },
        {
          ...file("app/banner.tsx", 'export const contentType = "image/png";'),
          errors: [{ message: /The constant contentType has the same value in 2 files under app/ }],
        },
        {
          ...file("app/brand-logo.tsx", 'export const contentType = "image/png";'),
          errors: [{ message: /The constant contentType has the same value in 2 files under app/ }],
        },
        {
          filename: path.join(root, "src/features/social/duplicate-links.ts"),
          code: 'const externalLinkTarget = "_blank"; const externalLinkRel = "noopener noreferrer";',
          errors: [
            { message: /Reuse externalLinkTarget from src\/constants\/dom-values\.ts/ },
            { message: /Reuse externalLinkRel from src\/constants\/dom-values\.ts/ },
          ],
        },
        {
          filename: path.join(root, "src/features/home/duplicate-link.ts"),
          code: 'export const externalLinkTarget = "_blank";',
          errors: [{ message: /Reuse externalLinkTarget from src\/constants\/dom-values\.ts/ }],
        },
        {
          ...file("features/publishing/example.test.ts", 'fetch("/api/publish");'),
          errors: [{ message: addRoute('"/api/publish"') }],
        },
        {
          filename: path.join(root, "src/features/publishing/one-off-route.ts"),
          code: 'const route = { path: "/api/new-route" };',
          errors: [{ message: newRoute('"/api/new-route"') }],
        },
        {
          filename: path.join(root, "src/features/publishing/imported-route.ts"),
          code: 'import { ApiRoute } from "@/constants"; const data = { path: "/api/existing" };',
          errors: [{ message: reused("ApiRoute.Existing", '"/api/existing"', "constants/routes.ts") }],
        },
        {
          filename: path.join(root, "src/constants/api-contracts.ts"),
          code: 'defineApiContract({ path: "/api/credentials/[id]" }); defineApiContract({ path: "/api/credentials/[id]" });',
          errors: [{ message: addRoute('"/api/credentials/[id]"') }, { message: addRoute('"/api/credentials/[id]"') }],
        },
        {
          filename: path.join(root, "src/features/publishing/route-a.ts"),
          code: 'fetch("/api/publish"); fetch("/api/drafts"); fetch("/api/existing"); fetch("https://example.com");',
          errors: [
            { message: addRoute('"/api/publish"') },
            { message: addRoute('"/api/drafts"') },
            { message: reused("ApiRoute.Existing", '"/api/existing"', "constants/routes.ts") },
          ],
        },
        {
          filename: path.join(root, "src/features/publishing/route-b.ts"),
          code: 'fetch("/api/publish"); fetch("/api/drafts");',
          errors: [{ message: addRoute('"/api/publish"') }, { message: addRoute('"/api/drafts"') }],
        },
        {
          filename: path.join(root, "src/features/publishing/storage.ts"),
          code: 'localStorage.getItem("draft:key"); localStorage.setItem("draft:key", "value");',
          errors: [{ message: local("string", '"draft:key"') }, { message: local("string", '"draft:key"') }],
        },
      ],
    });
  });
});

void describe("Next.js image metadata files (`icon`, `apple-icon`, `opengraph-image`, and `twitter-image` under `app/`) MAY each declare their own named `contentType` constant. These are independent framework metadata exports, so identical MIME values in separate image routes MUST NOT trigger cross-file constant reuse.", () => {
  ruleTester.run("repeated-semantic-literal:next-image-content-type", repeatedSemanticLiteralRule, {
    valid: [
      "app/icon.tsx",
      "app/apple-icon.tsx",
      "app/(shop)/opengraph-image.tsx",
      "app/items/[id]/twitter-image.tsx",
    ].map((relative) => ({
      filename: path.join(root, "src", relative),
      code: readFileSync(path.join(root, "src", relative), "utf8"),
    })),
    invalid: [
      {
        filename: path.join(root, "src/app/banner.tsx"),
        code: 'export const contentType = "image/png";',
        errors: [{ message: /The constant contentType has the same value in 2 files under app/ }],
      },
    ],
  });
});
