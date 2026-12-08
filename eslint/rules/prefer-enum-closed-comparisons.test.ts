import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import tsParser from "@typescript-eslint/parser";
import { vi } from "vitest";
import { CwdAwareRuleTester, describe } from "../rule-tester";
import { preferEnumRule } from "./prefer-enum";

vi.setConfig({ testTimeout: 45_000 });

const root = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-enum-closed-comparison-")));
process.chdir(root);
writeFileSync(
  path.join(root, "tsconfig.json"),
  JSON.stringify({
    compilerOptions: { noEmit: true, target: "ES2022", module: "ESNext", moduleResolution: "Bundler" },
    include: ["src/**/*"],
  }),
);

function file(relative: string, code: string): { filename: string; code: string } {
  const filename = path.join(root, "src", relative);
  mkdirSync(path.dirname(filename), { recursive: true });
  writeFileSync(filename, code);
  return { filename, code };
}

const statuses = file(
  "constants/provider-check-status.ts",
  `export const fulfilledProviderCheckStatus = "fulfilled";
export const rejectedProviderCheckStatus = "rejected";`,
);
file(
  "utils/get-live-stream.ts",
  `import { fulfilledProviderCheckStatus, rejectedProviderCheckStatus } from "../constants/provider-check-status";
declare const youtube: PromiseSettledResult<number>;
declare const twitch: PromiseSettledResult<number>;
export const first = youtube.status === fulfilledProviderCheckStatus;
export const second = twitch.status === rejectedProviderCheckStatus;`,
);
file(
  "types/external-contracts.d.ts",
  `type Step = { state: "queued" | "running" | "done" };
type Publication = { state: "draft" | "published" };
type Delivery = { state: "pending" | "delivered" };
type UploadResult = { status: "fulfilled" | "rejected" };
type MailResult = { status: "fulfilled" | "rejected" };`,
);

const unrelated = file(
  "features/publication/constants.ts",
  `const publicationStatusPending = "pending";
const publicationStatusPublished = "published";
export { publicationStatusPending, publicationStatusPublished };`,
);
const incomplete = file(
  "features/workflow/incomplete.ts",
  `const queued = "queued";
const running = "running";
declare const step: Step;
export const first = step.state === queued;
export const second = step.state === running;`,
);
const distinctDomains = file(
  "features/mixed/distinct.ts",
  `const draft = "draft";
const delivered = "delivered";
declare const publication: Publication;
declare const delivery: Delivery;
export const first = publication.state === draft;
export const second = delivery.state === delivered;`,
);
const sameShapeUnrelatedContracts = file(
  "features/mixed/same-shape.ts",
  `const mailFulfilled = "fulfilled";
const uploadRejected = "rejected";
declare const mail: MailResult;
declare const upload: UploadResult;
export const first = mail.status === mailFulfilled;
export const second = upload.status === uploadRejected;`,
);
const typedEnum = file(
  "features/notification/enum.ts",
  `enum NotificationStatus { Pending = "pending", Complete = "complete" }
declare const notification: { status: NotificationStatus };
export const pending = notification.status === NotificationStatus.Pending;
export const complete = notification.status === NotificationStatus.Complete;`,
);

const tester = new CwdAwareRuleTester({
  languageOptions: {
    parser: tsParser,
    ecmaVersion: 2022,
    sourceType: "module",
    parserOptions: { projectService: true, tsconfigRootDir: root },
  },
});

void describe("Project-owned constants MUST form an enum when comparisons prove every alternative of the same typed property, without relying on naming similarity.", () => {
  tester.run("prefer-enum: closed property comparison constants", preferEnumRule, {
    valid: [unrelated, incomplete, distinctDomains, sameShapeUnrelatedContracts, typedEnum],
    invalid: [
      {
        ...statuses,
        errors: [
          { message: /Named constants exhaust the fixed alternatives of property status/ },
          { message: /Named constants exhaust the fixed alternatives of property status/ },
        ],
      },
    ],
  });
});
