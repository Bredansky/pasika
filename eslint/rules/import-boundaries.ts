/**
 * ESLint rule: pasika/import-boundaries
 *
 * Enforces the import conventions from the "Exports and Imports Rule":
 *  - Same-layer imports within the current directory or its direct parent use relative paths,
 *    except imports between two different support folders, which use the @/* alias.
 *  - Cross-layer imports and imports requiring two or more parent traversals use the @/* alias.
 *  - Layer boundary enforcement (app → compositions → features → shared → root).
 *
 * @see docs/next-codebase-guide/rules/exports-and-imports-rule.md
 */
import path from "node:path";
import { SUPPORT_FOLDERS, hasComponentOwner, hasExactEntry } from "../project/ccf";
import { resolveSpecifier, type ProjectIndex } from "../project/index";
import { sourceRootOf } from "./project-root";
import { projectRule, type ProjectRule } from "./project-rule";

const rootSupportFolders = new Set(["config", "constants", "hooks", "locales", "schemas", "types", "utils"]);
const architecturalLayers = new Set(["app", "compositions", "features", "shared"]);
const moduleExtensions = new Set([".cjs", ".cts", ".js", ".jsx", ".mjs", ".mts", ".ts", ".tsx"]);
const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const styleExtensions = new Set([".css", ".less", ".sass", ".scss"]);
const serverModuleSuffix = ".server";

function resolveSourceImport(sourceRoot: string, filename: string, importPath: string): string | undefined {
  if (importPath.startsWith("@/")) {
    return path.resolve(sourceRoot, importPath.slice(2));
  }

  if (importPath.startsWith(".")) {
    return path.resolve(path.dirname(filename), importPath);
  }

  return undefined;
}

function sourceSegments(sourceRoot: string, absolutePath: string): string[] | undefined {
  const relativePath = path.relative(sourceRoot, absolutePath);

  if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    return undefined;
  }

  return relativePath.split(path.sep);
}

function isWithin(root: string, candidate: string): boolean {
  const relativePath = path.relative(root, candidate);
  return relativePath === "" || (!relativePath.startsWith("..") && !path.isAbsolute(relativePath));
}

/** Component folders containing a target, nearest first. */
function componentFolderAncestors(targetFile: string, index: ProjectIndex): string[] {
  const sourceRoot = index.sourceRoot;
  const folders: string[] = [];
  let current = path.dirname(targetFile);

  while (current !== sourceRoot && isWithin(sourceRoot, current)) {
    const folderName = path.basename(current);
    if (hasComponentOwner(index, current, folderName) && hasExactEntry(index, current, "index.ts")) {
      folders.push(current);
    }

    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }

  return folders;
}

/** The relative form of an import, always prefixed so it reads as a path. */
function relativeSpecifier(filename: string, resolvedPath: string): string {
  const relativePath = path.relative(path.dirname(filename), resolvedPath).split(path.sep).join("/");
  return relativePath.startsWith(".") ? relativePath : `./${relativePath}`;
}

/** The `@/*` form of an import. */
function aliasSpecifier(sourceRoot: string, resolvedPath: string): string {
  return `@/${(sourceSegments(sourceRoot, resolvedPath) ?? []).join("/")}`;
}

function parentTraversalCount(specifier: string): number {
  return specifier.split("/").filter((segment) => segment === "..").length;
}

/** The five architectural layers; support folders belong to the root layer. */
function layerOf(sourceRoot: string, absolutePath: string): string | undefined {
  const firstSegment = sourceSegments(sourceRoot, absolutePath)?.[0];
  if (!firstSegment) return undefined;
  return architecturalLayers.has(firstSegment) ? firstSegment : "root";
}

/**
 * The support folder that directly owns a path, when one of its segments ends
 * in a support folder name. Both directory imports ("../schemas") and files
 * inside a support folder resolve to the same folder.
 */
function isSupportFolderName(name: string, index: number): boolean {
  return SUPPORT_FOLDERS.has(name) || (index === 0 && rootSupportFolders.has(name));
}

function supportFolderOf(absolutePath: string, sourceRoot: string): string | undefined {
  const segments = sourceSegments(sourceRoot, absolutePath);
  if (!segments || segments.length === 0) return undefined;

  const lastIndex = segments.length - 1;
  const lastSegment = segments[lastIndex];
  if (lastSegment !== undefined && isSupportFolderName(lastSegment, lastIndex)) return segments.join("/");

  if (segments.length < 2) return undefined;
  const ownerIndex = segments.length - 2;
  const ownerSegment = segments[ownerIndex];
  return ownerSegment !== undefined && isSupportFolderName(ownerSegment, ownerIndex)
    ? segments.slice(0, -1).join("/")
    : undefined;
}

/** Imports between two different support folders always use the @/* alias. */
function crossesSupportFolders(filename: string, resolvedPath: string, sourceRoot: string): boolean {
  const importerFolder = supportFolderOf(filename, sourceRoot);
  const importedFolder = supportFolderOf(resolvedPath, sourceRoot);
  return importerFolder !== undefined && importedFolder !== undefined && importerFolder !== importedFolder;
}

/** Only nearby imports within the same architectural layer use relative paths. */
function prefersRelative(filename: string, resolvedPath: string, sourceRoot: string): boolean {
  return (
    layerOf(sourceRoot, filename) === layerOf(sourceRoot, resolvedPath) &&
    parentTraversalCount(relativeSpecifier(filename, resolvedPath)) <= 1 &&
    !crossesSupportFolders(filename, resolvedPath, sourceRoot)
  );
}

