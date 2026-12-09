import path from "node:path";

/** Test and mock files do not establish production ownership. */
export function isProductionSource(file: string, root: string): boolean {
  const parts = path.relative(root, file).split(path.sep);
  return !(
    /\.(?:test|spec|mock)\.[^.]+$/.test(path.basename(file)) ||
    parts.some((part) => part === "__tests__" || part === "__mocks__" || part === "mocks")
  );
}
