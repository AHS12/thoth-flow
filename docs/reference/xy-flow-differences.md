---
title: 'Differences from React Flow (XY Flow)'
sidebar:
  label: Differences from XY Flow
description: What works the same, what is deliberately different, and what is not there yet.
---

## The same

Node, edge, change and connection shapes; `applyNodeChanges`, `applyEdgeChanges` and `addEdge`; prop and callback names; most instance methods (`fitView`, `setViewport`, `screenToFlowPosition`, ...).

Every built-in edge path XY Flow has: `bezier`, `simplebezier`, `smoothstep`, `step` and `straight`, picked by the edge's `type` or by a renderer's `path`. Arrowheads (`markerStart`, `markerEnd`) and edge labels too. See [Edge paths, arrowheads and labels](/concepts/edges/).

## Deliberately different

- **`nodeTypes` and `edgeTypes` hold renderers, not components.** See [Node renderers](/concepts/node-renderers/).
- **`selectionMode="internal"`** lets selection live inside the canvas, so large graphs do not re-render on every click.
- **`setNodePositionOverrides()`** moves nodes visually during a gesture without touching your data.
- **`toPng()` / `toSvg()`** are built in.
- **The minimap is an option, not a component:** `minimap` (or `minimap={{ position, nodeColor, ... }}`) instead of a `<MiniMap>` child, so it works the same in every framework. See [Minimap](/concepts/minimap/).
- **The controls panel is an option too:** `controls` instead of a `<Controls>` child. See [Controls](/concepts/controls/).
- **`renderer`, `onFallback`, `onError`, `onFrame`** cover the GPU / Canvas 2D fallback and frame statistics.
- **Edge labels are drawn on the canvas.** Same prop names (`label`, `labelStyle`, `labelBgStyle`, ...), but styles are typed values (a `FontSpec`, colours) rather than CSS objects. See [Edge paths, arrowheads and labels](/concepts/edges/).
- **`dragHandle` names a renderer `hitRegion`**, not a CSS selector.
- **Partial box selection is `boxSelectionMode: "partial"`**, because `selectionMode` already means where the selection lives.
- **The default edge path is smooth step**, not bezier: it is cheaper to draw. `path: "bezier"` on a renderer, or `type: "bezier"` on an edge, gives XY Flow's default look.
- **The Delete key defaults to Backspace and Delete**, and only acts after a press inside the canvas.
- **A multi-selection stops at `nodeExtent` as one block** and keeps its shape; XY Flow clamps each node on its own. See [Limits](/concepts/limits/).
- **`nodeExtent: "viewport"`** keeps nodes on screen (Thoth Flow only).
- **A controlled `viewport` never holds the view back:** it is applied whenever it changes, and the user can pan and zoom in between. XY Flow does not move until the host hands the new viewport back.
- **`isValidConnection` is asked once per handle** the pointer reaches, not on every move, and a rejected handle turns the line red (`connectionLineStyle.invalidStroke`).
- **`edgesReconnectable` is off by default**, so existing apps see no change; XY Flow enables it whenever `onReconnect` is set.
- **Edge `zIndex` works in layers:** negative below every node, positive above every node.
- **Undo and redo are built in** (`history`, off by default). See [Undo and redo](/concepts/history/).
- **Drawing by hand is built in** (`drawing`, off by default), with an eraser. XY Flow has examples to copy. See [Drawing by hand](/concepts/drawing/).
- **Custom edge paths are points, not SVG strings:** a renderer's `route` returns the bends, where XY Flow has you build a path in a custom edge component. See [Your own route](/concepts/edges/#your-own-route).
- **Floating edges are built in:** `ends: "floating"` on an edge renderer. XY Flow shows them as an example to copy.
- **`edgeSpacing`** separates parallel edges, spreads edges along a node's side and routes around nodes (Thoth Flow only).
- **Shapes and pictures come from the painter** (`path`, `image`), not from SVG or `<img>` inside a node, and are part of both exports.
- **Hover and zoom level reach the drawing** as `state.hovered`, `state.hoveredRegion` and `state.lod`, instead of CSS `:hover` and `useStore` selectors.
- **Backgrounds are an option** (`background`, with `variant` and arrays to stack), not a `<Background>` child.
- **Data helpers batch:** `setNodes`, `updateNode` and the rest made in one task are applied together, and reach `onNodesChange` as `add` / `replace` / `remove` changes.

## Not there yet

Checked against `@xyflow/react` 12 for Thoth Flow 0.4.2. These XY Flow features have no Thoth Flow counterpart yet; for now, build them with overlay children, `onViewportChange` or the instance API:

- Sub-flows and parent/child nodes (`parentId`, `extent: "parent"`, `expandParent`)
- Keyboard navigation and an accessibility tree for nodes (`nodesFocusable`, `edgesFocusable`, `ariaLabelConfig`)
- `<EdgeToolbar>` and HTML edge labels (`EdgeLabelRenderer`)
- Viewport and selection gesture events: `onMoveStart` / `onMove` / `onMoveEnd`, `onSelectionStart` / `onSelectionEnd`, `onSelectionDragStart` / `onSelectionDrag` / `onSelectionDragStop`
- `defaultEdgeOptions`, `nodeOrigin`, `selectNodesOnDrag` and a `fitViewOptions` prop
- React state hooks: `useNodesState`, `useEdgesState`, `useNodes`, `useEdges`, `useOnSelectionChange` (`useThothFlow()` gives the instance)
- A custom connection line component (`connectionLineComponent`); `connectionLineType` and `connectionLineStyle` cover the built-in look

## Not needed on a canvas

- `onlyRenderVisibleElements`: Thoth Flow always draws only what is on screen.
- `noDragClassName`, `noPanClassName`, `noWheelClassName`: nodes are not DOM; use `dragHandle` and a renderer's `hitRegion`.
