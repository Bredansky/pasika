import path from "node:path";
import { describe, projectFixture, ruleTester } from "../rule-tester";
import { projectRule } from "./project-rule";
import { routeHandlerShape } from "./route-handler-shape";

const root = path.resolve("/__pasika_fixture__");
const file = (relative: string): string => path.join(root, "src", relative);

const files: Record<string, string> = {
  "features/stream/utils/get-only.ts":
    "export async function getOnly() { const auth = await getSession(); const status = await queryStatus(auth); return { status }; }",
  "features/stream/utils/get-shared.ts":
    "export async function getShared() { const auth = await getSession(); const status = await queryStatus(auth); return { status }; }",
  "features/stream/utils/get-route-shared.ts":
    "export async function getRouteShared() { const auth = await getSession(); const status = await queryStatus(auth); return { status }; }",
  "features/stream/utils/index.ts": 'export { getOnly } from "./get-only";',
  "features/stream/index.ts": 'export { getOnly } from "./utils";',
  "compositions/highlights.tsx":
    'import { getShared } from "../features/stream/utils/get-shared"; export function Highlights() { return getShared(); }',
  "app/api/second/route.ts":
    'import { getRouteShared } from "../../../features/stream/utils/get-route-shared"; export const GET = withResponse(contract, async () => ({data: await getRouteShared()}));',
  "app/api/main/route.ts": [
    'import { getOnly } from "../../../features/stream/index";',
    'import { getShared } from "../../../features/stream/utils/get-shared";',
    'import { getRouteShared } from "../../../features/stream/utils/get-route-shared";',
    "export const GET = withResponse(contract, async () => ({data: await getOnly()}));",
  ].join("\n"),
};

const index = projectFixture(path.join(root, "src"), files);
const rule = projectRule(routeHandlerShape, () => index);

const ROUTE = file("app/api/main/route.ts");
const SINGLE_USE =
  'Handler "GET" delegates its entire response to single-use utility "getOnly"; inline its workflow in route.ts. See docs/next-codebase-guide/rules/route-handler-rule.md';
const EXPLICIT_RESPONSE =
  'Handler "GET" must return an explicit { data } or { body } object from withResponse; do not forward a utility result. See docs/next-codebase-guide/rules/route-handler-rule.md';

void describe("A handler wrapped in `withResponse` MUST keep route-specific workflow steps visible instead of delegating its entire response to a utility used only by that handler.", () => {
  ruleTester.run("route-handler-shape", rule, {
    valid: [
      {
        filename: ROUTE,
        code: 'import { getOnly } from "../../../features/stream/utils/get-only"; export const GET = withResponse(contract, async () => { const id = await getId(); return { data: await getOnly(id) }; });',
      },
      {
        filename: ROUTE,
        code: "export const GET = withResponse(contract, async () => ({ data: await getStreamFromNpm() }));",
      },
      {
        filename: ROUTE,
        code: "export const GET = withResponse(contract, async () => ({ data: true }));",
      },
      {
        filename: ROUTE,
        code: 'import { getOnly } from "../../../features/stream/utils/get-only"; export const GET = withResponse(contract, async () => { await getOnly(); return { data: await getOnly() }; });',
      },
    ],
    invalid: [
      {
        filename: ROUTE,
        code: 'import { getOnly } from "../../../features/stream/utils"; export const GET = withResponse(contract, async () => ({ data: await getOnly() }));',
        errors: [{ message: SINGLE_USE }],
      },
      {
        filename: ROUTE,
        code: 'import { getOnly } from "../../../features/stream"; export const GET = withResponse(contract, async () => ({ data: await getOnly() }));',
        errors: [{ message: SINGLE_USE }],
      },
      {
        filename: ROUTE,
        code: 'import { getOnly } from "../../../features/stream/utils/get-only"; export const GET = withResponse(contract, async () => ({ data: await getOnly() }));',
        errors: [{ message: SINGLE_USE }],
      },
      {
        filename: ROUTE,
        code: 'import { getOnly } from "../../../features/stream/utils/get-only"; export const GET = withResponse(contract, async () => { return { data: await getOnly() }; });',
        errors: [{ message: SINGLE_USE }],
      },
      {
        filename: ROUTE,
        code: 'import { getOnly as fetchStatus } from "../../../features/stream/utils/get-only"; export const GET = withResponse(contract, async () => ({ data: await fetchStatus() }));',
        errors: [{ message: SINGLE_USE }],
      },
      {
        filename: ROUTE,
        code: 'import { getOnly } from "../../../features/stream/utils/get-only"; export const GET = withResponse(contract, async () => { const data = await getOnly(); return { data }; });',
        errors: [{ message: SINGLE_USE }],
      },
      {
        filename: ROUTE,
        code: 'import { getOnly } from "../../../features/stream/utils/get-only"; export const GET = withResponse(contract, async () => { const result = await getOnly(); return result; });',
        errors: [{ message: SINGLE_USE }, { message: EXPLICIT_RESPONSE }],
      },
      {
        filename: ROUTE,
        code: 'import { getOnly } from "../../../features/stream/utils/get-only"; export const GET = withResponse(contract, async () => getOnly());',
        errors: [{ message: SINGLE_USE }, { message: EXPLICIT_RESPONSE }],
      },
    ],
  });

  void describe("Utilities reused by other production consumers MAY encapsulate multiple steps.", () => {
    ruleTester.run("route-handler-shape:shared-multi-step-utility", rule, {
      valid: [
        {
          filename: ROUTE,
          code: 'import { getShared } from "../../../features/stream/utils/get-shared"; export const GET = withResponse(contract, async () => ({ data: await getShared() }));',
        },
        {
          filename: ROUTE,
          code: 'import { getRouteShared } from "../../../features/stream/utils/get-route-shared"; export const GET = withResponse(contract, async () => ({ data: await getRouteShared() }));',
        },
      ],
      invalid: [],
    });
  });
});
