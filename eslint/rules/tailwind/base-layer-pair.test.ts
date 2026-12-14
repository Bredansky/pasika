import path from "node:path";
import { projectFixture } from "../../rule-tester";
import { projectRule } from "../project-rule";
import { baseLayerPair } from "./base-layer-pair";
import { describe, fixtureTailwindRuleTester } from "./rule-tester";

void describe("The global base layer MUST apply base-canvas and base-ink to the document body as the default page pair.", () => {
  const fixture = path.resolve("/__pasika_fixture__");
  const sourceRoot = path.join(fixture, "src");
  const filename = (name: string): string => path.join(sourceRoot, "app", "styles", name);
  const index = projectFixture(sourceRoot, {
    "app/styles/base.css": "@layer base { body { @apply bg-base-canvas text-base-ink; } }",
    "app/styles/other.css": "@layer base { html { @apply bg-base-canvas; } }",
    "app/styles/keyframes.css": "@layer base { @keyframes neon-flicker { to { opacity: 1; } } }",
  });
  const tester = fixtureTailwindRuleTester(fixture);
  const rule = projectRule(baseLayerPair, () => index);

  tester.run("base-layer-pair", rule, {
    valid: [
      {
        filename: filename("globals.css"),
        code: "@keyframes neon-flicker { to { opacity: 1; } }\\n@keyframes rainbow-shift { to { background-position: 200% 50%; } }",
      },
      {
        filename: filename("globals.css"),
        code: "@layer base { @keyframes neon-flicker { to { opacity: 1; } } }",
      },
      {
        filename: filename("globals.css"),
        code: '@import "tailwindcss";\\n@import "./keyframes.css";',
      },
      {
        filename: filename("globals.css"),
        code: "@theme inline { --color-base-dark: #180d20; --color-base-light: #eee; }\\n@layer base { body { @apply bg-base-dark text-base-light; } }\\n@keyframes neon-flicker { to { opacity: 1; } }",
      },
      {
        filename: filename("globals.css"),
        code: "@layer base {\n  body {\n    @apply bg-base-canvas text-base-ink;\n  }\n}",
      },
      {
        filename: filename("globals.css"),
        code: ":root {\n  --color-brand: #2563eb;\n}",
      },
      {
        filename: filename("globals.css"),
        code: "@theme inline { --color-base-dark: #180d20; --color-base-light: #eee; }\n@layer base { body { @apply bg-base-dark text-base-light; } }",
      },
      {
        filename: filename("globals.css"),
        code: '@import "tailwindcss";\n@import "./base.css";\n@theme inline { --color-base-dark: #180d20; --color-base-light: #eee; }',
      },
      {
        filename: filename("globals.css"),
        code: '@import "tailwindcss";\n@import "./base.css";',
      },
      {
        filename: filename("other.css"),
        code: "@layer base { html { @apply bg-base-canvas; } }",
      },
    ],
    invalid: [
      {
        filename: filename("globals.css"),
        code: "@layer base { @keyframes neon-flicker { to { opacity: 1; } } html { @apply bg-base-canvas; } }",
        errors: [
          {
            message:
              "The global base layer must apply a canvas and an ink utility to the document body as the default page pair.",
          },
        ],
      },
      {
        filename: filename("globals.css"),
        code: "@layer base {\n  body {\n    @apply bg-white;\n  }\n}",
        errors: [
          {
            message:
              "The global base layer must apply a canvas and an ink utility to the document body as the default page pair.",
          },
        ],
      },
      {
        filename: filename("globals.css"),
        code: "@theme inline { --color-base-dark: #180d20; }\n@layer base { body { @apply bg-base-dark text-lg; } }",
        errors: [
          {
            message:
              "The global base layer must apply a canvas and an ink utility to the document body as the default page pair.",
          },
        ],
      },
      {
        filename: filename("globals.css"),
        code: "@layer base {\n  html {\n    @apply bg-base-canvas;\n  }\n}",
        errors: [
          {
            message:
              "The global base layer must apply a canvas and an ink utility to the document body as the default page pair.",
          },
        ],
      },
      {
        filename: filename("globals.css"),
        code: '@import "tailwindcss";\n@import "./other.css";',
        errors: [
          {
            message:
              "The global base layer must apply a canvas and an ink utility to the document body as the default page pair.",
          },
        ],
      },
    ],
  });
});
