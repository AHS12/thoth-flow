---
title: 'Svelte node editor and diagram component'
sidebar:
  label: Svelte
description: "<ThothFlow>, <ViewportPortal>, <Panel>, <NodeToolbar> and useThothFlow() for Svelte 5."
---

```svelte
<script lang="ts">
  import { ThothFlow, ViewportPortal } from 'thoth-flow/svelte'
</script>
```

Svelte 5 uses callback props, so every option and callback keeps its XY Flow name: `onNodesChange`, `onConnect`, `onNodeClick`, `fitView`, `minZoom`, ... The container also takes `class` and `style`.

## Reactivity

Hold `nodes` and `edges` in `$state.raw` and assign a new array to update them:

```svelte
<script lang="ts">
  import { applyNodeChanges } from 'thoth-flow'
  let nodes = $state.raw(initialNodes)
</script>

<ThothFlow {nodes} {edges} {nodeTypes} {edgeTypes} onNodesChange={(c) => (nodes = applyNodeChanges(c, nodes))} />
```

Deep `$state` works, but turns every node into a proxy, which is slower with large graphs.

## The instance

Bind it: `<ThothFlow bind:instance={flow} ... />`. It is `null` until the canvas has mounted. Inside the component, `useThothFlow()` returns a getter for the same instance.

## Children

Children are drawn above the canvas in screen space. Content inside `<ViewportPortal>` is placed in flow coordinates.

`<Panel position="top-right">` pins content to a side or corner, and `<NodeToolbar nodeId="...">` keeps content next to a node while it is selected; both take pointer events. See [Backgrounds, panels and node toolbars](/concepts/overlays/). Use `bind:viewport` for a controlled viewport.

## SvelteKit

The package ships its Svelte components as source through the `svelte` export condition, so SvelteKit and `vite-plugin-svelte` compile them with your app. The canvas mounts in `onMount`, so server rendering outputs only the empty container.
