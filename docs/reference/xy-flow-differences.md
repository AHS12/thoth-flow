---
title: Differences from XY Flow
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
- **`renderer`, `onFallback`, `onError`, `onFrame`** cover the GPU / Canvas 2D fallback and frame statistics.

## Not there yet

These XY Flow features have no Thoth Flow counterpart yet. For now, build them with overlay children or the instance API:

- `<Controls>`, `<Panel>` and `<NodeToolbar>` components
- Edge labels as HTML (use an edge renderer's `decorate`)
- Sub-flows and parent/child nodes
- Keyboard navigation and an accessibility tree for nodes
- Bezier, straight and step edge paths (only smooth step today)
