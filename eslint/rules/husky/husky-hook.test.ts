import path from "node:path";
import type { HuskyConfiguration } from "./configuration";
import { createHuskyHookRule } from "./husky-hook";
import { describe, huskyRuleTester } from "./rule-tester";

function buildFixture(
  preCommit: string,
  tracksSuppressions = false,
): { filename: string; configuration: HuskyConfiguration } {
  return {
    filename: path.resolve("/__pasika_fixture__/package.json"),
    configuration: { preCommit, usesVulyk: false, tracksSuppressions },
  };
}

const COVERAGE_CHECK = "npm run test:unit:coverage";
const VITEST_GUARD = "git diff --exit-code -- vitest.config.ts || exit 1";
const COVERAGE_STEP = `${COVERAGE_CHECK}
${VITEST_GUARD}`;
const VULYK_STEPS = `npx vulyk sync
npx vulyk agents
npx vulyk stage
`;

// Has lint-staged, typecheck, coverage, and libyear — everything but lint:prune.
const BASE_HOOK = `npx lint-staged
npm run typecheck
${COVERAGE_STEP}
npx libyear --limit-major-individual=1
`;
// Every named script the rule can require.
const FULL_HOOK = `npx lint-staged
npm run typecheck
npm run lint:prune
git add eslint-suppressions.json
${COVERAGE_STEP}
npx libyear --limit-major-individual=1
`;
// Missing typecheck while retaining the coverage check.
const NO_TYPECHECK_HOOK = `npx lint-staged
${COVERAGE_STEP}
npx libyear --limit-major-individual=1
`;

const COMPLETE_SCRIPTS = {
  prepare: "husky",
  typecheck: "tsc --noEmit",
  "test:unit:coverage": "vitest run --coverage",
  "lint:prune": "eslint . --prune-suppressions",
};
const BASE_SCRIPTS = {
  prepare: "husky",
  typecheck: "tsc --noEmit",
  "test:unit:coverage": "vitest run --coverage",
};

void describe("A repository MUST declare a prepare script in package.json that runs husky.", () => {
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => ({ preCommit: BASE_HOOK, usesVulyk: false, tracksSuppressions: false })),
    {
      valid: [
        {
          code: '{"scripts":{"prepare":"husky","typecheck":"tsc --noEmit","test:unit:coverage":"vitest run --coverage"}}',
          filename: "/repo/package.json",
        },
      ],
      invalid: [
        {
          code: '{"scripts":{"prepare":"npm run build","typecheck":"tsc --noEmit","test:unit:coverage":"vitest run --coverage"}}',
          filename: "/repo/package.json",
          errors: [{ message: 'package.json "prepare" script must run husky (e.g. "prepare": "husky").' }],
        },
      ],
    },
  );
});

void describe("An optional test:requirements script does not need to run in .husky/pre-commit.", () => {
  const scripts = { ...BASE_SCRIPTS, "test:requirements": "tsx scripts/coverage.ts" };
  const withoutRequirements = buildFixture(BASE_HOOK);
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => withoutRequirements.configuration),
    {
      valid: [{ code: JSON.stringify({ scripts }), filename: withoutRequirements.filename }],
      invalid: [],
    },
  );

  const withRequirements = buildFixture(
    BASE_HOOK.replace(
      "npm run typecheck",
      `npm run typecheck
npm run test:requirements`,
    ),
  );
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => withRequirements.configuration),
    {
      valid: [{ code: JSON.stringify({ scripts }), filename: withRequirements.filename }],
      invalid: [],
    },
  );
});

void describe("A repository MUST configure .husky/pre-commit to run lint-staged.", () => {
  const withLintStaged = buildFixture(BASE_HOOK);
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => withLintStaged.configuration),
    {
      valid: [{ code: JSON.stringify({ scripts: BASE_SCRIPTS }), filename: withLintStaged.filename }],
      invalid: [],
    },
  );

  // lint-staged is absent from the hook entirely
  const withoutLintStaged = buildFixture(
    `npm run typecheck\n${COVERAGE_STEP}\nnpx libyear --limit-major-individual=1\n`,
  );
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => withoutLintStaged.configuration),
    {
      valid: [],
      invalid: [
        {
          code: JSON.stringify({ scripts: BASE_SCRIPTS }),
          filename: withoutLintStaged.filename,
          errors: [{ message: ".husky/pre-commit must run lint-staged." }],
        },
      ],
    },
  );
});

void describe("A repository MUST configure .husky/pre-commit to run npx libyear --limit-major-individual=1.", () => {
  const withLibyear = buildFixture(BASE_HOOK);
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => withLibyear.configuration),
    {
      valid: [{ code: JSON.stringify({ scripts: BASE_SCRIPTS }), filename: withLibyear.filename }],
      invalid: [],
    },
  );

  // libyear is absent from the hook entirely
  const withoutLibyear = buildFixture(`npx lint-staged\nnpm run typecheck\n${COVERAGE_STEP}\n`);
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => withoutLibyear.configuration),
    {
      valid: [],
      invalid: [
        {
          code: JSON.stringify({ scripts: BASE_SCRIPTS }),
          filename: withoutLibyear.filename,
          errors: [{ message: ".husky/pre-commit must run npx libyear --limit-major-individual=1." }],
        },
      ],
    },
  );
});

