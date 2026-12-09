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
file("domain/numeric.ts", `export enum NumericChoice { First = 1, Second = 2 }`);
file("domain/single.ts", `export enum SingleChoice { Only = "only" }`);
file("domain/nested-contract.ts", `export interface StatusSettings { state: "ready" | "dark" }`);
file("domain/optional-contract.ts", `export interface OptionalStatusSettings { state?: "ready" | "pending" }`);
file("domain/mode-props.ts", `export interface ModeProps { mode: "ready" | "dark" }`);
file("domain/matching-props.ts", `export interface MatchingProps { mode: "ready" | "pending" }`);

const validOpenScreen = file(
  "features/social/actions.dom.test.ts",
  `import { screen as ui } from "@testing-library/react";
import { ButtonVariant as Style } from "../../shared/button";
ui.getByRole(Style.Link); ui.queryByRole(Style.Link); ui.findAllByRole(Style.Ghost);`,
);
const validOpenWithin = file(
  "features/social/within.dom.test.ts",
  `import { within as queryWithin } from "@testing-library/dom";
import { ButtonVariant } from "../../shared/button";
declare const element: HTMLElement;
queryWithin(element).getAllByRole(ButtonVariant.Link);
queryWithin(element).queryAllByRole(ButtonVariant.Primary);`,
);
const validOpenDirect = file(
  "features/social/direct.dom.test.ts",
  `import { getByRole, findByRole } from "@testing-library/dom";
import { ButtonVariant } from "../../shared/button";
declare const element: HTMLElement;
getByRole(element, ButtonVariant.Link);
findByRole(element, ButtonVariant.Link);`,
);
const validOpenJSX = file(
  "features/home/button.tsx",
  `import { ButtonVariant } from "../../shared/button";
export const el = <div role={ButtonVariant.Link} />;`,
);
const validOpenDOM = file(
  "features/home/dom.ts",
  `import { ButtonVariant } from "../../shared/button";
declare const element: HTMLElement;
element.setAttribute("role", ButtonVariant.Link);`,
);
const validOpenVisualRole = file(
  "features/social/role-like.dom.test.ts",
  `import { screen } from "@testing-library/dom";
import { StyleWithRoleValues } from "../../shared/visual-roles";
screen.getByRole(StyleWithRoleValues.Link);`,
);
const validOpenVisualJSX = file(
  "features/social/role-like.tsx",
  `import { StyleWithRoleValues } from "../../shared/visual-roles";
export const el = <div role={StyleWithRoleValues.Button} />;`,
);
file(
  "shared/role-alias.ts",
  `import { ButtonVariant } from "./button";
export const aliasedStyleRole = ButtonVariant.Link;`,
);
const validOpenLocalAlias = file(
  "features/social/alias.dom.test.ts",
  `import { screen } from "@testing-library/dom";
import { aliasedStyleRole } from "../../shared/role-alias";
const local = aliasedStyleRole;
screen.findByRole(local);`,
);
const validNarrowTypedCall = file(
  "features/home/typed.ts",
  `import { WorkflowState } from "../../domain/state";
declare function updateTheme(theme: "ready" | "dark"): void;
updateTheme(WorkflowState.Ready);`,
);
const validNarrowTypedAlias = file(
  "features/home/typed-alias.ts",
  `import { Theme } from "../../domain/theme";
declare function setState(next: "ready" | "pending"): void;
setState(Theme.Ready);`,
);
const validNarrowTypedVariable = file(
  "features/home/typed-variable.ts",
  `import { ButtonVariant } from "../../shared/button";
const expected: "link" | "button" = ButtonVariant.Link;
export { expected };`,
);
const wrongNoOverlap = file(
  "features/home/no-overlap.ts",
  `import { WorkflowState } from "../../domain/state";
declare function useStatus(value: "done" | "cancelled"): void;
useStatus(WorkflowState.Ready);`,
);
const validSingleDestination = file(
  "features/home/single-destination.ts",
  `import { WorkflowState } from "../../domain/state";
declare function setState(value: "ready"): void;
setState(WorkflowState.Ready);`,
);
const wrongSingleSource = file(
  "features/home/single-source.ts",
  `import { SingleChoice } from "../../domain/single";
declare function setValue(value: "other"): void;
setValue(SingleChoice.Only);`,
);
const validNarrowNumeric = file(
  "features/home/numeric.ts",
  `import { NumericChoice } from "../../domain/numeric";
declare function setPriority(value: 1 | 3): void;
setPriority(NumericChoice.First);`,
);
const validNarrowNestedProperty = file(
  "features/home/nested.ts",
  `import { WorkflowState } from "../../domain/state";
import type { StatusSettings } from "../../domain/nested-contract";
declare function update(settings: StatusSettings): void;
update({ state: WorkflowState.Ready });`,
);
const validNarrowTypedJSX = file(
  "features/home/typed-jsx.tsx",
  `import { WorkflowState } from "../../domain/state";
import type { ModeProps } from "../../domain/mode-props";
declare function Widget(props: ModeProps): unknown;
export const view = <Widget mode={WorkflowState.Ready} />;`,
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
const validOpenDestination = file(
  "features/home/open-destination.ts",
  `import { ButtonVariant } from "../../shared/button";
declare function accept(value: "ghost" | string): void;
accept(ButtonVariant.Link);`,
);
const validMatchingDomain = file(
  "features/home/matching.ts",
  `import { WorkflowState } from "../../domain/state";
import type { OptionalStatusSettings } from "../../domain/optional-contract";
declare function updateStatus(value: "ready" | "pending"): void;
updateStatus(WorkflowState.Ready);
const options: OptionalStatusSettings = { state: WorkflowState.Pending };
export { options };`,
);
const validTypedJSX = file(
  "features/home/typed-jsx-match.tsx",
  `import { WorkflowState } from "../../domain/state";
import type { MatchingProps } from "../../domain/matching-props";
declare function Widget(props: MatchingProps): unknown;
export const view = <Widget mode={WorkflowState.Ready} />;`,
);
const validUnresolvedMembers = file(
  "features/home/dynamic.ts",
  `enum DynamicChoice { One = 1, Other = Math.random() }
declare function accept(value: 1 | 2): void;
accept(DynamicChoice.One);`,
);
const validNumeric = file(
  "features/home/numeric-match.ts",
  `import { NumericChoice } from "../../domain/numeric";
declare function setPriority(value: 1 | 2): void;
setPriority(NumericChoice.First);`,
);
const validSingleSource = file(
  "features/home/single-match.ts",
  `import { SingleChoice } from "../../domain/single";
declare function setValue(value: "only"): void;
setValue(SingleChoice.Only);`,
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
file(
  "domain/credential-columns.ts",
  `export enum CredentialColumn { Id = "id", AccountId = "account_id", EncryptedValue = "encrypted_value" }`,
);
const validNarrowDatabaseColumns = file(
  "features/home/narrow-columns.ts",
  `import { CredentialColumn } from "../../domain/credential-columns";
declare const query: { select(column: "encrypted_value"): { eq(column: "account_id", value: string): void } };
query.select(CredentialColumn.EncryptedValue).eq(CredentialColumn.AccountId, "account");`,
);
const validNarrowDomEvents = file(
  "features/home/narrow-events.ts",
  `enum PointerEventName { Move = "pointermove", Up = "pointerup", Cancel = "pointercancel" }
window.addEventListener(PointerEventName.Move, () => {});
window.removeEventListener(PointerEventName.Up, () => {});`,
);
const validNarrowAlias = file(
  "features/home/narrow-alias.ts",
  `import { CredentialColumn } from "../../domain/credential-columns";
declare function select(column: "encrypted_value"): void;
const selectedColumn = CredentialColumn.EncryptedValue;
select(selectedColumn);`,
);

const tester = new CwdAwareRuleTester({
  languageOptions: {
    parser: tsParser,
    ecmaVersion: 2022,
    sourceType: "module",
    parserOptions: { projectService: true, tsconfigRootDir: root },
  },
});

const error = {
  message: /Enum member .* does not fit the destination's closed type/u,
};

void describe("A parameter, variable, or property with a proven closed set of two or more values MUST use a TypeScript `enum`; enum members MUST NOT be reused across incompatible semantic domains.", () => {
  tester.run("prefer-enum: semantic domain compatibility", preferEnumRule, {
    valid: [
      validOpenScreen,
      validOpenWithin,
      validOpenDirect,
      validOpenJSX,
      validOpenDOM,
      validOpenVisualRole,
      validOpenVisualJSX,
      validOpenLocalAlias,
      validAriaRole,
      validBroadString,
      validUnrelatedMethod,
      validOpenDestination,
      validMatchingDomain,
      validTypedJSX,
      validUnresolvedMembers,
      validNumeric,
      validSingleSource,
      validStyle,
      validNamedRole,
      validMutable,
      validUnknownRoleOrigin,
      validLocalCvaLookalike,
      validNarrowTypedCall,
      validNarrowTypedAlias,
      validNarrowTypedVariable,
      validSingleDestination,
      validNarrowNumeric,
      validNarrowNestedProperty,
      validNarrowTypedJSX,
      validNarrowDatabaseColumns,
      validNarrowDomEvents,
      validNarrowAlias,
    ],
    invalid: [
      { ...wrongNoOverlap, errors: [error] },
      { ...wrongSingleSource, errors: [error] },
    ],
  });
});
