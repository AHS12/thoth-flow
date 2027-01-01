# thoth-flow

## 0.5.0

### Minor Changes

- 7e08847: Drawing by hand, with a mouse, pen or finger. Off by default; nothing changes for existing apps.
  
  - **`drawing` option and `onDraw`:** a pen with colour, width, opacity, smoothing and pen pressure. Space, the wheel and two fingers still move the view, and `pointers` picks which devices draw. Works on WebGL2 and Canvas 2D, in React, Vue, Svelte and `<thoth-flow>`.
  - **`strokeToNode` and `strokeRenderer`:** a line becomes a node that can be selected, moved, resized, saved, exported and undone.
  - **Eraser:** `drawing: { tool: "eraser" }`, or the other end of a pen, removes nodes and edges whose renderer is `erasable`. `onBeforeDelete` is asked first.
  - **`hitTest` on node renderers:** for nodes that do not fill their box.
  - The core grows from about 55 KB to 59 KB (minified and gzipped).

## 0.4.2

### Patch Changes

Shapes, pictures, hover state, custom edge routes and edge spacing. Everything is additive: a diagram that uses none of it draws exactly as in 0.4.0. (0.4.1 was not published.)

- **Painter paths** ([#8](https://github.com/AHS12/thoth-flow/issues/8)): `painter.path(d, x, y, w, h, style)` fills and strokes SVG path data, stretched from a `viewBox`, with `fillRule`, `lineJoin`, `lineCap`, `dash` and `preserveAspect`. Also `painter.ellipse()` and `painter.polyline()`.
- **Painter images** ([#9](https://github.com/AHS12/thoth-flow/issues/9)): `painter.image(src, x, y, w, h, { fit, radius, opacity, placeholder })`. Nodes drawing the same source share one texture, which is released when the last one goes. Pictures that cannot be loaded reach `onError` as an `ImageError`, and the canvas keeps running. `instance.loadImages()` loads everything before an export.
- **Edge routes and floating ends** ([#10](https://github.com/AHS12/thoth-flow/issues/10)): an edge renderer's `route()` returns any number of bends, `ends` chooses the attach points (`"floating"` follows the side facing the other node), and edge geometry has `startAngle` and `endAngle`. `onEdgeControlDrag` reports the control's `index`, `x` and `y`.
- **Hover and zoom level in node drawings** ([#11](https://github.com/AHS12/thoth-flow/issues/11)): `state.hovered`, `state.hoveredRegion` and `state.lod` with the renderer's `lodLevels`. A node redraws for them only when its `draw` reads them.
- **Edge spacing** ([#12](https://github.com/AHS12/thoth-flow/issues/12)): the `edgeSpacing` option with `parallel`, `distribute` and `nodeClearance`, and a renderer `offset` of `{ source, target }` for a different run at each end.
- Fix: text on rotated nodes could show stray dots from neighbouring glyphs on WebGL2.
- The core grows from about 38 KB to 55 KB (minified and gzipped).
- Examples: a board per feature (`features.html` in the vanilla example, `?feature=shapes` in React, Vue and Svelte).

## 0.4.0

### Minor Changes

- 3212bfe: XY Flow parity, Tier 2, plus opt-in undo and redo. Everything is additive: no default changes for existing apps.
  
  - **Limits:** `nodeExtent` (a rectangle, or `"viewport"` to keep nodes on screen), node `extent`, and `translateExtent`. A multi-selection stops at a limit as one block.
  - **Controlled viewport:** the `viewport` prop is applied whenever it changes; the user can still pan and zoom in between (`v-model:viewport` in Vue, `bind:viewport` in Svelte).
  - **Connections:** `isValidConnection` (asked once per handle reached), `onConnectStart`, `onConnectEnd`, `connectionMode: "loose"`, `connectOnClick` (on by default), `connectionLineType` and `connectionLineStyle`.
  - **Edge reconnection:** `edgesReconnectable` (off by default), edge `reconnectable`, `reconnectRadius`, `onReconnectStart`, `onReconnect`, `onReconnectEnd`.
  - **Stacking:** edge `zIndex` (negative below every node, positive above), `elevateEdgesOnSelect`, `elevateNodesOnSelect`.
  - **Edge hit area:** edge `interactionWidth`; hit tests check each edge's bounding box first, which makes hovering dense diagrams cheaper.
  - **Uncontrolled mode and data helpers:** `defaultNodes` / `defaultEdges`; instance `setNodes`, `setEdges`, `addNodes`, `addEdges`, `updateNode`, `updateNodeData`, `updateEdge`, `updateEdgeData`, `toObject`. Calls in one task are applied together and reach `onNodesChange` as `add` / `replace` / `remove` changes, which `applyNodeChanges` and `applyEdgeChanges` now handle.
  - **Undo and redo:** `history` (off by default), `undo()`, `redo()`, `canUndo()`, `canRedo()`, `clearHistory()`, `batch(fn)`, `onHistoryChange`, and the `undoKeyCode` / `redoKeyCode` keys. Steps store only what changed.
  - **Backgrounds:** `variant` `"dots"`, `"lines"` or `"cross"`, `gap` as `[x, y]`, `lineWidth`, `offset`, `bgColor`, and arrays to stack several.
  - **Frame stats:** `onFrame` and `getStats()` report `drawCalls` (1 per frame on WebGL2; one per primitive on Canvas 2D).
  - **Panel and NodeToolbar** in React, Vue and Svelte; `createPanel` and `handle.attachNodeToolbar` in the core; `<thoth-flow-panel>` and `<thoth-flow-node-toolbar>` for the web component.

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
