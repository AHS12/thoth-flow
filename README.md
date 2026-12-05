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
  <a href="https://github.com/AHS12/thoth-blueprint"><img src="https://img.shields.io/badge/used%20by-ThothBlueprint-0d2c4e?logo=github" alt="Used by ThothBlueprint"></a>
</p>

<p align="center">
  A GPU-rendered node and edge canvas with an <a href="https://xyflow.com">XY Flow</a>-shaped API,<br>
  for React, Vue, Svelte and plain JavaScript.
</p>

<p align="center">
  <a href="https://thoth-flow.ahs12.xyz"><b>Documentation</b></a> ·
  <a href="https://thoth-flow.ahs12.xyz/playground/"><b>Playground</b></a> ·
  <a href="https://thoth-flow.ahs12.xyz/getting-started/quick-start/"><b>Quick start</b></a>
</p>

Nodes are drawn with WebGL2 from cached display lists instead of one DOM element per node, so diagrams with thousands of rich nodes stay smooth. Text is rasterised by the browser's own font engine at device resolution, so it looks like the HTML it replaces.

> Status: pre-release (0.x). The API follows XY Flow and may still change before 1.0.

## Used by

<table>
  <tr>
    <td width="72" align="center">
      <a href="https://github.com/AHS12/thoth-blueprint"><img src="https://raw.githubusercontent.com/AHS12/thoth-blueprint/refs/heads/main/public/ThothBlueprint-icon.svg" width="56" height="56" alt="ThothBlueprint logo"></a>
    </td>
    <td>
      <a href="https://github.com/AHS12/thoth-blueprint"><b>ThothBlueprint</b></a>: the offline-first database diagram editor Thoth Flow was built for.
      Diagrams with more than 50 tables switch to Thoth Flow automatically, and 5,000-table schemas pan and zoom smoothly.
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

## Browser support

WebGL2: Chrome and Edge 56+, Firefox 51+, Safari 15+. When the canvas cannot start, it calls `onError` instead of throwing, and `detectGpuSupport()` lets you check ahead of time. See [GPU fallback](https://thoth-flow.ahs12.xyz/concepts/gpu-fallback/).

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
