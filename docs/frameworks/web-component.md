---
title: 'Web component: a diagram canvas for Angular, Solid, Lit and plain HTML'
sidebar:
  label: Web component
description: The <thoth-flow> custom element, for Angular, Solid, Lit and plain HTML.
---

```ts
import 'thoth-flow/element' // registers <thoth-flow>
```

## Options are properties

Set options as JavaScript properties, not attributes (they are arrays, objects and functions). `onBeforeDelete` is a property too, not an event, because it returns an answer; see [deleting](/concepts/interaction/#deleting):

```ts
const flow = document.querySelector('thoth-flow')!
flow.nodeTypes = nodeTypes
flow.edgeTypes = edgeTypes
flow.nodes = nodes
flow.edges = edges

// Or several at once, with one update:
flow.setOptions({ nodes, edges, fitView: true })
```

The element needs a size: give it `display: block` and a height, or position it absolutely.

## Events

Callbacks are DOM `CustomEvent`s named after XY Flow's callbacks in kebab case. The callback's arguments are in `event.detail` by name, and the events are typed in TypeScript:

```ts
flow.addEventListener('nodes-change', (e) => (flow.nodes = applyNodeChanges(e.detail.changes, flow.nodes)))
flow.addEventListener('node-click', (e) => console.log(e.detail.node.id, e.detail.info.region))
flow.addEventListener('connect', (e) => (flow.edges = addEdge(e.detail.connection, flow.edges)))
flow.addEventListener('error', (e) => showFallback(e.detail.error))
```

`flow.instance` holds the imperative API once the canvas is running.

## Children

Light-DOM children are drawn above the canvas in screen space. Children with `slot="viewport"` are placed in flow coordinates and pan and zoom with the diagram.

`<thoth-flow-panel position="top-right">` pins a child to a side or corner, and `<thoth-flow-node-toolbar node-id="users">` keeps one next to a node while it is selected (attributes `position`, `align`, `offset`, and `visible="true|false"` to override). `isValidConnection`, like `onBeforeDelete`, is a property, not an event. See [Backgrounds, panels and node toolbars](/concepts/overlays/).

## Angular

Add `CUSTOM_ELEMENTS_SCHEMA` to the component, import `thoth-flow/element` once, and bind properties with `[nodes]="nodes"` and events with `(nodes-change)="onNodesChange($event)"`.
