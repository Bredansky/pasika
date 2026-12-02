import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, ruleTester } from "../rule-tester";
import { preferEnumRule } from "./prefer-enum";

const root = realpathSync(mkdtempSync(path.join(tmpdir(), "pasika-prefer-enum-")));
process.chdir(root);

const file = (relativePath: string): string => path.join(root, "src", relativePath);

void describe("Names and CSS keywords alone MUST NOT trigger enum extraction without a proven closed project-owned value contract.", () => {
  ruleTester.run("prefer-enum: no naming heuristics", preferEnumRule, {
    valid: [
      {
        code: 'const publicationStatusPending = "pending"; const publicationStatusPublished = "published";',
        filename: file("features/publishing/constants/status.ts"),
      },
      {
        code: "const editorViewModeGrid = 1; const editorViewModeList = 2;",
        filename: file("features/editor/constants/view.ts"),
      },
      {
        code: 'const defaultFontStyle = "normal"; const absolutePosition = "absolute";',
        filename: file("features/editor/constants/css.ts"),
      },
    ],
    invalid: [
      {
        code: 'type Status = "pending" | "completed";',
        filename: file("features/status/types/status.ts"),
        errors: [{ message: /A named union made only of string or number literals must be a TypeScript enum/ }],
      },
      {
        code: 'const Status = { Pending: "pending", Completed: "completed" } as const;',
        filename: file("features/status/constants/status.ts"),
        errors: [{ message: /A fixed set of named values must be a TypeScript enum/ }],
      },
    ],
  });
});
void describe("A type alias MUST NOT derive a union from an object's values through (typeof value)[keyof typeof value]; use an existing enum type or typeof a single named constant instead.", () => {
  ruleTester.run("prefer-enum", preferEnumRule, {
    valid: [
      {
        code: 'const column = "user_id"; type Column = typeof column;',
        filename: file("constants/user-accounts.ts"),
      },
      {
        code: 'enum Column { UserId = "user_id" } type ColumnValue = Column;',
        filename: file("constants/user-accounts.ts"),
      },
      { code: "type Values<T> = T[keyof T];", filename: file("types/values.ts") },
      { code: "type Keys = keyof typeof columns;", filename: file("types/columns.ts") },
    ],
    invalid: [
      {
        code: 'const UserAccountColumnEnum = { UserId: "user_id" } as const; export type UserAccountColumnEnum = (typeof UserAccountColumnEnum)[keyof typeof UserAccountColumnEnum];',
        filename: file("constants/user-accounts.ts"),
        errors: [
          {
            message:
              "Do not derive an object-value union via (typeof value)[keyof typeof value]; use the enum type or typeof a single constant. See docs/next-codebase-guide/rules/types-and-schemas-rule.md",
          },
        ],
      },
      {
        code: "type Values = typeof columns[keyof typeof columns];",
        filename: file("types/columns.ts"),
        errors: [
          {
            message:
              "Do not derive an object-value union via (typeof value)[keyof typeof value]; use the enum type or typeof a single constant. See docs/next-codebase-guide/rules/types-and-schemas-rule.md",
          },
        ],
      },
    ],
  });
});
