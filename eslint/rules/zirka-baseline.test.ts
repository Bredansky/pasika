import path from "node:path";
import { describe, ruleTester } from "../rule-tester";
import { createZirkaBaselineRule } from "./zirka-baseline";

const COMPLIANT_ESLINT_CONFIG = `import { styleguide } from "zirka"; export default styleguide({}).eslintConfig;`;
const COMPLIANT_TSCONFIG = `{ "extends": "zirka/typescript" }`;
const COMPLIANT_PRETTIER = `import { styleguide } from "zirka"; export default styleguide({ prettier: true }).prettierConfig;`;

interface Project {
  dir: string;
  eslintConfig: string;
}

const projects = new Map<string, ReadonlyMap<string, string>>();
let nextProject = 0;
function makeProject(files: Record<string, string>): Project {
  const dir = path.resolve("/__pasika_fixture__", String(++nextProject));
  projects.set(dir, new Map(Object.entries(files).map(([name, content]) => [path.join(dir, name), content])));
  return { dir, eslintConfig: path.join(dir, "eslint.config.ts") };
}
const zirkaBaselineRule = createZirkaBaselineRule((file) => projects.get(path.dirname(file)) ?? new Map());

void describe("A repository MUST take its lint, format, and TypeScript configuration from zirka and its rules from pasika rather than restating them locally.", () => {
  const project = makeProject;

  ruleTester.run("zirka-baseline", zirkaBaselineRule, {
    valid: [
      {
        filename: project({
          "eslint.config.ts": COMPLIANT_ESLINT_CONFIG,
          "tsconfig.json": COMPLIANT_TSCONFIG,
          "prettier.config.mjs": COMPLIANT_PRETTIER,
        }).eslintConfig,
        code: COMPLIANT_ESLINT_CONFIG,
      },
    ],
    invalid: [
      {
        filename: project({
          "eslint.config.ts": `export default {};`,
          "tsconfig.json": COMPLIANT_TSCONFIG,
          "prettier.config.mjs": COMPLIANT_PRETTIER,
        }).eslintConfig,
        code: `export default {};`,
        errors: [
          {
            message:
              'ESLint config must take its configuration from zirka (import { styleguide } from "zirka") instead of restating rules locally.',
          },
        ],
      },
      {
        filename: project({
          "eslint.config.ts": COMPLIANT_ESLINT_CONFIG,
          "tsconfig.json": `{}`,
          "prettier.config.mjs": COMPLIANT_PRETTIER,
        }).eslintConfig,
        code: COMPLIANT_ESLINT_CONFIG,
        errors: [{ message: 'tsconfig.json must extend the zirka TypeScript base config ("zirka/typescript").' }],
      },
      {
        filename: project({
          "eslint.config.ts": COMPLIANT_ESLINT_CONFIG,
          "tsconfig.json": COMPLIANT_TSCONFIG,
        }).eslintConfig,
        code: COMPLIANT_ESLINT_CONFIG,
        errors: [
          {
            message:
              "No prettier config found. Create one that takes its configuration from zirka (styleguide({ prettier: true }).prettierConfig).",
          },
        ],
      },
      {
        filename: project({
          "eslint.config.ts": COMPLIANT_ESLINT_CONFIG,
          "tsconfig.json": COMPLIANT_TSCONFIG,
          "prettier.config.mjs": `export default {};`,
        }).eslintConfig,
        code: COMPLIANT_ESLINT_CONFIG,
        errors: [
          {
            message:
              "The prettier config must take its configuration from zirka (styleguide({ prettier: true }).prettierConfig) instead of restating it locally.",
          },
        ],
      },
    ],
  });
});
