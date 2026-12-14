import path from "node:path";
import { describe, projectFixture, ruleTester } from "../rule-tester";
import { componentNesting } from "./component-nesting";
import { projectRule } from "./project-rule";

const FIXTURE: Record<string, string> = {
  // Nested only because of support files: no exclusive child components.
  "features/blog/BlogPage/index.ts": 'export { BlogPage } from "./BlogPage";\n',
  "features/blog/BlogPage/BlogPage.tsx": "export function BlogPage() { return <div />; }\n",
  "features/blog/BlogPage/hooks/use-blog-filter.ts": "export function useBlogFilter() { return true; }\n",
  "features/blog/listing.tsx":
    'import { BlogPage } from "./BlogPage";\nexport function Listing() { return <BlogPage />; }\n',

  // Nested with an exclusive child component: the nesting is justified.
  "features/orders/OrderCard/index.ts": 'export { OrderCard } from "./OrderCard";\n',
  "features/orders/OrderCard/OrderCard.tsx":
    'import { OrderBadge } from "./order-badge";\nexport function OrderCard() { return <OrderBadge />; }\n',
  "features/orders/OrderCard/order-badge.tsx": "export function OrderBadge() { return <span />; }\n",
  "features/orders/orders-page.tsx":
    'import { OrderCard } from "./OrderCard";\nexport function OrdersPage() { return <OrderCard />; }\n',
};

const root = path.resolve("/__pasika_fixture__");
const index = projectFixture(path.join(root, "src"), FIXTURE);
const rule = projectRule(componentNesting, () => index);

const file = (relativePath: string): string => path.join(root, "src", relativePath);
const read = (relativePath: string): string => FIXTURE[relativePath] ?? "";

const DOC = "See docs/next-codebase-guide/rules/folder-nesting-rule.md";

void describe("A component MUST NOT be nested only because it has support files.", () => {
  ruleTester.run("component-nesting", rule, {
    valid: [
      // A nested folder with an exclusive child component is justified.
      {
        code: read("features/orders/OrderCard/OrderCard.tsx"),
        filename: file("features/orders/OrderCard/OrderCard.tsx"),
      },
    ],
    invalid: [
      {
        code: read("features/blog/BlogPage/BlogPage.tsx"),
        filename: file("features/blog/BlogPage/BlogPage.tsx"),
        errors: [
          {
            message: `This component is nested in src/features/blog/BlogPage/ but its folder has no exclusive child components — only support files. Flatten it back into src/features/blog/. ${DOC}`,
          },
        ],
      },
    ],
  });
});
