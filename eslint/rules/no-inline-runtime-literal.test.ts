import { describe, ruleTester, srcFile } from "../rule-tester";
import { noInlineRuntimeLiteralRule } from "./no-inline-runtime-literal";

const file = srcFile("features/editor/screen.tsx");
const DOC = "See docs/next-codebase-guide/rules/constants-rule.md";
const MESSAGE = `String and numeric literals must use named constants or enum members, except in type declarations, Tailwind class expressions, static data-component markers, locale dictionaries, Vitest test titles, and module specifiers. Compiler-required literals and syntax are also exempt. ${DOC}`;

void describe("String and numeric literals MUST use named constants or enum members in source and test/spec files alike, except in type declarations, Tailwind class expressions, static `data-component` markers, locale dictionaries, Vitest test titles, and module specifiers.", () => {
  ruleTester.run("no-inline-runtime-literal", noInlineRuntimeLiteralRule, {
    valid: [
      {
        filename: srcFile("features/editor/render.test.ts"),
        code: 'const input = "draft"; render(input);',
      },
      {
        filename: srcFile("features/editor/screen.test.tsx"),
        code: "const expected = 100; expect(result).toBe(expected);",
      },
      {
        filename: srcFile("features/editor/screen.spec.ts"),
        code: 'const expected = "ready"; expect(result).toBe(expected);',
      },
      {
        filename: srcFile("features/auth/credentials.test.ts"),
        code: 'import { it, vi } from "vitest"; const key = "GOOGLE_CLIENT_ID"; const value = "fixture-client"; it("configures credentials", () => { vi.stubEnv(key, value); });',
      },
      {
        filename: file,
        code: 'import { describe, it } from "vitest"; describe("suite", () => { it("works", () => {}); });',
      },
      { filename: file, code: 'import { test as check } from "vitest"; check.concurrent.only("works", () => {});' },
      {
        filename: file,
        code: 'import * as v from "vitest"; v.describe("suite", () => { v.test("works", () => {}); });',
      },
      {
        filename: file,
        code: 'import { vi as mocks } from "vitest"; mocks.mock("./service"); mocks.unmock("./service"); mocks.doMock("./service"); mocks.doUnmock("./service"); mocks.importActual("./service"); mocks.importMock("./service");',
      },
      { filename: file, code: 'import * as v from "vitest"; v.vi.mock("./service");' },
      {
        filename: file,
        code: 'import { it } from "vitest"; const cases = []; it.each(cases)("example %s", () => {});',
      },
      { filename: file, code: 'import { test } from "vitest"; test(`case`, () => {});' },
      { filename: file, code: 'import { createElement } from "react"; createElement(Icon, { className: "size-4" });' },
      {
        filename: file,
        code: 'import { createElement as element } from "react"; element(Icon, { "className": active ? "size-4" : "size-6" });',
      },
      {
        filename: file,
        code: 'import React from "react"; React.createElement(Icon, { className: active && "text-danger" } as Props);',
      },
      { filename: file, code: 'import * as R from "react"; R.createElement(Icon, { className: `size-4` });' },
      {
        filename: file,
        code: 'import { cn as combine } from "pasika/cn"; const classes = combine("flex", active && "ring-2");',
      },
      {
        filename: file,
        code: 'import { cva as variants } from "class-variance-authority"; enum Tone { Solid = "solid" }; const style = variants("flex", { variants: { tone: { [Tone.Solid]: ["bg-primary", "text-primary-ink"] } }, compoundVariants: [{ tone: Tone.Solid, className: "font-medium" }], defaultVariants: { tone: Tone.Solid } });',
      },
      {
        filename: file,
        code: 'import * as Variants from "class-variance-authority"; const style = Variants.cva("flex", { variants: { compact: { true: "h-8", false: "h-10" } } });',
      },
      {
        filename: file,
        code: 'import compose from "clsx"; const classes = compose(active ? "block" : "hidden");',
      },
      {
        filename: srcFile("constants/display.ts"),
        code: 'export const exampleClasses = "text-sm"; render(exampleClasses);',
      },
      {
        filename: file,
        code: 'const classes = cn("flex", ["text-sm"], (active ? "block" : "hidden") as string);',
      },
      {
        filename: file,
        code: 'const View = () => <div className={active ? "h-35" : "h-20"} />;',
      },
      {
        filename: file,
        code: 'const small = "h-8"; const large = "h-12"; const variants = { small, large }; use(variants);',
      },
      { filename: file, code: 'const heading = "h-35"; show(heading);' },
      { filename: file, code: 'const buttonGroupClassName = "group"; cva(buttonGroupClassName);' },
      { filename: file, code: 'const primaryUnitClasses = "text-primary"; render(primaryUnitClasses);' },
      { filename: file, code: "const navClassName = `text-sm`; render(navClassName);" },
      { filename: file, code: 'const message = "Loading"; show(message);' },
      { filename: file, code: `const greeting = \`Hello \${user}\`; show(greeting);` },
      { filename: file, code: 'enum ApiRoute { Post = "/api/post" }; send(ApiRoute.Post);' },
      { filename: file, code: "const post = ApiRoute.Post; fetch(post);" },
      { filename: file, code: 'export function Card({ active }) { return <div className="text-sm" />; }' },
      { filename: file, code: 'export function Card() { return <div data-component="Card" />; }' },
      { filename: file, code: 'declare module "next-auth" { interface Session { user: User } }' },
      { filename: file, code: 'declare module "next-auth/jwt" { interface JWT { sub: string } }' },
      {
        filename: srcFile("middleware.ts"),
        code: 'export const config = { matcher: "/api/:path*" };',
      },
      {
        filename: srcFile("middleware.ts"),
        code: 'export const config = { matcher: ["/api/:path*"] } satisfies MiddlewareConfig;',
      },
      {
        filename: srcFile("proxy.ts"),
        code: 'export const config = { matcher: ["/api/:path*", { source: "/admin/:path*", has: [{ type: "header", key: "x-auth", value: "yes" }] }] };',
      },
      {
        filename: srcFile("proxy.ts"),
        code: 'export const config = { "matcher": ["/api/:path*"] };',
      },
      {
        filename: file,
        code: 'export function Card({ active }) { return <div className={active ? "block" : "hidden"} />; }',
      },
      { filename: file, code: 'import value from "some-module"; export { value } from "some-module";' },
      { filename: file, code: '"use client"; const value = "data";' },
      {
        filename: file,
        code: 'import { Inter, Inconsolata as Mono } from "next/font/google"; const inter = Inter({ subsets: ["latin", "cyrillic"], weight: ["400", "700"], display: "swap", fallback: ["Arial"], variable: "--font-inter" }); const mono = Mono({ subsets: ["latin"] });',
      },
      {
        filename: file,
        code: 'import localFont from "next/font/local"; const mono = localFont({ src: [{ path: "./fonts/mono.woff2", weight: "400", style: "normal" }], declarations: [{ prop: "font-feature-settings", value: "normal" }], display: "swap" });',
      },
      {
        filename: file,
        code: 'import { Inter as BrandFont } from "next/font/google"; const font = BrandFont({ "subsets": ["latin"] });',
      },
      { filename: file, code: 'const options = { "other-key": namedValue };' },
      { filename: file, code: 'type Value = Pick<Options, "id">; const name = "id";' },
      { filename: file, code: "const count = 3; const enabled = true;" },
      { filename: file, code: "const zero = 0; const one = 1; const negative = -1; const positive = +2;" },
      { filename: file, code: "const timeout = 5_000; setTimeout(callback, timeout);" },
      { filename: file, code: "const maxFileSize = 20_971_520;" },
      { filename: file, code: "const factor = 1024; const size = 20; const bytes = size * factor;" },
      { filename: file, code: 'const fullName = "firstsecond";' },
      { filename: file, code: 'const first = "first"; const second = "second"; const fullName = first + second;' },
      { filename: file, code: "const max = 100 as const; const minimum = -2 satisfies number;" },
      { filename: file, code: "enum Offset { Previous = -1, Current = 0, Next = 1 }" },
      { filename: file, code: "enum HttpCode { Success = 200, Missing = 404 }" },
      { filename: file, code: "const bigint = 10n; send(bigint);" },
      { filename: file, code: "const indexed = { 0: existing }; type StatusCode = 200; const ok = 1;" },
      { filename: file, code: 'const View = () => <Canvas className={active ? "mt-2" : "mt-4"} />;' },
      {
        filename: srcFile("features/editor/screen.test.tsx"),
        code: 'const expected = "ready"; expect(result).toBe(expected); expect(other).toBe(expected);',
      },
      {
        filename: srcFile("locales/global.ts"),
        code: 'export const global = { welcome: "Ласкаво просимо" };',
      },
      {
        filename: srcFile("locales/editor.ts"),
        code: 'export const editor = { cancel: "Cancel", save: "Save" } as const;',
      },
      {
        filename: srcFile("locales/stream.ts"),
        code: 'export const stream = { save: "Save" } satisfies Record<string, string>;',
      },
      {
        filename: srcFile("locales/user-settings.ts"),
        code: 'export const userSettings = { saveChanges: "Save changes" } as const;',
      },
      {
        filename: srcFile("locales/global.ts"),
        code: "export const global = { greeting: `Hello` };",
      },
    ],
    invalid: [
      {
        filename: srcFile("features/editor/screen.test.tsx"),
        code: "expect(result).toBe(100);",
        errors: [{ message: MESSAGE }],
      },
      {
        filename: srcFile("features/editor/screen.spec.ts"),
        code: 'expect(result).toBe("ready");',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: srcFile("features/auth/credentials.test.ts"),
        code: 'import { vi } from "vitest"; vi.stubEnv("GOOGLE_CLIENT_ID", "fixture-client");',
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        filename: srcFile("features/auth/credentials.test.ts"),
        code: 'import { vi } from "vitest"; const key = "NEXTAUTH_SECRET"; vi.stubEnv(key, "a".repeat(32));',
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        filename: srcFile("features/editor/screen.test.tsx"),
        code: 'import { it, expect } from "vitest"; it("works", () => { expect(result).toBe("ready"); });',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: srcFile("features/drafts/schemas.test.ts"),
        code: 'const cases = [{ name: "user_accounts", validRow: { email: "a@b.c" } }];',
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        filename: srcFile("features/editor/screen.spec.ts"),
        code: `const data = { value: \`Hello \${user}\` };`,
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'interface CreateDraftInput { title: string; platforms: string[] }; const input: CreateDraftInput = { title: "Draft", platforms: ["instagram", "telegram"] }; createDraft(input);',
        errors: [{ message: MESSAGE }, { message: MESSAGE }, { message: MESSAGE }],
      },
      {
        filename: file,
        code: 'createDraft({ title: "Draft" });',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import { it, expect } from "vitest"; it("works", () => expect(result).toBe(100));',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import { vi } from "vitest"; vi.fn().mockReturnValue("ready");',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import { it } from "vitest"; it.each([1, 2])("example", () => {});',
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import { it } from "other"; it("not metadata", () => {});',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import { test } from "vitest"; function run(test: Function) { test("not metadata"); }',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import { vi } from "vitest"; vi.mock("./service", () => ({ value: "ready" }));',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import { test } from "vitest"; test.custom("not metadata");',
        errors: [{ message: MESSAGE }],
      },
      { filename: file, code: 'import { test } from "vitest"; test(3, () => {});', errors: [{ message: MESSAGE }] },
      { filename: file, code: 'import { vi } from "other"; vi.mock("./service");', errors: [{ message: MESSAGE }] },
      {
        filename: file,
        code: 'import { test } from "vitest"; test.each("not metadata");',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: srcFile("features/editor/__mocks__/service.ts"),
        code: 'const mock = new Headers({ "Content-Type": "image/png" });',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: srcFile("features/editor/service.mock.ts"),
        code: 'const mock = new Headers({ "Content-Type": "image/png" });',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: srcFile("features/editor/__tests__/fixture.ts"),
        code: 'const value = ["inline-in-tests"];',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import { createElement } from "other"; createElement(Icon, { className: "size-4" });',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import { createElement } from "react"; function render(createElement: Factory) { return createElement(Icon, { className: "size-4" }); }',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import React from "react"; function render(React: Factory) { return React.createElement(Icon, { className: "size-4" }); }',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import { createElement } from "react"; createElement(Icon, { className: "size-4", label: "Display" });',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import { createElement } from "react"; createElement(Icon, { metadata: { className: "size-4" } });',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import { createElement } from "react"; createElement(Icon, { className: active === "ready" ? "size-4" : "size-6" });',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import { createElement } from "react"; createElement(Icon, {}, { className: "size-4" });',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import { cva } from "class-variance-authority"; const style = cva("flex", { variants: { tone: { solid: "text-primary" } }, defaultVariants: { tone: "solid" } });',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'function cn(value: string) { return value; } cn("ordinary data");',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import { cn } from "unrelated"; cn("ordinary data");',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'cn(active === "active" ? "block" : "hidden");',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import { Inter } from "another-font-library"; const font = Inter({ subsets: ["latin"] });',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import Inter from "next/font/google"; const font = Inter({ subsets: ["latin"] });',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import { Inter } from "next/font/google"; function makeFont(Inter) { return Inter({ subsets: ["latin"] }); }',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import { Inter } from "next/font/google"; const font = Inter({ other: ["latin"] });',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import { Inter } from "next/font/google"; const font = Inter({ subsets: ["latin" + suffix] });',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import { Inter } from "next/font/google"; const font = Inter({ subsets: transform("latin") });',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import { Inter } from "next/font/google"; const options = { subsets: ["latin"] }; const font = Inter(options);',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import { Inter } from "next/font/google"; const font = Inter({ subsets: ["latin"] }); fetch("/api/users");',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'import font from "next/font/local"; const options = { src: "./mono.woff2" }; font(options);',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: "export const maxFileSize = 20 * 1024 * 1024;",
        errors: [{ message: MESSAGE }, { message: MESSAGE }, { message: MESSAGE }],
      },
      {
        filename: file,
        code: "const maxFileSize = (20 * 1024) * 1024 as const;",
        errors: [{ message: MESSAGE }, { message: MESSAGE }, { message: MESSAGE }],
      },
      {
        filename: file,
        code: "const ratio = 100 / 4 + 2; const offset = -5 * 2;",
        errors: [
          { message: MESSAGE },
          { message: MESSAGE },
          { message: MESSAGE },
          { message: MESSAGE },
          { message: MESSAGE },
        ],
      },
      {
        filename: file,
        code: "const computed = baseOffset + 20; const pixels = (2 << 10) - 1;",
        errors: [{ message: MESSAGE }, { message: MESSAGE }, { message: MESSAGE }, { message: MESSAGE }],
      },
      {
        filename: file,
        code: 'const fullName = "first" + "second";',
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        filename: file,
        code: 'const url = prefix + "/api";',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'const units = 20 + "px";',
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        filename: file,
        code: 'const mixed = 100 + (10 + "px");',
        errors: [{ message: MESSAGE }, { message: MESSAGE }, { message: MESSAGE }],
      },
      {
        filename: file,
        code: "const greeting = `Hello` + name;",
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'const nested = ("first" + "second") + "!";',
        errors: [{ message: MESSAGE }, { message: MESSAGE }, { message: MESSAGE }],
      },
      {
        filename: file,
        code: 'const greeting = ("Hello " + name) as string;',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: "enum Size { Max = 20 * 1024 * 1024 }",
        errors: [{ message: MESSAGE }, { message: MESSAGE }, { message: MESSAGE }],
      },
      {
        filename: file,
        code: "enum Flags { Read = 1 << 0 }",
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        filename: file,
        code: "enum Size { Max = 20 * 1024 as number }",
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        filename: file,
        code: 'send("first" + "second");',
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        filename: file,
        code: 'const options = { name: "first" + "second" };',
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        filename: file,
        code: 'let name = "first" + "second";',
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        filename: file,
        code: 'const name = format("first" + "second");',
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        filename: srcFile("locales/global.ts"),
        code: `export const global = { greeting: \`Hello \${name}\` };`,
        errors: [{ message: MESSAGE }],
      },
      {
        filename: srcFile("features/mocks/utils/draft-preview-mock.ts"),
        code: 'const headers = new Headers({ "Content-Type": "image/png", "X-Format": "post_45" });',
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        filename: srcFile("mocks/preview.ts"),
        code: 'reply({ "Content-Type": "image/png" });',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: srcFile("locales/global.ts"),
        code: 'export const global = { save: "Save" }; send("not a translation");',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: srcFile("locales/global.ts"),
        code: 'const global = { save: "Save" };',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: srcFile("locales/global.ts"),
        code: 'export const global = { nested: { deeper: { invalid: "too deep" } } };',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: srcFile("locales/global.ts"),
        code: "export const global = { retries: 3 };",
        errors: [{ message: MESSAGE }],
      },
      {
        filename: srcFile("locales/global.ts"),
        code: 'export const global = { good: "Saved", bad: format("inline") };',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: srcFile("features/editor/screen.tsx"),
        code: 'export const locales = { save: "Save" };',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'export function Card() { return <div data-component={"Card"} />; }',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'export function Card() { return <div data-test="Card" />; }',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: file,
        code: 'export const config = { matcher: "/api/:path*" };',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: srcFile("middleware.ts"),
        code: 'const config = { matcher: "/api/:path*" };',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: srcFile("proxy.ts"),
        code: 'export const other = { matcher: "/api/:path*" };',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: srcFile("middleware.ts"),
        code: 'export const config = { path: "/api/:path*" };',
        errors: [{ message: MESSAGE }],
      },
      {
        filename: srcFile("proxy.ts"),
        code: 'export const config = { matcher: matcherFor("/api/:path*") };',
        errors: [{ message: MESSAGE }],
      },
      { filename: file, code: 'fetch("/api/post");', errors: [{ message: MESSAGE }] },
      { filename: file, code: 'const config = { path: "/api/post" };', errors: [{ message: MESSAGE }] },
      { filename: file, code: 'const values = ["a", "b"];', errors: [{ message: MESSAGE }, { message: MESSAGE }] },
      { filename: file, code: 'const message = { text: "Loading" };', errors: [{ message: MESSAGE }] },
      { filename: file, code: 'show("Loading");', errors: [{ message: MESSAGE }] },
      { filename: file, code: 'let message = "Loading";', errors: [{ message: MESSAGE }] },
      {
        filename: file,
        code: 'const value = ready ? "yes" : "no";',
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      { filename: file, code: `fetch(\`/api/\${name}\`);`, errors: [{ message: MESSAGE }] },
      { filename: file, code: "show(`Loading`);", errors: [{ message: MESSAGE }] },
      {
        filename: file,
        code: 'export function Card() { return <div title="Loading" />; }',
        errors: [{ message: MESSAGE }],
      },
      { filename: file, code: "export function Card() { return <div>Loading</div>; }", errors: [{ message: MESSAGE }] },
      {
        filename: file,
        code: 'export function Card() { return <div className="foo" title="bar" />; }',
        errors: [{ message: MESSAGE }],
      },
      { filename: file, code: 'const config = { className: "foo" };', errors: [{ message: MESSAGE }] },
      { filename: file, code: "const config = { className: `foo` };", errors: [{ message: MESSAGE }] },
      { filename: file, code: 'localStorage.setItem("theme", value);', errors: [{ message: MESSAGE }] },
      { filename: file, code: 'eventBus.emit("draft:saved", payload);', errors: [{ message: MESSAGE }] },
      { filename: file, code: "setTimeout(callback, 5000);", errors: [{ message: MESSAGE }] },
      { filename: file, code: "let retries = 1;", errors: [{ message: MESSAGE }] },
      { filename: file, code: "render({ width: 360 });", errors: [{ message: MESSAGE }] },
      { filename: file, code: "const options = { width: 360 };", errors: [{ message: MESSAGE }] },
      {
        filename: file,
        code: "const levels = [-1, 0, 1];",
        errors: [{ message: MESSAGE }, { message: MESSAGE }, { message: MESSAGE }],
      },
      { filename: file, code: "send(10 * 20);", errors: [{ message: MESSAGE }, { message: MESSAGE }] },
      {
        filename: file,
        code: "const config = { width: 20 * 1024 };",
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        filename: file,
        code: "const bytes = calculate(20 * 1024);",
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      { filename: file, code: "const aboveLimit = size > 5000;", errors: [{ message: MESSAGE }] },
      { filename: file, code: "const width = ready ? 0 : 1;", errors: [{ message: MESSAGE }, { message: MESSAGE }] },
      { filename: file, code: "const View = () => <Canvas width={300} />;", errors: [{ message: MESSAGE }] },
      { filename: file, code: "const View = () => <Canvas className={20} />;", errors: [{ message: MESSAGE }] },
      {
        filename: file,
        code: "const View = () => <Canvas className={makeClass(20)} />;",
        errors: [{ message: MESSAGE }],
      },
      { filename: file, code: "send(-1);", errors: [{ message: MESSAGE }] },
      { filename: file, code: "send(+1);", errors: [{ message: MESSAGE }] },
      { filename: file, code: "send(10n);", errors: [{ message: MESSAGE }] },
    ],
  });
});

void describe("When specified, static Next.js config.matcher values and string or numeric options passed directly to next/font/google or next/font/local loaders MUST be written as inline literals for build-time analysis; these compiler-required literals are exempt from the named-constants requirement.", () => {
  ruleTester.run("no-inline-runtime-literal:next-font-loader-options", noInlineRuntimeLiteralRule, {
    valid: [
      {
        filename: file,
        code: 'import { Inter } from "next/font/google"; const font = Inter({ subsets: ["latin", "cyrillic"] });',
      },
      {
        filename: file,
        code: 'import localFont from "next/font/local"; const font = localFont({ src: "./font.woff2" });',
      },
    ],
    invalid: [
      {
        filename: file,
        code: 'import { Inter } from "next/font/google"; otherFont({ subsets: ["latin"] });',
        errors: [{ message: MESSAGE }],
      },
    ],
  });
});
