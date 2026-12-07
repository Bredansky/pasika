import path from "node:path";
import { isTestConsumer, type ProjectIndex } from "./index";

/**
 * A root utility's direct feature consumers, or a colocated feature test, can
 * identify its feature-specific implementation. A test alone is not proof:
 * every production path must independently reach that feature's app route
 * through root support adapters or stay in the same feature. A direct app
 * import of the utility remains root usage under the normal CCF.
 */
export function routeAdapterFeatureOwner(
  supportFile: string,
  supportFolder: string,
  consumers: string[],
  index: ProjectIndex,
  supportFolders: ReadonlySet<string>,
): string | undefined {
  const segmentsOf = (file: string): string[] => path.relative(index.sourceRoot, file).split(path.sep);
  if (supportFolder !== "utils" || segmentsOf(supportFile)[0] !== "utils") return undefined;

  const productionConsumers = consumers.filter((consumer) => !isTestConsumer(consumer));
  const directFeatures = new Set(
    productionConsumers
      .map(segmentsOf)
      .filter((segments) => segments[0] === "features")
      .map((segments) => segments[1]),
  );
  if (directFeatures.size > 1) return undefined;

  const featureTests = consumers
    .filter(isTestConsumer)
    .map((consumer) => ({ consumer, segments: segmentsOf(consumer) }))
    .filter(({ segments }) => segments[0] === "features" && segments[1] !== undefined);
  const testFeatures = new Set(featureTests.map(({ segments }) => segments[1]));
  const [directFeature] = directFeatures;
  if (!directFeature && testFeatures.size !== 1) return undefined;
  const featureName = directFeature ?? [...testFeatures][0];
  if (!featureName) return undefined;

  const moduleName = path.parse(supportFile).name;
  const hasColocatedTest = featureTests.some(({ consumer, segments }) => {
    if (segments[1] !== featureName || segments[2] !== "utils") return false;
    return (
      /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(path.basename(consumer)) &&
      path.basename(consumer).replace(/\.(?:test|spec)\.[cm]?[jt]sx?$/, "") === moduleName
    );
  });
  if (!directFeature && !hasColocatedTest) return undefined;

  if (
    productionConsumers.length === 0 ||
    !productionConsumers.some((consumer) => segmentsOf(consumer)[0] === "utils") ||
    // A direct import from src/app is still app usage, even when the route
    // and the test both mention the same feature.
    productionConsumers.some((consumer) => {
      const segments = segmentsOf(consumer);
      return segments[0] !== "utils" && !(segments[0] === "features" && segments[1] === featureName);
    })
  ) {
    return undefined;
  }

  const ownedThroughRootAdapters = (consumer: string, visiting: Set<string>): boolean => {
    const segments = segmentsOf(consumer);
    if (segments[0] === "app") {
      const fileName = path.parse(consumer).name;
      // Only a framework route is an endpoint. An arbitrary module under
      // app/api/<feature>/ is not proof of that feature's production ownership.
      if (segments[1] === "api") return segments[2] === featureName && fileName === "route";
      return segments[1] === featureName && (fileName === "page" || fileName === "layout");
    }
    if (segments[0] === "features") return segments[1] === featureName;
    if (!supportFolders.has(segments[0] ?? "") || visiting.has(consumer)) return false;

    const callers = [...(index.consumers.get(consumer) ?? [])].filter((file) => !isTestConsumer(file));
    if (callers.length === 0) return false;
    const next = new Set(visiting);
    next.add(consumer);
    return callers.every((file) => ownedThroughRootAdapters(file, next));
  };

  return productionConsumers.every((consumer) => ownedThroughRootAdapters(consumer, new Set()))
    ? featureName
    : undefined;
}
