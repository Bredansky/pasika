import { describe, ruleTester, srcFile } from "../rule-tester";
import { declarationOrderRule } from "./declaration-order";

const filename = srcFile("features/credentials/SettingsPage/badge.tsx");
const MESSAGE =
  "Order independent declarations as types, private enums and constants, exported enums and constants, then top-level vi.mock calls, functions, then local exports. Alphabetize types and constants within their visibility groups. See docs/next-codebase-guide/rules/constants-rule.md";

void describe("Order safely movable module declarations, grouping private and exported types and constants alphabetically.", () => {
  ruleTester.run("declaration-order", declarationOrderRule, {
    valid: [
      { code: "type A = Z;\ntype Z = string;\n\nexport type B = A;\nexport type C = Z;", filename },
      { code: "export type Z = string;\n\n// Separate group\ntype A = number;", filename },
      { code: "interface A { first: string }\n\ninterface A { second: number }", filename },
      { code: "type Z = string;\nsetup();\ntype A = number;", filename },
      { code: "const alpha = 1;\nconst beta = 2;", filename },
      {
        code: "const alpha = 1;\nconst beta = 2;\n\nexport const alphaExport = 3;\nexport const betaExport = 4;",
        filename,
      },
      { code: "type T = string;\nenum E { A, B }\nconst a = 1;\nfunction f() {}\nexport { f };", filename },
      { code: "const z = load();\nconst a = load();", filename },
      { code: "const z = 1;\nconst a = z;", filename },
      { code: "const z = 1;\n// Keep section\nconst a = 2;", filename },
      { code: "const z = 1; // Attached\nconst a = 2;", filename },
      { code: "const z = /* attached */ 1;\nconst a = 2;", filename },
      { code: "const z = 1;\nsetup();\nconst a = 2;", filename },
      { code: "const z = 1;\nimport './setup';\nconst a = 2;", filename },
      { code: "const z = 1;\nexport * from './setup';\nconst a = 2;", filename },
      { code: "const z = 1;\nenum E { A = getValue() }\nconst a = 2;", filename },
      { code: "const z = 1;\nconst a = { ...source };", filename },
      { code: "const z = 1;\nconst a = { [key]: 2 };", filename },
      { code: "const z = 1;\nconst a = { get value() { return 2; } };", filename },
      { code: "const z = 1;\nconst a = [getValue()];", filename },
      { code: "const z = 1;\nconst a = 1, b = 2;", filename },
      { code: "const z = 1;\nconst { a } = config;", filename },
      { code: "function f(x: string): string;\nfunction f(x: string) { return x; }\nconst a = 1;", filename },
      { code: "function f() { const z = 1; const a = 2; }", filename },
      { code: "let z = 1;\nlet a = 2;", filename },
      { code: "enum Z { Second = 2, First = 1 }\nenum A { Second = 2, First = 1 }", filename },
      {
        code: 'export enum SocialPlatform { Instagram = "instagram" }\nconst selectedPlatform = SocialPlatform.Instagram;',
        filename,
      },
      {
        code: 'const alpha = "x";\nconst zeta = "y";\n\nvi.mock("./first");\nvi.mock("./second");',
        filename,
      },
      { code: 'const z = "x";\nconst a = z.toUpperCase();', filename },
      { code: `const label = \`hello ${String.fromCharCode(36)}{name}\`;`, filename },
      { code: "const first = items[0];", filename },
      { code: "const kind = typeof value;", filename },
      { code: 'const choice = flag ? "x" : "y";', filename },
      { code: "const snapshot = { value };", filename },
      { code: "const negated = -value;", filename },
      { code: 'const fallback = value ?? "x";', filename },
      { code: "const converted = String(value);", filename },
      { code: "const list = [...items];", filename },
      { code: "const methodObject = { method() { return 1; } };", filename },
      { code: "const mapped = items.map(transform);", filename },
      { code: "const date = new Date();", filename },
      { code: "const forced = value!;", filename },
      { code: 'const text = value.replace("a", "b");', filename },
      { code: "const check = value in object;", filename },
      { code: 'vi.stubEnv("key", "value");', filename },
      { code: "const custom = new Custom();", filename },
      { code: "const dates = new Date(...items);", filename },
      { code: "const z = 1;\nconst a = [...load()];", filename },
      { code: "const z = 1;\nconst a = 2;", filename: "scripts/build.ts" },
    ],
    invalid: [
      {
        code: 'export enum SocialPlatform { Instagram = "instagram" }\nconst patreonUrl = "patreon";\nconst instagramUrl = "instagram";\nexport const accounts = { instagram: { platform: SocialPlatform.Instagram, url: instagramUrl } };',
        output:
          'const instagramUrl = "instagram";\nconst patreonUrl = "patreon";\n\nexport enum SocialPlatform { Instagram = "instagram" }\nexport const accounts = { instagram: { platform: SocialPlatform.Instagram, url: instagramUrl } };',
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "export const zExport = 1;\nconst zPrivate = 2;\nexport const aExport = 3;\nconst aPrivate = 4;",
        output: "const aPrivate = 4;\nconst zPrivate = 2;\n\nexport const aExport = 3;\nexport const zExport = 1;",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "export const zExport = 1;\r\nconst aPrivate = 2;\r\nconst derived = load(zExport);\r\nexport const bExport = 3;\r\nconst cPrivate = 4;",
        output:
          "const aPrivate = 2;\r\n\r\nexport const zExport = 1;\r\nconst derived = load(zExport);\r\nconst cPrivate = 4;\r\n\r\nexport const bExport = 3;",
        filename,
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        code: 'import type { TelegramPost } from "@/types";\n\ntype TelegramApiPayload = TelegramPost["apiPayload"];\n\nexport type TelegramPhotoParams = Extract<TelegramApiPayload, { photo: string }>;\nexport type TelegramVideoParams = Extract<TelegramApiPayload, { video: string }>;\nexport type TelegramTextParams = Extract<TelegramApiPayload, { text: string }>;\nexport type TelegramMediaGroupParams = Extract<TelegramApiPayload, { media: unknown[] }>;\n\ntype InputMedia = TelegramMediaGroupParams["media"][number];\n\nexport type InputMediaPhoto = Extract<InputMedia, { type: "photo" }>;\nexport type InputMediaVideo = Extract<InputMedia, { type: "video" }>;',
        output:
          'import type { TelegramPost } from "@/types";\n\ntype InputMedia = TelegramMediaGroupParams["media"][number];\ntype TelegramApiPayload = TelegramPost["apiPayload"];\n\nexport type InputMediaPhoto = Extract<InputMedia, { type: "photo" }>;\nexport type InputMediaVideo = Extract<InputMedia, { type: "video" }>;\nexport type TelegramMediaGroupParams = Extract<TelegramApiPayload, { media: unknown[] }>;\nexport type TelegramPhotoParams = Extract<TelegramApiPayload, { photo: string }>;\nexport type TelegramTextParams = Extract<TelegramApiPayload, { text: string }>;\nexport type TelegramVideoParams = Extract<TelegramApiPayload, { video: string }>;',
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "export type A = B;\r\ntype Z = A;\r\ntype B = string;",
        output: "type B = string;\r\ntype Z = A;\r\n\r\nexport type A = B;",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "export interface A {}\ninterface Z {}\ninterface B {}",
        output: "interface B {}\n\ninterface Z {}\n\nexport interface A {}",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: 'const badgeFocusBorderClass = "focus";\nexport enum BadgeChoice { Default = "default", Secondary = "secondary", Destructive = "destructive" }\nconst badgeSlot = "badge";\nconst badgeSecondaryClasses =\n  "long classes";\nconst badgeVariants = cva(badgeSlot);\nfunction Badge() {}\nexport { Badge };',
        output:
          'const badgeFocusBorderClass = "focus";\nconst badgeSecondaryClasses =\n  "long classes";\nconst badgeSlot = "badge";\n\nexport enum BadgeChoice { Default = "default", Secondary = "secondary", Destructive = "destructive" }\nconst badgeVariants = cva(badgeSlot);\nfunction Badge() {}\nexport { Badge };',
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "function run() {}\nconst z = 1;\ninterface Props {}\nenum E { A = 1 }\nconst a = 2;\nexport { run };",
        output:
          "interface Props {}\n\nenum E { A = 1 }\n\nconst a = 2;\nconst z = 1;\n\nfunction run() {}\n\nexport { run };",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "export { run };\nfunction run() {}\ntype T = string;",
        output: "type T = string;\n\nfunction run() {}\n\nexport { run };",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "export const z = 1;\r\nconst a = 2;",
        output: "const a = 2;\r\n\r\nexport const z = 1;",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "const z = 1;\nconst a = { nested: [true, false, null, -2, +3, 4n, 'x'] } as const;",
        output: "const a = { nested: [true, false, null, -2, +3, 4n, 'x'] } as const;\nconst z = 1;",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "const z = 1;\nconst a = (2 satisfies number);",
        output: "const a = (2 satisfies number);\nconst z = 1;",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "const z = 1;\nconst a = 2;\nconst derived = load(a);\nconst y = 3;\nconst b = 4;",
        output: "const a = 2;\nconst z = 1;\nconst derived = load(a);\nconst b = 4;\nconst y = 3;",
        filename,
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        code: "const z = 1;\nconst a = <number>2;",
        output: "const a = <number>2;\nconst z = 1;",
        filename: srcFile("example.ts"),
        errors: [{ message: MESSAGE }],
      },
      {
        code: "const z = 1;\nconst a = `hello`;",
        output: "const a = `hello`;\nconst z = 1;",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "const z = 1;\nconst derived = z + 1;\nconst a = 2;",
        output: "const a = 2;\nconst z = 1;\nconst derived = z + 1;",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: 'const z = "a";\nvi.mock("./service");\nconst a = "b";',
        output: 'const a = "b";\nconst z = "a";\n\nvi.mock("./service");',
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: 'const z = "x";\nconst labels = { [Labels.One]: z };\nconst a = "y";',
        output: 'const a = "y";\nconst z = "x";\nconst labels = { [Labels.One]: z };',
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: 'const z = "x";\nconst upper = z.repeat(2).toUpperCase();\nconst a = "y";',
        output: 'const a = "y";\nconst z = "x";\nconst upper = z.repeat(2).toUpperCase();',
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: 'const dateIso = "2026-12-08T00:00:00.000Z";\nvi.mock("./service");\nconst time = new Date(dateIso);\nconst title = "Recent";',
        output:
          'const dateIso = "2026-12-08T00:00:00.000Z";\nconst time = new Date(dateIso);\nconst title = "Recent";\n\nvi.mock("./service");',
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: 'const z = 1;\nvi.mock("./service");\nconst list = [\n  ...items,\n  z,\n];',
        output: 'const z = 1;\nconst list = [\n  ...items,\n  z,\n];\n\nvi.mock("./service");',
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: 'const authUrl = "https://karay.lol/api/auth/signin";\nconst optionsValue = { providers: [] };\nconst responseStatus = 200;\nconst routeSegment = "signin";\n\nvi.mock("next-auth", () => ({ default: mockNextAuth }));\nvi.mock("./get-admin-auth-options", () => ({ getAdminAuthOptions: mockGetAdminAuthOptions }));\nconst request = new NextRequest(authUrl);\nconst context = { params: Promise.resolve({ nextauth: [routeSegment] }) };\nconst response = new Response(null, { status: responseStatus });',
        output:
          'const authUrl = "https://karay.lol/api/auth/signin";\nconst optionsValue = { providers: [] };\nconst responseStatus = 200;\nconst routeSegment = "signin";\nconst request = new NextRequest(authUrl);\nconst context = { params: Promise.resolve({ nextauth: [routeSegment] }) };\nconst response = new Response(null, { status: responseStatus });\n\nvi.mock("next-auth", () => ({ default: mockNextAuth }));\nvi.mock("./get-admin-auth-options", () => ({ getAdminAuthOptions: mockGetAdminAuthOptions }));',
        filename,
        errors: [{ message: MESSAGE }],
      },
    ],
  });
});
