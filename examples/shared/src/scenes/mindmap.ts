/** Mind map: a radial tree of topic pills, coloured by branch. */
import { measureText, parseColor, type EdgeRenderer, type FlowEdge, type FlowNode, type FontSpec, type NodeRenderer, type RGBA } from "thoth-flow";
import { perTheme, random, SANS, tint } from "../theme";
import type { Scene } from "./types";

interface TopicData extends Record<string, unknown> {
  label: string;
  depth: number;
  color: string;
}
type TopicNode = FlowNode & { type: "topic"; data: TopicData };
type BranchEdge = FlowEdge & { data: { color: string } };

const fonts: FontSpec[] = [
  { family: SANS, size: 18, weight: 700 },
  { family: SANS, size: 14, weight: 600 },
  { family: SANS, size: 12, weight: 500 },
];
const heights = [52, 38, 30];
const padding = [24, 16, 12];
const WHITE: RGBA = [1, 1, 1, 1];

const level = (node: TopicNode) => Math.min(node.data.depth, 2);
const sizes = new WeakMap<object, { width: number; height: number }>();
function sizeOf(node: TopicNode) {
  let size = sizes.get(node.data);
  if (!size) {
    const l = level(node);
    size = { width: Math.ceil(measureText(node.data.label, fonts[l]!)) + (padding[l] ?? 12) * 2, height: heights[l] ?? 30 };
    sizes.set(node.data, size);
  }
  return size;
}

const renderers = perTheme((t) => {
  const topic: NodeRenderer<TopicNode> = {
    measure: sizeOf,
    draw(node, p, state) {
      const { width, height } = sizeOf(node);
      const l = level(node);
      const color = parseColor(node.data.color);
      const r = height / 2;
      if (l < 2) p.shadow(0, 0, width, height, { color: t.shadow, blur: 10, offsetY: 3, radius: r });
      if (l === 0) {
        p.rect(0, 0, width, height, { fill: color, stroke: state.selected ? t.text : color, strokeWidth: 2, radius: r });
        p.text(node.data.label, width / 2, height / 2, { font: fonts[0]!, color: WHITE, align: "center", background: color });
      } else if (l === 1) {
        p.rect(0, 0, width, height, { fill: color, stroke: state.selected ? t.text : color, strokeWidth: 2, radius: r });
        p.text(node.data.label, width / 2, height / 2, { font: fonts[1]!, color: WHITE, align: "center", background: color });
      } else {
        const fill = tint(t.card, color, t.name === "dark" ? 0.18 : 0.1);
        p.rect(0, 0, width, height, { fill, stroke: state.selected ? color : tint(t.card, color, 0.45), strokeWidth: state.selected ? 2 : 1, radius: r });
        p.text(node.data.label, width / 2, height / 2, { font: fonts[2]!, color: t.text, align: "center", background: fill });
      }
    },
    lodColor: (node) => parseColor(node.data.color),
    handle: (node, id) => {
      const { width, height } = sizeOf(node);
      if (id === "left") return { x: 0, y: height / 2, side: "left" };
      if (id === "right") return { x: width, y: height / 2, side: "right" };
      if (id === "top") return { x: width / 2, y: 0, side: "top" };
      return { x: width / 2, y: height, side: "bottom" };
    },
  };
  const edge: EdgeRenderer<BranchEdge> = {
    style: (e, state) => {
      const color = parseColor(e.data.color);
      return state.selected ? { color: t.edgeSelected, width: 3 } : { color: tint(t.card, color, t.name === "dark" ? 0.7 : 0.6), width: 2.5 };
    },
    borderRadius: 16,
  };
  return { nodeTypes: { topic }, edgeTypes: { default: edge } };
});

const MAIN = ["Product", "Research", "Design", "Engineering", "Marketing", "Operations"];
const WORDS = [
  "roadmap", "users", "pricing", "onboarding", "metrics", "interviews", "personas", "prototype", "API", "mobile",
  "caching", "search", "launch", "content", "SEO", "hiring", "budget", "support", "security", "analytics",
  "billing", "docs", "feedback", "experiments", "brand", "partners", "infra", "testing", "release", "community",
];
const COLORS = ["#5847e8", "#2563eb", "#0891b2", "#16a34a", "#ea580c", "#db2777"];

