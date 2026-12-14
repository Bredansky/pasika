import path from "node:path";
import type { VitestConfigText } from "./project-config-files";
import { describe, packageJsonRuleTester } from "./rule-tester";
import { createVitestCoverageRule } from "./vitest-coverage";

const configs = new Map<string, VitestConfigText | undefined>();
let nextFixture = 0;
function buildFixture(config?: string): string {
  const root = path.resolve("/__pasika_fixture__", String(++nextFixture));
  configs.set(root, config === undefined ? undefined : { name: "vitest.config.ts", content: config });
  return root;
}
const vitestCoverageRule = createVitestCoverageRule((file) => configs.get(path.dirname(file)));

// Satisfies the config-side checks this rule makes: nonzero base thresholds
// and the monotonic buffered autoUpdate formatter. Staged related tests run without coverage.
const RATCHETED_CONFIG = `import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      thresholds: {
        lines: 9,
        functions: 8,
        branches: 6,
        statements: 9,
        autoUpdate: (newThreshold, previousThreshold) =>
          Math.max(Number(String(previousThreshold)), Math.floor((newThreshold - 0.1) * 10) / 10),
      },
    },
  },
});
`;

const AUTO_UPDATE_TRUE_CONFIG = `import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      thresholds: {
        lines: 9,
        functions: 8,
        branches: 6,
        statements: 9,
        autoUpdate: true,
      },
    },
  },
});
`;

// Has nonzero base thresholds but no autoUpdate at all.
const BARE_CONFIG = `import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      thresholds: { lines: 9, statements: 9, functions: 8, branches: 6 },
    },
  },
});
`;

const ZEROED_CONFIG = `import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      thresholds: { lines: 0, statements: 0, functions: 0, branches: 0 },
    },
  },
});
`;

const COMPLETE_DEV_DEPENDENCIES = { vitest: "4.1.5", "@vitest/coverage-v8": "4.1.5" };
const STAGED_COMMAND = "vitest related --run";
const COMPLETE_SCRIPTS = {
  "test:unit": "vitest run",
  "test:unit:coverage": "vitest run --coverage",
  "test:unit:staged": STAGED_COMMAND,
  "lint:staged": "eslint --fix",
  "format:staged": "prettier --write",
};
const COMPLETE_LINT_STAGED = {
  "*.{cjs,cts,js,jsx,mjs,mts,ts,tsx}": ["npm run lint:staged --", "npm run test:unit:staged --"],
  "*.{css,json,md}": ["npm run lint:staged --", "npm run format:staged --"],
};
const COMPLETE_MANIFEST = {
  scripts: COMPLETE_SCRIPTS,
  devDependencies: COMPLETE_DEV_DEPENDENCIES,
  "lint-staged": COMPLETE_LINT_STAGED,
};

const ratcheted = buildFixture(RATCHETED_CONFIG);

void describe("A repository MUST declare vitest and @vitest/coverage-v8 in devDependencies.", () => {
  packageJsonRuleTester.run("vitest-coverage", vitestCoverageRule, {
    valid: [
      {
        code: JSON.stringify(COMPLETE_MANIFEST),
        filename: path.join(ratcheted, "package.json"),
      },
    ],
    invalid: [
      {
        code: JSON.stringify({ scripts: COMPLETE_SCRIPTS, "lint-staged": COMPLETE_LINT_STAGED }),
        filename: path.join(ratcheted, "package.json"),
        errors: [
          { message: "vitest must be listed in package.json as a devDependency." },
          { message: "@vitest/coverage-v8 must be listed in package.json as a devDependency." },
        ],
      },
      {
        // only one package missing
        code: JSON.stringify({
          scripts: COMPLETE_SCRIPTS,
          devDependencies: { vitest: "4.1.5" },
          "lint-staged": COMPLETE_LINT_STAGED,
        }),
        filename: path.join(ratcheted, "package.json"),
        errors: [{ message: "@vitest/coverage-v8 must be listed in package.json as a devDependency." }],
      },
    ],
  });
});

