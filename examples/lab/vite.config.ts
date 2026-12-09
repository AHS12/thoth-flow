import { defineConfig } from "vite";

/**
 * `THOTH_FLOW_ROOT=/path/to/another/checkout` builds the lab against that checkout's
 * built package instead of this one, into `dist-<label>`, to compare two versions with
 * the same scenarios: see "Comparing two versions" on the Benchmarks page.
 */
const other = process.env.THOTH_FLOW_ROOT;

export default defineConfig({
  resolve: other
    ? {
        alias: [
          { find: /^thoth-flow$/, replacement: `${other}/dist/core/index.js` },
          { find: /^thoth-flow\/package\.json$/, replacement: `${other}/package.json` },
        ],
      }
    : {},
  build: { outDir: other ? `dist-${process.env.THOTH_FLOW_LABEL ?? "other"}` : "dist" },
});
