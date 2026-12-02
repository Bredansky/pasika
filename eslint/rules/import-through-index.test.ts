import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, ruleTester } from "../rule-tester";
import { importThroughIndexRule } from "./import-through-index";

function project(): { root: string; consumer: string } {
  const root = mkdtempSync(path.join(tmpdir(), "pasika-import-index-"));
  const support = path.join(root, "src", "features", "billing", "constants");
  const consumer = path.join(root, "src", "features", "billing", "invoice.ts");
  mkdirSync(support, { recursive: true });
  writeFileSync(path.join(support, "index.ts"), 'export { maxRetries } from "./retry";\n');
  writeFileSync(path.join(support, "retry.ts"), "export const maxRetries = 3;\n");
  writeFileSync(consumer, "export const invoice = maxRetries;\n");
  return { root, consumer };
}

void describe("A `constants/` folder MUST expose shared constants through `index.ts`, defining them there when it has at most one public sibling file and re-exporting grouped public constants otherwise; imports between sibling files MUST be direct.", () => {
  const { root, consumer } = project();
  ruleTester.run("import-through-index", importThroughIndexRule, {
    valid: [{ code: 'import { maxRetries } from "./constants";', filename: consumer }],
    invalid: [
      {
        code: 'import { maxRetries } from "./constants/retry";',
        filename: consumer,
        errors: 1,
      },
    ],
  });
  void root;
});

void describe("Modules within the same constants folder MUST import sibling files directly to avoid their own barrel.", () => {
  const root = mkdtempSync(path.join(tmpdir(), "pasika-support-siblings-"));
  const constants = path.join(root, "src", "constants");
  const schemas = path.join(root, "src", "schemas");
  mkdirSync(constants, { recursive: true });
  mkdirSync(schemas, { recursive: true });
  writeFileSync(path.join(constants, "index.ts"), 'export * from "./routes";\\n');
  writeFileSync(path.join(constants, "routes.ts"), 'export const route = "/api/example";\\n');
  writeFileSync(path.join(constants, "api-contracts.ts"), 'export const contract = "example";\\n');
  writeFileSync(path.join(schemas, "index.ts"), 'export * from "./shared";\\n');
  writeFileSync(path.join(schemas, "shared.ts"), "export const example = 1;\\n");
  writeFileSync(path.join(schemas, "draft.ts"), "export const draft = 1;\\n");

  ruleTester.run("import-through-index", importThroughIndexRule, {
    valid: [
      {
        code: 'import { route } from "./routes";',
        filename: path.join(constants, "api-contracts.ts"),
      },
      {
        code: 'import { example } from "./shared";',
        filename: path.join(schemas, "draft.ts"),
      },
    ],
    invalid: [
      {
        code: 'import { route } from "./constants/routes";',
        filename: path.join(root, "src", "middleware.ts"),
        errors: 1,
      },
      {
        code: 'import { route } from "./index";',
        filename: path.join(constants, "api-contracts.ts"),
        errors: [
          {
            message:
              'Import sibling constants directly instead of through "./index" to avoid circular barrel imports. See the next-codebase-guide constants rule.',
          },
        ],
      },
      {
        code: 'import { route } from ".";',
        filename: path.join(constants, "api-contracts.ts"),
        errors: [
          {
            message:
              'Import sibling constants directly instead of through "." to avoid circular barrel imports. See the next-codebase-guide constants rule.',
          },
        ],
      },
    ],
  });
});

void describe("Client-safe extracted types and schemas MUST be imported through their folder's index.ts.", () => {
  const root = mkdtempSync(path.join(tmpdir(), "pasika-import-index-types-"));
  const support = path.join(root, "src", "features", "billing", "types");
  const consumer = path.join(root, "src", "features", "billing", "invoice.ts");
  mkdirSync(support, { recursive: true });
  writeFileSync(path.join(support, "index.ts"), 'export { Invoice } from "./invoice";\n');
  writeFileSync(path.join(support, "invoice.ts"), "export type Invoice = string;\n");
  writeFileSync(consumer, "export const invoice = 1;\n");
  ruleTester.run("import-through-index", importThroughIndexRule, {
    valid: [{ code: 'import type { Invoice } from "./types";', filename: consumer }],
    invalid: [{ code: 'import type { Invoice } from "./types/invoice";', filename: consumer, errors: 1 }],
  });
});

