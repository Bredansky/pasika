import path from "node:path";
import { describe, projectFixture, ruleTester, srcFile } from "../rule-tester";
import { noExternalBarrelReexports } from "./no-external-barrel-reexports";
import { projectRule } from "./project-rule";

const noExternalBarrelReexportsRule = projectRule(noExternalBarrelReexports, () => undefined);

void describe("An index.ts or support-folder server.ts MUST NOT re-export modules from outside its own folder.", () => {
  const configEntry = srcFile("config/social/index.ts");
  const constantsEntry = srcFile("constants/index.ts");
  const componentEntry = srcFile("features/social/platform-cards/index.ts");

  ruleTester.run("no-external-barrel-reexports", noExternalBarrelReexportsRule, {
    valid: [
      { code: 'export * from "./social-urls";', filename: constantsEntry },
      { code: 'export type * from "./types";', filename: configEntry },
      { code: 'export { PlatformCards } from "./platform-cards";', filename: componentEntry },
      { code: "export const socialConfig = {};", filename: configEntry },
      {
        code: 'import { twitchUrl } from "@/constants"; export const socialConfig = { twitchUrl };',
        filename: configEntry,
      },
      { code: 'export { value } from "@/constants";', filename: srcFile("config/social/social.ts") },
      { code: 'export { value } from "@/constants";', filename: srcFile("config/social/not-index.ts") },
    ],
    invalid: [
      {
        code: 'export { twitchUrl, youtubeUrl } from "@/constants";',
        filename: configEntry,
        errors: [{ message: /must re-export only modules within their own folder/ }],
      },
      {
        code: 'export * from "../constants";',
        filename: configEntry,
        errors: [{ message: /Import directly from the owning module/ }],
      },
      {
        code: 'export type * from "@/types";',
        filename: configEntry,
        errors: 1,
      },
      {
        code: 'export { value } from "./../other";',
        filename: configEntry,
        errors: 1,
      },
      {
        code: 'export { external } from "some-package";',
        filename: constantsEntry,
        errors: 1,
      },
      {
        code: 'export * from "./local"; export { twitchUrl } from "@/constants";',
        filename: configEntry,
        errors: 1,
      },
    ],
  });
});

void describe("Nested server barrels MUST NOT re-export from outside their folder", () => {
  const root = path.resolve("/__pasika_fixture__");
  const directory = path.join(root, "src", "schemas", "api");
  const index = projectFixture(path.join(root, "src"), { "schemas/api/index.ts": "export const sharedValue = 1;" });
  const rule = projectRule(noExternalBarrelReexports, () => index);
  const server = path.join(directory, "server.ts");
  ruleTester.run("no-external-barrel-reexports", rule, {
    valid: [{ filename: server, code: 'import "server-only"; export * from "./private";' }],
    invalid: [
      { filename: server, code: 'import "server-only"; export * from "../private";', errors: 1 },
      { filename: server, code: 'import "server-only"; export * from "@/schemas/private";', errors: 1 },
    ],
  });
});
