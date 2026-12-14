import path from "node:path";
import { describe, projectFixture, ruleTester } from "../rule-tester";
import { projectRule } from "./project-rule";
import { stayFlat } from "./stay-flat";

const FIXTURE: Record<string, string> = {
  // A flat component that owns exclusive children: must be nested.
  "features/blog/BlogPage.tsx":
    'import { BlogHeader } from "./blog-header";\nexport function BlogPage() { return <BlogHeader />; }\n',
  "features/blog/blog-header.tsx": "export function BlogHeader() { return <header />; }\n",
  "features/blog/blog-footer.tsx": "export function BlogFooter() { return <footer />; }\n",
  "features/blog/blog-page-shell.tsx":
    'import { BlogFooter } from "./blog-footer";\nexport function BlogPageShell() { return <BlogFooter />; }\n',

  // A flat component whose support files are not components: stays flat.
  "features/stream/stream-player.tsx":
    'import { useStreamStatus } from "./hooks/use-stream-status";\nexport function StreamPlayer() { return <div />; }\n',
  "features/stream/hooks/use-stream-status.ts": "export function useStreamStatus() { return true; }\n",

  // A sibling component shared with another component is not exclusive.
  "features/payments/payment-summary.tsx":
    'import { StatusBadge } from "./status-badge";\nexport function PaymentSummary() { return <StatusBadge />; }\n',
  "features/payments/status-badge.tsx": "export function StatusBadge() { return <span />; }\n",
  "features/payments/payment-history.tsx":
    'import { StatusBadge } from "./status-badge";\nexport function PaymentHistory() { return <StatusBadge />; }\n',
};

const root = path.resolve("/__pasika_fixture__");
const index = projectFixture(path.join(root, "src"), FIXTURE);
const rule = projectRule(stayFlat, () => index);

const file = (relativePath: string): string => path.join(root, "src", relativePath);
const read = (relativePath: string): string => FIXTURE[relativePath] ?? "";

const DOC = "See docs/next-codebase-guide/rules/folder-nesting-rule.md";

void describe("A component MUST stay flat until it has one or more exclusive child components, then MUST be nested in a folder with the same name.", () => {
  ruleTester.run("stay-flat", rule, {
    valid: [
      // Support files are not components, so the component stays flat.
      {
        code: read("features/stream/stream-player.tsx"),
        filename: file("features/stream/stream-player.tsx"),
      },
      // A sibling used by another component is not an exclusive child.
      {
        code: read("features/payments/payment-summary.tsx"),
        filename: file("features/payments/payment-summary.tsx"),
      },
    ],
    invalid: [
      {
        code: read("features/blog/BlogPage.tsx"),
        filename: file("features/blog/BlogPage.tsx"),
        errors: [
          {
            message: `This component has exclusive child component(s) BlogHeader; nest it in a folder named after it inside src/features/blog/. ${DOC}`,
          },
        ],
      },
    ],
  });
});