void describe("Server-only constants are imported through server.ts while shared constants use index.ts.", () => {
  const root = mkdtempSync(path.join(tmpdir(), "pasika-server-support-"));
  const constants = path.join(root, "src", "constants");
  const importer = path.join(root, "src", "utils", "load-contract.ts");
  mkdirSync(constants, { recursive: true });
  mkdirSync(path.dirname(importer), { recursive: true });
  writeFileSync(path.join(constants, "index.ts"), 'export * from "./paths";\\n');
  writeFileSync(path.join(constants, "paths.ts"), 'export const route = "/api/example";\\n');
  writeFileSync(path.join(constants, "api-contracts.ts"), 'export const tokenEndpoint = "/token";\\n');
  writeFileSync(path.join(constants, "server.ts"), 'import "server-only";\\nexport * from "./api-contracts";\\n');

  ruleTester.run("import-through-index", importThroughIndexRule, {
    valid: [
      { code: 'import { tokenEndpoint } from "../constants/server";', filename: importer },
      { code: 'import { tokenEndpoint } from "./api-contracts";', filename: path.join(constants, "server.ts") },
    ],
    invalid: [
      {
        code: 'import { tokenEndpoint } from "../constants/api-contracts";',
        filename: importer,
        errors: 1,
      },
      { code: 'import { route } from "../constants/paths";', filename: importer, errors: 1 },
    ],
  });
});

void describe("Independently indexed support groups MUST be imported through their own entry point.", () => {
  const root = mkdtempSync(path.join(tmpdir(), "pasika-indexed-support-group-"));
  const schemas = path.join(root, "src", "schemas", "api");
  const importer = path.join(root, "src", "features", "billing", "invoice.ts");
  mkdirSync(schemas, { recursive: true });
  mkdirSync(path.dirname(importer), { recursive: true });
  writeFileSync(path.join(schemas, "index.ts"), 'export * from "./response";\\n');
  writeFileSync(path.join(schemas, "response.ts"), "export const responseSchema = 1;\\n");
  ruleTester.run("import-through-index", importThroughIndexRule, {
    valid: [{ code: 'import { responseSchema } from "@/schemas/api";', filename: importer }],
    invalid: [{ code: 'import { responseSchema } from "@/schemas/api/response";', filename: importer, errors: 1 }],
  });
});

void describe("Server-only runtime dependencies from constants/, types/, or schemas/ MUST be imported through the folder's server.ts entry point.", () => {
  const root = mkdtempSync(path.join(tmpdir(), "pasika-server-schema-entry-"));
  const schemas = path.join(root, "src", "schemas");
  const consumer = path.join(root, "src", "features", "billing", "invoice.ts");
  mkdirSync(schemas, { recursive: true });
  mkdirSync(path.dirname(consumer), { recursive: true });
  writeFileSync(path.join(schemas, "index.ts"), "export const sharedSchema = 1;\\n");
  writeFileSync(path.join(schemas, "private.ts"), "export const privateSchema = 1;\\n");
  writeFileSync(path.join(schemas, "server.ts"), 'import "server-only";\\nexport * from "./private";\\n');

  ruleTester.run("import-through-index", importThroughIndexRule, {
    valid: [{ filename: consumer, code: 'import { privateSchema } from "@/schemas/server";' }],
    invalid: [{ filename: consumer, code: 'import { privateSchema } from "@/schemas/private";', errors: 1 }],
  });
});

void describe("Runtime server entry enforcement covers every dependency form without flagging erased types", () => {
  const root = mkdtempSync(path.join(tmpdir(), "pasika-runtime-import-forms-"));
  const schemas = path.join(root, "src", "schemas");
  const consumer = path.join(root, "src", "features", "billing", "invoice.ts");
  mkdirSync(schemas, { recursive: true });
  mkdirSync(path.dirname(consumer), { recursive: true });
  writeFileSync(path.join(schemas, "index.ts"), 'export * from "./public";\n');
  writeFileSync(path.join(schemas, "public.ts"), "export type PublicShape = string;\n");
  writeFileSync(
    path.join(schemas, "private.ts"),
    'import "server-only"; export type PrivateShape = number; export const secret = 1;',
  );
  writeFileSync(path.join(schemas, "server.ts"), 'import "server-only"; export * from "./private";');
  ruleTester.run("import-through-index", importThroughIndexRule, {
    valid: [
      { filename: consumer, code: 'import type { PrivateShape } from "@/schemas/private";' },
      { filename: consumer, code: 'import { type PrivateShape } from "@/schemas/private";' },
      { filename: consumer, code: 'export type { PrivateShape } from "@/schemas/private";' },
      { filename: consumer, code: 'import { secret } from "@/schemas/server";' },
      { filename: consumer, code: 'export * from "@/schemas/server";' },
      { filename: consumer, code: 'import { type PublicShape } from "@/schemas";' },
      {
        filename: consumer,
        code: '// import { secret } from "@/schemas/private";\nexport const text = "require(\\"@/schemas/private\\")";',
      },
    ],
    invalid: [
      { filename: consumer, code: 'import { secret } from "@/schemas/private";', errors: 1 },
      { filename: consumer, code: 'import { type PrivateShape, secret } from "@/schemas/private";', errors: 1 },
      { filename: consumer, code: 'export * from "@/schemas/private";', errors: 1 },
      { filename: consumer, code: 'export { secret } from "@/schemas/private";', errors: 1 },
      { filename: consumer, code: 'export const load = () => import("@/schemas/private");', errors: 1 },
      { filename: consumer, code: 'export const load = () => require("@/schemas/private");', errors: 1 },
      { filename: consumer, code: 'import type { PublicShape } from "@/schemas/public";', errors: 1 },
    ],
  });
});

