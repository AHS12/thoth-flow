---
title: GPU and the Canvas 2D fallback
description: Thoth Flow draws with WebGL2, and falls back to Canvas 2D by itself when there is no usable GPU.
---

Thoth Flow is built for the GPU: every canvas starts with **WebGL2**. When WebGL2 cannot run, it does not stop. It switches to a **Canvas 2D fallback** that draws the same scene on the CPU. Your data still renders, every interaction still works, and nothing in your code changes. It is only slower with very large diagrams.

[Try both in the playground](/playground/): the renderer switch has "WebGL2 · GPU", "Canvas 2D · CPU" and "No GPU (simulated)".

## When the fallback is used

| Situation | Result |
| --- | --- |
| WebGL2 works (almost every desktop and phone) | WebGL2 |
| The browser has no WebGL2, or the GPU is blocked or disabled | Canvas 2D, and `onFallback` is called |
| The GPU context is lost (driver reset) and does not come back within a few seconds | Switches to Canvas 2D in place, keeping the viewport and selection, and calls `onFallback` |
| Neither WebGL2 nor Canvas 2D can start | `onError` is called and nothing is drawn |

A WebGL2 implementation that runs on the CPU (SwiftShader, llvmpipe, WARP) still counts as WebGL2. Chrome no longer turns these on automatically, so on machines without a GPU you will usually get the Canvas 2D fallback instead.

## How it works

The engine does not change. It still culls off-screen nodes, records each node's drawing once, collapses tiny nodes into coloured chips and rasterises text with the browser's font engine. Only the last step differs: WebGL2 draws the frame's primitives in one GPU call, while the fallback replays the same primitives with the 2D canvas API. Both draw the same scene from the same data, with the same text.

What to expect from the fallback:

- Small and medium diagrams, or large ones zoomed in, stay smooth.
- Zoomed far out on thousands of nodes stays usable, because tiny nodes are drawn as chips.
- Thousands of fully detailed nodes on screen at once is where the CPU falls behind the GPU.

## Reacting to it

```ts
mount(container, {
  // ...
  onFallback: (reason) => showNotice('Running without GPU acceleration'),
  onError: (error) => showSomethingElse(error),
})
```

The same callbacks exist in every framework: `onFallback` / `onError` props in React and Svelte, `@fallback` / `@error` in Vue, and `fallback` / `error` events on `<thoth-flow>`.

To see which renderer is running, read `instance.getRenderer()` (`"webgl2"` or `"canvas2d"`) or `stats.renderer` in `onFrame`.

## Forcing the fallback

`renderer: "canvas2d"` skips WebGL2 and starts with the fallback. It is meant for testing and comparison; leave it unset in production so devices with a GPU use it.

```tsx
<ThothFlow renderer="canvas2d" {...props} />
```

## Checking ahead of time

`detectGpuSupport()` tells you before you mount anything whether WebGL2 runs on real GPU hardware:

```ts
import { detectGpuSupport } from 'thoth-flow'

const gpu = detectGpuSupport()
// { available: boolean, reason: 'ok' | 'no-webgl2' | 'software-renderer', renderer: string }
```

ThothBlueprint uses this to choose between Thoth Flow and its XY Flow canvas. With the Canvas 2D fallback, you do not have to: Thoth Flow renders either way.
