import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    "eslint/pasika/index": "eslint/index.ts",
    "helpers/api-contract": "helpers/api-contract.ts",
    "helpers/cn": "helpers/cn.ts",
    "helpers/http-error": "helpers/http-error.ts",
    "helpers/http-header": "helpers/http-header.ts",
    "helpers/http-method": "helpers/http-method.ts",
    "helpers/zod-fetch": "helpers/zod-fetch.ts",
    "helpers/with-response": "helpers/with-response.ts",
  },
  format: ["esm"],
  outDir: "dist",
  clean: true,
  dts: {
    // tsup injects baseUrl into the dts compiler config; TS 6.0 deprecates
    // baseUrl and errors on it unless ignoreDeprecations is set.
    compilerOptions: {
      ignoreDeprecations: "6.0",
    },
  },
  // The helper entries share one `HttpError`, so they emit it as a shared chunk
  // instead of inlining a copy each. A route's `instanceof` check has to see the
  // class the helper threw, and two copies would always fail it.
  splitting: true,
  minify: false,
  target: "esnext",
  // The pasika presets ship the parser and the ESLint language blocks, so the
  // TypeScript parser and the ESLint language plugins they wire at runtime stay
  // external imports (never inlined). The parser and language plugins are optional peerDependencies: consumers
  // install them as devDependencies only when using pasika/eslint.
  // The helpers' own imports stay external for the same reason: a consumer's zod,
  // clsx, tailwind-merge, and next are the peer installations the helpers run on.
  external: [
    "@typescript-eslint/parser",
    "typescript",
    "@eslint/css",
    // @eslint/css-tree loads package-relative JSON at runtime. Bundling it
    // rewrites that require path relative to pasika/dist and breaks npm installs.
    "@eslint/css-tree",
    "@eslint/json",
    "@eslint/markdown",
    "clsx",
    "tailwind-merge",
    "zod",
    "next",
    "next/server",
  ],
});