void describe("A repository MUST declare a test:unit script in package.json that runs Vitest without coverage.", () => {
  packageJsonRuleTester.run("vitest-coverage", vitestCoverageRule, {
    valid: [{ code: JSON.stringify(COMPLETE_MANIFEST), filename: path.join(ratcheted, "package.json") }],
    invalid: [
      {
        code: JSON.stringify({
          scripts: {
            "test:unit:coverage": "vitest run --coverage",
            "test:unit:staged": STAGED_COMMAND,
          },
          devDependencies: COMPLETE_DEV_DEPENDENCIES,
          "lint-staged": COMPLETE_LINT_STAGED,
        }),
        filename: path.join(ratcheted, "package.json"),
        errors: [{ message: 'package.json must declare a "test:unit" script that runs Vitest without coverage.' }],
      },
      {
        code: JSON.stringify({
          scripts: { ...COMPLETE_SCRIPTS, "test:unit": "vitest run --coverage" },
          devDependencies: COMPLETE_DEV_DEPENDENCIES,
          "lint-staged": COMPLETE_LINT_STAGED,
        }),
        filename: path.join(ratcheted, "package.json"),
        errors: [{ message: 'package.json must declare a "test:unit" script that runs Vitest without coverage.' }],
      },
    ],
  });
});

void describe("A repository MUST declare a test:unit:coverage script in package.json that runs Vitest with coverage.", () => {
  packageJsonRuleTester.run("vitest-coverage", vitestCoverageRule, {
    valid: [{ code: JSON.stringify(COMPLETE_MANIFEST), filename: path.join(ratcheted, "package.json") }],
    invalid: [
      {
        code: JSON.stringify({
          scripts: {
            "test:unit": "vitest run",
            "test:unit:staged": STAGED_COMMAND,
          },
          devDependencies: COMPLETE_DEV_DEPENDENCIES,
          "lint-staged": COMPLETE_LINT_STAGED,
        }),
        filename: path.join(ratcheted, "package.json"),
        errors: [
          { message: 'package.json must declare a "test:unit:coverage" script that runs Vitest with coverage.' },
        ],
      },
      {
        code: JSON.stringify({
          scripts: { ...COMPLETE_SCRIPTS, "test:unit:coverage": "vitest run" },
          devDependencies: COMPLETE_DEV_DEPENDENCIES,
          "lint-staged": COMPLETE_LINT_STAGED,
        }),
        filename: path.join(ratcheted, "package.json"),
        errors: [
          { message: 'package.json must declare a "test:unit:coverage" script that runs Vitest with coverage.' },
        ],
      },
    ],
  });
});

void describe("A repository MUST configure its vitest config with a coverage threshold above zero for lines, functions, branches, and statements.", () => {
  // Every case receives the config captured for its own package.json path.
  packageJsonRuleTester.run("vitest-coverage", vitestCoverageRule, {
    valid: [
      {
        code: JSON.stringify(COMPLETE_MANIFEST),
        filename: path.join(ratcheted, "package.json"),
      },
    ],
    invalid: [],
  });

  const noConfig = buildFixture();

  packageJsonRuleTester.run("vitest-coverage", vitestCoverageRule, {
    valid: [],
    invalid: [
      {
        // no vitest config file at all
        code: JSON.stringify(COMPLETE_MANIFEST),
        filename: path.join(noConfig, "package.json"),
        errors: [
          {
            message:
              "No vitest config found. Create one with a coverage threshold above zero for lines, functions, branches, and statements.",
          },
        ],
      },
    ],
  });

  const zeroed = buildFixture(ZEROED_CONFIG);

  packageJsonRuleTester.run("vitest-coverage", vitestCoverageRule, {
    valid: [],
    invalid: [
      {
        // every threshold left at zero, and no autoUpdate at all
        code: JSON.stringify(COMPLETE_MANIFEST),
        filename: path.join(zeroed, "package.json"),
        errors: [
          { message: "vitest.config.ts must set a coverage threshold above zero for lines." },
          { message: "vitest.config.ts must set a coverage threshold above zero for functions." },
          { message: "vitest.config.ts must set a coverage threshold above zero for branches." },
          { message: "vitest.config.ts must set a coverage threshold above zero for statements." },
          {
            message:
              "vitest.config.ts must enable coverage.thresholds.autoUpdate with true or the monotonic 0.1-point buffered formatter.",
          },
        ],
      },
    ],
  });
});

