---
title: Installation
description: Install Thoth Flow and check browser support.
---

```sh
npm install thoth-flow
# or: pnpm add thoth-flow / yarn add thoth-flow / bun add thoth-flow
```

There is nothing else to install. React, Vue and Svelte are optional peer dependencies: the one your app already has is used.

## Requirements

- An ES module bundler (Vite, webpack 5, Rollup, esbuild, Next.js, Nuxt, SvelteKit, Angular CLI). The package ships ES modules only.
- A browser with WebGL2: Chrome and Edge 56+, Firefox 51+, Safari 15+. Devices without it, or with software-only WebGL, get an `onError` call so you can show something else; see [GPU fallback](/concepts/gpu-fallback/).
- The canvas fills its parent, so the parent element needs a height.

## Server rendering

The canvas only runs in the browser. The components render an empty container on the server and start drawing after hydration. The React entry is marked `"use client"`, so it can be imported straight from a Next.js App Router page.
