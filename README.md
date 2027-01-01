<p align="center">
  <img src="https://raw.githubusercontent.com/AHS12/thoth-flow/main/website/public/favicon.svg" width="96" height="96" alt="Thoth Flow logo: a crescent moon drawn as nodes and edges">
</p>

<h1 align="center">Thoth Flow</h1>

<p align="center">
  <a href="https://www.npmjs.com/package/thoth-flow"><img src="https://img.shields.io/npm/v/thoth-flow?color=5847e8&label=npm" alt="npm version"></a>
  <a href="https://www.npmjs.com/package/thoth-flow"><img src="https://img.shields.io/npm/dm/thoth-flow?color=5847e8" alt="npm downloads"></a>
  <a href="https://bundlejs.com/?q=thoth-flow"><img src="https://img.shields.io/bundlejs/size/thoth-flow?color=5847e8" alt="Bundle size"></a>
  <a href="https://github.com/AHS12/thoth-flow/actions/workflows/ci.yml"><img src="https://github.com/AHS12/thoth-flow/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/npm/types/thoth-flow?color=5847e8" alt="TypeScript types included">
  <a href="https://github.com/AHS12/thoth-flow/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/thoth-flow?color=5847e8" alt="MIT license"></a>
  <a href="https://thoth-blueprint.ahs12.xyz/"><img src="https://img.shields.io/badge/used%20by-ThothBlueprint-0d2c4e" alt="Used by ThothBlueprint"></a>
</p>

<p align="center">
  A GPU-rendered node editor and diagram canvas with a <a href="https://reactflow.dev">React Flow</a> (XY Flow)-shaped API,<br>
  for React, Vue, Svelte and plain JavaScript.
</p>

<p align="center">
  <a href="https://thoth-flow.ahs12.xyz"><b>Documentation</b></a> ·
  <a href="https://thoth-flow.ahs12.xyz/playground/"><b>Playground</b></a> ·
  <a href="https://thoth-flow.ahs12.xyz/getting-started/quick-start/"><b>Quick start</b></a>
</p>

Nodes are drawn with WebGL2 from cached display lists instead of one DOM element per node, so diagrams with thousands of rich nodes stay smooth: a fast alternative to React Flow for large flowcharts, workflow editors, database schemas, org charts and mind maps. Text is rasterised by the browser's own font engine at device resolution, so it looks like the HTML it replaces.

