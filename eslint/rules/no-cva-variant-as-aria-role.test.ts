import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import tsParser from "@typescript-eslint/parser";
import { vi } from "vitest";
import { CwdAwareRuleTester, describe } from "../rule-tester";
import { noCvaVariantAsAriaRoleRule } from "./no-cva-variant-as-aria-role";

vi.setConfig({ testTimeout: 45_000 });

const root = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-cva-aria-role-")));
process.chdir(root);
writeFileSync(
  path.join(root, "tsconfig.json"),
  JSON.stringify({
    compilerOptions: { noEmit: true, target: "ES2022", module: "ESNext", moduleResolution: "Bundler" },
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
  "shared/retro-button.ts",
  `import { cva } from "class-variance-authority";
export enum RetroButtonVariant { Primary = "primary", Link = "link" }
export const buttonVariants = cva("", {
  variants: { variant: { [RetroButtonVariant.Primary]: "bg-primary", [RetroButtonVariant.Link]: "underline" } },
});`,
);
file("constants/aria-values.ts", `export enum AriaRole { Link = "link" }`);
file(
  "shared/aliased-card.ts",
  `import { cva as makeVariants } from "class-variance-authority";
export enum CardVariant { Link = "link", Solid = "solid" }
export const cardVariants = makeVariants("", {
  "variants": { appearance: { [CardVariant.Link]: "underline", [CardVariant.Solid]: "bg-solid", fallback: "" } },
});
makeVariants("", {});
makeVariants("", { variants: { appearance: "ignored", size: { default: "sm" } } });
makeVariants("", { variants: { appearance: { [unknownChoice]: "" } } });
makeVariants("", factoryOptions);`,
);

const invalidDirect = file(
  "features/stream/actions.dom.test.ts",
  `import { screen } from "@testing-library/react";
import { RetroButtonVariant } from "../../shared/retro-button";
screen.getByRole(RetroButtonVariant.Link, { name: /YouTube/i });`,
);
const invalidAlias = file(
  "features/social/actions.dom.test.ts",
  `import { screen as ui } from "@testing-library/react";
import { RetroButtonVariant as Appearance } from "../../shared/retro-button";
ui.getByRole(Appearance.Link);`,
);
const invalidWithin = file(
  "features/social/card.dom.test.ts",
  `import { within as queryWithin } from "@testing-library/dom";
import { CardVariant } from "../../shared/aliased-card";
declare const container: HTMLElement;
queryWithin(container).getByRole(CardVariant.Link);`,
);
const invalidMultipleQueries = file(
  "features/social/multiple-queries.dom.test.ts",
  `import { screen } from "@testing-library/dom";
import { RetroButtonVariant } from "../../shared/retro-button";
screen.getByRole(RetroButtonVariant.Link);
screen.getByRole(RetroButtonVariant.Primary);`,
);
const validAriaRole = file(
  "features/navigation/navigation.dom.test.ts",
  `import { screen } from "@testing-library/react";
import { AriaRole } from "../../constants/aria-values";
screen.getByRole(AriaRole.Link);`,
);
const validVariantAsStyle = file(
  "features/stream/button.ts",
  `import { RetroButtonVariant } from "../../shared/retro-button";
export const selected = RetroButtonVariant.Link;`,
);
const validUnrelatedMethod = file(
  "features/other/query.ts",
  `import { screen } from "@testing-library/react";
import { RetroButtonVariant } from "../../shared/retro-button";
declare const other: { getByRole(value: string): unknown };
other.getByRole(RetroButtonVariant.Link);
screen.getByRole("link");`,
);
const validOtherQueries = file(
  "features/other/queries.ts",
  `import { screen, within } from "@testing-library/react";
import { RetroButtonVariant } from "../../shared/retro-button";
declare const element: HTMLElement;
screen.getByText(RetroButtonVariant.Link);
screen.getByRole();
within(element).getByRole("link");`,
);
const validNonCvaEnum = file(
  "features/other/status.dom.test.ts",
  `import { screen } from "@testing-library/dom";
enum UnrelatedVariant { Link = "link" }
screen.getByRole(UnrelatedVariant.Link);`,
);

const tester = new CwdAwareRuleTester({
  languageOptions: {
    parser: tsParser,
    ecmaVersion: 2022,
    sourceType: "module",
    parserOptions: { projectService: true, tsconfigRootDir: root },
  },
});

void describe("A component's CVA variant enum MUST NOT be used as an ARIA role in DOM queries; use an accessibility-role constant or enum instead.", () => {
  tester.run("no-cva-variant-as-aria-role: semantic domain separation", noCvaVariantAsAriaRoleRule, {
    valid: [validAriaRole, validVariantAsStyle, validUnrelatedMethod, validOtherQueries, validNonCvaEnum],
    invalid: [
      { ...invalidDirect, errors: [{ message: /CVA variant enum describes visual styling, not an ARIA role/ }] },
      { ...invalidAlias, errors: [{ message: /CVA variant enum describes visual styling, not an ARIA role/ }] },
      { ...invalidWithin, errors: [{ message: /CVA variant enum describes visual styling, not an ARIA role/ }] },
      {
        ...invalidMultipleQueries,
        errors: [
          { message: /CVA variant enum describes visual styling, not an ARIA role/ },
          { message: /CVA variant enum describes visual styling, not an ARIA role/ },
        ],
      },
    ],
  });
});
