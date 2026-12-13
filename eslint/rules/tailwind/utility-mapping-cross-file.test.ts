import path from "node:path";
import { projectFixture } from "../../rule-tester";
import { projectRule } from "../project-rule";
import { describe, tailwindRuleTester } from "./rule-tester";
import { utilityMapping } from "./utility-mapping";

const root = path.resolve("/__pasika_fixture__");
const styles = path.join(root, "src/app/styles");
const tokens = `:root { --rainbow-gradient: linear-gradient(red, blue); --background-image-rainbow-gradient-canvas: var(--rainbow-gradient); }
@theme { --radius-existing: 12px; --color-primary-canvas: #123456; }
@theme inline { --background-image-rainbow-gradient-canvas: var(--background-image-rainbow-gradient-canvas); }`;
const cases = {
  "radius.css": "@utility rounded-card { @apply [border-radius:12px]; }",
  "color.css": "@utility bg-brand-canvas { @apply [background-color:#123456]; }",
  "other.css": "@utility p-card { @apply [padding:12px]; }",
  "gradient.css": "@utility bg-rainbow-gradient-canvas { @apply [background-image:var(--rainbow-gradient)]; }",
  "selector.css": ".rainbow-surface { background-image: var(--rainbow-gradient); }",
};
const index = projectFixture(path.join(root, "src"), {
  "app/styles/tokens.css": tokens,
  ...Object.fromEntries(Object.entries(cases).map(([name, text]) => [path.join("app", "styles", name), text])),
});
const rule = projectRule(utilityMapping, () => index);
void describe("utility-mapping uses @theme definitions across imported CSS partials", () => {
  tailwindRuleTester.run("utility-mapping:cross-file", rule, {
    valid: [],
    invalid: [
      {
        code: cases["radius.css"],
        filename: path.join(styles, "radius.css"),
        errors: [
          {
            message:
              'Custom utility "rounded-card" duplicates theme-generated "rounded-existing" (border-radius: 12px); reuse "rounded-existing" instead.',
          },
        ],
      },
      {
        code: cases["color.css"],
        filename: path.join(styles, "color.css"),
        errors: [
          {
            message:
              'Custom utility "bg-brand-canvas" duplicates theme-generated "bg-primary-canvas" (background-color: #123456); reuse "bg-primary-canvas" instead.',
          },
        ],
      },
      {
        code: cases["gradient.css"],
        filename: path.join(styles, "gradient.css"),
        errors: [
          {
            message:
              'Custom utility "bg-rainbow-gradient-canvas" duplicates theme-generated "bg-rainbow-gradient-canvas" (background-image: var(--rainbow-gradient)); reuse "bg-rainbow-gradient-canvas" instead.',
          },
        ],
      },
      {
        code: cases["selector.css"],
        filename: path.join(styles, "selector.css"),
        errors: [
          {
            message:
              'CSS class ".rainbow-surface" duplicates theme-generated "bg-rainbow-gradient-canvas" (background-image: var(--rainbow-gradient)); use "bg-rainbow-gradient-canvas" instead.',
          },
        ],
      },
      {
        code: cases["other.css"],
        filename: path.join(styles, "other.css"),
        errors: [
          {
            message:
              'Custom utility "p-card" only maps padding (12px); define a direct @theme token "--spacing-card" with value "12px" rather than adding a :root bridge. Preserve the generated class name and compare compiled CSS before removing the utility.',
          },
        ],
      },
    ],
  });
});
