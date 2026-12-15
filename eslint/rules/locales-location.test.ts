import path from "node:path";
import { describe, projectFixture, ruleTester } from "../rule-tester";
import { localesLocation, localesLocationRule } from "./locales-location";
import { projectRule } from "./project-rule";

void describe("Code MUST import through `src/locales/index.ts` and use `locales.<key>` or `locales.<feature>.<key>` directly. User-facing text MUST NOT appear inline in JSX, props, toasts, or component dictionaries.", () => {
  ruleTester.run("locales-location", localesLocationRule, {
    valid: [
      {
        code: 'export const locales = { stream: { watchLiveStream: "Watch Live" } };',
        filename: "/project/src/locales/index.ts",
      },
      {
        code: 'const disabled = loading ? "opacity-50" : "opacity-100";',
        filename: "/project/src/features/stream/component.tsx",
      },
      {
        code: 'const page = { title: "Home" };',
        filename: "/project/src/app/page.tsx",
      },
      {
        code: "export function Divider() { return <span>—</span>; }",
        filename: "/project/src/shared/divider.tsx",
      },
      {
        code: 'export const config = { apiUrl: "https://api.example.com" };',
        filename: "/project/src/config/api/index.ts",
      },
      // Lowercase enum-token values are data, not display prose.
      {
        code: 'export const defaultPreferences = { format: "post_45", variant: "carousel" };',
        filename: "/project/src/constants/index.ts",
      },
      // Numeric/boolean values are never display prose.
      {
        code: "export const thresholds = { near: 14, snap: 8 };",
        filename: "/project/src/features/canvas/thresholds.ts",
      },
      // Space-separated CSS class strings are data, not prose, despite the space.
      {
        code: 'export const textStyles = { classic: "leading-none font-semibold text-white" };',
        filename: "/project/src/features/editor/text-styles.ts",
      },
      // MIME-type and ID-like lowercase values are data, not prose.
      {
        code: 'export const extensionByContentType = { "image/jpeg": "jpg" };',
        filename: "/project/src/utils/storage.ts",
      },
      // Test fixtures hold arbitrary data, not text a component renders.
      {
        code: 'const baseLayer = { content: "Hello World" };',
        filename: "/project/src/features/editor/layers-utils.test.ts",
      },
      // Styling/data props can contain strings without becoming display text.
      {
        code: 'export function Button({ active }) { return <button className={active ? "block" : "hidden"} data-testid="delete-button" />; }',
        filename: "/project/src/shared/button.tsx",
      },
      // Non-toast APIs are not assumed to display their string arguments.
      {
        code: 'logger.error("Failed to connect");',
        filename: "/project/src/features/home/logger.ts",
      },
      // Dynamic toast content already comes from runtime data.
      {
        code: "toast.error(error.message);",
        filename: "/project/src/features/home/actions.ts",
      },
      {
        code: "let validationLabel;",
        filename: "/project/src/features/credentials/CredentialCard.tsx",
      },
      {
        code: "export function DynamicName({ name }) { return <input placeholder={name} />; }",
        filename: "/project/src/features/credentials/CredentialCard.tsx",
      },
      {
        code: "export function Count({ count }) { return <span>{count - 1}</span>; }",
        filename: "/project/src/features/credentials/CredentialCard.tsx",
      },
      {
        code: "setOptions({ ...base });",
        filename: "/project/src/features/credentials/CredentialCard.tsx",
      },
      {
        code: "export function Toggle() { return <button aria-label />; }",
        filename: "/project/src/features/credentials/CredentialCard.tsx",
      },
      {
        code: 'export function OutsideSrc() { return <span className="block" />; }',
        filename: "/project/component.tsx",
      },
    ],
    invalid: [
      {
        code: 'export function Settings() { return <p className="text-muted-ink">Manage your social media platforms and AI tools credentials</p>; }',
        filename: "/project/src/features/settings/settings.tsx",
        errors: [
          {
            message: "User-facing JSX text must come from src/locales/index.ts, not be written inline.",
          },
        ],
      },
      {
        code: "export default function Page() { return <h1>Settings</h1>; }",
        filename: "/project/src/app/page.tsx",
        errors: [
          {
            message: "User-facing JSX text must come from src/locales/index.ts, not be written inline.",
          },
        ],
      },
      {
        code: 'const messages = { title: "Welcome", description: "Hello" };',
        filename: "/project/src/features/home/home-page.tsx",
        errors: [
          {
            message: "User-facing strings must live in src/locales/, not inline in component files.",
          },
        ],
      },
      // Uppercase-first-letter prose is flagged even for non-Latin scripts.
      {
        code: 'const messages = { greeting: "Привіт" };',
        filename: "/project/src/features/home/home-page.tsx",
        errors: [
          {
            message: "User-facing strings must live in src/locales/, not inline in component files.",
          },
        ],
      },
      {
        code: 'export function CredentialName() { return <input placeholder="Account name" />; }',
        filename: "/project/src/features/credentials/CredentialCard.tsx",
        errors: [
          {
            message: "User-facing JSX attribute text must come from src/locales/index.ts, not be written inline.",
          },
        ],
      },
      {
        code: 'export function Status({ active }) { return <span>{active ? "Active" : "Inactive"}</span>; }',
        filename: "/project/src/features/credentials/CredentialCard.tsx",
        errors: [
          {
            message: "User-facing JSX expression text must come from src/locales/index.ts, not be written inline.",
          },
        ],
      },
      {
        code: 'export function ErrorMessage({ error }) { return <span>{error && "Try again"}</span>; }',
        filename: "/project/src/features/credentials/CredentialCard.tsx",
        errors: [
          {
            message: "User-facing JSX expression text must come from src/locales/index.ts, not be written inline.",
          },
        ],
      },
      {
        code: 'export function Greeting({ name }) { return <span>{"Hello " + name}</span>; }',
        filename: "/project/src/features/credentials/CredentialCard.tsx",
        errors: [
          {
            message: "User-facing JSX expression text must come from src/locales/index.ts, not be written inline.",
          },
        ],
      },
      {
        code: "export function CredentialName() { return <input placeholder={`Account name`} />; }",
        filename: "/project/src/features/credentials/CredentialCard.tsx",
        errors: [
          {
            message: "User-facing JSX attribute text must come from src/locales/index.ts, not be written inline.",
          },
        ],
      },
      {
        code: 'setConfirmation({ title: "Delete Credential", description: "Are you sure you want to delete this credential?", confirmText: "Delete" });',
        filename: "/project/src/features/credentials/CredentialCard.tsx",
        errors: [
          {
            message: "User-facing object properties must come from src/locales/index.ts, not be written inline.",
          },
        ],
      },
      {
        code: 'setConfirmation({ "title": "Delete Credential" });',
        filename: "/project/src/features/credentials/CredentialCard.tsx",
        errors: [
          {
            message: "User-facing object properties must come from src/locales/index.ts, not be written inline.",
          },
        ],
      },
      {
        code: 'let validationLabel = "Not validated"; validationLabel = "Valid";',
        filename: "/project/src/features/credentials/CredentialCard.tsx",
        errors: [
          {
            message: "User-facing variable text must come from src/locales/index.ts, not be written inline.",
          },
          {
            message: "User-facing variable text must come from src/locales/index.ts, not be written inline.",
          },
        ],
      },
      {
        code: 'toast.success("Account name updated successfully"); toast.error("Failed to update account name");',
        filename: "/project/src/features/credentials/CredentialCard.tsx",
        errors: [
          {
            message: "User-facing toast text must come from src/locales/index.ts, not be written inline.",
          },
          {
            message: "User-facing toast text must come from src/locales/index.ts, not be written inline.",
          },
        ],
      },
    ],
  });
});

