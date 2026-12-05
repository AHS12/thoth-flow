# thoth-flow

## 0.2.0

- **Canvas 2D fallback.** WebGL2 stays the default. When WebGL2 cannot start, or the GPU context is lost
  and does not come back, the canvas switches to a Canvas 2D renderer by itself and keeps the viewport and
  selection. It draws the same scene from the same data, with the same text; only very large detailed views
  are slower. Nothing in your code has to change.
- New `onFallback(error)` callback (`@fallback` in Vue, `fallback` event on `<thoth-flow>`) when the
  fallback takes over. `onError` now only fires when neither renderer can start.
- New `renderer: "webgl2" | "canvas2d"` option (default `"webgl2"`) to force the fallback for testing.
- `getRenderer()` on the instance and `stats.renderer` in `onFrame` report which renderer is drawing.
- `WebGL2UnavailableError` is exported from the core entry.
- **Minimap.** New `minimap` option (`true` or `{ position, width, height, nodeColor, maskColor, pannable, zoomable, ... }`),
  off by default, in every framework and on `<thoth-flow>`. Click or drag on it to move the view, wheel to zoom. Nodes use
  their renderer's `lodColor` unless `nodeColor` is given. `MiniMapOptions` is exported.
- Destroying a canvas now releases its WebGL context straight away instead of waiting for garbage collection, so apps
  that mount and unmount many canvases no longer run into the browser's limit on live WebGL contexts.

## 0.1.0

First public release.

- WebGL2 node and edge canvas with an XY Flow-shaped API: the same node, edge, change and connection
  shapes, prop and callback names, and `applyNodeChanges`, `applyEdgeChanges` and `addEdge`.
- Node and edge renderers drawn from cached display lists, with crisp text, level-of-detail chips for
  tiny nodes, selection, dragging, box selection, connections, resizing, snapping, edge control points
  and animated edge dashes.
- `mount()` for plain JavaScript, plus `thoth-flow/react`, `thoth-flow/vue`, `thoth-flow/svelte` and the
  `<thoth-flow>` web component (`thoth-flow/element`).
- `toPng()` / `toSvg()` export, `detectGpuSupport()`, and `onError` instead of a crash when WebGL2 is
  unavailable or the context is lost.
- `zoomOnScroll` option, so a canvas embedded in a page can let the wheel scroll the page.
