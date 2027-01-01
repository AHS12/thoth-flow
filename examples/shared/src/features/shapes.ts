/** Painter paths: a shape library, a freehand drawing, and the ellipse and polyline helpers. */
import type { FlowNode, NodeRenderers, PathOptions, RGBA } from "thoth-flow";
import { cardTypes, hex, INDIGO, INK, LABEL, plainEdges, title, type NodeOf } from "./common";
import type { FeatureBoard } from ".";

interface ShapeData extends Record<string, unknown> {
  label: string;
  shape: string;
  color: string;
  options?: Partial<PathOptions>;
  rotation?: number;
}
type ShapeNode = NodeOf<ShapeData>;

/** Every shape is written once, in a 100 x 100 box, and stretched to its node. */
const SHAPES: Record<string, string> = {
  diamond: "M50 0L100 50L50 100L0 50Z",
  hexagon: "M25 0H75L100 50L75 100H25L0 50Z",
  cloud: "M25 85A22 22 0 0 1 18 42A26 26 0 0 1 62 24A22 22 0 0 1 92 50A18 18 0 0 1 82 85Z",
  cylinder: "M0 14C0 -4 100 -4 100 14V86C100 104 0 104 0 86ZM0 14C0 32 100 32 100 14",
  heart: "M50 95C10 65 0 45 0 28C0 -2 40 -5 50 22C60 -5 100 -2 100 28C100 45 90 65 50 95Z",
  star: "M50 0L79 91L2 35H98L21 91Z",
  document: "M0 0H100V85C75 70 60 78 50 86S20 105 0 88Z",
  ring: "M50 0A50 50 0 1 1 49.9 0ZM50 25A25 25 0 1 1 49.9 25Z",
};

/** A hand-drawn outline: 2,000 points, as a pen would give. */
function freehand(points: number): string {
  let d = "";
  for (let i = 0; i < points; i++) {
    const t = (i / points) * Math.PI * 2;
    const r = 78 + 26 * Math.sin(t * 5) + 9 * Math.sin(t * 23) + 3 * Math.sin(t * 91);
    d += `${i === 0 ? "M" : "L"}${(160 + Math.cos(t) * r * 1.45).toFixed(2)} ${(110 + Math.sin(t) * r).toFixed(2)}`;
  }
  return `${d}Z`;
}

/** How often each renderer's `draw` ran, for checking that lists are replayed from the cache. */
export const drawCounts = { freehand: 0, shape: 0 };

const nodeTypes: NodeRenderers = {
  ...cardTypes,
  shape: {
    measure: (n: ShapeNode) => ({ width: n.width ?? 130, height: n.height ?? 90 }),
    rotation: (n: ShapeNode) => n.data.rotation ?? 0,
    draw(n: ShapeNode, p, { selected }) {
      drawCounts.shape++;
      const w = n.width ?? 130;
      const h = n.height ?? 90;
      p.path(SHAPES[n.data.shape] ?? "", 0, 0, w, h, {
        viewBox: [100, 100],
        fill: hex(n.data.color, 0.16),
        stroke: selected ? INDIGO : hex(n.data.color),
        strokeWidth: selected ? 3 : 2,
        lineJoin: "round",
        ...n.data.options,
      });
      if (n.data.label) p.text(n.data.label, w / 2, h / 2, { font: LABEL, color: INK, align: "center" });
    },
    resize: () => ({ minWidth: 40, minHeight: 30, color: INDIGO, handleFill: [1, 1, 1, 1] }),
  },
  freehand: {
    measure: () => ({ width: 320, height: 220 }),
    draw(n: NodeOf<{ d: string }>, p) {
      drawCounts.freehand++;
      // No viewBox: the points are in flow units already.
      p.path(n.data.d, 0, 0, 0, 0, { fill: hex("#fde68a", 0.55), stroke: hex("#b45309"), strokeWidth: 2.5, lineJoin: "round" });
    },
  },
  helpers: {
    measure: () => ({ width: 320, height: 200 }),
    draw(_: FlowNode, p) {
      p.ellipse(0, 0, 130, 80, { fill: hex("#34d399", 0.25), stroke: hex("#047857"), strokeWidth: 2 });
      p.ellipse(150, 0, 80, 80, { stroke: hex("#0f172a"), strokeWidth: 0.5 });
      p.ellipse(250, 10, 60, 60, { stroke: hex("#be123c"), strokeWidth: 3, dash: [8, 5] });
      const wave = Array.from({ length: 40 }, (_, i) => ({ x: i * 8, y: 130 + Math.sin(i / 2.5) * 24 }));
      p.polyline(wave, { stroke: INDIGO, strokeWidth: 4, lineJoin: "round", lineCap: "round" });
      p.polyline([{ x: 10, y: 190 }, { x: 60, y: 168 }, { x: 110, y: 190 }], { stroke: hex("#0f172a"), strokeWidth: 8 });
      p.polyline([{ x: 130, y: 190 }, { x: 180, y: 168 }, { x: 230, y: 190 }], { stroke: hex("#0f172a"), strokeWidth: 8, lineJoin: "bevel", lineCap: "square" });
      p.polyline([{ x: 250, y: 190 }, { x: 280, y: 168 }, { x: 310, y: 190 }], { stroke: hex("#0f172a"), strokeWidth: 8, lineJoin: "round", lineCap: "round" });
    },
  },
};

