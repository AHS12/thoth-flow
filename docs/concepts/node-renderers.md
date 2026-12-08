---
title: Node renderers
description: How to describe what a node looks like, the GPU way.
---

A renderer replaces XY Flow's custom node component. It is a plain object; only `measure` and `draw` are required.

```ts
import type { NodeRenderer } from 'thoth-flow'

const card: NodeRenderer<MyNode> = {
  measure(node) { return { width: 220, height: 40 + node.data.rows.length * 26 } },
  draw(node, painter, state) { /* see below */ },
  handle(node, handleId, kind) { /* where edges attach */ },
}
```

Register it under a type name and give nodes that `type`:

```ts
const nodeTypes = { card }
const nodes = [{ id: '1', type: 'card', position: { x: 0, y: 0 }, data: { rows: [] } }]
```

Create `nodeTypes` once (outside a component, or memoised). A new object makes the canvas drop every cached drawing.

## Drawing

`draw` receives a painter in node-local flow units (0, 0 is the node's top-left corner):

| Method | Draws |
| --- | --- |
| `rect(x, y, w, h, { fill, stroke, strokeWidth, radius, dash })` | Rounded rectangles, borders, dividers |
| `shadow(x, y, w, h, { color, blur, offsetX, offsetY, spread, radius })` | Box shadows |
| `text(str, x, yCenter, { font, color, maxWidth, align, background })` | One line of text; returns its width |
| `icon(icon, x, y, size, color)` | Stroked SVG path icons (Lucide-style) |
| `measureText(str, font)` | Width of a string, for layout |

Colours are `[r, g, b, a]` arrays in 0..1. Use `parseColor('#2563eb')` and `withAlpha(color, 0.5)` to make them.

`draw` does **not** run every frame. Its output is recorded once and replayed by the GPU until the node object, its selection or drag state, or the renderer's `version()` changes. Keep it pure: same input, same drawing.

### Sharp text

Pass `background` (the solid colour behind the text) whenever the text sits on an opaque fill. The text is then rasterised over that colour, which lets the browser use the same subpixel anti-aliasing as HTML text.

## Optional parts

| Member | Use |
| --- | --- |
| `handle(node, handleId, kind)` | Where an edge attaches: `{ x, y, side }`, node-local |
| `connectionHandles(node)` | Handles the user can drag new connections from and to |
| `lodColor(node, state)` | Colour of the flat chip drawn when the node is only a few pixels big |
| `version(node)` | Anything else the drawing depends on; a change redraws the node |
| `resize(node, state)` | Return a spec to make a selected node resizable |
| `rotation(node)` | Rotation in degrees about the node's centre |
| `hitRegion(node, x, y)` | Names the part under the pointer, passed to the hover, click, double-click and context-menu callbacks |

## Edges

Edge renderers return a style; the path is a smooth step, like XY Flow's default:

```ts
const edgeTypes = {
  default: {
    style: (edge, state) => ({ color: state.selected ? blue : grey, width: 1.5 }),
    borderRadius: 8,
  },
}
```

`decorate` draws extra marks (badges, labels) along the path, `controls` adds draggable points, `style().strokeDasharray` draws a static dashed line (see [dashed lines](/concepts/edges/#dashed-lines)), and `style().dash` animates dashes along the line.
