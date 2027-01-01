---
title: Drawing by hand
description: A pen and an eraser for mouse, pen and touch, with pressure, smoothing and undo.
---

Set `drawing` and the pointer draws on the canvas instead of panning and moving nodes. Each finished line arrives in `onDraw`; `strokeToNode` turns it into a node, and `strokeRenderer` draws that node. A Thoth Flow extension: in XY Flow you build drawing yourself.

```tsx
import { strokeRenderer, strokeToNode } from 'thoth-flow'
import { ThothFlow } from 'thoth-flow/react'

const nodeTypes = { stroke: strokeRenderer }

<ThothFlow
  nodes={nodes}
  nodeTypes={nodeTypes}
  onNodesChange={onNodesChange}
  drawing={penDown ? { color: '#dc2626', width: 4 } : null}
  onDraw={(stroke) => setNodes((ns) => [...ns, strokeToNode(stroke)])}
/>
```

In Vue it is `:drawing` and `@draw`, in Svelte `drawing` and `onDraw`, and on `<thoth-flow>` the `drawing` property and the `draw` event (`event.detail.stroke`). Nothing is added unless you add it in `onDraw`.

## Options

| Option | Default | |
| --- | --- | --- |
| `tool` | `"pen"` | `"pen"` or `"eraser"` |
| `color` | `"#1e293b"` | |
| `width` | `3` | In flow units, so a line scales with the diagram |
| `opacity` | `1` | About 0.4 with a wide line makes a marker |
| `smoothing` | `0.5` | How much shaking is evened out, 0 to 1. The line always ends where the pointer does |
| `pressure` | `true` | A pen that reports pressure draws thicker and thinner. Mouse and touch draw an even line |
| `eraserSize` | `16` | Diameter in screen pixels |
| `pointers` | all | Which of `"mouse"`, `"pen"` and `"touch"` draw. The rest move the view |

`null` switches drawing off. The lock button of the [controls](/concepts/controls/) does too.

## Moving around while drawing

- Space and drag, the middle button and the wheel work as always.
- Two fingers pinch and pan. A second finger that lands later is taken for a resting hand, and the line goes on. A pen goes before a hand that touched first.
- With `pointers: ['pen', 'mouse']` one finger pans and only the pen draws, which suits tablets.
- Escape gives up the line being drawn.

## Lines are nodes

A line can be selected, moved, resized, stacked with `zIndex`, saved as JSON, exported to PNG and SVG, and undone: with [`history`](/concepts/history/) on, each line is one step. Only the line itself can be clicked, so a circle around a node does not get in the way of that node.

`strokeToNode(stroke, { id, type, zIndex })` sets or replaces fields of the node. To store or draw lines your own way, use the stroke as it is: `{ points, color, width, opacity, pointerType }`, where each point is `[x, y]` or `[x, y, pressure]` in flow units.

## Eraser

`drawing={{ tool: 'eraser' }}` removes what it touches when the pointer is released, through the same path as the Delete key: `onBeforeDelete` can refuse, and `onNodesChange` gets `remove` changes. The other end of a pen erases too, without switching tools.

It only removes nodes and edges whose renderer says `erasable: true`, so your diagram is safe by default. `strokeRenderer` says so. Anything with `deletable: false` stays.

## Nodes that do not fill their box

`hitTest(node, x, y, tolerance)` on a [node renderer](/concepts/node-renderers/) decides whether a point is on the node. Lines use it, and so can a round or hollow node of your own.
