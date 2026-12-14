import path from "node:path";
import ts from "typescript";
import { segmentsOf } from "../project/ccf";
import { resolveSpecifier, type ProjectIndex } from "../project/index";
import { getProjectIndex } from "../project/load-project";
import { moduleDependencies, serverSupportModules } from "../project/server-support-modules";
import { projectRule, type ProjectRule } from "./project-rule";

const SUPPORT_FOLDERS = new Set(["constants", "types", "schemas"]);

export const importThroughIndex: ProjectRule = {
  meta: {
    schema: [],
    type: "problem",
    docs: {
      description: "Enforce public configuration and support barrels and direct sibling constants imports.",
    },
  },
  create(context, project) {
    if (!project) return {};
    const filename = path.resolve(context.filename);
    const sourceRoot = project.sourceRoot;
    const importerSegments = segmentsOf(filename, sourceRoot);
    const serverModulesCache = new Map<string, Set<string>>();
    return {
      Program(node) {
        const source = ts.createSourceFile(filename, context.sourceCode.text, ts.ScriptTarget.Latest, true);
        for (const { specifier, runtime } of moduleDependencies(source)) {
          const target = resolveSpecifier(filename, specifier, project);
          if (!target) continue;
          const targetSegments = segmentsOf(target, sourceRoot);
          const isConfigModuleTarget = targetSegments[0] === "config" && targetSegments.length >= 3;
          const isSameConfigModule = importerSegments[0] === "config" && importerSegments[1] === targetSegments[1];
          const isConfigModuleEntry = targetSegments.length === 3 && path.basename(target) === "index.ts";
          if (isIndexEntry(target) && indexDependsOn(target, filename, project)) {
            context.report({
              node,
              message: `Importing "${specifier}" creates a circular dependency through its index.ts entry point. Import the dependency directly. See the next-codebase-guide exports and imports rule.`,
            });
            continue;
          }
          if (isConfigModuleTarget && !isSameConfigModule && !isConfigModuleEntry) {
            context.report({
              node,
              message: `Import configuration modules through @/${targetSegments.slice(0, 2).join("/")} instead of "${specifier}". See the next-codebase-guide configuration rule.`,
            });
            continue;
          }

          const supportFolderIndex = targetSegments.findIndex((segment) => SUPPORT_FOLDERS.has(segment));
          if (supportFolderIndex < 0) continue;

          const supportFolder = targetSegments[supportFolderIndex];
          const folderIndex = targetSegments.slice(0, supportFolderIndex + 1);
          const candidateGroup = targetSegments[supportFolderIndex + 1];
          const groupDirectory = candidateGroup ? path.join(sourceRoot, ...folderIndex, candidateGroup) : undefined;
          const indexedGroup =
            groupDirectory !== undefined &&
            targetSegments.length > supportFolderIndex + 2 &&
            project.files.has(path.join(groupDirectory, "index.ts"));
          const entryFolder = indexedGroup && candidateGroup ? [...folderIndex, candidateGroup] : folderIndex;
          const supportDirectory = path.join(sourceRoot, ...entryFolder);

          let serverModules = serverModulesCache.get(supportDirectory);
          if (!serverModules) {
            serverModules = serverSupportModules(supportDirectory, project);
            serverModulesCache.set(supportDirectory, serverModules);
          }
          const serverTarget = serverModules.has(path.basename(target).replace(/\.[cm]?[jt]sx?$/u, ""));
          const serverEntry = path.basename(target) === "server.ts" && targetSegments.length === entryFolder.length + 1;
          const withinSameSupportFolder =
            importerSegments.length > entryFolder.length &&
            entryFolder.every((segment, index) => importerSegments[index] === segment);
          if (serverEntry) continue;
          if (serverTarget) {
            // Type-only references are erased and cannot introduce a server runtime dependency.
            if (!runtime || withinSameSupportFolder) continue;
            context.report({
              node,
              message: `Import server-only support modules through @/${entryFolder.join("/")}/server instead of "${specifier}". See the next-codebase-guide exports and imports rules.`,
            });
            continue;
          }
          if (path.basename(target).startsWith("index.")) {
            if (supportFolder === "constants" && withinSameSupportFolder) {
              context.report({
                node,
                message:
                  `Import sibling constants directly instead of through "${specifier}" to avoid circular barrel imports. ` +
                  "See the next-codebase-guide constants rule.",
              });
            }
            continue;
          }
          if (withinSameSupportFolder) continue;
          // Enforcing a public barrel must not create the very cycle this rule forbids.
          // Evaluate the candidate entry, even though the current import is direct.
          const entry = path.join(supportDirectory, "index.ts");
          if (project.files.has(entry) && indexDependsOn(entry, filename, project)) continue;
          const expected = `@/${entryFolder.join("/")}`;
          context.report({
            node,
            message:
              `Import support files through ${expected} instead of "${specifier}". ` +
              "See the next-codebase-guide exports and imports rules.",
          });
        }
      },
    };
  },
};

const isIndexEntry = (file: string): boolean => /^index\.[cm]?[jt]sx?$/u.test(path.basename(file));

function indexDependsOn(entry: string, importer: string, project: ProjectIndex): boolean {
  const visited = new Set<string>();
  const pending = [entry];
  while (pending.length > 0) {
    const file = pending.pop();
    if (!file || visited.has(file)) continue;
    if (file === importer) return true;
    visited.add(file);
    for (const dependency of project.modules.get(file)?.imports ?? []) {
      const target = resolveSpecifier(file, dependency.specifier, project);
      if (target && !visited.has(target)) pending.push(target);
    }
  }
  return false;
}

function sourceRootOf(context: { cwd?: string }, filename: string): string {
  const marker = `${path.sep}src${path.sep}`;
  const srcIndex = filename.lastIndexOf(marker);
  if (srcIndex >= 0) return filename.slice(0, srcIndex + marker.length - 1);
  return path.resolve(context.cwd ?? process.cwd(), "src");
}

export const importThroughIndexRule = projectRule(importThroughIndex, (context) =>
  getProjectIndex(sourceRootOf(context, path.resolve(context.filename))),
);
