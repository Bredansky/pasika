import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, ruleTester } from "../rule-tester";
import { configEntryOwnershipRule } from "./config-entry-ownership";

const root = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-config-entry-ownership-")));
const fixtures: Record<string, string> = {
  "config/home-feed/highlights.ts": [
    'export enum HighlightHero { DonationHero = "DonationHero" }',
    'export enum HighlightMilestone { DonationMilestone = "DonationMilestone" }',
    "",
  ].join("\n"),
  "config/home-feed/index.ts": [
    'import { HighlightHero, HighlightMilestone } from "./highlights";',
    'export { HighlightHero, HighlightMilestone } from "./highlights";',
    "export const highlightLayouts = [{ hero: HighlightHero.DonationHero, leftMilestone: HighlightMilestone.DonationMilestone }];",
    "",
  ].join("\n"),
  "config/env/env-key.ts": 'export enum EnvKey { ApiKey = "API_KEY" }\n',
  "config/env/index.ts": 'export { EnvKey } from "./env-key";\n',
  "config/theme/values.ts": "export const themeLimit = 12;\n",
  "config/theme/index.ts": [
    'import { themeLimit } from "./values";',
    "export { themeLimit };",
    "export const maxThemeItems = themeLimit;",
    "",
  ].join("\n"),
  "config/site/value.ts": "export const unusedValue = 12;\n",
  "config/site/index.ts": [
    'import { unusedValue } from "./value";',
    'export { unusedValue } from "./value";',
    "export const count = 3;",
    "",
  ].join("\n"),
};
for (const [relative, code] of Object.entries(fixtures)) {
  const full = path.join(root, "src", relative);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, code);
}
process.chdir(root);
const file = (name: string): string => path.join(root, "src", name);
const message = (name: string, moduleName: string): string =>
  `Define ${name} directly in src/config/${moduleName}/index.ts: this entry point both uses and exports the imported constant or enum. See the next-codebase-guide configuration rule.`;

void describe("A configuration entry point MUST declare an enum or constant directly when it both uses and publicly exports it, rather than importing and re-exporting the same definition.", () => {
  ruleTester.run("config-entry-ownership", configEntryOwnershipRule, {
    valid: [
      { filename: file("config/env/index.ts"), code: fixtures["config/env/index.ts"] ?? "" },
      { filename: file("config/site/index.ts"), code: fixtures["config/site/index.ts"] ?? "" },
      { filename: file("config/home-feed/highlights.ts"), code: fixtures["config/home-feed/highlights.ts"] ?? "" },
      {
        filename: file("config/home-feed/index.ts"),
        code: "export enum HighlightHero { DonationHero = 'DonationHero' }; export const value = HighlightHero.DonationHero;",
      },
    ],
    invalid: [
      {
        filename: file("config/home-feed/index.ts"),
        code: fixtures["config/home-feed/index.ts"] ?? "",
        errors: [
          { message: message("HighlightHero", "home-feed") },
          { message: message("HighlightMilestone", "home-feed") },
        ],
      },
      {
        filename: file("config/theme/index.ts"),
        code: fixtures["config/theme/index.ts"] ?? "",
        errors: [{ message: message("themeLimit", "theme") }],
      },
    ],
  });
});
