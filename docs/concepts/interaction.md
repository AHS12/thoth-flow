---
title: Keyboard, deleting and auto-pan
description: The Delete key and its hooks, modifier keys, auto-pan near the edge, trackpad panning, drag handles and box selection.
---

## Deleting

Backspace or Delete removes the selected nodes and edges. Edges attached to a deleted node go with it, and anything with `deletable: false` stays. The canvas reports the deletion as `remove` changes, which `applyNodeChanges` and `applyEdgeChanges` apply:

```ts
onNodesChange = (changes) => (nodes = applyNodeChanges(changes, nodes))
onEdgesChange = (changes) => (edges = applyEdgeChanges(changes, edges))
```

The key only acts after a press inside this canvas (a press anywhere else hands the keyboard back to the page), and never while the user types in an input, textarea or editable element. Two canvases on one page do not delete each other's selection.

To check or change a delete before it happens, use `onBeforeDelete`. It gets `{ nodes, edges }` and returns `true` to go ahead, `false` to cancel, or the subset to delete. It may be async, for a confirmation dialog:

```ts
onBeforeDelete: async ({ nodes, edges }) => {
  if (nodes.some((n) => n.data.locked)) return false
  return confirm(`Delete ${nodes.length} nodes and ${edges.length} edges?`)
}
```

An app that soft-deletes (moves items to a trash, say) can do its own bookkeeping there, or in `onNodesDelete(nodes)`, `onEdgesDelete(edges)` and `onDelete({ nodes, edges })`, which run after the `remove` changes.

`deleteKeyCode` picks the keys: `["Backspace", "Delete"]` by default, `null` to switch the key off. `instance.deleteElements({ nodes, edges })` deletes through the same path, hooks included, and resolves with what was deleted.

In Vue, `onBeforeDelete` is a prop (a function), not an event, because it returns an answer; the others are `@nodes-delete`, `@edges-delete` and `@delete`. On `<thoth-flow>` it is the `onBeforeDelete` property.

## Modifier keys

| Option | Default | |
| --- | --- | --- |
| `selectionKeyCode` | `"Shift"` | Held while dragging: draws a selection box, even over nodes |
| `multiSelectionKeyCode` | `["Meta", "Control"]` | Held while clicking: adds to or removes from the selection |
| `panActivationKeyCode` | `"Space"` | Held while dragging: pans, even over nodes or with `panOnDrag` off |
| `zoomActivationKeyCode` | `["Meta", "Control"]` | Held while using the wheel: zooms when wheel zoom is off or `panOnScroll` is on |
| `deleteKeyCode` | `["Backspace", "Delete"]` | Deletes the selection |

A key code is a `KeyboardEvent.key` or `.code` name (`"Delete"`, `"KeyD"`, `"Space"`, `"Shift"`), or a list of them; `null` switches that key off.

## Auto-pan

While a node is dragged, a connection is drawn or a selection box is pulled near the canvas edge, the view scrolls, and the thing being dragged stays under the pointer. The closer to the edge, the faster, up to `autoPanSpeed` (default 15 px per frame). `autoPanOnNodeDrag`, `autoPanOnConnect` and `autoPanOnSelect` (all `true` by default) turn it off per gesture.

Auto-pan runs only while such a gesture is near the edge; it adds nothing to any other frame.

## Trackpad panning

By default the wheel zooms. With `panOnScroll`, the wheel and two-finger trackpad scrolling pan the view instead, and pinching still zooms (`zoomOnPinch`, default `true`). `panOnScrollMode` limits panning to `"vertical"` or `"horizontal"`; `panOnScrollSpeed` (default `0.5`) scales it. Shift + wheel on a mouse pans sideways.

## Dragging

`nodeDragThreshold` (default 3 px) is how far the pointer must travel before pressing a node becomes a drag, so a slightly shaky click is still a click.

`dragHandle` on a node names the part of it that starts a drag: a region name its renderer returns from `hitRegion`. XY Flow takes a CSS selector here; a canvas has no DOM, so the renderer names its parts instead:

```ts
const table: NodeRenderer = {
  // ...
  hitRegion: (node, x, y) => (y < HEADER_HEIGHT ? 'header' : 'body'),
}

nodes = nodes.map((n) => ({ ...n, dragHandle: 'header' }))
```

Pressing elsewhere on the node then neither drags it nor pans the view.

## Which part of a node was clicked

`onNodeClick`, `onNodeDoubleClick` and `onNodeContextMenu` get a third argument, the same `{ x, y, region }` the hover callbacks get: the point relative to the node's top-left corner in flow units, and the name `hitRegion` returns for it. It is taken where the press landed, so a touch or pen tap names the region without any hover before it. XY Flow's handlers have no third argument, so code written for it keeps working.

```ts
const table: NodeRenderer = {
  // ...
  hitRegion: (node, x, y) => (y < HEADER_HEIGHT ? 'header' : `column:${rowAt(node, y).id}`),
}

onNodeClick: (event, node, { region }) => {
  if (region?.startsWith('chevron:')) toggleRow(node, region.slice(8))
},
onNodeContextMenu: (event, node, { region }) => openMenu(event, node, region),
```

## Box selection

`boxSelectionMode` is `"full"` by default: the box selects nodes it contains completely. `"partial"` selects every node the box touches. (XY Flow calls this `selectionMode`; in Thoth Flow that name already means [where the selection lives](/concepts/nodes-and-edges/#selection-modes).)
