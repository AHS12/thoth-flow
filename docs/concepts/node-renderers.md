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
| `path(d, x, y, w, h, { viewBox, fill, stroke, strokeWidth, ... })` | Any shape, from SVG path data. See [Shapes](#shapes-and-freehand-drawings) |
| `ellipse(x, y, w, h, { fill, stroke, strokeWidth, dash })` | Circles and ellipses |
| `polyline(points, { stroke, strokeWidth, closed, ... })` | Straight lines through points |
| `image(src, x, y, w, h, { fit, radius, opacity, placeholder })` | Pictures. See [Images](#images) |
| `measureText(str, font)` | Width of a string, for layout |

Colours are `[r, g, b, a]` arrays in 0..1. Use `parseColor('#2563eb')` and `withAlpha(color, 0.5)` to make them.

`draw` does **not** run every frame. Its output is recorded once and replayed by the GPU until the node object, its selection or drag state, or the renderer's `version()` changes. Keep it pure: same input, same drawing.

### Sharp text

Pass `background` (the solid colour behind the text) whenever the text sits on an opaque fill. The text is then rasterised over that colour, which lets the browser use the same subpixel anti-aliasing as HTML text.

## Shapes and freehand drawings

`path` fills and strokes SVG path data. Write a shape once in a box of its own, name that box with `viewBox`, and it is stretched to the size you ask for. The line keeps its width, however the shape is stretched.

```ts
const SHAPES = {
  diamond: 'M50 0L100 50L50 100L0 50Z',
  hexagon: 'M25 0H75L100 50L75 100H25L0 50Z',
}

const shape: NodeRenderer<ShapeNode> = {
  measure: (node) => ({ width: node.width ?? 130, height: node.height ?? 90 }),
  draw(node, p, { selected }) {
    const w = node.width ?? 130
    const h = node.height ?? 90
    p.path(SHAPES[node.data.shape], 0, 0, w, h, {
      viewBox: [100, 100],
      fill: paper,
      stroke: selected ? accent : ink,
      strokeWidth: 2,
    })
    p.text(node.data.label, w / 2, h / 2, { font, color: ink, align: 'center' })
  },
}
```

| Option | Default | |
| --- | --- | --- |
| `viewBox` | | `[width, height]` the data was written in. Without it the data is in flow units and is only moved to (x, y); `w` and `h` are not used |
| `preserveAspect` | `false` | Scale both ways by the same amount and centre the shape, instead of stretching it |
| `fill` / `stroke` | none | Give one or both; the stroke is drawn on top, centred on the outline |
| `strokeWidth` | `1` | In flow units |
| `fillRule` | `"nonzero"` | `"evenodd"` turns overlaps into holes |
| `lineJoin` / `lineCap` | `"miter"` / `"butt"` | As in SVG |
| `dash` | | `[dash, gap]` in flow units |

Every path command works (`M L H V C S Q T A Z`, absolute and relative). Curves are drawn from the geometry, not from a picture of it, so shapes stay sharp at any zoom. Very thin lines fade instead of disappearing when you zoom out, as edges do.

To let users draw, see [Drawing by hand](/concepts/drawing/). To show a drawing you already have, it is the same call without a `viewBox`:

```ts
const ink: NodeRenderer<InkNode> = {
  measure: (node) => ({ width: node.data.width, height: node.data.height }),
  draw(node, p) {
    p.path(node.data.d, 0, 0, 0, 0, { stroke: pen, strokeWidth: 2.5, lineJoin: 'round', lineCap: 'round' })
  },
}
```

An outline with thousands of points is worked out once, when the node is drawn, and replayed while you pan. Keep `d` in the node's data; building the string in `draw` is fine too, as `draw` only runs when the node changes.

Paths also work in an edge renderer's `decorate`.

## Images

```ts
const photo: NodeRenderer<PhotoNode> = {
  measure: () => ({ width: 200, height: 140 }),
  draw(node, p) {
    p.image(node.data.url, 0, 0, 200, 140, { fit: 'cover', radius: 10, placeholder: lightGrey })
  },
}
```

The source is a URL (PNG, JPEG, WebP, SVG and whatever else the browser can show, also `data:` and `blob:`), or an `HTMLImageElement`, `ImageBitmap` or `HTMLCanvasElement` you already have.

| Option | Default | |
| --- | --- | --- |
| `fit` | `"fill"` | `"contain"` or `"cover"`, as CSS `object-fit` |
| `radius` | `0` | One radius, or `[topLeft, topRight, bottomRight, bottomLeft]` |
| `opacity` | `1` | |
| `placeholder` | none | Colour that fills the box while the picture loads, and when it cannot be shown |

- Pictures load in the background. The canvas draws itself again when one is ready; you do not call `redraw()`.
- Everything that draws the same source shares one picture and one GPU texture. It is released shortly after the last node using it is gone.
- A picture that cannot be loaded is reported once to `onError`, as an `ImageError` with its `source`. The canvas keeps working, so do not take it down for this error:

```ts
import { ImageError } from 'thoth-flow'

onError={(error) => {
  if (error instanceof ImageError) console.warn('Missing picture', error.source)
  else showFallback()
}}
```

- A picture from another site must be served with CORS headers (`Access-Control-Allow-Origin`). Browsers do not let WebGL, or an export, read it otherwise.
- `toPng()` and `toSvg()` include the pictures that are loaded. Pictures of nodes that have never been on screen may not be, so `await instance.loadImages()` first. SVG files carry the pictures inside them, each one once.

## Hover and zoom level

`state` also tells `draw` about the pointer and the zoom:

| Field | |
| --- | --- |
| `hovered` | The pointer is over the node |
| `hoveredRegion` | The `hitRegion` name under the pointer, or `null` |
| `lod` | Index into the renderer's `lodLevels`, `0` being the most detailed |

A node is drawn again for these only when its `draw` read the field and the value changed. Moving the pointer inside one region, or zooming between two levels, draws nothing again, and renderers that do not read them behave as before.

Connection handles that appear under the pointer, and a highlighted row:

```ts
const step: NodeRenderer<StepNode> = {
  // ...
  hitRegion: (node, x, y) => (y < 34 ? 'header' : `row-${Math.floor((y - 34) / 24)}`),
  draw(node, p, state) {
    p.rect(0, 0, W, H, { fill: white, stroke: state.hovered ? accent : grey, radius: 10 })
    node.data.rows.forEach((row, i) => {
      if (state.hoveredRegion === `row-${i}`) p.rect(4, 35 + i * 24, W - 8, 22, { fill: highlight, radius: 5 })
      p.text(row, 12, 46 + i * 24, { font, color: ink })
    })
    if (state.hovered) {
      for (const at of handles(node)) p.ellipse(at.x - 6, at.y - 6, 12, 12, { fill: white, stroke: accent, strokeWidth: 2 })
    }
  },
}
```

Simpler drawings when zoomed out:

```ts
const step: NodeRenderer<StepNode> = {
  // lod is 0 from zoom 0.6 up, 1 from 0.3 up to 0.6, and 2 below 0.3
  lodLevels: [0.6, 0.3],
  draw(node, p, { lod }) {
    if (lod === 2) return drawBlock(node, p)      // one colour and a big title
    drawCard(node, p)
    if (lod === 0) drawRows(node, p)              // text
    else drawBars(node, p)                        // grey bars
  },
}
```

Exports are drawn without hover, at `lod` 0.

## Optional parts

| Member | Use |
| --- | --- |
| `handle(node, handleId, kind)` | Where an edge attaches: `{ x, y, side }`, node-local |
| `connectionHandles(node)` | Handles the user can drag new connections from and to |
| `lodLevels` | Zoom levels where the drawing gets simpler. See [Hover and zoom level](#hover-and-zoom-level) |
| `lodColor(node, state)` | Colour of the flat chip drawn when the node is only a few pixels big |
| `version(node)` | Anything else the drawing depends on; a change redraws the node |
| `resize(node, state)` | Return a spec to make a selected node resizable |
| `rotation(node)` | Rotation in degrees about the node's centre |
| `hitRegion(node, x, y)` | Names the part under the pointer, passed to the hover, click, double-click and context-menu callbacks |
| `hitTest(node, x, y, tolerance)` | Whether a point is on the node, for nodes that do not fill their box. Without it the whole box counts |
| `erasable` | `true` lets the [eraser](/concepts/drawing/#eraser) remove these nodes |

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
