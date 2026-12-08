# thoth-flow

## 0.3.3

### Patch Changes

- 2c676b3: Edge renderers take an `offset` (a number or a per-edge function): how far step and smooth-step paths run straight out of each handle before turning, as XY Flow's `pathOptions.offset`. The default stays 20.

## 0.3.2

### Patch Changes

- 7435d33: - **Static dashed edges.** `EdgeStyle.strokeDasharray: [dash, gap]` (flow units, like SVG `stroke-dasharray`) draws
    an edge as a fixed dashed line on WebGL2 and Canvas 2D and in `toPng()` / `toSvg()`. Unlike the marching
    `dash` overlay it never keeps the canvas redrawing. Arrowheads stay solid; the marching overlay still works on top.
  - **Region on node clicks.** `onNodeClick`, `onNodeDoubleClick` and `onNodeContextMenu` get a third argument,
    `{ x, y, region }`, the same info as the hover callbacks, taken where the press landed (works for touch and pen
    taps with no prior hover). Forwarded by the React, Vue, Svelte and web component wrappers (`event.detail.info`).
  - Dash ends of the marching `dash` overlay are now anti-aliased instead of snapping on and off per pixel.
  - Text on rotated nodes uses the greyscale glyph mask instead of subpixel (LCD) anti-aliasing, which only lines up
    on an unrotated screen and showed colour fringes when turned.

## 0.3.1

- Fix: the Delete key no longer removes nodes or edges that are selected but hidden (`hidden: true`, or an edge
  of a hidden node). `deleteElements()` still deletes exactly what it is given.
- Docs: new "Coming from React Flow" guide; the playground gains switches for edge path shapes, labels,
  arrowheads and the controls panel; README and home page list the 0.3.0 features; the Vue and web component
  pages note that `onBeforeDelete` is a prop / property, not an event.
- Search and sharing: descriptive page titles, a social preview image, structured data, `robots.txt` with the
  sitemap, `llms.txt`, and more npm keywords.
- Tests for the edge path geometry.

## 0.3.0

Everything below is opt-in or keeps 0.2.0's behaviour, except auto-pan and the Delete key, which are on by
default as in XY Flow. With none of the new features in use, frame times and draw counts are the same as
0.2.0 on both renderers (measured at 10,000 nodes).

- **Auto-pan.** Dragging a node, drawing a connection or pulling a selection box near the canvas edge scrolls
  the view, and the dragged item stays under the pointer. `autoPanOnNodeDrag`, `autoPanOnConnect`,
  `autoPanOnSelect` (default `true`) and `autoPanSpeed` (default 15).
- **Delete key.** Backspace or Delete removes the selected nodes and edges (edges of deleted nodes go too) and
  emits `remove` changes, now handled by `applyNodeChanges` / `applyEdgeChanges`. `deleteKeyCode` (`null`
  turns it off), `onBeforeDelete` (sync or async; cancel, confirm or narrow the set), `onNodesDelete`,
  `onEdgesDelete`, `onDelete`, `deletable: false` on nodes and edges, and `instance.deleteElements()`. The key
  only acts after a press inside the canvas and never while typing in a field. **Apps that handle Delete
  themselves should pass `deleteKeyCode={null}` or move that logic into `onBeforeDelete`.**
- **Configurable keys:** `selectionKeyCode`, `multiSelectionKeyCode`, `panActivationKeyCode` (Space-drag pans,
  new) and `zoomActivationKeyCode`. Defaults match 0.2.0. `KeyCode` is exported.
- **Trackpad panning:** `panOnScroll`, `panOnScrollMode`, `panOnScrollSpeed`, `zoomOnPinch`. Off by default.
- **Edge paths:** `step`, `straight`, `bezier` and `simplebezier` next to `smoothstep` (still the default), via
  an edge renderer's `path` (and `curvature`) or an edge `type` named after the shape. New geometry exports:
  `stepGeometry`, `straightGeometry`, `bezierGeometry`, `simpleBezierGeometry`, `edgePathGeometry`.
- **Arrowheads:** `markerStart` / `markerEnd` with `"arrow"`, `"arrowclosed"` or `{ type, color, width, height,
  strokeWidth }`. A new filled-triangle primitive draws closed arrows on WebGL2, Canvas 2D and in `toSvg()`.
- **Edge labels:** `label`, `labelStyle`, `labelShowBg`, `labelBgStyle`, `labelBgPadding`,
  `labelBgBorderRadius`, drawn on the canvas through the same cached path as node text.
- **Hidden nodes and edges** (`hidden: true`), filtered when the data changes, not per frame.
- **Controls panel:** `controls` option (zoom in, zoom out, fit view, lock) and `onInteractiveChange`.
- **Box selection:** `boxSelectionMode: "partial"` selects nodes the box touches.
- **Dragging:** `nodeDragThreshold`, and node `dragHandle` naming a renderer `hitRegion`.
- **Instance:** `setCenter`, `fitBounds`, `getNodesBounds`, `getIntersectingNodes`, `isNodeIntersecting`,
  `deleteElements`.
- **Graph utilities:** `getIncomers`, `getOutgoers`, `getConnectedEdges`, `getNodesBounds`,
  `getViewportForBounds`, `reconnectEdge`, `isNode`, `isEdge`.
- `edgeLabelMinZoom` is now an option (default 0.3).
- Node drags now follow the pointer in flow space, so they stay correct when the view moves mid-drag.
- For wrapper authors: `FLOW_OPTION_KEYS` and `FLOW_CALLBACK_KEYS`. The React and Svelte wrappers now forward
  every option and callback from these lists.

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
