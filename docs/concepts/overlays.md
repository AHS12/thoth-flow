---
title: Backgrounds, panels and node toolbars
description: Dots, lines and crosses behind the canvas; panels pinned to the flow; toolbars that follow nodes.
---

## Backgrounds

```ts
background: { variant: 'lines', gap: 20, color: '#eef2f7' }
```

| Option | Default | |
| --- | --- | --- |
| `variant` | `"dots"` | `"dots"`, `"lines"` or `"cross"` |
| `gap` | `20` | Distance between dots or lines in flow units, or `[x, y]` |
| `size` | `1` (dots), `6` (cross) | Dot diameter or cross arm length, in flow units |
| `lineWidth` | `1` | Line and cross width in px |
| `offset` | `0` | Shifts the pattern, in flow units, or `[x, y]` |
| `color` | | Any CSS colour |
| `bgColor` | | Fill behind the pattern |

Pass an array to stack patterns, for example a fine and a coarse grid:

```ts
background: [
  { variant: 'lines', gap: 20, color: '#eef2f7' },
  { variant: 'lines', gap: 100, color: '#dbe3ee' },
]
```

The background is CSS on the flow's element, not drawn by the GPU or the Canvas 2D fallback, so it costs nothing per frame beyond moving its offset. A pattern whose spacing drops below 6 px on screen is left out, as it would only be noise. Lines and crosses fade out gradually between 16 px and 6 px, so zooming out never turns a fine grid into a mesh while the coarse one stays.

## Panels

A panel pins content to one of eight places: `top-left` (default), `top-center`, `top-right`, `bottom-left`, `bottom-center`, `bottom-right`, `center-left`, `center-right`.

```tsx
<ThothFlow ...>
  <Panel position="top-right">
    <button onClick={save}>Save</button>
  </Panel>
</ThothFlow>
```

`<Panel>` exists in React, Vue and Svelte. Without a framework, `createPanel(handle, { position })` returns an element in the flow's overlay; on `<thoth-flow>` use a `<thoth-flow-panel position="top-right">` child.

## Node toolbars

A node toolbar sits next to a node and follows it while the view pans and zooms. By default it shows while exactly that node is selected and not being dragged, as in XY Flow.

```tsx
<ThothFlow ...>
  <NodeToolbar nodeId="users" position="top" align="center" offset={10}>
    <button onClick={duplicate}>Duplicate</button>
  </NodeToolbar>
</ThothFlow>
```

| Prop | Default | |
| --- | --- | --- |
| `nodeId` | | One id, or several: the toolbar then sits against their bounding box and shows while exactly those are selected |
| `isVisible` | | `true` or `false` overrides the default |
| `position` | `"top"` | Side of the node |
| `align` | `"center"` | `"start"`, `"center"` or `"end"` along that side |
| `offset` | `10` | Gap in px |

The toolbar is screen-space DOM, so its text stays crisp at any zoom. It is moved with one transform per frame, and only while a toolbar exists; it is hidden while its node is off screen. Without a framework, `handle.attachNodeToolbar(element, options)` returns `{ update, destroy }`; on `<thoth-flow>` use `<thoth-flow-node-toolbar node-id="users" position="top">`.
