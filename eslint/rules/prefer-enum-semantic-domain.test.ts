import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import tsParser from "@typescript-eslint/parser";
import { vi } from "vitest";
import { CwdAwareRuleTester, describe } from "../rule-tester";
import { preferEnumRule } from "./prefer-enum";

vi.setConfig({ testTimeout: 45_000 });

const root = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-semantic-enum-domain-")));
process.chdir(root);
writeFileSync(
  path.join(root, "tsconfig.json"),
  JSON.stringify({
    compilerOptions: { noEmit: true, target: "ES2022", module: "ESNext", moduleResolution: "Bundler", jsx: "preserve" },
    include: ["src/**/*"],
  }),
);

function file(relative: string, code: string): { filename: string; code: string } {
  const filename = path.join(root, "src", relative);
  mkdirSync(path.dirname(filename), { recursive: true });
  writeFileSync(filename, code);
  return { filename, code };
}

file(
  "shared/button.ts",
  `import { cva as variants } from "class-variance-authority";
export enum ButtonVariant { Primary = "primary", Link = "link", Ghost = "ghost" }
export const buttonStyles = variants("", { variants: { variant: {
  [ButtonVariant.Primary]: "bg-primary",
  [ButtonVariant.Link]: "underline",
  [ButtonVariant.Ghost]: "opacity-0"
} } });`,
);
file(
  "shared/visual-roles.ts",
  `import { cva } from "class-variance-authority";
export enum StyleWithRoleValues { Link = "link", Button = "button" }
export const styles = cva("", { variants: { style: {
  [StyleWithRoleValues.Link]: "underline", [StyleWithRoleValues.Button]: "bg-primary"
} } });`,
);
file("shared/roles.ts", `export enum AriaRole { Link = "link", Button = "button" }`);
file("domain/state.ts", `export enum WorkflowState { Ready = "ready", Pending = "pending" }`);
file("domain/theme.ts", `export enum Theme { Ready = "ready", Dark = "dark" }`);

