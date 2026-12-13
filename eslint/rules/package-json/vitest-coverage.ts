/**
 * ESLint rule: pasika/vitest-coverage
 *
 * A repository MUST declare vitest and @vitest/coverage-v8 in devDependencies,
 * expose normal and coverage-gated unit-test scripts, and set a coverage
 * threshold above zero for lines, functions, branches, and statements with a
 * monotonic buffered autoUpdate formatter — a zero threshold gates nothing,
 * and a platform-sensitive exact ratchet can fail on harmless V8 differences. A test:unit:staged script running
 * `vitest related` without coverage must be wired into lint-staged for staged
 * JavaScript or TypeScript files. Coverage remains the responsibility of the
 * aggregate test:unit:coverage script: Vitest's changed plus per-file mode
 * measures whole changed files, so a class-name-only edit otherwise requires
 * behavioral coverage for every presentational component it touches.
 *
 * @see docs/pasika-adoption-guide/rules/vitest-coverage-rule.md
 */

import path from "node:path";
import type { JSONRuleDefinition } from "@eslint/json";
import type { DocumentNode, MemberNode, ValueNode } from "@humanwhocodes/momoa";
import { loadVitestConfig, type VitestConfigText } from "./project-config-files";

function memberName(member: MemberNode): string {
  return member.name.type === "String" ? member.name.value : member.name.name;
}

function memberValue(member: MemberNode | undefined): string | undefined {
  return member?.value.type === "String" ? member.value.value : undefined;
}

function stringValues(value: ValueNode): string[] {
  if (value.type === "String") return [value.value];
  if (value.type !== "Array") return [];
  return value.elements.flatMap((element) => (element.value.type === "String" ? [element.value.value] : []));
}

/** Coverage metrics a threshold must cover. */
const THRESHOLD_METRICS = ["lines", "functions", "branches", "statements"] as const;
const SOURCE_GLOB_PATTERN = /(?:^|[^a-z])(?:[cm]?[jt]sx?)(?:[^a-z]|$)/i;
const COVERAGE_FLAG_PATTERN = /(?:^|\s)--coverage(?:[=\s]|$)/;
const RELATED_PATTERN = /\brelated\b/;
const AUTO_UPDATE_TRUE_PATTERN = /autoUpdate\s*:\s*true\b/;
const BUFFERED_AUTO_UPDATE_PATTERN =
  /autoUpdate\s*:\s*\(\s*newThreshold\s*,\s*previousThreshold\s*\)\s*=>\s*Math\.max\(\s*Number\(\s*String\(\s*previousThreshold\s*\)\s*\)\s*,\s*Math\.floor\(\s*\(\s*newThreshold\s*-\s*0\.1\s*\)\s*\*\s*10\s*\)\s*\/\s*10\s*\)/;
export function createVitestCoverageRule(
  configFor: (file: string) => VitestConfigText | undefined,
): JSONRuleDefinition {
  return {
    meta: {
      schema: [],
      type: "problem",
      docs: {
        description:
          "Require Vitest unit-test scripts, the V8 provider, a platform-stable rising aggregate coverage threshold, and related tests via lint-staged.",
      },
    },
    create(context) {
      return {
        Document(node: DocumentNode) {
          const root = node.body;
          if (root.type !== "Object") return;

          const devDependencies = root.members.find((member) => memberName(member) === "devDependencies");
          const devDependencyNames = new Set(
            devDependencies?.value.type === "Object" ? devDependencies.value.members.map(memberName) : [],
          );
          if (!devDependencyNames.has("vitest")) {
            context.report({ node, message: "vitest must be listed in package.json as a devDependency." });
          }
          if (!devDependencyNames.has("@vitest/coverage-v8")) {
            context.report({
              node,
              message: "@vitest/coverage-v8 must be listed in package.json as a devDependency.",
            });
          }

          const scripts = root.members.find((member) => memberName(member) === "scripts");
          const scriptMembers = scripts?.value.type === "Object" ? scripts.value.members : [];
          const unit = scriptMembers.find((member) => memberName(member) === "test:unit");
          const unitCommand = memberValue(unit);
          if (unitCommand === undefined || !/\bvitest\b/.test(unitCommand) || COVERAGE_FLAG_PATTERN.test(unitCommand)) {
            context.report({
              node: unit ?? node,
              message: 'package.json must declare a "test:unit" script that runs Vitest without coverage.',
            });
          }
          const coverage = scriptMembers.find((member) => memberName(member) === "test:unit:coverage");
          const coverageCommand = memberValue(coverage);
          if (
            coverageCommand === undefined ||
            !/\bvitest\b/.test(coverageCommand) ||
            !COVERAGE_FLAG_PATTERN.test(coverageCommand)
          ) {
            context.report({
              node: coverage ?? node,
              message: 'package.json must declare a "test:unit:coverage" script that runs Vitest with coverage.',
            });
          }

          const config = configFor(context.filename);
          if (!config) {
            context.report({
              node,
              message:
                "No vitest config found. Create one with a coverage threshold above zero for lines, functions, branches, and statements.",
            });
            return;
          }
          const { name: configName, content } = config;
          for (const metric of THRESHOLD_METRICS) {
            if (!new RegExp(`\\b${metric}\\s*:\\s*[1-9]\\d*`).test(content)) {
              context.report({
                node,
                message: `${configName} must set a coverage threshold above zero for ${metric}.`,
              });
            }
          }

          if (!AUTO_UPDATE_TRUE_PATTERN.test(content) && !BUFFERED_AUTO_UPDATE_PATTERN.test(content)) {
            context.report({
              node,
              message: `${configName} must enable coverage.thresholds.autoUpdate with true or the monotonic 0.1-point buffered formatter.`,
            });
          }

          const stagedTests = scriptMembers.find((member) => memberName(member) === "test:unit:staged");
          const stagedTestsCommand = memberValue(stagedTests);
          if (
            stagedTestsCommand === undefined ||
            !/\bvitest\b/.test(stagedTestsCommand) ||
            !RELATED_PATTERN.test(stagedTestsCommand) ||
            COVERAGE_FLAG_PATTERN.test(stagedTestsCommand)
          ) {
            context.report({
              node: stagedTests ?? node,
              message:
                'package.json must declare a "test:unit:staged" script that runs vitest related without coverage.',
            });
          }

          const lintStaged = root.members.find((member) => memberName(member) === "lint-staged");
          const hasStagedTests =
            lintStaged?.value.type === "Object" &&
            lintStaged.value.members.some(
              (member) =>
                SOURCE_GLOB_PATTERN.test(memberName(member)) &&
                stringValues(member.value).some((command) => command.includes("npm run test:unit:staged")),
            );
          if (!hasStagedTests) {
            context.report({
              node: lintStaged ?? node,
              message:
                'package.json lint-staged must run "npm run test:unit:staged" for staged JavaScript or TypeScript files.',
            });
          }
        },
      };
    },
  };
}

export const vitestCoverageRule = createVitestCoverageRule((file) =>
  loadVitestConfig(path.dirname(path.resolve(file))),
);