void describe("An existing locale key should replace a matching constant only when a production JSX consumer proves that it is displayed.", () => {
  const root = path.resolve("/__pasika_visible_locale_fixture__");
  const src = path.join(root, "src");
  const declaration = "constants/youtube-platform-name.ts";
  const constant = 'export const youtubePlatformName = "YouTube";';
  const baseline = {
    "locales/global.ts": 'export const global = { showcaseYouTubeLabel: "YouTube" };',
    "locales/index.ts": 'import { global } from "./global"; export const locales = { ...global };',
    "constants/index.ts": 'export * from "./youtube-platform-name";',
    [declaration]: constant,
  };

  function verify(
    code: string,
    options: { displayFile?: string; extraFiles?: Record<string, string>; diagnostic?: boolean } = {},
  ): void {
    const displayFile = options.displayFile ?? "features/home/video-hero.tsx";
    const files = { ...baseline, [displayFile]: code, ...options.extraFiles };
    const index = projectFixture(src, files);
    const rule = projectRule(localesLocation, () => index);
    ruleTester.run("locales-location: visible string constant", rule, {
      valid: options.diagnostic ? [] : [{ code: constant, filename: path.join(src, declaration) }],
      invalid: options.diagnostic
        ? [
            {
              code: constant,
              filename: path.join(src, declaration),
              errors: [
                {
                  message:
                    "User-facing constant youtubePlatformName duplicates locales.showcaseYouTubeLabel; use the existing locale instead.",
                },
              ],
            },
          ]
        : [],
    });
  }

  // Karaylo production path: a barrel-exported symbol is put into a UI badge label object.
  verify(
    'import { youtubePlatformName } from "@/constants"; export function VideoHero() { return <VideoHeroOverlay platformLabel={{ icon: Play, name: youtubePlatformName }} />; }',
    {
      diagnostic: true,
    },
  );

  // Imported aliases and direct JSX children are equally visible.
  verify(
    'import { youtubePlatformName as label } from "@/constants"; export function VideoHero() { return <span>{label}</span>; }',
    {
      diagnostic: true,
    },
  );

  // Direct display attributes are display sinks; technical attributes are not.
  verify(
    'import { youtubePlatformName } from "@/constants"; export function VideoHero() { return <img alt={youtubePlatformName} />; }',
    {
      diagnostic: true,
    },
  );
  verify(
    'import { youtubePlatformName } from "@/constants"; export function VideoHero() { return <div data-testid={youtubePlatformName} />; }',
  );

  // A matching API token does not become a translation just because its value matches a locale.
  verify('import { youtubePlatformName } from "@/constants"; export const query = { platform: youtubePlatformName };');
  verify(
    'import { youtubePlatformName } from "@/constants"; export function VideoHero() { return <Widget apiOptions={{ name: youtubePlatformName }} />; }',
  );

  // A test fixture is not production evidence of displayed text.
  verify('import { youtubePlatformName } from "@/constants"; expect(render(youtubePlatformName)).toBeTruthy();', {
    displayFile: "features/home/video-hero.test.tsx",
  });
});
