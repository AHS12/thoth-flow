---
title: Limits and the viewport
description: Keep nodes inside an area or on screen, keep the view inside an area, and control the viewport from your own state.
---

## Where nodes may go

`nodeExtent` is a rectangle, `[[left, top], [right, bottom]]` in flow units, that dragged and resized nodes cannot leave:

```ts
nodeExtent: [[0, 0], [3000, 2000]]
```

A node can narrow it with its own `extent` (same shape). Positions you set in code are never clamped: only the user's drags and resizes are.

When several selected nodes are dragged together and one of them reaches the limit, the whole selection stops as one block and keeps its shape. XY Flow stops each node on its own, so a group pushed against a wall squashes together; Thoth Flow treats the selection as one piece.

## Keeping nodes on screen

`nodeExtent: "viewport"` keeps dragged and resized nodes inside the visible part of the canvas. It is a Thoth Flow extension. While it is set, dragging a node to the edge no longer scrolls the view (`autoPanOnNodeDrag` is ignored for node drags), because a node held on screen and a view that moves away from it would chase each other. A node that was already partly off screen when the drag started may stay there, but never goes further out.

## Where the view may go

`translateExtent` keeps the visible area inside a rectangle in flow units:

```ts
translateExtent: [[-500, -500], [3500, 2500]]
```

Panning, zooming, `fitView`, `setCenter` and auto-pan all stop at it. When the rectangle is smaller than the view at the current zoom, it is centred instead of pinned to one edge.

## A controlled viewport

Pass `viewport` and update it from `onViewportChange` to keep the viewport in your own state:

```tsx
const [viewport, setViewport] = useState({ x: 0, y: 0, zoom: 1 })

<ThothFlow viewport={viewport} onViewportChange={setViewport} ... />
```

Whenever the `viewport` value changes, the canvas moves there. Between changes the user can still pan and zoom, and `onViewportChange` reports it, so the view never waits a render for the host before it follows the pointer. Handing back the value the canvas just reported costs nothing. `viewport` is also the starting viewport, in place of `defaultViewport`.

In Vue use `v-model:viewport`, in Svelte `bind:viewport`.