export const importBoundaries: ProjectRule = {
  meta: {
    schema: [],
    type: "problem",
  },
  create(context, index) {
    const filename = context.filename;
    const sourceRoot = index?.sourceRoot ?? sourceRootOf(context);

    if (!filename) {
      return {};
    }

    function reportImport(source: { type: string; value?: unknown }): void {
      if (typeof source.value !== "string") {
        return;
      }

      const importPath = source.value;
      const resolvedModule = index && resolveSpecifier(filename, importPath, index);

      if (index && resolvedModule) {
        for (const componentFolder of componentFolderAncestors(resolvedModule, index)) {
          if (isWithin(componentFolder, filename)) continue;

          const componentEntry = path.join(componentFolder, "index.ts");
          if (path.resolve(resolvedModule) === path.resolve(componentEntry)) continue;

          const entrySpecifier = prefersRelative(filename, componentFolder, sourceRoot)
            ? relativeSpecifier(filename, componentFolder)
            : aliasSpecifier(sourceRoot, componentFolder);
          const folderLabel = `src/${path.relative(sourceRoot, componentFolder).split(path.sep).join("/")}/`;
          const message = [
            `Do not import "${importPath}" across the ${folderLabel} component boundary;`,
            `outside consumers may import only "${entrySpecifier}".`,
            "Move nested internals to their CCF when they need reuse.",
          ].join(" ");

          context.report({
            node: source,
            message,
          });
          return;
        }
      }

      const resolvedPath = resolveSourceImport(sourceRoot, filename, importPath);

      if (!resolvedPath) {
        return;
      }

      const importer = sourceSegments(sourceRoot, filename);
      const imported = sourceSegments(sourceRoot, resolvedPath);

      if (!importer || !imported || importer.length === 0 || imported.length === 0) {
        return;
      }

      const [importerLayer = "", importerFeature] = importer;
      const [importedLayer = "", importedFeature] = imported;
      const extension = path.extname(importPath);
      const isCodeModule = !extension || moduleExtensions.has(extension) || extension === serverModuleSuffix;
      const isAppLocalStyleImport =
        importerLayer === "app" && importedLayer === "app" && styleExtensions.has(extension);
      const importedIsRootSupport = rootSupportFolders.has(importedLayer);
      const importedIsSameConfig =
        importerLayer === "config" && importedLayer === "config" && importer[1] === imported[1];
      const isAllowed =
        (!isCodeModule && importerLayer === "app" && isAppLocalStyleImport) ||
        (isCodeModule && TEST_FILE.test(filename) && importerLayer === "app" && importedLayer === "app") ||
        (isCodeModule && TEST_FILE.test(filename) && importer.length === 1 && imported.length === 1) ||
        (isCodeModule &&
          importerLayer === "app" &&
          (importedLayer === "compositions" ||
            importedLayer === "features" ||
            importedLayer === "shared" ||
            importedIsRootSupport)) ||
        (isCodeModule &&
          importerLayer === "compositions" &&
          (importedLayer === "compositions" ||
            importedLayer === "features" ||
            importedLayer === "shared" ||
            importedIsRootSupport)) ||
        (isCodeModule &&
          importerLayer === "features" &&
          ((importedLayer === "features" && importerFeature === importedFeature) ||
            importedLayer === "shared" ||
            importedIsRootSupport)) ||
        (isCodeModule && importerLayer === "shared" && (importedLayer === "shared" || importedIsRootSupport)) ||
        (isCodeModule && importer.length === 1 && importedIsRootSupport) ||
        (isCodeModule &&
          rootSupportFolders.has(importerLayer) &&
          importedIsRootSupport &&
          (importerLayer !== "config" || importedLayer !== "config" || importedIsSameConfig));

      if (!isAllowed) {
        context.report({
          node: source,
          message: "This import violates the src layer boundary.",
        });
        // The fix is to move the file, so how the specifier is spelled does not matter yet.
        return;
      }

      const relativeForm = relativeSpecifier(filename, resolvedPath);
      const aliasForm = aliasSpecifier(sourceRoot, resolvedPath);

      if (prefersRelative(filename, resolvedPath, sourceRoot) && importPath.startsWith("@/")) {
        context.report({
          node: source,
          message: `Use "${relativeForm}" instead of "${aliasForm}".`,
        });
        return;
      }

      if (!prefersRelative(filename, resolvedPath, sourceRoot) && importPath.startsWith(".")) {
        context.report({
          node: source,
          message: `Use "${aliasForm}" instead of "${relativeForm}".`,
        });
      }
    }

    return {
      ImportDeclaration(node) {
        reportImport(node.source);
      },
      ExportAllDeclaration(node) {
        reportImport(node.source);
      },
      ExportNamedDeclaration(node) {
        if (node.source) {
          reportImport(node.source);
        }
      },
      ImportExpression(node) {
        reportImport(node.source);
      },
      CallExpression(node) {
        if (node.callee.type === "Identifier" && node.callee.name === "require" && node.arguments[0]) {
          reportImport(node.arguments[0]);
        }
      },
    };
  },
};

export const importBoundariesRule = projectRule(importBoundaries);
