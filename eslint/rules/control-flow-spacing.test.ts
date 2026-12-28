import { describe, ruleTester, srcFile } from "../rule-tester";
import { constantCasingRule } from "./constant-casing";

const MESSAGE =
  "Multiline control-flow, structural declaration and function call statements must be surrounded by blank lines unless first or last in their block, and return statements must be preceded by a blank line unless first in the block. " +
  "See docs/next-codebase-guide/rules/constants-rule.md";
const filename = srcFile("features/planner/run-plan.ts");

void describe("Control-flow spacing adds blank lines around multiline control-flow/declaration statements and before return statements inside blocks.", () => {
  ruleTester.run("constant-casing", constantCasingRule, {
    valid: [
      {
        code: "function run(value: number) {\n  if (value > 0) {\n    return value;\n  }\n}",
        filename,
      },
      {
        code: "function run(value: number) {\n  const doubled = value * 2;\n\n  if (doubled > 0) {\n    return doubled;\n  }\n\n  return value;\n}",
        filename,
      },
      {
        code: "function run(value: number) {\n  if (value > 0) {\n    return 1;\n  } else {\n    return 2;\n  }\n}",
        filename,
      },
      {
        code: "function run(values: number[]) {\n  const first = values[0];\n\n  for (const value of values) {\n    handle(value);\n  }\n\n  switch (first) {\n    case 1:\n      break;\n    default:\n      break;\n  }\n\n  return first;\n}",
        filename,
      },
      {
        code: "function run(record: Record<string, number>) {\n  let total = 0;\n\n  for (const key in record) {\n    total += record[key] ?? 0;\n  }\n\n  while (total > 10) {\n    total -= 1;\n  }\n\n  do {\n    total += 1;\n  } while (total < 0);\n\n  return total;\n}",
        filename,
      },
      {
        code: "function run(value: number) {\n  if (value > 0) {\n    while (value > 1) {\n      break;\n    }\n  }\n}",
        filename,
      },
      {
        code: "function run() {\n  try {\n    work();\n  } catch {\n    recover();\n  }\n}",
        filename,
      },
      {
        code: "function run(values: number[]) {\n  reset();\n  for (const value of values) handle(value);\n  finish();\n}",
        filename,
      },
      {
        code: "function run(value: number) {\n  reset();\n  if (value > 0) return;\n  finish();\n}",
        filename,
      },
      {
        code: "function run(value: number) { const next = value; if (next > 0) { return next; } }",
        filename,
      },
      {
        code: "function run(donation) {\n  const showOwner = donation.owner && donation.owner !== donation.other;\n  const ownerName = showOwner ? donation.owner : null;\n  finish(ownerName);\n}",
        filename,
      },
      {
        code: 'function run() {\n  const styles = condition ? {\n    color: "red",\n  } : null;\n}',
        filename,
      },
      {
        code: "function run() {\n  const config = ({\n    key: 1,\n  }) satisfies Record<string, number>;\n}",
        filename,
      },
      {
        code: "function run() {\n  const date = new Date();\n}",
        filename,
      },
      {
        code: "function run() {\n  const mapped = items.map(transform);\n}",
        filename,
      },
      {
        code: "function run() {\n  const list = [\n    1,\n  ];\n}",
        filename,
      },
      {
        code: 'describe("suite", () => {\n  afterEach(() => cleanup());\n\n  it("works", () => {\n    run();\n  });\n\n  it("fails", () => {\n    fail();\n  });\n});',
        filename: srcFile("features/planner/run-plan.test.ts"),
      },
      {
        code: 'function helper() {\n  return 1;\n}\n\ndescribe("suite", () => {\n  run();\n});',

        filename: srcFile("features/planner/run-plan.test.ts"),
      },
      {
        code: "function run() {\n  reset();\n  void 0;\n  finish();\n}",
        filename,
      },
    ],
    invalid: [
      {
        code: "function run(value: number) {\n  const doubled = value * 2;\n  if (doubled > 0) {\n    return doubled;\n  }\n  return value;\n}",
        output:
          "function run(value: number) {\n  const doubled = value * 2;\n\n  if (doubled > 0) {\n    return doubled;\n  }\n\n  return value;\n}",
        filename,
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        code: "function run(values: number[]) {\n  const count = values.length;\n  for (const value of values) {\n    handle(value);\n  }\n}",
        output:
          "function run(values: number[]) {\n  const count = values.length;\n\n  for (const value of values) {\n    handle(value);\n  }\n}",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "function run(value: number) {\n  switch (value) {\n    case 1:\n      break;\n  }\n  return value;\n}",
        output:
          "function run(value: number) {\n  switch (value) {\n    case 1:\n      break;\n  }\n\n  return value;\n}",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "function run() {\n  try {\n    work();\n  } catch {\n    recover();\n  }\n  return true;\n}",
        output: "function run() {\n  try {\n    work();\n  } catch {\n    recover();\n  }\n\n  return true;\n}",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "function run(value: number) {\r\n  const doubled = value * 2;\r\n  if (doubled > 0) {\r\n    return doubled;\r\n  }\r\n  return value;\r\n}",
        output:
          "function run(value: number) {\r\n  const doubled = value * 2;\r\n\r\n  if (doubled > 0) {\r\n    return doubled;\r\n  }\r\n\r\n  return value;\r\n}",
        filename,
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        code: "function run() {\n  const first = 1;\n  return first;\n}",
        output: "function run() {\n  const first = 1;\n\n  return first;\n}",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "function run(entry: { content: string }): string {\n  const { content } = entry;\n  return (\n    content\n  );\n}",
        output:
          "function run(entry: { content: string }): string {\n  const { content } = entry;\n\n  return (\n    content\n  );\n}",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "function run() {\n  const first = 1;\n  const points = sortedPoints.map((point) => ({\n    x: point,\n  }));\n  const commands = points.map((point) => {\n    return point;\n  });\n  finish();\n}",
        output:
          "function run() {\n  const first = 1;\n\n  const points = sortedPoints.map((point) => ({\n    x: point,\n  }));\n\n  const commands = points.map((point) => {\n    return point;\n  });\n\n  finish();\n}",
        filename,
        errors: [{ message: MESSAGE }, { message: MESSAGE }, { message: MESSAGE }],
      },
      {
        code: "function run() {\n  const query = `\n    SELECT 1\n  `;\n  finish();\n}",
        output: "function run() {\n  const query = `\n    SELECT 1\n  `;\n\n  finish();\n}",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: 'function helper() {\n  return 1;\n}\ndescribe("suite", () => {\n  run();\n});',

        output: 'function helper() {\n  return 1;\n}\n\ndescribe("suite", () => {\n  run();\n});',

        filename: srcFile("features/planner/run-plan.test.ts"),
        errors: [{ message: MESSAGE }],
      },
      {
        code: 'describe("suite", () => {\n  afterEach(() => cleanup());\n  it("works", () => {\n    expect(run()).toEqual({ ok: true });\n  });\n  it("fails", () => {\n    expect(() => {\n      fail();\n    }).toThrow();\n  });\n});',
        output:
          'describe("suite", () => {\n  afterEach(() => cleanup());\n\n  it("works", () => {\n    expect(run()).toEqual({ ok: true });\n  });\n\n  it("fails", () => {\n    expect(() => {\n      fail();\n    }).toThrow();\n  });\n});',
        filename: srcFile("features/planner/run-plan.test.ts"),
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        code: 'void describe("suite", () => {\n  run();\n});\nvoid helper();',
        output: 'void describe("suite", () => {\n  run();\n});\n\nvoid helper();',
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "async function run() {\n  reset();\n  await load(\n    value,\n  );\n  finish();\n}",
        output: "async function run() {\n  reset();\n\n  await load(\n    value,\n  );\n\n  finish();\n}",
        filename,
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
      {
        code: "async function run() {\n  const response = await load(\n    url,\n    {\n      id,\n    },\n  );\n  finish();\n}",
        output:
          "async function run() {\n  const response = await load(\n    url,\n    {\n      id,\n    },\n  );\n\n  finish();\n}",
        filename,
        errors: [{ message: MESSAGE }],
      },
      {
        code: "function run() {\n  reset();\n  loader?.(\n    value,\n  );\n  finish();\n}",
        output: "function run() {\n  reset();\n\n  loader?.(\n    value,\n  );\n\n  finish();\n}",
        filename,
        errors: [{ message: MESSAGE }, { message: MESSAGE }],
      },
    ],
  });
});
