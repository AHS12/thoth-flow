---
title: 'Minimap: an overview of large diagrams'
sidebar:
  label: Minimap
description: A small overview of the whole diagram, with the visible area marked. Off by default.
---

The minimap shows the whole diagram in a corner of the canvas, with the part you are looking at outlined. Click or drag on it to move the view; use the wheel over it to zoom. It is the counterpart of XY Flow's `<MiniMap>`.

It is **off by default**. Turn it on with the `minimap` option:

```tsx
<ThothFlow minimap {...props} />              // React and Svelte
<ThothFlow minimap v-bind="props" />          // Vue
flow.minimap = true                           // <thoth-flow>
mount(container, { minimap: true, ...rest })  // plain JavaScript
```

`true` uses the defaults. Pass an object to place and style it, and `false` (or nothing) to hide it again. It can be switched on and off at any time.

```ts
minimap: {
  position: 'bottom-left',
  width: 240,
  height: 160,
  nodeColor: (node) => (node.data.status === 'failed' ? '#dc2626' : '#94a3b8'),
  maskColor: 'rgba(0, 0, 0, 0.3)',
}
```

[See it in the playground](/playground/); the **Minimap** button there turns it on and off.

## Options

| Option | Default | |
| --- | --- | --- |
| `position` | `"bottom-right"` | `"top-left"`, `"top-right"`, `"bottom-left"` or `"bottom-right"` |
| `width` / `height` | `200` / `150` | Size in CSS pixels |
| `nodeColor` | the renderer's `lodColor` | A CSS colour, or a function `(node) => string` |
| `backgroundColor` | white | Background of the minimap |
| `maskColor` | light grey | Shade over the part of the diagram outside the view |
| `maskStrokeColor` / `maskStrokeWidth` | violet / `1.5` | Outline of the visible area |
| `borderColor` | light grey | Border of the minimap box |
| `pannable` | `true` | Click or drag to move the view |
| `zoomable` | `true` | Wheel to zoom the view |
| `ariaLabel` | `"Mini map"` | Accessible name |

By default each node is drawn in the colour its [node renderer](/concepts/node-renderers/) returns from `lodColor`, the flat colour used when the node is tiny on the main canvas. So a renderer that already has a `lodColor` looks right in the minimap with no extra setup. For a dark theme, set `backgroundColor`, `borderColor` and `maskColor` to match it.

## Performance

The minimap is its own small 2D canvas. The nodes are drawn into a cached image only when the layout changes (new data, a drag, a resize); every other frame just copies that image and draws the outline of the view. So it stays cheap with tens of thousands of nodes, and it works the same with the GPU renderer and the [Canvas 2D fallback](/concepts/gpu-fallback/).

In React, a `minimap` object written inline is a new object on every render, which makes the minimap redraw its nodes each time. Define it once outside the component, or with `useMemo`.
