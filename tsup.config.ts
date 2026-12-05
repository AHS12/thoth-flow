import { defineConfig, type Options } from "tsup";

/**
 * One build per entry. The wrappers import the core as "thoth-flow" and keep
 * it external, so an app that uses two entries still loads one engine. The
 * Svelte entry is built separately by `svelte-package` (see package.json).
 */
const shared: Options = {
  format: ["esm"],
  target: "es2022",
  platform: "browser",
  dts: true,
  sourcemap: true,
  treeshake: true,
  splitting: false,
  clean: false,
  external: ["thoth-flow", "react", "react-dom", "react/jsx-runtime", "vue", "svelte"],
};

export default defineConfig([
  { ...shared, entry: { "core/index": "src/core/index.ts" } },
  // "use client" must stay the first statement for Next.js App Router.
  { ...shared, entry: { "react/index": "src/react/index.tsx" }, treeshake: false, banner: { js: '"use client";' } },
  { ...shared, entry: { "vue/index": "src/vue/index.ts" } },
  { ...shared, entry: { "element/index": "src/element/index.ts" } },
]);
