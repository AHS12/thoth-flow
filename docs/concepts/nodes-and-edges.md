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
  hidden?: boolean        // not drawn, not hit-tested; its edges are hidden too
  deletable?: boolean     // false: the Delete key and deleteElements leave it
  dragHandle?: string     // only this hitRegion of the node starts a drag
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
  hidden?: boolean
  deletable?: boolean
  label?: string          // plus labelStyle, labelShowBg, labelBgStyle, labelBgPadding, labelBgBorderRadius
  markerStart?: 'arrow' | 'arrowclosed' | EdgeMarker
  markerEnd?: 'arrow' | 'arrowclosed' | EdgeMarker
}
```

Labels, arrowheads, path shapes and hidden edges are covered in [Edge paths, arrowheads and labels](/concepts/edges/).

## Controlled state

Like XY Flow, the canvas does not own your data. When the user drags, selects or resizes, it reports **changes** and you apply them:

```ts
import { applyNodeChanges, applyEdgeChanges, addEdge } from 'thoth-flow'

onNodesChange = (changes) => (nodes = applyNodeChanges(changes, nodes))
onEdgesChange = (changes) => (edges = applyEdgeChanges(changes, edges))
onConnect = (connection) => (edges = addEdge(connection, edges))
```

Change types are `position`, `dimensions`, `select`, `remove`, `add` and `replace`, with the same fields as in XY Flow.

## Uncontrolled: let the flow keep the data

Leave out `nodes` and `edges` and pass `defaultNodes` / `defaultEdges` instead: the flow then keeps the arrays itself and applies its own changes. Your `onNodesChange` and `onEdgesChange` still run, so you can save or react. Passing `nodes` (or `edges`) later makes them controlled from then on.

## Changing data from code

The instance has XY Flow's data helpers: `setNodes`, `setEdges` (an array or an updater function), `addNodes`, `addEdges`, `updateNode(id, partial)`, `updateNodeData(id, partial)`, `updateEdge`, `updateEdgeData` (each with `{ replace: true }` to replace instead of merge), and `toObject()` for `{ nodes, edges, viewport }`.

They work in both modes. Every call made in the same task is applied together on the next microtask, so a loop of `updateNode` calls rebuilds the canvas once, and the result reaches `onNodesChange` / `onEdgesChange` as `add`, `replace` and `remove` changes. A controlled app that applies changes with `applyNodeChanges` gets them for free; an uncontrolled flow applies them itself.

```ts
flow.updateNodeData('users', { title: 'Accounts' })
flow.addEdges({ id: 'e1', source: 'users', target: 'orders' })
```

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
| Drag a node | Move it, and every other selected node (`nodesDraggable`); the view scrolls near the edge |
| Shift-drag the background | Box selection (or plain drag with `selectionOnDrag` and `panOnDrag={false}`) |
| Space-drag | Pan, even over nodes |
| Drag from a handle | New connection, reported through `onConnect` (`nodesConnectable`) |
| Backspace / Delete | Delete the selection, reported as `remove` changes |

Every key is configurable; see [Keyboard, deleting and auto-pan](/concepts/interaction/).
