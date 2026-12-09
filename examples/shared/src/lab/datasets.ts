/**
 * Seeded datasets for the performance lab. The same size always builds the same
 * graph, so runs on different machines and different versions compare like for like.
 */
import { parseColor, type EdgeRenderer, type EdgeRenderers, type FlowEdge, type FlowNode, type FontSpec, type NodeRenderer, type NodeRenderers } from "thoth-flow";
import { schemaScene } from "../scenes/schema";
import { SCENES } from "../scenes";
import { random, SANS } from "../theme";

export type DatasetId = "simple" | "rich" | "edges" | "mixed";

export interface Dataset {
  nodes: FlowNode[];
  edges: FlowEdge[];
  nodeTypes: NodeRenderers;
  edgeTypes: EdgeRenderers;
}

const SIMPLE_W = 140;
const SIMPLE_H = 40;
const font: FontSpec = { family: SANS, size: 12 };
const fill = parseColor("#ffffff");
const border = parseColor("#cbd5e1");
const accent = parseColor("#2563eb");
const text = parseColor("#0f172a");
const line = parseColor("#94a3b8");

type SimpleNode = FlowNode & { type: "simple"; data: { label: string } };

/** A plain box with one line of text: the cheapest node that still draws text. */
const simple: NodeRenderer<SimpleNode> = {
  measure: () => ({ width: SIMPLE_W, height: SIMPLE_H }),
  draw(node, p, state) {
    p.rect(0, 0, SIMPLE_W, SIMPLE_H, { fill, stroke: state.selected ? accent : border, strokeWidth: state.selected ? 2 : 1, radius: 6 });
    p.text(node.data.label, 12, SIMPLE_H / 2, { font, color: text, maxWidth: SIMPLE_W - 24, background: fill });
  },
  lodColor: (_node, state) => (state.selected ? accent : border),
  handle: (_node, _id, kind) => (kind === "source" ? { x: SIMPLE_W, y: SIMPLE_H / 2, side: "right" } : { x: 0, y: SIMPLE_H / 2, side: "left" }),
  connectionHandles: () => [
    { id: "in", type: "target", x: 0, y: SIMPLE_H / 2, side: "left" },
    { id: "out", type: "source", x: SIMPLE_W, y: SIMPLE_H / 2, side: "right" },
  ],
};

const plainEdge: EdgeRenderer = {
  style: (_edge, state) => (state.selected ? { color: accent, width: 2 } : { color: line, width: 1 }),
};

/** Grid of simple nodes, each linked to its right-hand neighbour. About one edge per node. */
function simpleGraph(count: number, prefix = "s"): { nodes: SimpleNode[]; edges: FlowEdge[] } {
  const columns = Math.max(1, Math.ceil(Math.sqrt(count * 1.6)));
  const nodes: SimpleNode[] = [];
  const edges: FlowEdge[] = [];
  for (let i = 0; i < count; i++) {
    nodes.push({ id: `${prefix}${i}`, type: "simple", position: { x: (i % columns) * 200, y: Math.floor(i / columns) * 90 }, data: { label: `Node ${i}` } });
    if (i > 0 && i % columns !== 0) edges.push({ id: `${prefix}e${i}`, source: `${prefix}${i - 1}`, target: `${prefix}${i}` });
  }
  return { nodes, edges };
}

/**
 * Many edges between nearby nodes: one node per ten edges (at least 1,000), each
 * node linked to ten others at most a few rows and columns away, as real dense
 * graphs are mostly local.
 */
function edgeGraph(edgeCount: number): { nodes: SimpleNode[]; edges: FlowEdge[] } {
  const count = Math.max(1000, Math.round(edgeCount / 10));
  const { nodes } = simpleGraph(count, "d");
  const columns = Math.max(1, Math.ceil(Math.sqrt(count * 1.6)));
  const rand = random(7);
  const edges: FlowEdge[] = [];
  for (let k = 0; k < edgeCount; k++) {
    const a = k % count;
    const row = Math.floor(a / columns) + Math.floor(rand() * 7) - 3;
    const col = (a % columns) + Math.floor(rand() * 7) - 3;
    let b = row * columns + col;
    if (b < 0 || b >= count || b === a) b = (a + 1) % count;
    edges.push({ id: `de${k}`, source: `d${a}`, target: `d${b}` });
  }
  return { nodes, edges };
}

/** Moves a sub-graph below the previous one and prefixes its ids so several can share a canvas. */
function place(graph: { nodes: FlowNode[]; edges: FlowEdge[] }, prefix: string, top: number): { nodes: FlowNode[]; edges: FlowEdge[]; bottom: number } {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const n of graph.nodes) {
    minY = Math.min(minY, n.position.y);
    maxY = Math.max(maxY, n.position.y);
  }
  const dy = top - (Number.isFinite(minY) ? minY : 0);
  return {
    nodes: graph.nodes.map((n) => ({ ...n, id: prefix + n.id, position: { x: n.position.x, y: n.position.y + dy } })),
    edges: graph.edges.map((e) => ({ ...e, id: prefix + e.id, source: prefix + e.source, target: prefix + e.target, type: undefined })),
    bottom: maxY + dy + 400,
  };
}

/** Simple boxes, workflow steps, database tables and org cards on one canvas. */
function mixedGraph(count: number): Dataset {
  const parts: [string, number, (n: number) => { nodes: FlowNode[]; edges: FlowEdge[] }][] = [
    ["a", 0.4, (n) => simpleGraph(n)],
    ["b", 0.3, (n) => (SCENES.find((s) => s.id === "workflow") ?? schemaScene).build(n)],
    ["c", 0.2, (n) => schemaScene.build(n)],
    ["d", 0.1, (n) => (SCENES.find((s) => s.id === "org") ?? schemaScene).build(n)],
  ];
  const nodes: FlowNode[] = [];
  const edges: FlowEdge[] = [];
  let top = 0;
  for (const [prefix, share, build] of parts) {
    const placed = place(build(Math.max(1, Math.round(count * share))), prefix, top);
    nodes.push(...placed.nodes);
    edges.push(...placed.edges);
    top = placed.bottom;
  }
  const nodeTypes: NodeRenderers = { simple: simple as NodeRenderer<never> };
  for (const scene of SCENES) Object.assign(nodeTypes, scene.renderers("light").nodeTypes);
  return { nodes, edges, nodeTypes, edgeTypes: { default: plainEdge } };
}

/** Builds a dataset. `size` is a node count, except for "edges", where it is the edge count. */
export function buildDataset(id: DatasetId, size: number): Dataset {
  switch (id) {
    case "simple": {
      const g = simpleGraph(size);
      return { ...g, nodeTypes: { simple: simple as NodeRenderer<never> }, edgeTypes: { default: plainEdge } };
    }
    case "rich": {
      const g = schemaScene.build(size);
      return { ...g, ...schemaScene.renderers("light") };
    }
    case "edges": {
      const g = edgeGraph(size);
      return { ...g, nodeTypes: { simple: simple as NodeRenderer<never> }, edgeTypes: { default: plainEdge } };
    }
    case "mixed":
      return mixedGraph(size);
  }
}
