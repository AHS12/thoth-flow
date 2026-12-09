---
title: Edge paths, arrowheads and labels
description: Bezier, straight and step paths, dashed lines, arrowheads at either end, text labels, and hidden edges.
---

Everything on this page is set on the edge data or on an edge renderer, and costs nothing for edges that do not use it.

## Path shapes

Five shapes, with XY Flow's names: `smoothstep` (the default), `step`, `straight`, `bezier` and `simplebezier`.

Pick one for every edge a renderer draws with its `path` field:

```ts
const edgeTypes = {
  default: {
    style: (edge, { selected }) => ({ color: selected ? accent : grey, width: 1.5 }),
    path: 'bezier',        // or (edge) => edge.data.kind === 'flow' ? 'bezier' : 'smoothstep'
    curvature: 0.25,       // bezier only, as XY Flow's `curvature`
    offset: 20,            // step and smoothstep: straight run out of each handle, or (edge) => number
  },
}
```

`offset` is XY Flow's `pathOptions.offset`: how far a step or smooth-step path runs straight out of each handle before it turns. Raise it to make room for decorations that sit next to the handles, such as cardinality badges.

Or set an edge's `type` to a shape name. When `edgeTypes` has no renderer of that name, the edge takes that shape and the `default` renderer's style, the way XY Flow's built-in edge types work:

```ts
{ id: 'e1', source: 'a', target: 'b', type: 'straight' }
```

Smooth step stays the default because it is the cheapest curve to draw. A bezier edge is drawn as more line segments than a smooth step one when zoomed in; zoomed out, segments shorter than about a pixel are merged, so the cost there is close to smooth step.

The geometry functions are exported for your own renderers and exports: `smoothStepGeometry`, `stepGeometry`, `straightGeometry`, `bezierGeometry`, `simpleBezierGeometry` and `edgePathGeometry(type, input)`.

## Dashed lines

`strokeDasharray` in an edge renderer's style draws the line dashed, like an SVG edge with `stroke-dasharray` in XY Flow: `[dash, gap]` in flow units, so the pattern scales with zoom.

```ts
const edgeTypes = {
  reference: {
    style: (edge, { selected }) => ({ color: selected ? accent : grey, width: 1.5, strokeDasharray: [6, 4] }),
  },
}
```

The pattern is static. It costs the same as a solid line, never keeps the canvas redrawing, and appears in `toPng()` and `toSvg()`. When the whole period is under about three device pixels (far zoomed out) the line is drawn solid at the pattern's average opacity, as the dashes would only flicker. Arrowheads stay solid, as in SVG.

`style().dash` is something else: dashes that march along the line every frame (an animated edge). Both can be used together, for example a dashed reference whose selection is shown by marching dashes on top.

## Arrowheads

`markerStart` and `markerEnd` take `"arrow"` (open), `"arrowclosed"` (filled), or an object:

```ts
{ id: 'e1', source: 'a', target: 'b', markerEnd: 'arrowclosed' }
{ id: 'e2', source: 'a', target: 'c', markerEnd: { type: 'arrow', color: '#2563eb', width: 20, height: 20 } }
```

| Field | Default | |
| --- | --- | --- |
| `type` | required | `"arrow"` or `"arrowclosed"` |
| `color` | the edge's colour | Any CSS colour or an RGBA tuple; follows the edge's selected colour when omitted |
| `width` / `height` | `12.5` | Size, as in XY Flow, scaled by the edge's line width |
| `strokeWidth` | the edge's width | Line width of an open arrow |

The tip sits on the handle, like XY Flow's markers, so a large handle dot can cover a small arrowhead. Arrowheads are skipped when they would be under about two pixels on screen.

## Labels

```ts
{
  id: 'e1', source: 'a', target: 'b',
  label: '1 : n',
  labelStyle: { font: { family: 'Inter', size: 11, weight: 500 }, color: '#334155' },
  labelShowBg: true,                    // default
  labelBgStyle: { fill: '#ffffff', stroke: '#e2e8f0', strokeWidth: 1 },
  labelBgPadding: [4, 2],               // [horizontal, vertical], default [2, 4]
  labelBgBorderRadius: 4,               // default 2
}
```

The props have XY Flow's names, but styles are typed values (a `FontSpec`, CSS colour strings or RGBA tuples) rather than CSS objects, because the label is drawn on the canvas. The label sits at the middle of the path: where XY Flow puts it for each path shape.

Labels share the machinery of node text: they are drawn only for edges on screen, they are recorded once and replayed until the edge or its selection changes, small text turns into a faint bar, and below `edgeLabelMinZoom` (default `0.3`) they are skipped, like an edge renderer's `decorate` output. A label is drawn before `decorate`, so a renderer can still add badges on top.

## Stacking

By default edges are drawn above background nodes (negative `zIndex`, such as groups) and below every other node. An edge's own `zIndex` moves it: negative draws it below every node, positive above every node. `elevateEdgesOnSelect` raises selected edges the same way. Hit testing follows the drawing order, and SVG export keeps it.

`elevateNodesOnSelect` (default `true`) draws selected and dragged nodes above the others; set it to `false` to keep nodes in their own order.

A diagram where no edge has a `zIndex` keeps the single edge pass of earlier versions, so this costs nothing unless used.

## Hit area

`interactionWidth` on an edge is the width, in px, of the band around its line that reacts to the pointer (default 12). Hit tests first check each edge's cached bounding box, so hovering over a dense diagram only measures the distance to the few edges near the pointer.

## Hidden edges

`hidden: true` on an edge, or on either of its nodes, takes it off the canvas, out of hit testing, the minimap and exports. Hidden elements are filtered out when the data changes, never in the per-frame loop, so hiding costs nothing while you pan and zoom.
