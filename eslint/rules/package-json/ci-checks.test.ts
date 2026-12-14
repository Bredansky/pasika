import path from "node:path";
import { createCiChecksRule } from "./ci-checks";
import type { WorkflowInputs } from "./project-config-files";
import { describe, packageJsonRuleTester } from "./rule-tester";

const CHECKS = [
  "on:",
  "  pull_request:",
  "  push:",
  "    branches: [main]",
  "jobs:",
  "  validate:",
  "    runs-on: ubuntu-latest",
  "    steps:",
  "      - uses: actions/checkout@v6",
  "      - run: npm ci",
  "      - run: npm run format",
  "      - run: npm run lint",
  "      - run: npm run typecheck",
  "      - run: npm run test:unit:coverage:check",
].join("\n");

const SCRIPTS = {
  format: "prettier --check .",
  lint: "eslint .",
  typecheck: "tsc --noEmit",
  "test:unit:coverage": "vitest run --coverage",
  "test:unit:coverage:check":
    "npm run test:unit:coverage -- --coverage.thresholds.autoUpdate=false && git diff --exit-code -- vitest.config.ts",
  "test:requirements": "tsx scripts/coverage.ts",
  build: "tsup",
};
const PACKAGE_JSON = JSON.stringify({ scripts: SCRIPTS });

const fixtures = new Map<string, WorkflowInputs | undefined>();
let nextFixture = 0;
function fixture(checks?: string): string {
  const file = path.resolve("/__pasika_fixture__", String(++nextFixture), "package.json");
  fixtures.set(file, checks === undefined ? undefined : { files: new Map([["quality.yaml", checks]]), errors: [] });
  return file;
}
const ciChecksRule = createCiChecksRule((file) => fixtures.get(file));

void describe("A repository using GitHub Actions MUST run validation for pull requests and pushes to a named branch.", () => {
  const complete = fixture(CHECKS);

  packageJsonRuleTester.run("ci-checks", ciChecksRule, {
    valid: [{ filename: complete, code: PACKAGE_JSON }],
    invalid: [],
  });

  const missing = fixture(CHECKS.replace("  pull_request:\n", ""));

  packageJsonRuleTester.run("ci-checks", ciChecksRule, {
    valid: [],
    invalid: [
      {
        filename: missing,
        code: PACKAGE_JSON,
        errors: [{ message: "GitHub Actions must run shared checks for pull requests and branch pushes." }],
      },
    ],
  });

  const eventsWithoutBranches = fixture(
    CHECKS.replace("on:\n  pull_request:\n  push:\n    branches: [main]", "on: [pull_request, push]"),
  );

  packageJsonRuleTester.run("ci-checks", ciChecksRule, {
    valid: [],
    invalid: [
      {
        filename: eventsWithoutBranches,
        code: PACKAGE_JSON,
        errors: [{ message: "GitHub Actions must run shared checks for pull requests and branch pushes." }],
      },
    ],
  });

  // Preserve deterministic validation when several workflow files coexist.
  const mixedWorkflows = fixture(CHECKS);
  fixtures.set(mixedWorkflows, {
    files: new Map([
      ["z-malformed.yaml", "jobs: ["],
      ["b-quality.yml", CHECKS],
      ["a-manual.yaml", "on: [workflow_dispatch]\njobs: {}"],
    ]),
    errors: [],
  });
  packageJsonRuleTester.run("ci-checks", ciChecksRule, {
    valid: [],
    invalid: [
      {
        filename: mixedWorkflows,
        code: PACKAGE_JSON,
        errors: [{ message: /Invalid GitHub Actions workflow: z-malformed\.yaml:/u }],
      },
    ],
  });
  const withoutGitHub = fixture();

  packageJsonRuleTester.run("ci-checks", ciChecksRule, {
    valid: [{ filename: withoutGitHub, code: PACKAGE_JSON }],
    invalid: [],
  });
});

void describe("A repository using GitHub Actions MUST check out the source and install dependencies with npm ci before validation.", () => {
  const missingCheckout = fixture(CHECKS.replace("      - uses: actions/checkout@v6\n", ""));

  packageJsonRuleTester.run("ci-checks", ciChecksRule, {
    valid: [],
    invalid: [
      {
        filename: missingCheckout,
        code: PACKAGE_JSON,
        errors: [{ message: "GitHub Actions checks must check out the repository before running npm scripts." }],
      },
    ],
  });

  const lateInstall = fixture(
    CHECKS.replace("      - run: npm ci\n", "").replace(
      "      - run: npm run test:unit:coverage:check",
      "      - run: npm run test:unit:coverage:check\n      - run: npm ci",
    ),
  );

  packageJsonRuleTester.run("ci-checks", ciChecksRule, {
    valid: [],
    invalid: [
      {
        filename: lateInstall,
        code: PACKAGE_JSON,
        errors: [{ message: "GitHub Actions checks must install dependencies with npm ci." }],
      },
    ],
  });

  const missingInstall = fixture(CHECKS.replace("      - run: npm ci\n", ""));

  packageJsonRuleTester.run("ci-checks", ciChecksRule, {
    valid: [],
    invalid: [
      {
        filename: missingInstall,
        code: PACKAGE_JSON,
        errors: [{ message: "GitHub Actions checks must install dependencies with npm ci." }],
      },
    ],
  });
});

void describe("A repository using GitHub Actions MUST run npm run format, npm run lint, npm run typecheck, and npm run test:unit:coverage:check.", () => {
  const missingCoverage = fixture(
    CHECKS.replace("      - run: npm run test:unit:coverage:check", "      - run: npm run test:unit:coverage"),
  );

  packageJsonRuleTester.run("ci-checks", ciChecksRule, {
    valid: [],
    invalid: [
      {
        filename: missingCoverage,
        code: PACKAGE_JSON,
        errors: [{ message: "GitHub Actions checks must run npm run test:unit:coverage:check." }],
      },
    ],
  });

  const withoutBuildScript = fixture(CHECKS);

  const { build: _build, ...appScripts } = SCRIPTS;
  packageJsonRuleTester.run("ci-checks", ciChecksRule, {
    valid: [{ filename: withoutBuildScript, code: JSON.stringify({ scripts: appScripts }) }],
    invalid: [],
  });
});

void describe("A repository using GitHub Actions MUST declare test:unit:coverage:check as a script that disables coverage threshold auto-updates and checks the Git diff after running aggregate coverage.", () => {
  const broken = fixture(CHECKS);

  packageJsonRuleTester.run("ci-checks", ciChecksRule, {
    valid: [],
    invalid: [
      {
        filename: broken,
        code: JSON.stringify({
          scripts: { ...SCRIPTS, "test:unit:coverage:check": "npm run test:unit:coverage" },
        }),
        errors: [
          {
            message:
              "package.json must declare test:unit:coverage:check that runs coverage with autoUpdate=false and verifies no Git diff.",
          },
        ],
      },
    ],
  });
});
