---
title: 'Introduction: a GPU node editor for large diagrams'
sidebar:
  label: Introduction
description: What Thoth Flow is, and when to use it instead of XY Flow.
---

Thoth Flow is a node and edge canvas that draws with WebGL2 instead of one DOM element per node. Its data shapes, props and events follow [React Flow](https://reactflow.dev) ([XY Flow](https://xyflow.com)), so most of what you know carries over. Coming from React Flow? See [Coming from React Flow](/getting-started/from-react-flow/).

It is built for the GPU, and does not depend on one: where WebGL2 is unavailable it falls back to Canvas 2D by itself, so a diagram always renders. See [GPU and the Canvas 2D fallback](/concepts/gpu-fallback/).

## Used in production by ThothBlueprint

Thoth Flow was built for, and is battle-tested in, [ThothBlueprint](https://thoth-blueprint.ahs12.xyz/), an open-source ([source on GitHub](https://github.com/AHS12/thoth-blueprint)), offline-first database diagram editor. ThothBlueprint draws every diagram with Thoth Flow, and schemas with 5,000 tables pan and zoom smoothly in it.

Using Thoth Flow in your project? [Open a pull request](https://github.com/AHS12/thoth-flow/edit/main/README.md) to add it to the README's "Used by" list.

## When to use it

Use Thoth Flow when:

- your diagrams have hundreds to tens of thousands of nodes;
- your nodes have rich content (headers, rows, icons, badges), not just one label;
- you want text that looks as sharp as HTML at every zoom level.

Stay with XY Flow when:

- your nodes need real HTML inside them: form inputs, embedded editors, arbitrary components;
- your graphs are small and DOM rendering is already fast enough.

## The one new idea: node renderers

In XY Flow a custom node is a component. In Thoth Flow it is a **renderer**: an object that measures the node and draws it with a small painter API (rectangles, shadows, text, icons). The drawing is recorded once and replayed by the GPU until the node changes. See [Node renderers](/concepts/node-renderers/).

## What is in the package

One npm package, several entry points. Install it once and import only the one you need:

| Import | For |
| --- | --- |
| `thoth-flow` | The engine, types, helpers and `mount()` for plain JavaScript |
| `thoth-flow/react` | React 18 and 19 |
| `thoth-flow/vue` | Vue 3 |
| `thoth-flow/svelte` | Svelte 5 |
| `thoth-flow/element` | The `<thoth-flow>` web component, for Angular, Solid, Lit or plain HTML |

Each framework is an optional peer dependency, so installing the package never pulls in a framework you do not use.
