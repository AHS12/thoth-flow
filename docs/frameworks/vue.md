---
title: 'Vue node editor and diagram component'
sidebar:
  label: Vue
description: "<ThothFlow>, <ViewportPortal>, <Panel>, <NodeToolbar> and useThothFlow() for Vue 3."
---

```ts
import { ThothFlow, ViewportPortal, useThothFlow } from 'thoth-flow/vue'
```

Options are props (`:nodes`, `:node-types`, `:fit-view`, ...). Callbacks are Vue events with XY Flow's names in kebab case:

| XY Flow callback | Vue event |
| --- | --- |
| `onNodesChange` | `@nodes-change` |
| `onEdgesChange` | `@edges-change` |
| `onConnect` | `@connect` |
| `onNodeClick` | `@node-click` |
| `onSelectionChange` | `@selection-change` |
| `onViewportChange` | `@viewport-change` |
| `onInit` / `onError` / `onFrame` | `@init` / `@error` / `@frame` |

Every other callback follows the same rule, except `onBeforeDelete`: it answers (cancel, confirm or narrow a delete), so it is a function prop, `:on-before-delete="checkDelete"`, not an event. See [deleting](/concepts/interaction/#deleting).

## Reactivity

Hold `nodes` and `edges` in a `shallowRef` and replace the array to update it. Deep `ref`s work, but every read the engine makes then goes through a Vue proxy, which adds up with thousands of nodes.

```vue
<script setup lang="ts">
import { shallowRef } from 'vue'
import { applyNodeChanges, type NodeChange } from 'thoth-flow'

const nodes = shallowRef(initialNodes)
const onNodesChange = (changes: NodeChange[]) => (nodes.value = applyNodeChanges(changes, nodes.value))
</script>
```

## The instance

A template ref on `<ThothFlow>` exposes the instance methods (`fitView`, `setViewport`, `toPng`, ...). Inside the component's slot, `useThothFlow()` returns a `shallowRef` that holds the instance once the canvas has mounted.

## Slots

The default slot is drawn above the canvas in screen space. Content inside `<ViewportPortal>` is placed in flow coordinates and pans and zooms with the diagram.

`<Panel position="top-right">` pins content to a side or corner, and `<NodeToolbar nodeId="...">` keeps content next to a node while it is selected; both take pointer events. See [Backgrounds, panels and node toolbars](/concepts/overlays/). Use `v-model:viewport` for a controlled viewport; `isValidConnection`, like `onBeforeDelete`, is a function prop.