Coming from React Flow? Your nodes, edges and `applyNodeChanges` handlers carry over: see [Coming from React Flow](https://thoth-flow.ahs12.xyz/getting-started/from-react-flow/).

> Status: pre-release (0.x). The API follows XY Flow and may still change before 1.0.

## Features

- **GPU first:** WebGL2 rendering from cached display lists, with no DOM element per node.
- **Canvas 2D fallback:** no usable GPU? It switches to Canvas 2D by itself and the diagram still renders. [More below](#gpu-first-with-a-canvas-2d-fallback).
- **Crisp text:** rasterised by the browser's own font engine at device resolution.
- **XY Flow-shaped API:** the same node, edge and change shapes, prop names and helpers (`applyNodeChanges`, `addEdge`, ...).
- **Every framework from one package:** React, Vue, Svelte, a `<thoth-flow>` web component, and plain JavaScript.
- **Edges:** smooth step, step, straight and bezier paths, your own routes with draggable bends, floating ends, spacing between edges, arrowheads, and labels, all drawn on the canvas.
- **Shapes and pictures:** any SVG path and any image inside a node, sharp at every zoom and included in PNG and SVG exports.
- **Editing built in:** auto-pan near the edge while dragging, Delete key with `onBeforeDelete` to confirm or cancel, configurable modifier keys, trackpad panning, drag handles, partial box selection.
- **Connections:** `isValidConnection`, click to connect, loose mode, edge reconnection, styled connection line.
- **Drawing by hand:** a pen and an eraser for mouse, pen and touch, with pressure and smoothing; lines are ordinary nodes.
- **Undo and redo:** opt-in with one option; records every content change, stores only what changed.
- **Limits:** keep nodes inside an area or on screen (`nodeExtent: "viewport"`), keep the view inside an area.
- **Minimap, controls, panels and node toolbars;** dot, line and cross backgrounds.
- **PNG and SVG export** of the whole diagram.
- **Measured in the open:** a [performance lab](https://thoth-flow.ahs12.xyz/benchmarks/) you can run in your browser or with `pnpm bench`.

## Used by

<table>
  <tr>
    <td width="72" align="center">
      <a href="https://thoth-blueprint.ahs12.xyz/"><img src="https://raw.githubusercontent.com/AHS12/thoth-blueprint/refs/heads/main/public/ThothBlueprint-icon.svg" width="56" height="56" alt="ThothBlueprint logo"></a>
    </td>
    <td>
      <a href="https://thoth-blueprint.ahs12.xyz/"><b>ThothBlueprint</b></a>: the offline-first database diagram editor Thoth Flow was built for (<a href="https://github.com/AHS12/thoth-blueprint">source</a>).
      Every diagram is drawn with Thoth Flow, and 5,000-table schemas pan and zoom smoothly.
    </td>
  </tr>
</table>

Using Thoth Flow in your project? Open a pull request to add it here.

## Install

```sh
npm install thoth-flow
```

One package, one entry point per framework. Frameworks are optional peer dependencies, so you only ever load the one you use.

| Import | For |
| --- | --- |
| `thoth-flow` | Engine, types, helpers and `mount()` for plain JavaScript |
| `thoth-flow/react` | React 18 and 19 |
| `thoth-flow/vue` | Vue 3 |
| `thoth-flow/svelte` | Svelte 5 |
| `thoth-flow/element` | `<thoth-flow>` web component for Angular, Solid, Lit, plain HTML |

Optional extras such as the [minimap](https://thoth-flow.ahs12.xyz/concepts/minimap/) are options on the same component (`minimap`), off by default.

## Quick start (React)

```tsx
import { useState } from "react";
import { applyNodeChanges, parseColor, type FlowNode, type NodeRenderers, type EdgeRenderers } from "thoth-flow";
import { ThothFlow } from "thoth-flow/react";

const ink = parseColor("#0f172a");
const white = parseColor("#ffffff");

// A renderer says how a node type looks; it replaces XY Flow's node component.
const nodeTypes: NodeRenderers = {
  box: {
    measure: () => ({ width: 160, height: 48 }),
    draw(node: FlowNode, p, state) {
      p.rect(0, 0, 160, 48, { fill: white, stroke: ink, strokeWidth: state.selected ? 2 : 1, radius: 6 });
      p.text(String(node.data.label), 80, 24, { font: { family: "system-ui", size: 13 }, color: ink, align: "center", background: white });
    },
  },
};
const edgeTypes: EdgeRenderers = { default: { style: () => ({ color: ink, width: 1.5 }) } };

export function App() {
  const [nodes, setNodes] = useState<FlowNode[]>([
    { id: "a", type: "box", position: { x: 0, y: 0 }, data: { label: "Hello" } },
    { id: "b", type: "box", position: { x: 260, y: 80 }, data: { label: "Thoth Flow" } },
  ]);
  return (
    <div style={{ height: 500 }}>
      <ThothFlow
        nodes={nodes}
        edges={[{ id: "a-b", source: "a", target: "b" }]}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={(changes) => setNodes((ns) => applyNodeChanges(changes, ns))}
      />
    </div>
  );
}
```

Vue, Svelte, web component and plain JavaScript versions are in the [quick start](https://thoth-flow.ahs12.xyz/getting-started/quick-start/).

## GPU first, with a Canvas 2D fallback

Every canvas starts on **WebGL2** (Chrome and Edge 56+, Firefox 51+, Safari 15+). When WebGL2 cannot run, Thoth Flow does not show an error: it switches to a **Canvas 2D** renderer that draws the same scene on the CPU.

| Situation | What happens |
| --- | --- |
| WebGL2 works (almost every desktop and phone) | Draws with WebGL2 |
| No WebGL2, or the GPU is blocked or disabled | Draws with Canvas 2D and calls `onFallback` |
| The GPU context is lost and does not come back | Switches to Canvas 2D in place, keeping the viewport and selection, and calls `onFallback` |
| Neither can start | Calls `onError` |

Nothing in your code changes. Both renderers draw from the same data with the same text atlas, so the picture is the same (exports differ on fewer than 0.2 % of pixels, all anti-aliased edges). The fallback is slower with very large views: in the [performance lab](https://thoth-flow.ahs12.xyz/benchmarks/), 10,000 nodes all in view took 4.0 ms per frame on WebGL2 and 14.4 ms on Canvas 2D (0.4.0, one desktop).

```tsx
<ThothFlow
  {...props}
  onFallback={(reason) => console.info("Drawing without the GPU:", reason.message)}
/>
```

`instance.getRenderer()` (or `stats.renderer` in `onFrame`) tells you which renderer is drawing. To try the fallback on a machine with a GPU, pass `renderer="canvas2d"`. More in [GPU and the Canvas 2D fallback](https://thoth-flow.ahs12.xyz/concepts/gpu-fallback/), and compare both in the [playground](https://thoth-flow.ahs12.xyz/playground/).

## Repository layout

| Path | What |
| --- | --- |
| `src/core` | Engine, `mount()`, types and helpers (`thoth-flow`) |
| `src/react`, `src/vue`, `src/svelte`, `src/element` | Framework entry points |
| `examples/` | The same demo in React, Vue, Svelte and plain JavaScript |
| `docs/` | Documentation pages (Markdown) |
| `website/` | Documentation site (Astro Starlight, deployed to Cloudflare; not published to npm) |

## Development

Requires Node 24 (see `.nvmrc`) and pnpm.

```sh
pnpm install
pnpm build            # the package, into dist/
pnpm check            # type-check, lint, unit tests, build, package checks
pnpm dev              # rebuild the package on change
pnpm --filter @examples/react dev   # or vue (5172), svelte (5173), vanilla (5170); react is 5171
pnpm docs:dev         # documentation site on http://localhost:4321
```

The examples and the docs site use the built package from `dist/`, so run `pnpm build` (or keep `pnpm dev` running) first.

## License

[MIT](./LICENSE) © Azizul Hakim
