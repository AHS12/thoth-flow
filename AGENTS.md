# Thoth Flow agent guide

Thoth Flow is a single npm package (`thoth-flow`): a WebGL2 node/edge canvas with an XY Flow-shaped API.
It was extracted from ThothBlueprint (`../thoth-blueprint/src/thoth-flow`), which still has its own copy and
does not depend on this package yet.

## Layout

- `src/core`: engine and framework-free API (`mount()`, types, helpers). No framework imports here.
- `src/react`, `src/vue`, `src/svelte`, `src/element`: thin wrappers over `mount()`. They import the core as
  `"thoth-flow"` (kept external in the build), never by relative path, so every entry shares one engine.
- `examples/*`: private demo apps, all rendering the scene in `examples/shared`.
- `docs/`: documentation pages (Markdown). `website/`: Astro Starlight shell; never published to npm.

## Rules

- Keep prop, callback and method names aligned with `@xyflow/react` where the concept exists.
- A feature belongs in the core first; wrappers only forward options, events and children.
- Visual quality must match XY Flow's HTML rendering; judge changes side by side, not only by frame time.
- Every framework is an optional peer dependency. Do not add runtime dependencies to the package.
- New public API needs a docs page update in `docs/` and a changeset (`pnpm changeset`).

## Commands (Node 24, pnpm)

- `pnpm check`: type-check, lint, unit tests, build, publint and attw. Run before finishing.
- `pnpm run examples:build`, `pnpm run docs:build`: build the examples and the site (needs `pnpm build` first).
- Browser-check behaviour changes in the examples (`pnpm --filter @examples/<name> dev`).
