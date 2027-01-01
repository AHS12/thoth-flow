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
| `nodes` | `FlowNode[]` | | Controlled nodes. Leave out to let the flow keep its own. See [uncontrolled](/concepts/nodes-and-edges/#uncontrolled-let-the-flow-keep-the-data) |
| `edges` | `FlowEdge[]` | | Controlled edges |
| `defaultNodes` / `defaultEdges` | `FlowNode[]` / `FlowEdge[]` | | Starting data when `nodes` / `edges` are not given. Read once |
| `nodeTypes` | `Record<string, NodeRenderer>` | required | See [Node renderers](/concepts/node-renderers/) |
| `edgeTypes` | `Record<string, EdgeRenderer>` | required | `default` is used for edges without a matching type |
| `defaultViewport` | `{ x, y, zoom }` | | Read once, at mount |
| `viewport` | `{ x, y, zoom }` | | Controlled viewport: applied whenever it changes. See [Limits and the viewport](/concepts/limits/#a-controlled-viewport) |
| `nodeExtent` | `[[x0, y0], [x1, y1]] \| "viewport"` | | Where nodes may be dragged or resized to; `"viewport"` keeps them on screen. See [limits](/concepts/limits/) |
| `translateExtent` | `[[x0, y0], [x1, y1]]` | | Where the view may go |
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
| `connectionMode` | `"strict" \| "loose"` | `"strict"` | `"loose"` connects any handle to any other. See [Connections](/concepts/connections/) |
| `connectOnClick` | `boolean` | `true` | Click a handle, then another, to connect |
| `connectionLineType` | `EdgePathType` | `"smoothstep"` | Path of the line while connecting |
| `connectionLineStyle` | `{ stroke?, strokeWidth?, strokeDasharray?, invalidStroke? }` | | Look of that line |
| `isValidConnection` | `(connection) => boolean` | | Asked when the pointer reaches a new handle |
| `edgesReconnectable` | `boolean` | `false` | Edge ends can be dragged to other handles. See [reconnecting](/concepts/connections/#reconnecting-edges) |
| `reconnectRadius` | `number` | `10` | px around an edge end that picks it up |
| `elevateEdgesOnSelect` | `boolean` | `false` | Draw selected edges above nodes. See [stacking](/concepts/edges/#stacking) |
| `elevateNodesOnSelect` | `boolean` | `true` | Draw selected and dragged nodes above the others |
| `history` | `boolean \| { limit?, mergeMs? }` | off | Undo and redo. See [Undo and redo](/concepts/history/) |
| `undoKeyCode` / `redoKeyCode` | `KeyCode \| null` | `"Mod+z"` / `["Mod+Shift+z", "Mod+y"]` | Only while `history` is on |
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
| `edgeSpacing` | `{ parallel?, distribute?, nodeClearance? }` | off | Space between parallel edges, between edges on one side of a node, and around nodes. See [Space between edges](/concepts/edges/#space-between-edges) |
| `drawing` | `DrawingOptions \| null` | off | Draw or erase with mouse, pen or touch. See [Drawing by hand](/concepts/drawing/) |
| `background` | `BackgroundOptions \| BackgroundOptions[] \| null` | none | Dots, lines or crosses behind the canvas; an array stacks them. See [Backgrounds](/concepts/overlays/#backgrounds) |
| `minimap` | `boolean \| MiniMapOptions` | off | Overview of the whole diagram in a corner. See [Minimap](/concepts/minimap/) |
| `controls` | `boolean \| ControlsOptions` | off | Zoom, fit view and lock buttons. See [Controls](/concepts/controls/) |
| `renderer` | `"webgl2" \| "canvas2d"` | `"webgl2"` | GPU by default, with an automatic Canvas 2D fallback; `"canvas2d"` forces the fallback. Read once, at mount. See [GPU and the Canvas 2D fallback](/concepts/gpu-fallback/) |

## Callbacks

Same names and arguments as XY Flow: `onNodesChange`, `onEdgesChange`, `onSelectionChange`, `onConnect`, `onNodeClick`, `onNodeDoubleClick`, `onNodeDragStart`, `onNodeDrag`, `onNodeDragStop`, `onNodeMouseEnter`, `onNodeMouseMove`, `onNodeMouseLeave`, `onNodeContextMenu`, `onEdgeClick`, `onEdgeMouseEnter`, `onEdgeMouseLeave`, `onEdgeContextMenu`, `onPaneClick`, `onPaneContextMenu`, `onPaneMouseMove`, `onViewportChange`, `onInit`, `onBeforeDelete`, `onNodesDelete`, `onEdgesDelete`, `onDelete`, `onConnectStart`, `onConnectEnd`, `onReconnectStart`, `onReconnect`, `onReconnectEnd`. See [deleting](/concepts/interaction/#deleting) and [Connections](/concepts/connections/).

`onNodeClick`, `onNodeDoubleClick`, `onNodeContextMenu`, `onNodeMouseEnter` and `onNodeMouseMove` also get a third argument, `{ x, y, region }`: where on the node the pointer is, and the renderer's `hitRegion` name for it. See [which part of a node was clicked](/concepts/interaction/#which-part-of-a-node-was-clicked).

Thoth Flow adds:

| Callback | Called |
| --- | --- |
| `onFallback(error)` | When WebGL2 could not start or its context was lost for good, and the canvas switched to Canvas 2D |
| `onError(error)` | When nothing can draw: neither WebGL2 nor Canvas 2D started. Also, as an `ImageError` with a `source`, when a [picture](/concepts/node-renderers/#images) cannot be loaded; the canvas keeps running then |
| `onFrame(stats)` | After every drawn frame, with node counts, frame time, `instances`, `drawCalls` and the `renderer` in use. See [Benchmarks](/benchmarks/) |
| `onEdgeControlDrag(drag)` | While a control point from an edge renderer's `controls` is dragged, with its `controlId`, `index` and position `x`, `y`. See [draggable bends](/concepts/edges/#draggable-bends) |
| `onDraw(stroke)` | When a line drawn with the `drawing` pen is finished. See [Drawing by hand](/concepts/drawing/) |
| `onInteractiveChange(interactive)` | When the [controls](/concepts/controls/) lock button is pressed |
| `onHistoryChange({ canUndo, canRedo })` | When undo or redo becomes available or not. See [Undo and redo](/concepts/history/) |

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
| `loadImages()` | Loads every picture drawn with `painter.image()`, also those never on screen, and resolves when they are ready. Await it before exporting |
| `toPng(options)` / `toSvg(options)` | Export the whole diagram |
| `redraw()` | Draw again after something a renderer's `version()` reads changed |
| `getStats()` | Last frame's statistics |
| `getRenderer()` | `"webgl2"`, `"canvas2d"` after a fallback, or `null` before the canvas starts |
| `setNodes(nodesOrUpdater)` / `setEdges(edgesOrUpdater)` | Replace the data. See [changing data from code](/concepts/nodes-and-edges/#changing-data-from-code) |
| `addNodes(nodes)` / `addEdges(edges)` | One element or an array |
| `updateNode(id, partial, { replace })` / `updateNodeData(id, partial, { replace })` | Also `updateEdge` / `updateEdgeData`. `partial` may be a function of the element |
| `toObject()` | `{ nodes, edges, viewport }` |
| `undo()` / `redo()` / `canUndo()` / `canRedo()` / `clearHistory()` | With `history` on |
| `batch(fn)` | Everything `fn` changes is one undo step |

`mount()`'s handle also has `update(options)`, `destroy()`, `element`, `overlay`, `viewportLayer`, `ready` and `attachNodeToolbar(element, options)`.

## Components

Every framework entry exports `ThothFlow`, `ViewportPortal`, `Panel` and `NodeToolbar` (React and Vue also `useThothFlow`). `thoth-flow/element` registers `<thoth-flow>`, `<thoth-flow-panel>` and `<thoth-flow-node-toolbar>`. See [Backgrounds, panels and node toolbars](/concepts/overlays/).

## Helpers

`applyNodeChanges`, `applyEdgeChanges`, `addEdge`, `createPanel`, `panelStyle`, `parseColor`, `withAlpha`, `measureText`, `fitText`, `wrapText`, `detectGpuSupport`, `strokeToNode`, `strokeRenderer`, and the `ImageError` class.

Graph utilities, with XY Flow's names: `getIncomers`, `getOutgoers`, `getConnectedEdges`, `getNodesBounds`, `getViewportForBounds`, `reconnectEdge`, `isNode`, `isEdge`. They are pure functions over node and edge arrays. `getNodesBounds(nodes, measure?)` uses each node's `width` / `height` unless `measure` supplies a size; on a mounted canvas, `instance.getNodesBounds()` uses the sizes the renderers measured.

Edge geometry: `smoothStepGeometry`, `stepGeometry`, `straightGeometry`, `bezierGeometry`, `simpleBezierGeometry`, `edgePathGeometry(type, input)`, `routeGeometry(points, borderRadius)` for a line through your own points, and `floatingEnds(source, target)` for the outline points facing each other. See [Edge paths](/concepts/edges/).

For wrapper authors: `FLOW_OPTION_KEYS` (every option `update()` reacts to) and `FLOW_CALLBACK_KEYS`. See [Writing your own wrapper](/frameworks/custom-wrapper/).