void describe("Nested schemas group exposes independent shared and server entries", () => {
  const root = mkdtempSync(path.join(tmpdir(), "pasika-nested-server-entry-"));
  const schemas = path.join(root, "src", "schemas", "api");
  const consumer = path.join(root, "src", "features", "billing", "invoice.ts");
  mkdirSync(schemas, { recursive: true });
  mkdirSync(path.dirname(consumer), { recursive: true });
  writeFileSync(path.join(schemas, "index.ts"), 'export * from "./public";\n');
  writeFileSync(path.join(schemas, "public.ts"), "export const publicValue = 1;\n");
  writeFileSync(path.join(schemas, "private.ts"), "export const secret = 1;\n");
  writeFileSync(path.join(schemas, "server.ts"), 'import "server-only"; export * from "./private";');
  ruleTester.run("import-through-index", importThroughIndexRule, {
    valid: [
      { filename: consumer, code: 'import { publicValue } from "@/schemas/api";' },
      { filename: consumer, code: 'import { secret } from "@/schemas/api/server";' },
      { filename: path.join(schemas, "server.ts"), code: 'import { secret } from "./private";' },
    ],
    invalid: [
      {
        filename: consumer,
        code: 'import { secret } from "@/schemas/api/private";',
        errors: [{ message: /through @\/schemas\/api\/server/u }],
      },
      {
        filename: consumer,
        code: 'export const load = () => import("@/schemas/api/private");',
        errors: [{ message: /through @\/schemas\/api\/server/u }],
      },
    ],
  });
});

void describe("A consumer outside a configuration module MUST import its exports through its index.ts entry point.", () => {
  const root = mkdtempSync(path.join(tmpdir(), "pasika-config-public-entry-"));
  const config = path.join(root, "src", "config", "env");
  const feature = path.join(root, "src", "features", "auth", "login.ts");
  const ownFile = path.join(config, "validated-env.ts");
  const otherConfig = path.join(root, "src", "config", "site", "index.ts");
  mkdirSync(config, { recursive: true });
  mkdirSync(path.dirname(feature), { recursive: true });
  mkdirSync(path.dirname(otherConfig), { recursive: true });
  writeFileSync(path.join(config, "index.ts"), 'export { EnvKey } from "./env-key";\n');
  writeFileSync(path.join(config, "env-key.ts"), 'export enum EnvKey { ClientId = "CLIENT_ID" }\n');
  writeFileSync(ownFile, 'import { EnvKey } from "./env-key"; export const key = EnvKey.ClientId;\n');
  writeFileSync(otherConfig, 'export const site = "site";\n');
  mkdirSync(path.join(config, "types"), { recursive: true });
  writeFileSync(path.join(config, "types", "index.ts"), "export type EnvConfig = Record<string, string>;\n");

  const message = (specifier: string): string =>
    `Import configuration modules through @/config/env instead of "${specifier}". See the next-codebase-guide configuration rule.`;

  ruleTester.run("import-through-index", importThroughIndexRule, {
    valid: [
      { filename: feature, code: 'import { EnvKey } from "@/config/env";' },
      { filename: ownFile, code: 'import { EnvKey } from "./env-key";' },
      { filename: otherConfig, code: 'export { EnvKey } from "@/config/env";' },
    ],
    invalid: [
      {
        filename: feature,
        code: 'import { EnvKey } from "@/config/env/env-key";',
        errors: [{ message: message("@/config/env/env-key") }],
      },
      {
        filename: feature,
        code: 'export { EnvKey } from "@/config/env/env-key";',
        errors: [{ message: message("@/config/env/env-key") }],
      },
      {
        filename: feature,
        code: 'import type { EnvConfig } from "@/config/env/types";',
        errors: [{ message: message("@/config/env/types") }],
      },
      {
        filename: otherConfig,
        code: 'import { EnvKey } from "../env/env-key";',
        errors: [{ message: message("../env/env-key") }],
      },
    ],
  });
});

