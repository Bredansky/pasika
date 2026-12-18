# Pasika Adoption Guide

This guide covers how a repository adopts the framework, whether it is a Next.js application or a plain TypeScript repository. An existing project may adopt it gradually by suppressing the ESLint rules it is not ready for yet, rather than migrating everything at once.

## How To Adopt the Framework in a Repository

Run this once, when a repository starts using the framework. The Next.js steps — declaring the framework stack and importing the class-merging and route error helpers — apply to a Next.js application only; every other step applies to any repository.

1. Read the [Glossary Reference](references/glossary-reference.md) so you can tell a tracked doc from a managed file before a workflow names either.
2. Read the [Tech Stack Reference](references/tech-stack-reference.md) so you know which packages the framework requires and what each one is responsible for.
3. Declare the toolchain packages — `typescript`, `eslint`, `prettier`, `husky`, `lint-staged`, `zirka`, and `vulyk` — in `devDependencies`, each pinned to an exact version per the [Dependency Version Rule](rules/dependency-version-rule.md) so the manifest stays current without drifting.
4. If the repository is a Next.js application, declare the framework stack in package.json per the [Next.js Stack Rule](rules/next-js-stack-rule.md) so the runtime packages land in `dependencies` and the toolchain packages in `devDependencies`.
5. If the repository is a Next.js application, merge class names through the `cn` imported from `pasika/cn` per the [cn Helper Rule](rules/cn-helper-rule.md) so conflicting Tailwind utilities resolve predictably.
6. If the repository exposes or consumes JSON APIs, define each endpoint once with `defineApiContract` from `pasika/api-contract` per the [API Contract Rule](rules/api-contract-rule.md) so its method, path, request schema, and response schema are shared instead of restated.
7. If the repository is a Next.js application, wrap its route handlers in the `withResponse` imported from `pasika/with-response` per the [With Response Helper Rule](rules/with-response-helper-rule.md) so a failure a route reports becomes a response at the status it carries.
8. If the repository makes outbound HTTP requests, make them through the `zodFetch` imported from `pasika/zod-fetch` per the [Zod Fetch Helper Rule](rules/zod-fetch-helper-rule.md) so every request hands back validated data and every failure keeps the status the upstream reported.
9. Import the lint, format, and TypeScript configuration from `zirka` per the [Zirka Baseline Rule](rules/zirka-baseline-rule.md) so the framework's rules run without restating them locally.
10. Configure repository-wide and staged-file linting per the [Lint Setup Rule](rules/lint-setup-rule.md) so `npm run lint` checks the full repository while lint-staged passes only changed lintable files to ESLint.
11. Configure the git hook per the [Husky Hook Rule](rules/husky-hook-rule.md) so the staged-file, typecheck, suppression-ratchet, coverage-gated test, and drift checks run before every commit.
12. Declare and configure the test runner per the [Vitest Coverage Rule](rules/vitest-coverage-rule.md) so the unit-test scripts, coverage packages, and thresholds actually gate the test run.
13. Run `npx vulyk init`, `npx vulyk add`, `npx vulyk agents`, and `npx vulyk stage` per the [Vulyk Docs Rule](rules/vulyk-docs-rule.md) so the repository's `vulyk.config.ts` tracks the framework's required tracked docs from `pasika` and the agent files that route to them are generated.
14. Configure GitHub Actions per the [CI Checks Rule](rules/ci-checks-rule.md) so pull requests and branch pushes run the required checks without modifying tracked files.
15. Document every variable in `.env.example` and `.env` per the [Env File Rule](rules/env-file-rule.md) so each value links to where it is issued and where it is configured.
16. Run `npm run lint -- --fix --suppress-all` so fixable violations are fixed and the remaining ones are suppressed until the repository is ready for them, keeping every rule enforced for new code.

## How To Update a Repository to the Latest Framework Release

Run this whenever the framework publishes a release. It applies to both Next.js applications and plain TypeScript repositories.

1. Bump the framework packages within one major version per the [Dependency Version Rule](rules/dependency-version-rule.md) so the manifest stays current without drifting past the latest release.
2. Run `npx vulyk sync` and then `npx vulyk agents` so the framework's documentation the repository consumes and the agent instructions generated from them are refreshed.
3. Run `npm run lint -- --fix --suppress-all` to list the violations the new and changed rules report, so the fixable ones are fixed and the rest are suppressed until the repository is ready for them.