void describe("A repository MUST run `npm run test:unit:coverage` in `.husky/pre-commit`.", () => {
  const withCoverage = buildFixture(BASE_HOOK);
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => withCoverage.configuration),
    {
      valid: [{ code: JSON.stringify({ scripts: BASE_SCRIPTS }), filename: withCoverage.filename }],
      invalid: [],
    },
  );

  const withoutCoverage = buildFixture(`npx lint-staged\nnpm run typecheck\nnpx libyear --limit-major-individual=1\n`);
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => withoutCoverage.configuration),
    {
      valid: [],
      invalid: [
        {
          code: '{"scripts":{"prepare":"husky","typecheck":"tsc --noEmit"}}',
          filename: withoutCoverage.filename,
          errors: [
            { message: 'package.json must declare a "test:unit:coverage" script.' },
            { message: ".husky/pre-commit must run npm run test:unit:coverage." },
          ],
        },
      ],
    },
  );
});

void describe("A repository MUST declare a typecheck script in package.json and run it (npm run typecheck) in .husky/pre-commit.", () => {
  const withTypecheck = buildFixture(BASE_HOOK);
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => withTypecheck.configuration),
    {
      valid: [{ code: JSON.stringify({ scripts: BASE_SCRIPTS }), filename: withTypecheck.filename }],
      invalid: [],
    },
  );

  // neither the script nor the hook's call to it are present
  const withoutTypecheck = buildFixture(NO_TYPECHECK_HOOK);
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => withoutTypecheck.configuration),
    {
      valid: [],
      invalid: [
        {
          code: '{"scripts":{"prepare":"husky","test:unit:coverage":"vitest run --coverage"}}',
          filename: withoutTypecheck.filename,
          errors: [
            { message: 'package.json must declare a "typecheck" script.' },
            { message: ".husky/pre-commit must run npm run typecheck." },
          ],
        },
      ],
    },
  );
});

void describe("A repository that tracks eslint-suppressions.json MUST declare a lint:prune script in package.json, run it (npm run lint:prune) in .husky/pre-commit, and then stage the suppression file.", () => {
  // no eslint-suppressions.json, so lint:prune is not required
  const noSuppressions = buildFixture(BASE_HOOK);
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => noSuppressions.configuration),
    {
      valid: [{ code: JSON.stringify({ scripts: BASE_SCRIPTS }), filename: noSuppressions.filename }],
      invalid: [],
    },
  );

  // eslint-suppressions.json exists, and the script + hook call both exist
  const withPrune = buildFixture(FULL_HOOK, true);
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => withPrune.configuration),
    {
      valid: [{ code: JSON.stringify({ scripts: COMPLETE_SCRIPTS }), filename: withPrune.filename }],
      invalid: [],
    },
  );

  // eslint-suppressions.json exists, but neither the script nor the hook's call to it are present
  const withoutPrune = buildFixture(BASE_HOOK, true);
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => withoutPrune.configuration),
    {
      valid: [],
      invalid: [
        {
          code: JSON.stringify({ scripts: BASE_SCRIPTS }),
          filename: withoutPrune.filename,
          errors: [
            { message: 'package.json must declare a "lint:prune" script.' },
            { message: ".husky/pre-commit must run npm run lint:prune." },
            { message: ".husky/pre-commit must stage eslint-suppressions.json after pruning suppressions." },
          ],
        },
      ],
    },
  );

  const withoutSuppressionRatchet = buildFixture(
    `npx lint-staged\nnpm run typecheck\nnpm run lint:prune\n${COVERAGE_STEP}\nnpx libyear --limit-major-individual=1\n`,
    true,
  );
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => withoutSuppressionRatchet.configuration),
    {
      valid: [],
      invalid: [
        {
          code: JSON.stringify({ scripts: COMPLETE_SCRIPTS }),
          filename: withoutSuppressionRatchet.filename,
          errors: [{ message: ".husky/pre-commit must stage eslint-suppressions.json after pruning suppressions." }],
        },
      ],
    },
  );
});

void describe("A repository with `vulyk.config.ts` MUST run its pinned `npx vulyk sync` and `npx vulyk agents` before `lint-staged` in `.husky/pre-commit`.", () => {
  const fixture = buildFixture(VULYK_STEPS + BASE_HOOK);
  fixture.configuration.usesVulyk = true;
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => fixture.configuration),
    {
      valid: [{ code: JSON.stringify({ scripts: BASE_SCRIPTS }), filename: fixture.filename }],
      invalid: [],
    },
  );

  const missing = buildFixture(BASE_HOOK);
  missing.configuration.usesVulyk = true;
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => missing.configuration),
    {
      valid: [],
      invalid: [
        {
          code: JSON.stringify({ scripts: BASE_SCRIPTS }),
          filename: missing.filename,
          errors: [
            { message: ".husky/pre-commit must run npx vulyk sync and npx vulyk agents before lint-staged." },
            { message: ".husky/pre-commit must run npx vulyk stage after agents and before lint-staged." },
          ],
        },
      ],
    },
  );
});

