---
title: Undo and redo
description: Built-in, opt-in undo and redo that records every content change and costs nothing when off.
---

XY Flow leaves undo to the app. Thoth Flow has it built in, and off until you ask for it:

```tsx
<ThothFlow history onHistoryChange={({ canUndo, canRedo }) => setButtons({ canUndo, canRedo })} ... />
```

`history` is `true` for the defaults, or `{ limit, mergeMs }`: the most steps kept (default 100) and how close together changes must be to count as one step (default 500 ms).

## What is recorded

History watches the nodes and edges the flow receives, whatever changed them: a drag, a resize, the Delete key, a connection, a data helper such as `updateNodeData`, or your own code. So an edit made in your sidebar is undoable just like a drag.

- Changes within `mergeMs` of each other are one step, so a burst of typing undoes in one go.
- `instance.batch(fn)` makes everything `fn` changes one step, however long it takes to come back.
- Selection is never a step, and undo keeps the selection the user has now. The viewport is not recorded.
- Only what changed is stored: each step keeps the elements it touched, before and after. Memory follows the size of the edits, not of the graph.

## Undoing

Ctrl+Z (Cmd+Z on a Mac) undoes; Ctrl+Shift+Z and Ctrl+Y redo. Like the Delete key, the keys act only after a press inside the canvas and never while typing in a field. `undoKeyCode` and `redoKeyCode` change them (`"Mod+z"`, where `Mod` is Ctrl or Cmd; `null` turns one off). When the [controls](/concepts/controls/) lock is on, the keys do nothing.

From code: `instance.undo()`, `redo()`, `canUndo()`, `canRedo()` and `clearHistory()`.

An undo goes out as ordinary `add`, `replace` and `remove` changes through `onNodesChange` and `onEdgesChange`. An app that applies changes with `applyNodeChanges` / `applyEdgeChanges` needs nothing else, and when the arrays come back the flow recognises them and does not record them as a new step.

## When to keep your own

An app whose undo must also cover state outside the canvas (a document title, settings, side panels) can leave `history` off and keep its own stack.
