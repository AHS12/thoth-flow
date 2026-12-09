---
title: 'React node editor and diagram component'
sidebar:
  label: React
description: "<ThothFlow>, <ViewportPortal>, <Panel>, <NodeToolbar> and useThothFlow() for React 18 and 19."
---

```tsx
import { NodeToolbar, Panel, ThothFlow, ViewportPortal, useThothFlow, type FlowInstance } from 'thoth-flow/react'
```

`<ThothFlow>` takes every option from the [API reference](/reference/api/) as a prop, with XY Flow's names: `nodes`, `edges`, `nodeTypes`, `edgeTypes`, `onNodesChange`, `onConnect`, `fitView`, `minZoom`, and so on. It also takes `className` and `style` for its container.

Changing a callback prop never restarts the canvas, so inline arrow functions are fine. `nodeTypes` and `edgeTypes` should be stable objects (module level or `useMemo`).

## The instance

Get the imperative API with a ref, `onInit`, or from a child with `useThothFlow()`:

```tsx
const flow = useRef<FlowInstance>(null)

<ThothFlow ref={flow} ... />
<button onClick={() => flow.current?.fitView({ duration: 300 })}>Fit</button>
```

## Children

Children are drawn above the canvas in screen space: toolbars, legends, panels. Wrap them in `<ViewportPortal>` to place them in flow coordinates instead, so they pan and zoom with the diagram:

```tsx
<ThothFlow {...props}>
  <div className="legend">Legend</div>
  <ViewportPortal>
    <div style={{ position: 'absolute', transform: `translate(${x}px, ${y}px)` }}>Pinned to the diagram</div>
  </ViewportPortal>
</ThothFlow>
```

Both layers ignore pointer events by default so the canvas keeps receiving drags; set `pointer-events: auto` on anything interactive.

`<Panel position="top-right">` pins content to a side or corner, and `<NodeToolbar nodeId="...">` keeps content next to a node while it is selected; both take pointer events. See [Backgrounds, panels and node toolbars](/concepts/overlays/).

## Next.js

The entry is marked `"use client"`, so it can be imported directly in App Router pages.
