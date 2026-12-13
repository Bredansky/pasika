import path from "node:path";
import { buildProjectIndex } from "../project/index";
import { describe, ruleTester } from "../rule-tester";
import { enforceBarrelExports } from "./enforce-barrel-exports";
import { projectRule } from "./project-rule";

const root = path.resolve("/__pasika_fixture__", "src");
const files = new Map<string, string>();

function createNestedComponentFolder(): string {
  const componentDir = path.join(root, "blog", "BlogPage");

  files.set(path.join(componentDir, "BlogPage.tsx"), "export function BlogPage() { return <main />; }\n");
  files.set(path.join(componentDir, "blog-header.tsx"), "export function BlogHeader() { return <header />; }\n");
  return componentDir;
}

const componentDir = createNestedComponentFolder();
const barrel = path.join(componentDir, "index.ts");

/** A kebab folder holding a dumb component: the barrel must re-export the
 * component's PascalCase name, not the folder name. */
function createKebabComponentFolder(): string {
  const milestoneDir = path.join(root, "blog", "milestone");

  files.set(path.join(milestoneDir, "milestone.tsx"), "export function Milestone() { return <section />; }\n");
  return milestoneDir;
}

const kebabComponentDir = createKebabComponentFolder();
const kebabBarrel = path.join(kebabComponentDir, "index.ts");

function createLocallyExportedComponentFolder(): string {
  const carouselDir = path.join(root, "shared", "carousel");

  files.set(
    path.join(carouselDir, "carousel.tsx"),
    "function Carousel() { return <section />; }\nexport { Carousel };\n",
  );
  files.set(path.join(carouselDir, "carousel-item.tsx"), "export function CarouselItem() { return <article />; }\n");
  return carouselDir;
}

const locallyExportedComponentDir = createLocallyExportedComponentFolder();
const locallyExportedBarrel = path.join(locallyExportedComponentDir, "index.ts");

const index = buildProjectIndex(root, files);
const enforceBarrelExportsRule = projectRule(enforceBarrelExports, () => index);

void describe("A nested component folder's `index.ts` MUST export only the nested component, and any file needed outside that folder MUST move to the CCF of its consumers.", () => {
  ruleTester.run("enforce-barrel-exports", enforceBarrelExportsRule, {
    valid: [
      { code: 'export { BlogPage } from "./BlogPage";', filename: barrel },
      // A kebab folder (dumb component) re-exports the component's PascalCase
      // name; the folder name "milestone" must not be demanded.
      { code: 'export { Milestone } from "./milestone";', filename: kebabBarrel },
    ],
    invalid: [
      {
        code: 'export { BlogPage } from "./BlogPage";\nexport { BlogHeader } from "./blog-header";',
        filename: barrel,
        errors: [
          {
            message:
              'index.ts must not re-export nested internals: BlogHeader. Only "BlogPage" may be re-exported. ' +
              "See docs/next-codebase-guide/rules/folder-nesting-rule.md",
          },
        ],
      },
      {
        code: 'export { BlogHeader } from "./blog-header";',
        filename: barrel,
        errors: [
          {
            message:
              'index.ts in "BlogPage/" must re-export "BlogPage". ' +
              "See docs/next-codebase-guide/rules/folder-nesting-rule.md",
          },
        ],
      },
      {
        code: 'export { Carousel } from "./carousel";\nexport { CarouselItem } from "./carousel-item";',
        filename: locallyExportedBarrel,
        errors: [
          {
            message:
              'index.ts must not re-export nested internals: CarouselItem. Only "Carousel" may be re-exported. ' +
              "See docs/next-codebase-guide/rules/folder-nesting-rule.md",
          },
        ],
      },
    ],
  });
});
