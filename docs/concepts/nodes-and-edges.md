---
title: Nodes and edges
description: The data shapes, and how changes flow back into your state.
---

Thoth Flow uses XY Flow's shapes, so existing state and helpers work unchanged.

```ts
interface FlowNode {
  id: string
  type?: string           // picks the renderer in nodeTypes
  position: { x: number; y: number }
  width?: number          // optional; the renderer's measure() is used otherwise
  height?: number
  data: Record<string, unknown>
  draggable?: boolean
  selected?: boolean
  zIndex?: number
}

interface FlowEdge {
  id: string
  source: string
  target: string
  sourceHandle?: string | null
  targetHandle?: string | null
  type?: string           // picks the renderer in edgeTypes; "default" otherwise
  data?: Record<string, unknown>
  selected?: boolean
}
```

## Controlled state

Like XY Flow, the canvas does not own your data. When the user drags, selects or resizes, it reports **changes** and you apply them:

```ts
import { applyNodeChanges, applyEdgeChanges, addEdge } from 'thoth-flow'

onNodesChange = (changes) => (nodes = applyNodeChanges(changes, nodes))
onEdgesChange = (changes) => (edges = applyEdgeChanges(changes, edges))
onConnect = (connection) => (edges = addEdge(connection, edges))
```

Change types are `position`, `dimensions` and `select`, with the same fields as in XY Flow.

## Replace arrays, do not mutate them

The canvas compares `nodes` and `edges` by reference. Pass a new array when something changes; pushing into the old one is not seen. `applyNodeChanges` already returns a new array and keeps unchanged nodes as the same objects, which lets the canvas skip redrawing them.

For large graphs, hold the arrays without deep reactivity: `shallowRef` in Vue, `$state.raw` in Svelte.

## Selection modes

`selectionMode="props"` (the default) works like XY Flow: `selected` on each node is the source of truth, and selecting emits `select` changes.

`selectionMode="internal"` keeps the selection inside the canvas and reports it through `onSelectionChange` only. Selecting then never rewrites your node array, which is cheaper with thousands of nodes. Use `setSelection()` / `getSelection()` on the instance to read or change it.

## Interaction

| Gesture | Result |
| --- | --- |
| Drag the background | Pan (`panOnDrag`) |
| Wheel / pinch | Zoom, between `minZoom` and `maxZoom` |
| Double-click the background | Zoom in, or out with Shift (`zoomOnDoubleClick`) |
| Click a node or edge | Select it; Ctrl/Cmd-click adds to or removes from the selection |
| Drag a node | Move it, and every other selected node (`nodesDraggable`) |
| Shift-drag the background | Box selection (or plain drag with `selectionOnDrag` and `panOnDrag={false}`) |
| Drag from a handle | New connection, reported through `onConnect` (`nodesConnectable`) |
