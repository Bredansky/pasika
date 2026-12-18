/**
 * ESLint rule: pasika/env-file-documentation
 *
 * Every variable declaration in .env.example and .env must carry a Source:
 * URL and a Destination: URL in the comment block directly above it.
 *
 * @see docs/pasika-adoption-guide/rules/env-file-rule.md
 */
import path from "node:path";
import type { JSONRuleDefinition } from "@eslint/json";
import type { DocumentNode } from "@humanwhocodes/momoa";
import { loadEnvFiles, type EnvFile } from "./configuration";

const requirementPath = "docs/pasika-adoption-guide/rules/env-file-rule.md";
const variablePattern = /^\s*(?:#\s*)?(?<name>[A-Za-z_][A-Za-z0-9_]*)=/u;
const sourcePattern = /^\s*#\s*Source:\s*(?<url>\S+)\s*$/u;
const destinationPattern = /^\s*#\s*Destination:\s*(?<url>\S+)\s*$/u;

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

interface EnvVariableViolation {
  fileName: string;
  line: number;
  name: string;
  missingSource: boolean;
  missingDestination: boolean;
}

function findAnnotation(lines: readonly string[], startIndex: number, pattern: RegExp): string | undefined {
  for (let index = startIndex; index >= 0; index--) {
    const candidate = lines[index] ?? "";
    if (candidate.trim().length === 0) return undefined;
    if (!candidate.trimStart().startsWith("#")) {
      if (variablePattern.test(candidate)) continue;
      return undefined;
    }
    const match = pattern.exec(candidate);
    const url = match?.groups?.url;
    if (url !== undefined && isHttpUrl(url)) return url;
  }
  return undefined;
}

function analyzeEnvFile(fileName: string, content: string): EnvVariableViolation[] {
  const lines = content.split(/\r?\n/u);
  const violations: EnvVariableViolation[] = [];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? "";
    const match = variablePattern.exec(line);
    const name = match?.groups?.name;
    if (name === undefined) continue;
    const source = findAnnotation(lines, index - 1, sourcePattern);
    const destination = findAnnotation(lines, index - 1, destinationPattern);
    if (source === undefined || destination === undefined) {
      violations.push({
        fileName,
        line: index + 1,
        name,
        missingSource: source === undefined,
        missingDestination: destination === undefined,
      });
    }
  }
  return violations;
}

function violationMessage(violation: EnvVariableViolation): string {
  const missing = [
    violation.missingSource ? '"Source: <url>"' : undefined,
    violation.missingDestination ? '"Destination: <url>"' : undefined,
  ]
    .filter((value) => value !== undefined)
    .join(" and ");
  return `${violation.fileName} variable ${violation.name} must have ${missing} in the comment block directly above it. See ${requirementPath}`;
}

export function createEnvFileRule(envFilesFor: (file: string) => readonly EnvFile[]): JSONRuleDefinition {
  return {
    meta: {
      schema: [],
      type: "problem",
      docs: {
        description:
          "Require every .env.example and .env variable to document a Source URL and a Destination URL above it.",
      },
    },
    create(context) {
      return {
        Document(node: DocumentNode) {
          if (!context.filename.endsWith("package.json")) return;
          for (const envFile of envFilesFor(context.filename)) {
            for (const violation of analyzeEnvFile(envFile.name, envFile.content)) {
              context.report({
                node,
                loc: { line: violation.line, column: 0 },
                message: violationMessage(violation),
              });
            }
          }
        },
      };
    },
  };
}

export const envFileRule = createEnvFileRule((file) => loadEnvFiles(path.dirname(path.resolve(file))));
