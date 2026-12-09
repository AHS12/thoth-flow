---
title: 'Coming from React Flow: a faster alternative for large diagrams'
sidebar:
  label: Coming from React Flow
description: Thoth Flow keeps React Flow's (XY Flow's) data shapes, props and change helpers but draws on the GPU. When to switch, what carries over, and how to move a project.
---

[React Flow](https://reactflow.dev) (the React package of [XY Flow](https://xyflow.com)) renders every node as a DOM element. That is ideal when nodes hold real HTML, and it gets heavy when a diagram has thousands of nodes. Thoth Flow keeps React Flow's API shape and draws nodes and edges with WebGL2 instead, so large diagrams stay smooth. It is not a fork: the engine is its own (only the edge routing rules are ported from XY Flow, under its MIT licence), and the API follows React Flow so your state and handlers carry over.

## When to switch

Switch when:

- diagrams reach hundreds or thousands of nodes and panning, zooming or dragging starts to stutter;
- nodes are rich but fixed in layout: titles, rows, icons, badges, status colours (database tables, workflow steps, org chart cards, mind map topics);
- you want one package for React, Vue, Svelte and plain JavaScript.

Stay with React Flow when nodes must contain live HTML: form inputs, embedded editors, arbitrary components. A canvas cannot host those inside a node. You can still put HTML next to the canvas, in the screen-space overlay or in a `<ViewportPortal>` that pans and zooms with the diagram.

On the [playground](/playground/) you can load 10,000 nodes in four kinds of diagram and watch the frame time.

## What carries over unchanged

- **Data shapes:** nodes (`id`, `type`, `position`, `data`, `selected`, `hidden`, `zIndex`, ...), edges (`source`, `target`, `sourceHandle`, `targetHandle`, `label`, `markerEnd`, ...), changes and connections.
- **State helpers:** `applyNodeChanges`, `applyEdgeChanges`, `addEdge`, `reconnectEdge`, `getIncomers`, `getOutgoers`, `getConnectedEdges`, `getNodesBounds`, `getViewportForBounds`.
- **Props and callbacks:** `onNodesChange`, `onEdgesChange`, `onConnect`, `onNodeClick`, `onNodeDragStop`, `onSelectionChange`, `onBeforeDelete`, `fitView`, `minZoom`, `snapToGrid`, `panOnScroll`, `deleteKeyCode`, `selectionKeyCode` and the rest keep their names.
- **Instance methods:** `fitView`, `setViewport`, `setCenter`, `fitBounds`, `zoomIn`, `screenToFlowPosition`, `getIntersectingNodes`, `deleteElements`, ...
- **Built-in pieces:** minimap, controls, panels, node toolbars, backgrounds, edge labels, arrowheads, bezier / smooth step / step / straight edges, auto-pan, the Delete key, connection validation, edge reconnection, and undo / redo (opt-in).

## What changes

**Custom nodes are renderers, not components.** A React Flow custom node is a component; in Thoth Flow it is an object that measures the node and draws it with a small painter (rectangles, text, icons, shadows). The drawing is recorded once and replayed by the GPU until the node changes.

```tsx
// React Flow
function TableNode({ data }) {
  return (
    <div className="table">
      <div className="title">{data.title}</div>
      {data.columns.map((c) => <div key={c.name}>{c.name}</div>)}
      <Handle type="source" position={Position.Right} />
    </div>
  )
}
const nodeTypes = { table: TableNode }
```

```ts
// Thoth Flow
const nodeTypes = {
  table: {
    measure: (node) => ({ width: 220, height: 36 + node.data.columns.length * 24 }),
    draw(node, p, { selected }) {
      const h = 36 + node.data.columns.length * 24
      p.rect(0, 0, 220, h, { fill: white, stroke: selected ? blue : grey, strokeWidth: 1, radius: 6 })
      p.text(node.data.title, 12, 18, { font: bold, color: ink })
      node.data.columns.forEach((c, i) => p.text(c.name, 12, 48 + i * 24, { font: body, color: ink }))
    },
    handle: (node, _id, kind) => ({ x: kind === 'source' ? 220 : 0, y: 18, side: kind === 'source' ? 'right' : 'left' }),
  },
}
```

Handles are positions the renderer returns, not `<Handle>` elements. See [Node renderers](/concepts/node-renderers/).

**Edge types are renderers too.** An edge renderer returns a colour and width, picks a path shape, and can draw badges with `decorate`. Edges whose `type` is `bezier`, `straight`, `step` or `smoothstep` get that shape without a renderer of their own. The default shape is smooth step rather than bezier, because it is cheaper to draw; see [Edge paths](/concepts/edges/).

**Styles are values, not CSS.** Label and marker colours are CSS colour strings or RGBA tuples; fonts are `{ family, size, weight }`.

**Components become options.** `<MiniMap>` and `<Controls>` are the `minimap` and `controls` options, so they work the same in every framework.

The full list is in [Differences from React Flow](/reference/xy-flow-differences/).

## Moving a project

1. `npm install thoth-flow` and import `ThothFlow` from `thoth-flow/react` (or `/vue`, `/svelte`, `/element`).
2. Keep your `nodes` / `edges` state and your `applyNodeChanges` / `applyEdgeChanges` / `addEdge` handlers as they are, importing the helpers from `thoth-flow`.
3. Turn each custom node component into a renderer with `measure`, `draw` and `handle`.
4. Replace `<MiniMap />` and `<Controls />` children with the `minimap` and `controls` props.
5. Move HTML that floated over nodes (toolbars, popovers) into a `<ViewportPortal>`.

[ThothBlueprint](https://github.com/AHS12/thoth-blueprint), a database diagram editor, made this move: its schemas with 5,000 tables now pan and zoom smoothly.
