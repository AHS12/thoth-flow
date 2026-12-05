# thoth-flow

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
