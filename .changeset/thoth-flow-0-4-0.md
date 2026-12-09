---
"thoth-flow": minor
---

XY Flow parity, Tier 2, plus opt-in undo and redo. Everything is additive: no default changes for existing apps.

- **Limits:** `nodeExtent` (a rectangle, or `"viewport"` to keep nodes on screen), node `extent`, and `translateExtent`. A multi-selection stops at a limit as one block.
- **Controlled viewport:** the `viewport` prop is applied whenever it changes; the user can still pan and zoom in between (`v-model:viewport` in Vue, `bind:viewport` in Svelte).
- **Connections:** `isValidConnection` (asked once per handle reached), `onConnectStart`, `onConnectEnd`, `connectionMode: "loose"`, `connectOnClick` (on by default), `connectionLineType` and `connectionLineStyle`.
- **Edge reconnection:** `edgesReconnectable` (off by default), edge `reconnectable`, `reconnectRadius`, `onReconnectStart`, `onReconnect`, `onReconnectEnd`.
- **Stacking:** edge `zIndex` (negative below every node, positive above), `elevateEdgesOnSelect`, `elevateNodesOnSelect`.
- **Edge hit area:** edge `interactionWidth`; hit tests check each edge's bounding box first, which makes hovering dense diagrams cheaper.
- **Uncontrolled mode and data helpers:** `defaultNodes` / `defaultEdges`; instance `setNodes`, `setEdges`, `addNodes`, `addEdges`, `updateNode`, `updateNodeData`, `updateEdge`, `updateEdgeData`, `toObject`. Calls in one task are applied together and reach `onNodesChange` as `add` / `replace` / `remove` changes, which `applyNodeChanges` and `applyEdgeChanges` now handle.
- **Undo and redo:** `history` (off by default), `undo()`, `redo()`, `canUndo()`, `canRedo()`, `clearHistory()`, `batch(fn)`, `onHistoryChange`, and the `undoKeyCode` / `redoKeyCode` keys. Steps store only what changed.
- **Backgrounds:** `variant` `"dots"`, `"lines"` or `"cross"`, `gap` as `[x, y]`, `lineWidth`, `offset`, `bgColor`, and arrays to stack several.
- **Frame stats:** `onFrame` and `getStats()` report `drawCalls` (1 per frame on WebGL2; one per primitive on Canvas 2D).
- **Panel and NodeToolbar** in React, Vue and Svelte; `createPanel` and `handle.attachNodeToolbar` in the core; `<thoth-flow-panel>` and `<thoth-flow-node-toolbar>` for the web component.