interface Topic {
  id: string;
  depth: number;
  branch: number;
  label: string;
  children: Topic[];
  angle: number;
}

function createMindmap(count: number): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const rand = random(23);
  const root: Topic = { id: "m0", depth: 0, branch: 0, label: "Thoth Flow", children: [], angle: 0 };
  const all: Topic[] = [root];
  for (let head = 0; all.length < count; head++) {
    const parent = all[head];
    if (!parent) break;
    const want = parent.depth === 0 ? MAIN.length : 2 + Math.floor(rand() * 3);
    for (let k = 0; k < want && all.length < count; k++) {
      const branch = parent.depth === 0 ? k : parent.branch;
      const word = WORDS[Math.floor(rand() * WORDS.length)] ?? "idea";
      const label = parent.depth === 0 ? (MAIN[k] ?? "Topic") : word[0]!.toUpperCase() + word.slice(1);
      const child: Topic = { id: `m${all.length}`, depth: parent.depth + 1, branch, label, children: [], angle: 0 };
      parent.children.push(child);
      all.push(child);
    }
  }

  // Radial layout: leaves share the circle evenly; a parent sits at the mean angle of its leaves.
  const leaves: Topic[] = [];
  const collect = (t: Topic) => (t.children.length ? t.children.forEach(collect) : leaves.push(t));
  collect(root);
  leaves.forEach((leaf, i) => (leaf.angle = (i / leaves.length) * Math.PI * 2 - Math.PI / 2));
  const assign = (t: Topic): [number, number] => {
    if (!t.children.length) return [Math.cos(t.angle), Math.sin(t.angle)];
    let sx = 0;
    let sy = 0;
    for (const c of t.children) {
      const [x, y] = assign(c);
      sx += x;
      sy += y;
    }
    t.angle = Math.atan2(sy, sx);
    return [sx, sy];
  };
  assign(root);
  const maxDepth = all.reduce((m, t) => Math.max(m, t.depth), 1);
  // The outer ring must be long enough for every leaf (about 46 units each).
  const outer = Math.max(maxDepth * 190, (leaves.length * 46) / (Math.PI * 2));
  const radius = (depth: number) => (depth === 0 ? 0 : 190 + ((outer - 190) * (depth - 1)) / Math.max(1, maxDepth - 1));

  const nodes: TopicNode[] = [];
  const edges: BranchEdge[] = [];
  const centres = new Map<string, { x: number; y: number }>();
  for (const t of all) {
    const color = t.depth === 0 ? "#5847e8" : (COLORS[t.branch % COLORS.length] ?? "#2563eb");
    const node: TopicNode = { id: t.id, type: "topic", position: { x: 0, y: 0 }, data: { label: t.label, depth: t.depth, color } };
    const { width, height } = sizeOf(node);
    const r = radius(t.depth);
    const cx = Math.cos(t.angle) * r;
    const cy = Math.sin(t.angle) * r;
    centres.set(t.id, { x: cx, y: cy });
    node.position = { x: cx - width / 2, y: cy - height / 2 };
    nodes.push(node);
  }
  for (const t of all) {
    const from = centres.get(t.id)!;
    for (const c of t.children) {
      const to = centres.get(c.id)!;
      // Branches leave and enter on the facing left or right side, like a classic mind map.
      const [sh, th] = to.x >= from.x ? ["right", "left"] : ["left", "right"];
      edges.push({
        id: `${t.id}-${c.id}`,
        source: t.id,
        target: c.id,
        sourceHandle: sh,
        targetHandle: th,
        data: { color: COLORS[c.branch % COLORS.length] ?? "#2563eb" },
      });
    }
  }
  return { nodes, edges };
}

export const mindmapScene: Scene = {
  id: "mindmap",
  label: "Mind map",
  blurb: "A radial tree of ideas, each branch in its own colour.",
  sizes: [31, 1000, 5000, 10000],
  build: createMindmap,
  renderers,
};