void describe("A repository with `vulyk.config.ts` MUST run `npx vulyk stage` after `npx vulyk agents` and before `lint-staged` in `.husky/pre-commit`.", () => {
  const missingStage = buildFixture(VULYK_STEPS.replace("npx vulyk stage\n", "") + BASE_HOOK);
  missingStage.configuration.usesVulyk = true;
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => missingStage.configuration),
    {
      valid: [],
      invalid: [
        {
          code: JSON.stringify({ scripts: BASE_SCRIPTS }),
          filename: missingStage.filename,
          errors: [{ message: ".husky/pre-commit must run npx vulyk stage after agents and before lint-staged." }],
        },
      ],
    },
  );

  const outOfOrder = buildFixture(
    VULYK_STEPS.replace("npx vulyk agents\nnpx vulyk stage", "npx vulyk stage\nnpx vulyk agents") + BASE_HOOK,
  );
  outOfOrder.configuration.usesVulyk = true;
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => outOfOrder.configuration),
    {
      valid: [],
      invalid: [
        {
          code: JSON.stringify({ scripts: BASE_SCRIPTS }),
          filename: outOfOrder.filename,
          errors: [{ message: ".husky/pre-commit must run npx vulyk stage after agents and before lint-staged." }],
        },
      ],
    },
  );
});

void describe("After coverage, the hook MUST fail on unstaged `vitest.config.ts` changes so contributors explicitly review and stage them.", () => {
  // Existing hooks using the explicit if-block remain valid.
  const verboseGuard = `if ! git diff --quiet -- vitest.config.ts; then
  echo "Review and stage vitest.config.ts"
  exit 1
fi`;
  const legacy = buildFixture(BASE_HOOK.replace(VITEST_GUARD, verboseGuard));
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => legacy.configuration),
    {
      valid: [{ code: JSON.stringify({ scripts: BASE_SCRIPTS }), filename: legacy.filename }],
      invalid: [],
    },
  );

  // The shorter command must explicitly exit, and it must appear after coverage.
  const missingExit = buildFixture(BASE_HOOK.replace(VITEST_GUARD, "git diff --exit-code -- vitest.config.ts"));
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => missingExit.configuration),
    {
      valid: [],
      invalid: [
        {
          code: JSON.stringify({ scripts: BASE_SCRIPTS }),
          filename: missingExit.filename,
          errors: [{ message: ".husky/pre-commit must reject unstaged vitest.config.ts changes after coverage." }],
        },
      ],
    },
  );

  const beforeCoverage = buildFixture(BASE_HOOK.replace(COVERAGE_STEP, `${VITEST_GUARD}\n${COVERAGE_CHECK}`));
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => beforeCoverage.configuration),
    {
      valid: [],
      invalid: [
        {
          code: JSON.stringify({ scripts: BASE_SCRIPTS }),
          filename: beforeCoverage.filename,
          errors: [{ message: ".husky/pre-commit must reject unstaged vitest.config.ts changes after coverage." }],
        },
      ],
    },
  );

  const missingGuard = buildFixture(BASE_HOOK.replace(VITEST_GUARD, ""));
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => missingGuard.configuration),
    {
      valid: [],
      invalid: [
        {
          code: JSON.stringify({ scripts: BASE_SCRIPTS }),
          filename: missingGuard.filename,
          errors: [{ message: ".husky/pre-commit must reject unstaged vitest.config.ts changes after coverage." }],
        },
      ],
    },
  );

  const autoStaged = buildFixture(`${BASE_HOOK}git add vitest.config.ts\n`);
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => autoStaged.configuration),
    {
      valid: [],
      invalid: [
        {
          code: JSON.stringify({ scripts: BASE_SCRIPTS }),
          filename: autoStaged.filename,
          errors: [{ message: ".husky/pre-commit must not auto-stage vitest.config.ts." }],
        },
      ],
    },
  );
});

void describe("The hook MUST NOT automatically stage `vitest.config.ts`.", () => {
  const file = buildFixture(`${BASE_HOOK}git add vitest.config.ts\n`);
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => file.configuration),
    {
      valid: [],
      invalid: [
        {
          code: JSON.stringify({ scripts: BASE_SCRIPTS }),
          filename: file.filename,
          errors: [{ message: ".husky/pre-commit must not auto-stage vitest.config.ts." }],
        },
      ],
    },
  );
});

void describe("Bulk staging cannot silently include generated outputs.", () => {
  const file = buildFixture(`${VULYK_STEPS}${BASE_HOOK}git add -A\n`);
  file.configuration.usesVulyk = true;
  huskyRuleTester.run(
    "husky-hook",
    createHuskyHookRule(() => file.configuration),
    {
      valid: [],
      invalid: [
        {
          code: JSON.stringify({ scripts: BASE_SCRIPTS }),
          filename: file.filename,
          errors: [{ message: ".husky/pre-commit must not auto-stage vitest.config.ts." }],
        },
      ],
    },
  );
});
