---
title: API reference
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
| `background` | `{ gap?, size?, color } \| null` | none | Dot grid behind the canvas |

## Callbacks

Same names and arguments as XY Flow: `onNodesChange`, `onEdgesChange`, `onSelectionChange`, `onConnect`, `onNodeClick`, `onNodeDoubleClick`, `onNodeDragStart`, `onNodeDrag`, `onNodeDragStop`, `onNodeMouseEnter`, `onNodeMouseMove`, `onNodeMouseLeave`, `onNodeContextMenu`, `onEdgeClick`, `onEdgeMouseEnter`, `onEdgeMouseLeave`, `onEdgeContextMenu`, `onPaneClick`, `onPaneContextMenu`, `onPaneMouseMove`, `onViewportChange`, `onInit`.

Thoth Flow adds:

| Callback | Called |
| --- | --- |
| `onError(error)` | When WebGL2 cannot start, or the context is lost for good |
| `onFrame(stats)` | After every drawn frame, with node counts and frame time |
| `onEdgeControlDrag(drag)` | While a control point from an edge renderer's `controls` is dragged |

## Instance

From `mount()`'s return value, a ref, `onInit`, or `useThothFlow()`:

| Method | |
| --- | --- |
| `getNodes()` / `getNode(id)` / `getEdges()` / `getEdge(id)` | Current data |
| `getViewport()` / `setViewport(viewport, { duration })` / `getZoom()` | |
| `fitView({ nodes, padding, minZoom, maxZoom, duration })` | |
| `zoomIn()` / `zoomOut()` / `zoomTo(zoom)` | Each takes `{ duration }` |
| `screenToFlowPosition(point)` / `flowToScreenPosition(point)` | |
| `setSelection({ nodes, edges })` / `getSelection()` | Ids |
| `setNodePositionOverrides(map \| null)` | Show nodes elsewhere until the next `nodes` update |
| `toPng(options)` / `toSvg(options)` | Export the whole diagram |
| `redraw()` | Draw again after something a renderer's `version()` reads changed |
| `getStats()` | Last frame's statistics |

`mount()`'s handle also has `update(options)`, `destroy()`, `element`, `overlay`, `viewportLayer` and `ready`.

## Helpers

`applyNodeChanges`, `applyEdgeChanges`, `addEdge`, `parseColor`, `withAlpha`, `measureText`, `fitText`, `wrapText`, `smoothStepGeometry`, `detectGpuSupport`.