const COLORS = ["#6366f1", "#0891b2", "#0284c7", "#7c3aed", "#e11d48", "#d97706", "#059669", "#475569"];

export const shapesBoard: FeatureBoard = {
  id: "shapes",
  label: "Shapes",
  hint: "painter.path(), ellipse() and polyline(): select a shape and drag its corners; the line keeps its width",
  nodeTypes,
  edgeTypes: {
    default: {
      style: () => ({ color: hex("#94a3b8"), width: 1.5 }),
      path: "bezier",
      // A badge with a shape of its own, turned to follow the edge.
      decorate(_, g, p) {
        p.path(SHAPES.diamond ?? "", g.labelX - 9, g.labelY - 9, 18, 18, { viewBox: [100, 100], fill: [1, 1, 1, 1] as RGBA, stroke: hex("#6366f1"), strokeWidth: 1.5 });
      },
    },
  },
  build() {
    const names = Object.keys(SHAPES);
    const nodes: FlowNode[] = [title("t1", 0, -44, "One path per shape, stretched to the node")];
    names.forEach((shape, i) => {
      const options: Partial<PathOptions> = shape === "star" || shape === "ring" ? { fillRule: "evenodd" } : {};
      nodes.push({ id: shape, type: "shape", position: { x: (i % 4) * 190, y: Math.floor(i / 4) * 140 }, data: { label: shape === "ring" || shape === "star" ? "" : shape, shape, color: COLORS[i], options } } as ShapeNode);
    });
    nodes.push(title("t2", 0, 290, "Stretched, kept in proportion, dashed, rotated"));
    nodes.push({ id: "wide", type: "shape", width: 240, height: 60, position: { x: 0, y: 330 }, data: { label: "stretched", shape: "diamond", color: "#6366f1" } } as ShapeNode);
    nodes.push({ id: "kept", type: "shape", width: 130, height: 60, position: { x: 270, y: 330 }, data: { label: "", shape: "heart", color: "#e11d48", options: { preserveAspect: true } } } as ShapeNode);
    nodes.push({ id: "dashed", type: "shape", width: 130, height: 60, position: { x: 430, y: 330 }, data: { label: "dashed", shape: "hexagon", color: "#0891b2", options: { dash: [9, 5] } } } as ShapeNode);
    nodes.push({ id: "turned", type: "shape", width: 120, height: 60, position: { x: 590, y: 330 }, data: { label: "rotated", shape: "document", color: "#7c3aed", rotation: 20 } } as ShapeNode);
    nodes.push(title("t3", 820, -44, "Freehand: 2,000 points, drawn once"));
    nodes.push({ id: "freehand", type: "freehand", position: { x: 820, y: 0 }, data: { d: freehand(2000) } });
    nodes.push(title("t4", 820, 236, "Ellipses, lines, joins and caps"));
    nodes.push({ id: "helpers", type: "helpers", position: { x: 820, y: 272 }, data: {} });
    const edges = [["diamond", "hexagon"], ["hexagon", "cloud"], ["cloud", "cylinder"], ["heart", "star"]].map(([source, target]) => ({ id: `${source}-${target}`, source: source as string, target: target as string }));
    return { nodes, edges };
  },
};
