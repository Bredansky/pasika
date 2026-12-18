import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import jsonPlugin from "@eslint/json";
import { ESLint } from "eslint";
import { describe as vitestDescribe, expect, it } from "vitest";
import { loadEnvFiles, type EnvFile, type EnvFileFileSystem } from "./configuration";
import { createEnvFileRule } from "./env-file";
import { describe, envFileRuleTester } from "./rule-tester";
import { envFileRules } from "./index";

const requirementPath = "docs/pasika-adoption-guide/rules/env-file-rule.md";
const fixturePackageJson = "{}";

vitestDescribe("loadEnvFiles", () => {
  const root = path.resolve("/__pasika_virtual_env_file__");
  const exampleFile = path.join(root, ".env.example");
  const envFile = path.join(root, ".env");
  const contents = new Map<string, string>();
  let unreadable = false;
  const fs: EnvFileFileSystem = {
    exists: (candidate) => contents.has(candidate),
    readText: (candidate) => {
      const value = contents.get(candidate);
      if (value === undefined) throw new Error("Missing file");
      if (unreadable) throw new Error("Unreadable file");
      return value;
    },
  };

  it("loads .env.example and .env when present, skipping missing or unreadable files", () => {
    expect(loadEnvFiles(root, fs)).toEqual([]);
    contents.set(envFile, "KEY=value\n");
    contents.set(exampleFile, "KEY=example\n");
    expect(loadEnvFiles(root, fs)).toEqual([
      { name: ".env.example", content: "KEY=example\n" },
      { name: ".env", content: "KEY=value\n" },
    ]);
    unreadable = true;
    expect(loadEnvFiles(root, fs)).toEqual([]);
  });

  it("reads real env files through the default filesystem and the mounted rule", async () => {
    const tempRoot = mkdtempSync(path.join(tmpdir(), "pasika-env-file-"));
    try {
      writeFileSync(path.join(tempRoot, ".env.example"), "KEY=value\n");
      expect(loadEnvFiles(tempRoot)).toEqual([{ name: ".env.example", content: "KEY=value\n" }]);
      const eslint = new ESLint({
        cwd: tempRoot,
        overrideConfigFile: true,
        overrideConfig: [
          {
            files: ["package.json"],
            language: "json/json",
            plugins: {
              json: { languages: { json: jsonPlugin.languages.json } },
              pasika: { rules: envFileRules },
            },
            rules: { "pasika/env-file-documentation": "error" },
          },
        ],
      });
      const [result] = await eslint.lintText("{}", { filePath: "package.json" });
      expect(result?.messages[0]?.ruleId).toBe("pasika/env-file-documentation");
    } finally {
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });
});

const envFiles = new Map<string, EnvFile[]>();
let nextFixture = 0;
function buildFixture(files: readonly EnvFile[]): string {
  const root = path.resolve("/__pasika_env_file_fixture__", String(++nextFixture));
  envFiles.set(root, [...files]);
  return path.join(root, "package.json");
}
const example = (content: string): EnvFile => ({ name: ".env.example", content });
const env = (content: string): EnvFile => ({ name: ".env", content });
const envFileRule = createEnvFileRule((filename) => envFiles.get(path.dirname(path.resolve(filename))) ?? []);

const messageFor = (fileName: string, name: string, missing: string[]): string =>
  `${fileName} variable ${name} must have ${missing.join(" and ")} in the comment block directly above it. See ${requirementPath}`;
const both = ['"Source: <url>"', '"Destination: <url>"'];

const annotatedTwitch = [
  "# Source: https://dev.twitch.tv/console/apps",
  "# Destination: https://vercel.com/bredanskys-projects/karaylo/settings/environment-variables",
  "TWITCH_CLIENT_ID=your_client_id_here",
].join("\n");

void describe("Every variable declaration in `.env.example` or `.env` MUST have a `Source:` URL and a `Destination:` URL in the comment block directly above it.", () => {
  envFileRuleTester.run("env-file-documentation", envFileRule, {
    valid: [
      { code: fixturePackageJson, filename: buildFixture([]) },
      { code: fixturePackageJson, filename: buildFixture([example("# No variables here\n")]) },
      {
        code: fixturePackageJson,
        filename: buildFixture([
          example(
            [
              "# Source: https://console.cloud.google.com/apis/credentials",
              "# Destination: https://vercel.com/bredanskys-projects/karaylo/settings/environment-variables",
              "YOUTUBE_API_KEY=your_api_key_here",
              "YOUTUBE_CHANNEL_ID=your_channel_id_here",
            ].join("\n"),
          ),
        ]),
      },
      {
        code: fixturePackageJson,
        filename: buildFixture([
          example(
            [
              "# Source: https://console.cloud.google.com/apis/credentials",
              "# Destination: https://vercel.com/bredanskys-projects/karaylo/settings/environment-variables",
              "# YOUTUBE_API_KEY=your_api_key_here",
              "# YOUTUBE_CHANNEL_ID=your_channel_id_here",
            ].join("\n"),
          ),
        ]),
      },
      {
        code: fixturePackageJson,
        filename: buildFixture([
          example(
            [
              "# Google Cloud credentials",
              "# Source: https://console.cloud.google.com/apis/credentials?tab=keys",
              "# Destination: https://vercel.com/bredanskys-projects/karaylo/settings/environment-variables",
              "# Required for the admin OAuth flow.",
              "GOOGLE_CLIENT_ID=",
            ].join("\n"),
          ),
        ]),
      },
      {
        code: fixturePackageJson,
        filename: buildFixture([
          example(
            [
              "# Source: https://console.cloud.google.com/apis/credentials",
              "# Destination: https://vercel.com/bredanskys-projects/karaylo/settings/environment-variables",
              "YOUTUBE_API_KEY=your_api_key_here",
              "",
              annotatedTwitch,
            ].join("\n"),
          ),
          env(annotatedTwitch),
        ]),
      },
    ],
    invalid: [
      {
        code: fixturePackageJson,
        filename: buildFixture([example("YOUTUBE_API_KEY=your_api_key_here\n")]),
        errors: [{ message: messageFor(".env.example", "YOUTUBE_API_KEY", both) }],
      },
      {
        code: fixturePackageJson,
        filename: buildFixture([
          example(
            ["# Source: https://console.cloud.google.com/apis/credentials", "YOUTUBE_API_KEY=your_api_key_here"].join(
              "\n",
            ),
          ),
        ]),
        errors: [{ message: messageFor(".env.example", "YOUTUBE_API_KEY", ['"Destination: <url>"']) }],
      },
      {
        code: fixturePackageJson,
        filename: buildFixture([
          example(
            [
              "# Destination: https://vercel.com/bredanskys-projects/karaylo/settings/environment-variables",
              "YOUTUBE_API_KEY=your_api_key_here",
            ].join("\n"),
          ),
        ]),
        errors: [{ message: messageFor(".env.example", "YOUTUBE_API_KEY", ['"Source: <url>"']) }],
      },
      {
        code: fixturePackageJson,
        filename: buildFixture([
          example(
            [
              "# Source: not-a-url",
              "# Destination: https://vercel.com/bredanskys-projects/karaylo/settings/environment-variables",
              "YOUTUBE_API_KEY=your_api_key_here",
            ].join("\n"),
          ),
        ]),
        errors: [{ message: messageFor(".env.example", "YOUTUBE_API_KEY", ['"Source: <url>"']) }],
      },
      {
        code: fixturePackageJson,
        filename: buildFixture([
          example(
            [
              "# Source: ftp://example.com/key",
              "# Destination: https://vercel.com/bredanskys-projects/karaylo/settings/environment-variables",
              "YOUTUBE_API_KEY=your_api_key_here",
            ].join("\n"),
          ),
        ]),
        errors: [{ message: messageFor(".env.example", "YOUTUBE_API_KEY", ['"Source: <url>"']) }],
      },
      {
        code: fixturePackageJson,
        filename: buildFixture([
          example(
            [
              "# Source: https://console.cloud.google.com/apis/credentials",
              "# Destination: https://vercel.com/bredanskys-projects/karaylo/settings/environment-variables",
              "",
              "YOUTUBE_API_KEY=your_api_key_here",
            ].join("\n"),
          ),
        ]),
        errors: [{ message: messageFor(".env.example", "YOUTUBE_API_KEY", both) }],
      },
      {
        code: fixturePackageJson,
        filename: buildFixture([example("# YouTube key\nYOUTUBE_API_KEY=your_api_key_here")]),
        errors: [{ message: messageFor(".env.example", "YOUTUBE_API_KEY", both) }],
      },
      {
        code: fixturePackageJson,
        filename: buildFixture([
          example("YOUTUBE_API_KEY=your_api_key_here\nYOUTUBE_CHANNEL_ID=your_channel_id_here\n"),
        ]),
        errors: [
          { message: messageFor(".env.example", "YOUTUBE_API_KEY", both) },
          { message: messageFor(".env.example", "YOUTUBE_CHANNEL_ID", both) },
        ],
      },
      {
        code: fixturePackageJson,
        filename: buildFixture([
          example(
            [
              "# Source: https://console.cloud.google.com/apis/credentials",
              "# Destination: https://vercel.com/bredanskys-projects/karaylo/settings/environment-variables",
              "YOUTUBE_API_KEY=your_api_key_here",
              "",
              "TWITCH_CLIENT_ID=your_client_id_here",
            ].join("\n"),
          ),
        ]),
        errors: [{ message: messageFor(".env.example", "TWITCH_CLIENT_ID", both) }],
      },
      {
        code: fixturePackageJson,
        filename: buildFixture([example("# YOUTUBE_API_KEY=your_api_key_here\n")]),
        errors: [{ message: messageFor(".env.example", "YOUTUBE_API_KEY", both) }],
      },
      {
        code: fixturePackageJson,
        filename: buildFixture([example(annotatedTwitch), env("TWITCH_CLIENT_ID=your_client_id_here\n")]),
        errors: [{ message: messageFor(".env", "TWITCH_CLIENT_ID", both) }],
      },
      {
        code: fixturePackageJson,
        filename: buildFixture([example("YOUTUBE_API_KEY=example\n"), env("YOUTUBE_API_KEY=local\n")]),
        errors: [
          { message: messageFor(".env.example", "YOUTUBE_API_KEY", both) },
          { message: messageFor(".env", "YOUTUBE_API_KEY", both) },
        ],
      },
    ],
  });
});
