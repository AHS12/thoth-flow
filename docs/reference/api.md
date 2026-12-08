---
title: 'API reference: options, callbacks and instance methods'
sidebar:
  label: API reference
description: Options, callbacks and instance methods.
---

## Options

Accepted by `mount()`, `<ThothFlow>` in every framework, and `<thoth-flow>`.

| Option | Type | Default | |
| --- | --- | --- | --- |
| `nodes` | `FlowNode[]` | required | |
| `edges` | `FlowEdge[]` | required | |
| `nodeTypes` | `Record<string, NodeRenderer>` | required | See [Node renderers](/concepts/node-renderers/) |
| `edgeTypes` | `Record<string, EdgeRenderer>` | required | `default` is used for edges without a matching type |
| `defaultViewport` | `{ x, y, zoom }` | | Read once, at mount |
| `fitView` | `boolean` | `true` | Fit all nodes at mount when there is no `defaultViewport` |
| `minZoom` / `maxZoom` | `number` | `0.01` / `2` | |
| `panOnDrag` | `boolean` | `true` | |
| `selectionOnDrag` | `boolean` | `false` | Box-select on plain drag when `panOnDrag` is off |
| `nodesDraggable` | `boolean` | `true` | |
| `nodesConnectable` | `boolean` | `true` | |
| `elementsSelectable` | `boolean` | `true` | |
| `zoomOnDoubleClick` | `boolean` | `true` | |
| `zoomOnScroll` | `boolean` | `true` | When `false` the wheel scrolls the page; pinch (Ctrl + wheel) still zooms |
| `snapToGrid` / `snapGrid` | `boolean` / `[x, y]` | `false` / `[15, 15]` | |
| `connectionRadius` | `number` | `20` | How close a dragged connection must come to a handle |
| `selectionMode` | `"props" \| "internal"` | `"props"` | See [selection modes](/concepts/nodes-and-edges/#selection-modes) |
| `boxSelectionMode` | `"full" \| "partial"` | `"full"` | Whether the selection box must contain a node or only touch it |
| `nodeDragThreshold` | `number` | `3` | Pointer travel in px before pressing a node becomes a drag |
| `autoPanOnNodeDrag` / `autoPanOnConnect` / `autoPanOnSelect` | `boolean` | `true` | Scroll the view when the gesture nears the edge. See [auto-pan](/concepts/interaction/#auto-pan) |
| `autoPanSpeed` | `number` | `15` | Fastest auto-pan, px per frame |
| `panOnScroll` | `boolean` | `false` | Wheel and trackpad scroll pan; pinch still zooms |
| `panOnScrollMode` / `panOnScrollSpeed` | `"free" \| "vertical" \| "horizontal"` / `number` | `"free"` / `0.5` | |
| `zoomOnPinch` | `boolean` | `true` | |
| `selectionKeyCode` | `KeyCode \| null` | `"Shift"` | See [modifier keys](/concepts/interaction/#modifier-keys) |
| `multiSelectionKeyCode` | `KeyCode \| null` | `["Meta", "Control"]` | |
| `panActivationKeyCode` | `KeyCode \| null` | `"Space"` | |
| `zoomActivationKeyCode` | `KeyCode \| null` | `["Meta", "Control"]` | |
| `deleteKeyCode` | `KeyCode \| null` | `["Backspace", "Delete"]` | See [deleting](/concepts/interaction/#deleting) |
| `edgeLabelMinZoom` | `number` | `0.3` | Edge labels and renderer decorations are skipped below this zoom |
| `background` | `{ gap?, size?, color } \| null` | none | Dot grid behind the canvas |
| `minimap` | `boolean \| MiniMapOptions` | off | Overview of the whole diagram in a corner. See [Minimap](/concepts/minimap/) |
| `controls` | `boolean \| ControlsOptions` | off | Zoom, fit view and lock buttons. See [Controls](/concepts/controls/) |
| `renderer` | `"webgl2" \| "canvas2d"` | `"webgl2"` | GPU by default, with an automatic Canvas 2D fallback; `"canvas2d"` forces the fallback. Read once, at mount. See [GPU and the Canvas 2D fallback](/concepts/gpu-fallback/) |

## Callbacks

Same names and arguments as XY Flow: `onNodesChange`, `onEdgesChange`, `onSelectionChange`, `onConnect`, `onNodeClick`, `onNodeDoubleClick`, `onNodeDragStart`, `onNodeDrag`, `onNodeDragStop`, `onNodeMouseEnter`, `onNodeMouseMove`, `onNodeMouseLeave`, `onNodeContextMenu`, `onEdgeClick`, `onEdgeMouseEnter`, `onEdgeMouseLeave`, `onEdgeContextMenu`, `onPaneClick`, `onPaneContextMenu`, `onPaneMouseMove`, `onViewportChange`, `onInit`, `onBeforeDelete`, `onNodesDelete`, `onEdgesDelete`, `onDelete`. See [deleting](/concepts/interaction/#deleting).

`onNodeClick`, `onNodeDoubleClick`, `onNodeContextMenu`, `onNodeMouseEnter` and `onNodeMouseMove` also get a third argument, `{ x, y, region }`: where on the node the pointer is, and the renderer's `hitRegion` name for it. See [which part of a node was clicked](/concepts/interaction/#which-part-of-a-node-was-clicked).

Thoth Flow adds:

| Callback | Called |
| --- | --- |
| `onFallback(error)` | When WebGL2 could not start or its context was lost for good, and the canvas switched to Canvas 2D |
| `onError(error)` | When nothing can draw: neither WebGL2 nor Canvas 2D started |
| `onFrame(stats)` | After every drawn frame, with node counts, frame time and the `renderer` in use |
| `onEdgeControlDrag(drag)` | While a control point from an edge renderer's `controls` is dragged |
| `onInteractiveChange(interactive)` | When the [controls](/concepts/controls/) lock button is pressed |

## Instance

From `mount()`'s return value, a ref, `onInit`, or `useThothFlow()`:

| Method | |
| --- | --- |
| `getNodes()` / `getNode(id)` / `getEdges()` / `getEdge(id)` | Current data |
| `getViewport()` / `setViewport(viewport, { duration })` / `getZoom()` | |
| `fitView({ nodes, padding, minZoom, maxZoom, duration })` | |
| `setCenter(x, y, { zoom, duration })` | Centre the view on a flow point |
| `fitBounds(rect, { padding, duration })` | Fit a flow rectangle into the view |
| `getNodesBounds(nodes?)` | Bounding box of the nodes (all visible ones when omitted), measured by their renderers |
| `getIntersectingNodes(nodeOrRect, partially = true)` / `isNodeIntersecting(nodeOrRect, rect, partially = true)` | Overlap queries, answered from the spatial index |
| `deleteElements({ nodes, edges })` | Delete through the same path as the Delete key; resolves with `{ deletedNodes, deletedEdges }` |
| `zoomIn()` / `zoomOut()` / `zoomTo(zoom)` | Each takes `{ duration }` |
| `screenToFlowPosition(point)` / `flowToScreenPosition(point)` | |
| `setSelection({ nodes, edges })` / `getSelection()` | Ids |
| `setNodePositionOverrides(map \| null)` | Show nodes elsewhere until the next `nodes` update |
| `toPng(options)` / `toSvg(options)` | Export the whole diagram |
| `redraw()` | Draw again after something a renderer's `version()` reads changed |
| `getStats()` | Last frame's statistics |
| `getRenderer()` | `"webgl2"`, `"canvas2d"` after a fallback, or `null` before the canvas starts |

`mount()`'s handle also has `update(options)`, `destroy()`, `element`, `overlay`, `viewportLayer` and `ready`.

## Helpers

`applyNodeChanges`, `applyEdgeChanges`, `addEdge`, `parseColor`, `withAlpha`, `measureText`, `fitText`, `wrapText`, `detectGpuSupport`.

Graph utilities, with XY Flow's names: `getIncomers`, `getOutgoers`, `getConnectedEdges`, `getNodesBounds`, `getViewportForBounds`, `reconnectEdge`, `isNode`, `isEdge`. They are pure functions over node and edge arrays. `getNodesBounds(nodes, measure?)` uses each node's `width` / `height` unless `measure` supplies a size; on a mounted canvas, `instance.getNodesBounds()` uses the sizes the renderers measured.

Edge geometry: `smoothStepGeometry`, `stepGeometry`, `straightGeometry`, `bezierGeometry`, `simpleBezierGeometry`, `edgePathGeometry(type, input)`. See [Edge paths](/concepts/edges/).

For wrapper authors: `FLOW_OPTION_KEYS` (every option `update()` reacts to) and `FLOW_CALLBACK_KEYS`. See [Writing your own wrapper](/frameworks/custom-wrapper/).
