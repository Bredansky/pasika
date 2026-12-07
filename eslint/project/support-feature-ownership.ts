import path from "node:path";
import { isTestConsumer, type ProjectIndex } from "./index";

/**
 * Assign production use to its feature, including the feature owning an app
 * route and the chain of root support modules it uses. Tests never assign
 * ownership. Multiple features (or a shared/non-feature consumer) cannot be
 * moved into a single feature.
 */
export function supportFeatureOwner(
  consumers: Iterable<string>,
  index: ProjectIndex,
  rootSupportFolders: ReadonlySet<string>,
): string | undefined {
  const features = new Set<string>();
  const visited = new Set<string>();
  const usage = new Set<"app" | "shared">();

  const visit = (consumer: string): void => {
    if (isTestConsumer(consumer) || visited.has(consumer)) return;
    visited.add(consumer);
    const segments = path.relative(index.sourceRoot, consumer).split(path.sep);
    if (segments[0] === "features" && segments[1]) {
      features.add(segments[1]);
      return;
    }
    if (segments[0] === "app") {
      usage.add("app");
      // Route groups and parallel route slots do not identify a feature.
      const route = segments.slice(1).filter((part) => !/^\(.+\)$/.test(part) && !part.startsWith("@"));
      if (route[0] === "api") route.shift();
      const feature = route.find((part) => !part.startsWith("[") && !part.includes("."));
      if (feature) features.add(feature);
      // Root layout and other global app entrypoints serve multiple features.
      else usage.add("shared");
      return;
    }
    if (rootSupportFolders.has(segments[0] ?? "")) {
      const callers = [...(index.consumers.get(consumer) ?? [])].filter((file) => !isTestConsumer(file));
      if (callers.length === 0) {
        usage.add("shared");
        return;
      }
      for (const caller of callers) visit(caller);
      return;
    }
    // Shared, compositions, configuration and other layers are not owned by a
    // specific feature on the basis of their location.
    usage.add("shared");
  };
  for (const consumer of consumers) visit(consumer);
  // Ordinary feature-only consumers continue to use direct CCF so nested
  // component placement is not widened to the feature root.
  if (!usage.has("app") || usage.has("shared") || features.size > 1) return undefined;
  return features.size === 1 ? [...features][0] : undefined;
}
