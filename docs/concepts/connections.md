---
title: Connections and reconnecting edges
description: Validating connections, connection events, loose mode, click to connect, the connection line, and dragging edge ends to other handles.
---

A connection starts on a handle a node renderer declares in `connectionHandles`, and ends on another one. `onConnect(connection)` reports it; `addEdge(connection, edges)` turns it into an edge.

## Validating

`isValidConnection(connection)` decides whether two handles may be connected:

```ts
isValidConnection: (c) => c.source !== c.target
```

It is asked when the pointer reaches a new handle, not on every pointer move. A rejected handle does not snap the line to itself, the line turns red (`connectionLineStyle.invalidStroke`), and dropping there does not call `onConnect`.

In Vue, `isValidConnection` is a prop (a function), not an event, because it returns an answer. On `<thoth-flow>` it is a property.

## Events

`onConnectStart(event, { nodeId, handleId, handleType })` runs when a connection starts, by dragging or by clicking a handle. `onConnectEnd(event, state)` runs when it ends, whatever the outcome:

| `state` | |
| --- | --- |
| `isValid` | `true` when `onConnect` was called |
| `fromNode`, `fromHandle` | Where it started |
| `toNode`, `toHandle` | Where it ended; `null` on empty canvas or when cancelled |
| `to` | The pointer, in flow units |

A drop on empty canvas has `toNode: null`, which is how to "drop to create a node":

```ts
onConnectEnd: (event, state) => {
  if (!state.toNode) addNodeAt(state.to, state.fromNode)
}
```

## Loose mode

By default (`connectionMode: "strict"`) connections run from source handles to target handles. `"loose"` lets any handle connect to any other, and a connection can then also start on a target handle. The `Connection` still lists a source handle as `source` when one of the two is a source.

## Click to connect

`connectOnClick` (default `true`): click a handle, then click another one. The line follows the pointer in between. Escape, or a click anywhere else, cancels.

## The connection line

`connectionLineType` picks the path while connecting: `"smoothstep"` (default), `"step"`, `"straight"`, `"bezier"` or `"simplebezier"`. `connectionLineStyle` sets its look:

```ts
connectionLineStyle: { stroke: '#6366f1', strokeWidth: 1.5, strokeDasharray: [4, 3], invalidStroke: '#ef4444' }
```

Colours are CSS colours or RGBA tuples; sizes are in flow units.

## Reconnecting edges

With `edgesReconnectable`, the ends of edges can be dragged to other handles. It is off by default, so apps that never asked for it see no change; an edge's own `reconnectable` (`true`, `"source"` or `"target"`) overrides it. The ends of selected edges show small grips, and the cursor changes over any movable end. `reconnectRadius` (default 10 px) is how close a press must be.

Reconnecting uses the connection gesture, so `isValidConnection`, `connectionMode`, auto-pan and the connection line apply. `reconnectEdge` from the core entry updates your edges:

```ts
onReconnect: (oldEdge, connection) => (edges = reconnectEdge(oldEdge, connection, edges)),
onReconnectEnd: (event, edge, handleType, state) => {
  // Dropped on empty canvas: delete the edge.
  if (!state.isValid && !state.toNode) edges = edges.filter((e) => e.id !== edge.id)
},
```

`onReconnectStart(event, edge, handleType)` runs when an end is picked up; `handleType` is the end being moved.
