import path from "node:path";
import { describe, projectFixture, ruleTester } from "../rule-tester";
import { noUnusedCvaOptions } from "./no-unused-cva-options";
import { projectRule } from "./project-rule";

const root = path.resolve("/__pasika_fixture__");
const files: Record<string, string> = {};
function fixture(name: string, code: string): { filename: string; code: string } {
  const filename = path.join(root, "src", name);
  files[name] = code;
  return { filename, code };
}

const shadowed = fixture(
  "shared/shadowed-button.tsx",
  `import { cva, type VariantProps } from "class-variance-authority";
const styles = cva("inline-flex", { variants: { tone: {
  primary: "bg-primary", secondary: "bg-secondary"
} } });
type Props = VariantProps<typeof styles>;
export function ShadowedButton({ tone }: Props): React.JSX.Element {
  return <button className={styles({ tone })} />;
}`,
);
fixture(
  "features/shadow/consumer.tsx",
  `import { ShadowedButton } from "@/shared/shadowed-button";
const tone = "primary";
export function Consumer({ tone }: { tone: "primary" | "secondary" }) {
  return <ShadowedButton tone={tone} />;
}`,
);

fixture("shared/tone-domain.ts", `export enum Tone { Primary = "primary", Secondary = "secondary" }`);
fixture("shared/tone-barrel.ts", `export { Tone as ChoiceTone } from "./tone-domain";`);
fixture("features/unrelated/other-tone.ts", `export enum ChoiceTone { Primary = "secondary", Secondary = "primary" }`);
const correctlyResolvedEnum = fixture(
  "shared/correct-enum-button.tsx",
  `import { cva, type VariantProps } from "class-variance-authority";
const styles = cva("inline-flex", { variants: { tone: {
  primary: "bg-primary", secondary: "bg-secondary"
} } });
type Props = VariantProps<typeof styles>;
export function CorrectEnumButton({ tone }: Props): React.JSX.Element {
  return <button className={styles({ tone })} />;
}`,
);
fixture(
  "features/enum/consumer.tsx",
  `import { CorrectEnumButton } from "@/shared/correct-enum-button";
import { ChoiceTone } from "@/shared/tone-barrel";
export function Consumer() { return <CorrectEnumButton tone={ChoiceTone.Primary} />; }`,
);

const localEnum = fixture(
  "shared/local-enum-button.tsx",
  `import { cva, type VariantProps } from "class-variance-authority";
enum LocalTone { Primary = "primary", Secondary = "secondary" }
const styles = cva("inline-flex", { variants: { tone: {
  [LocalTone.Primary]: "bg-primary", [LocalTone.Secondary]: "bg-secondary"
} }, defaultVariants: { tone: LocalTone.Primary } });
type Props = VariantProps<typeof styles>;
export function LocalEnumButton({ tone }: Props): React.JSX.Element {
  return <button className={styles({ tone })} />;
}`,
);
fixture(
  "features/local-enum/consumer.tsx",
  `import { LocalEnumButton } from "@/shared/local-enum-button";
export function Consumer() { return <LocalEnumButton />; }`,
);

const libraryRoot = path.resolve("/__pasika_library__");
const publicCode = `import { cva, type VariantProps } from "class-variance-authority";
const styles = cva("inline-flex", { variants: { tone: { primary: "a", secondary: "b" } } });
type Props = VariantProps<typeof styles>;
export function PublicButton({ tone }: Props): React.JSX.Element {
  return <button className={styles({ tone })} />;
}
export function Showcase() { return <PublicButton tone="primary" />; }`;
const publicFile = path.join(libraryRoot, "src", "shared", "public-button.tsx");
const libraryIndex = projectFixture(
  path.join(libraryRoot, "src"),
  { "shared/public-button.tsx": publicCode },
  JSON.stringify({ exports: { ".": "./dist/index.js" } }),
);
const libraryRule = projectRule(noUnusedCvaOptions, () => libraryIndex);

const rule = projectRule(noUnusedCvaOptions, () => projectFixture(path.join(root, "src"), files));

void describe("Unused CVA checks MUST NOT infer static usage from shadowed bindings or external API consumers.", () => {
  ruleTester.run("no-unused-cva-options", rule, {
    valid: [shadowed],
    invalid: [
      {
        ...correctlyResolvedEnum,
        errors: [{ message: /Unused CVA option "tone=secondary"/ }],
      },
      {
        ...localEnum,
        errors: [{ message: /Unused CVA option "tone=secondary"/ }],
      },
    ],
  });
  ruleTester.run("no-unused-cva-options-public-api", libraryRule, {
    valid: [{ filename: publicFile, code: publicCode }],
    invalid: [],
  });
});
