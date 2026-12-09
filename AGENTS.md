# Thoth Flow agent guide

Thoth Flow is a single npm package (`thoth-flow`): a WebGL2 node/edge canvas with a Canvas 2D fallback and an
XY Flow-shaped API, for React, Vue, Svelte and plain JavaScript. It is an independent, published library with
its own users: design every change for any graph tool, not for one app. ThothBlueprint is one user among
many; it takes new versions from npm like everyone else.

## Layout

- `src/core`: engine and framework-free API (`mount()`, types, helpers). No framework imports here.
- `src/react`, `src/vue`, `src/svelte`, `src/element`: thin wrappers over `mount()`. They import the core as
  `"thoth-flow"` (kept external in the build), never by relative path, so every entry shares one engine.
- `tests/`: Vitest unit tests for pure helpers (`changes`, `graph`, `path`, `svg`, `color`).
- `examples/*`: private demo apps, all rendering the scene in `examples/shared`.
- `docs/`: documentation pages (Markdown). `website/`: Astro Starlight shell; never published to npm.
- `plans.local/`, `reports.local/`: git-ignored working notes (release plans, XY Flow parity roadmap).

## Following XY Flow, our way

- **Same API names.** Keep prop, callback and method names aligned with `@xyflow/react` where the concept
  exists, so people can find features and migrate.
- **Own implementation.** Parity means the same names and the same look, not the same algorithms. When a
  faster approach for the GPU or Canvas 2D path exists, or a better behaviour, use it, and record the
  difference in `docs/reference/xy-flow-differences.md`.
- **Extensions are welcome** when they fall out of how the engine works. Mark them as Thoth Flow-only in the docs.
- Visual quality must match XY Flow's HTML rendering; judge changes side by side, not only by frame time.

## Rules

- A feature belongs in the core first; wrappers only forward options, events and children.
- Every feature works on both renderers (WebGL2 and Canvas 2D) and in every wrapper (React, Vue, Svelte,
  `<thoth-flow>`).
- **Performance:** nothing new in the idle frame; do work when data or positions change and cache it, not
  per frame; a diagram that does not use a feature pays nothing for it. Compare `pnpm bench` before and
  after engine changes.
- **Compatibility:** the package has real users. Within a minor version, changes are additive: no default
  changes and no renamed or removed API. Breaking changes need a changeset that says so and a migration note.
- Every framework is an optional peer dependency. Do not add runtime dependencies to the package.
- New public API needs a docs page update in `docs/` and a changeset (`pnpm changeset`).

## Commands (Node 24, pnpm)

- `pnpm check`: type-check, lint, unit tests, build, publint and attw. Run before finishing.
- `pnpm run examples:build`, `pnpm run docs:build`: build the examples and the site (needs `pnpm build` first).
- `pnpm bench` (`--all`, `--scenarios=a,b`, `--frames=N`, `--publish`, `--lab=<dir> --label=<name>`): the performance lab in the local Chrome or Edge;
  results go to `bench-results/` (git-ignored). Scenarios live in `examples/shared/src/lab`; `--publish` updates the
  website's Benchmarks page. Run it before and after engine changes.
- Browser-check behaviour changes in the examples (`pnpm --filter @examples/<name> dev`), on WebGL2 and on
  the Canvas 2D fallback.
