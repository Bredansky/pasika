/**
 * Environment file rules: checks on `.env.example` and `.env` triggered from
 * the repository package.json, because ESLint has no native dotenv language.
 */
import { envFileRule } from "./env-file";

export const envFileRules = {
  "env-file-documentation": envFileRule,
};

export type EnvFileRuleName = keyof typeof envFileRules;
