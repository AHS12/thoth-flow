---
title: 'Differences from React Flow (XY Flow)'
sidebar:
  label: Differences from XY Flow
description: What works the same, what is deliberately different, and what is not there yet.
---

## The same

Node, edge, change and connection shapes; `applyNodeChanges`, `applyEdgeChanges` and `addEdge`; prop and callback names; most instance methods (`fitView`, `setViewport`, `screenToFlowPosition`, ...).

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

## Not there yet

These XY Flow features have no Thoth Flow counterpart yet. For now, build them with overlay children or the instance API:

- `<Panel>` and `<NodeToolbar>` components
- Edge reconnection by dragging an edge end, `isValidConnection`, connection line styles
- Controlled `viewport`, `translateExtent` and `nodeExtent`
- Background variants other than dots
- Sub-flows and parent/child nodes
- Keyboard navigation and an accessibility tree for nodes