void describe("A repository MUST enable `coverage.thresholds.autoUpdate` with `true` or the monotonic 0.1-point buffered formatter; the formatter SHOULD be used when the installed Vitest version supports the two-argument callback so cross-platform V8 noise does not over-tighten thresholds.", () => {
  packageJsonRuleTester.run("vitest-coverage", vitestCoverageRule, {
    valid: [{ code: JSON.stringify(COMPLETE_MANIFEST), filename: path.join(ratcheted, "package.json") }],
    invalid: [],
  });

  const autoUpdateTrue = buildFixture(AUTO_UPDATE_TRUE_CONFIG);

  packageJsonRuleTester.run("vitest-coverage", vitestCoverageRule, {
    valid: [{ code: JSON.stringify(COMPLETE_MANIFEST), filename: path.join(autoUpdateTrue, "package.json") }],
    invalid: [],
  });

  const bare = buildFixture(BARE_CONFIG);

  packageJsonRuleTester.run("vitest-coverage", vitestCoverageRule, {
    valid: [],
    invalid: [
      {
        code: JSON.stringify(COMPLETE_MANIFEST),
        filename: path.join(bare, "package.json"),
        errors: [
          {
            message:
              "vitest.config.ts must enable coverage.thresholds.autoUpdate with true or the monotonic 0.1-point buffered formatter.",
          },
        ],
      },
    ],
  });

  const unsafeRatchet = buildFixture(
    RATCHETED_CONFIG.replace("Number(String(previousThreshold))", "previousThreshold"),
  );

  packageJsonRuleTester.run("vitest-coverage", vitestCoverageRule, {
    valid: [],
    invalid: [
      {
        code: JSON.stringify(COMPLETE_MANIFEST),
        filename: path.join(unsafeRatchet, "package.json"),
        errors: [
          {
            message:
              "vitest.config.ts must enable coverage.thresholds.autoUpdate with true or the monotonic 0.1-point buffered formatter.",
          },
        ],
      },
    ],
  });
});

void describe("A repository MUST declare a test:unit:staged script in package.json that runs vitest related without coverage and configure lint-staged to run it (npm run test:unit:staged --) for staged JavaScript or TypeScript files.", () => {
  packageJsonRuleTester.run("vitest-coverage", vitestCoverageRule, {
    valid: [{ code: JSON.stringify(COMPLETE_MANIFEST), filename: path.join(ratcheted, "package.json") }],
    invalid: [
      {
        // test:unit:staged script missing entirely
        code: JSON.stringify({
          scripts: { "test:unit": "vitest run", "test:unit:coverage": "vitest run --coverage" },
          devDependencies: COMPLETE_DEV_DEPENDENCIES,
          "lint-staged": COMPLETE_LINT_STAGED,
        }),
        filename: path.join(ratcheted, "package.json"),
        errors: [
          {
            message: 'package.json must declare a "test:unit:staged" script that runs vitest related without coverage.',
          },
        ],
      },
      {
        // script runs the whole suite with coverage instead of related tests
        code: JSON.stringify({
          scripts: { ...COMPLETE_SCRIPTS, "test:unit:staged": "vitest run --coverage" },
          devDependencies: COMPLETE_DEV_DEPENDENCIES,
          "lint-staged": COMPLETE_LINT_STAGED,
        }),
        filename: path.join(ratcheted, "package.json"),
        errors: [
          {
            message: 'package.json must declare a "test:unit:staged" script that runs vitest related without coverage.',
          },
        ],
      },
      {
        // related tests still enable coverage
        code: JSON.stringify({
          scripts: { ...COMPLETE_SCRIPTS, "test:unit:staged": "vitest related --run --coverage" },
          devDependencies: COMPLETE_DEV_DEPENDENCIES,
          "lint-staged": COMPLETE_LINT_STAGED,
        }),
        filename: path.join(ratcheted, "package.json"),
        errors: [
          {
            message: 'package.json must declare a "test:unit:staged" script that runs vitest related without coverage.',
          },
        ],
      },
      {
        // no lint-staged entry wires the script into staged files at all
        code: JSON.stringify({ scripts: COMPLETE_SCRIPTS, devDependencies: COMPLETE_DEV_DEPENDENCIES }),
        filename: path.join(ratcheted, "package.json"),
        errors: [
          {
            message:
              'package.json lint-staged must run "npm run test:unit:staged" for staged JavaScript or TypeScript files.',
          },
        ],
      },
      {
        // lint-staged exists but no glob entry calls the script
        code: JSON.stringify({
          scripts: COMPLETE_SCRIPTS,
          devDependencies: COMPLETE_DEV_DEPENDENCIES,
          "lint-staged": { "*.{js,jsx,ts,tsx}": ["npm run lint:staged --"] },
        }),
        filename: path.join(ratcheted, "package.json"),
        errors: [
          {
            message:
              'package.json lint-staged must run "npm run test:unit:staged" for staged JavaScript or TypeScript files.',
          },
        ],
      },
    ],
  });
});