const wrongScreen = file(
  "features/social/actions.dom.test.ts",
  `import { screen as ui } from "@testing-library/react";
import { ButtonVariant as Style } from "../../shared/button";
ui.getByRole(Style.Link); ui.queryByRole(Style.Link); ui.findAllByRole(Style.Ghost);`,
);
const wrongWithin = file(
  "features/social/within.dom.test.ts",
  `import { within as queryWithin } from "@testing-library/dom";
import { ButtonVariant } from "../../shared/button";
declare const element: HTMLElement;
queryWithin(element).getAllByRole(ButtonVariant.Link);
queryWithin(element).queryAllByRole(ButtonVariant.Primary);`,
);
const wrongDirect = file(
  "features/social/direct.dom.test.ts",
  `import { getByRole, findByRole } from "@testing-library/dom";
import { ButtonVariant } from "../../shared/button";
declare const element: HTMLElement;
getByRole(element, ButtonVariant.Link);
findByRole(element, ButtonVariant.Link);`,
);
const wrongJSX = file(
  "features/home/button.tsx",
  `import { ButtonVariant } from "../../shared/button";
export const el = <div role={ButtonVariant.Link} />;`,
);
const wrongDOM = file(
  "features/home/dom.ts",
  `import { ButtonVariant } from "../../shared/button";
declare const element: HTMLElement;
element.setAttribute("role", ButtonVariant.Link);`,
);
const wrongRoleLikeVisual = file(
  "features/social/role-like.dom.test.ts",
  `import { screen } from "@testing-library/dom";
import { StyleWithRoleValues } from "../../shared/visual-roles";
screen.getByRole(StyleWithRoleValues.Link);`,
);
const wrongRoleLikeJSX = file(
  "features/social/role-like.tsx",
  `import { StyleWithRoleValues } from "../../shared/visual-roles";
export const el = <div role={StyleWithRoleValues.Button} />;`,
);
file(
  "shared/role-alias.ts",
  `import { ButtonVariant } from "./button";
export const aliasedStyleRole = ButtonVariant.Link;`,
);
const wrongLocalAlias = file(
  "features/social/alias.dom.test.ts",
  `import { screen } from "@testing-library/dom";
import { aliasedStyleRole } from "../../shared/role-alias";
const local = aliasedStyleRole;
screen.findByRole(local);`,
);
const wrongTypedCall = file(
  "features/home/typed.ts",
  `import { WorkflowState } from "../../domain/state";
declare function updateTheme(theme: "ready" | "dark"): void;
updateTheme(WorkflowState.Ready);`,
);
const wrongTypedAlias = file(
  "features/home/typed-alias.ts",
  `import { Theme } from "../../domain/theme";
declare function setState(next: "ready" | "pending"): void;
setState(Theme.Ready);`,
);
const wrongTypedVariable = file(
  "features/home/typed-variable.ts",
  `import { ButtonVariant } from "../../shared/button";
const expected: "link" | "button" = ButtonVariant.Link;
export { expected };`,
);
const validAriaRole = file(
  "features/home/aria.dom.test.ts",
  `import { screen } from "@testing-library/react";
import { AriaRole } from "../../shared/roles";
screen.getByRole(AriaRole.Link); screen.findByRole(AriaRole.Button);`,
);
const validBroadString = file(
  "features/home/broad.ts",
  `import { ButtonVariant } from "../../shared/button";
declare function accept(value: string): void;
accept(ButtonVariant.Link);`,
);
const validUnrelatedMethod = file(
  "features/home/unrelated.ts",
  `import { screen } from "@testing-library/dom";
import { ButtonVariant } from "../../shared/button";
declare const other: { getByRole(value: string): void };
other.getByRole(ButtonVariant.Link);
function example(screen: { getByRole(value: string): void }): void {
  screen.getByRole(ButtonVariant.Link);
}
screen.getByText(ButtonVariant.Link);`,
);
const validUnproven = file(
  "features/home/unproven.ts",
  `import { ButtonVariant } from "../../shared/button";
declare function accept(value: "ghost" | "primary"): void;
accept(ButtonVariant.Link);
declare function unknown(value: "random" | "other"): void;
unknown(ButtonVariant.Link);`,
);
const validStyle = file(
  "features/home/style.ts",
  `import { ButtonVariant } from "../../shared/button";
export const style = ButtonVariant.Link;`,
);
const validMutable = file(
  "features/home/mutable.ts",
  `import { screen } from "@testing-library/dom";
import { ButtonVariant } from "../../shared/button";
let state = ButtonVariant.Link;
state = ButtonVariant.Primary;
screen.getByRole(state);`,
);
const validNamedRole = file(
  "features/home/named-role.tsx",
  `import { AriaRole } from "../../shared/roles";
export const el = <div role={AriaRole.Link} />;`,
);
const validUnknownRoleOrigin = file(
  "features/home/unproven-role.ts",
  `import { screen } from "@testing-library/dom";
import { WorkflowState } from "../../domain/state";
screen.getByRole(WorkflowState.Ready);`,
);
const validLocalCvaLookalike = file(
  "features/home/local-cva.ts",
  `import { screen } from "@testing-library/dom";
enum Unproven { Link = "link", Primary = "primary" }
function cva(_value: string, _options: object): void {}
cva("", { variants: { appearance: { [Unproven.Link]: "underline" } } });
screen.getByRole(Unproven.Link);`,
);

const tester = new CwdAwareRuleTester({
  languageOptions: {
    parser: tsParser,
    ecmaVersion: 2022,
    sourceType: "module",
    parserOptions: { projectService: true, tsconfigRootDir: root },
  },
});

const error = { message: /Enum .* (?:defines visual variants|mixes values outside this closed typed contract)/u };

void describe("A parameter, variable, or property with a proven closed set of two or more values MUST use a TypeScript `enum`; enum members MUST NOT be reused across incompatible semantic domains.", () => {
  tester.run("prefer-enum: semantic domain compatibility", preferEnumRule, {
    valid: [
      validAriaRole,
      validBroadString,
      validUnrelatedMethod,
      validUnproven,
      validStyle,
      validNamedRole,
      validMutable,
      validUnknownRoleOrigin,
      validLocalCvaLookalike,
    ],
    invalid: [
      { ...wrongScreen, errors: [error, error, error] },
      { ...wrongWithin, errors: [error, error] },
      { ...wrongDirect, errors: [error, error] },
      { ...wrongJSX, errors: [error] },
      { ...wrongDOM, errors: [error] },
      { ...wrongRoleLikeVisual, errors: [error] },
      { ...wrongRoleLikeJSX, errors: [error] },
      { ...wrongLocalAlias, errors: [error] },
      { ...wrongTypedCall, errors: [error] },
      { ...wrongTypedAlias, errors: [error] },
      { ...wrongTypedVariable, errors: [error] },
    ],
  });
});