void describe("A file MUST NOT create a circular dependency through an index.ts entry point.", () => {
  const root = mkdtempSync(path.join(tmpdir(), "pasika-index-import-cycles-"));
  const file = (name: string): string => path.join(root, "src", name);
  const fixtures: Record<string, string> = {
    "config/home-feed/index.ts":
      'export enum HighlightHero { DonationHero = "DonationHero" }; export type { Layout } from "./types"; export { localValue } from "./highlights";\n',
    "config/home-feed/highlights.ts": "export const localValue = 1;\n",
    "config/home-feed/types/index.ts": "export type Layout = string;\n",
    "config/standalone/index.ts": "export const independent = 1;\n",
    "config/standalone/helper.ts": "export const localValue = 2;\n",
    "config/other/index.ts": "export const otherValue = 1;\n",
    "features/dashboard/index.ts": 'export { widget } from "./widget";\n',
    "features/dashboard/widget.ts": "export const widget = 1;\n",
    "features/dashboard/consumer.ts": "export const consumer = 1;\n",
    "features/indirect/index.ts": 'export { build } from "./builder";\n',
    "features/indirect/builder.ts":
      'import type { Details } from "./details"; export function build(): Details { return {}; }\n',
    "features/indirect/details.ts": "export type Details = Record<string, unknown>;\n",
    "features/isolated/index.ts": "export const publicValue = 1;\n",
    "features/isolated/helper.ts": "export const internalValue = 1;\n",
  };
  for (const [relative, code] of Object.entries(fixtures)) {
    const full = file(relative);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, code);
  }

  const message = (specifier: string): string =>
    `Importing "${specifier}" creates a circular dependency through its index.ts entry point. Import the dependency directly. See the next-codebase-guide exports and imports rule.`;

  ruleTester.run("import-through-index", importThroughIndexRule, {
    valid: [
      { filename: file("config/home-feed/index.ts"), code: 'import type { Layout } from "./types";' },
      { filename: file("config/home-feed/highlights.ts"), code: 'import { otherValue } from "@/config/other";' },
      { filename: file("config/standalone/helper.ts"), code: 'import { independent } from ".";' },
      { filename: file("features/dashboard/consumer.ts"), code: 'import { widget } from ".";' },
      { filename: file("features/isolated/helper.ts"), code: 'import { publicValue } from ".";' },
    ],
    invalid: [
      {
        filename: file("config/home-feed/types/index.ts"),
        code: 'import type { HighlightHero } from "..";',
        errors: [{ message: message("..") }],
      },
      {
        filename: file("config/home-feed/highlights.ts"),
        code: 'import { HighlightHero } from ".";',
        errors: [{ message: message(".") }],
      },
      {
        filename: file("features/dashboard/widget.ts"),
        code: 'import { widget } from "./index";',
        errors: [{ message: message("./index") }],
      },
      {
        filename: file("features/indirect/details.ts"),
        code: 'import type { build } from ".";',
        errors: [{ message: message(".") }],
      },
      {
        filename: file("features/dashboard/widget.ts"),
        code: 'export { widget } from ".";',
        errors: [{ message: message(".") }],
      },
      {
        filename: file("features/dashboard/widget.ts"),
        code: 'const load = () => import(".");',
        errors: [{ message: message(".") }],
      },
    ],
  });
});

void describe("A file MUST NOT create a circular dependency through an index.ts entry point.", () => {
  const root = mkdtempSync(path.join(tmpdir(), "pasika-index-alternative-cycle-"));
  const constants = path.join(root, "src", "constants");
  const schemas = path.join(root, "src", "schemas");
  mkdirSync(constants, { recursive: true });
  mkdirSync(schemas, { recursive: true });
  writeFileSync(path.join(constants, "index.ts"), 'export * from "./routes"; export * from "./api-contracts";\n');
  writeFileSync(path.join(constants, "routes.ts"), 'export const route = "/api/example";\n');
  writeFileSync(
    path.join(constants, "api-contracts.ts"),
    'import { schema } from "../schemas"; export const apiContract = schema;\n',
  );
  writeFileSync(path.join(schemas, "index.ts"), 'export * from "./shared";\n');
  const shared = path.join(schemas, "shared.ts");
  writeFileSync(shared, 'import { route } from "../constants/routes"; export const schema = route;\n');

  ruleTester.run("import-through-index: direct dependency avoids hypothetical barrel cycle", importThroughIndexRule, {
    valid: [
      {
        filename: shared,
        code: 'import { route } from "../constants/routes"; export const schema = route;',
      },
    ],
    invalid: [
      {
        filename: shared,
        code: 'import { route } from "../constants"; export const schema = route;',
        errors: [
          {
            message: /creates a circular dependency through its index.ts entry point/u,
          },
        ],
      },
    ],
  });
});
