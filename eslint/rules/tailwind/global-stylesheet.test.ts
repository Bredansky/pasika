import path from "node:path";
import { describe } from "vitest";
import { projectFixture } from "../../rule-tester";
import { projectRule } from "../project-rule";
import { globalStylesheet } from "./global-stylesheet";
import { tailwindRuleTester } from "./rule-tester";

void describe("Project stylesheets MUST live under `src/app/styles/`, with `globals.css` as the sole Tailwind entry point.", () => {
  const fixture = path.resolve("/__pasika_fixture__");
  const filename = (name: string): string => path.join(fixture, "src", "app", "styles", name);
  const index = projectFixture(path.join(fixture, "src"), {
    "app/styles/globals.css": '@import "tailwindcss";\n@import "./foundation.css";',
    "app/styles/foundation.css": ":root { --brand: #2563eb; }",
  });
  const rule = projectRule(globalStylesheet, () => index);
  tailwindRuleTester.run("global-stylesheet", rule, {
    valid: [
      {
        filename: filename("globals.css"),
        code: '@import "tailwindcss";\n\n:root { --color-brand: #2563eb; }',
      },
      {
        filename: filename("globals.css"),
        code: '@import "tailwindcss";\n\n@layer base { body { @apply bg-base; } }',
      },
      {
        filename: filename("foundation.css"),
        code: ":root { --color-brand: #2563eb; }\n\nbody { @apply bg-base; }",
      },
    ],
    invalid: [
      {
        filename: filename("globals.css"),
        code: ":root { --color-brand: #2563eb; }\n\nbody { @apply bg-base; }",
        output: `@import "tailwindcss";\n:root { --color-brand: #2563eb; }\n\nbody { @apply bg-base; }`,
        errors: [{ message: 'Global stylesheet must register Tailwind with @import "tailwindcss".' }],
      },
    ],
  });
});

void describe("Project CSS must have a canonical global stylesheet at src/app/styles/globals.css.", () => {
  const fixture = path.resolve("/__pasika_fixture__");
  const filename = path.join(fixture, "src", "app", "styles", "foundation.css");
  const index = projectFixture(path.join(fixture, "src"), {
    "app/styles/foundation.css": ":root { --brand: #2563eb; }",
  });
  const rule = projectRule(globalStylesheet, () => index);
  tailwindRuleTester.run("global-stylesheet-missing", rule, {
    valid: [],
    invalid: [
      {
        filename,
        code: ":root { --brand: #2563eb; }",
        errors: [{ message: "Project CSS must have a canonical global stylesheet at src/app/styles/globals.css." }],
      },
    ],
  });
});
