/** `hovered`, `hoveredRegion` and `lod` in a node's drawing. */
import type { FlowEdge, FlowNode, HandleDef, NodeRenderers } from "thoth-flow";
import { FAMILY, hex, INDIGO, INK, LABEL, LINE, MUTED, plainEdges, SMALL, title, WHITE, cardTypes, type NodeOf } from "./common";
import type { FeatureBoard } from ".";

interface StepData extends Record<string, unknown> {
  label: string;
  rows: string[];
}
type StepNode = NodeOf<StepData>;

const W = 190;
const HEADER = 34;
const ROW = 24;
const height = (n: StepNode) => HEADER + n.data.rows.length * ROW + 8;

const handles = (n: StepNode): HandleDef[] => [
  { id: "in", type: "target", x: 0, y: height(n) / 2, side: "left" },
  { id: "out", type: "source", x: W, y: height(n) / 2, side: "right" },
];

/** How often nodes were drawn, in total and per node. */
export const stateDraws: { total: number; byNode: Record<string, number> } = { total: 0, byNode: {} };

const nodeTypes: NodeRenderers = {
  ...cardTypes,
  step: {
    lodLevels: [0.6, 0.3],
    measure: (n: StepNode) => ({ width: W, height: height(n) }),
    connectionHandles: handles,
    handle: (n: StepNode, _id, kind) => ({ x: kind === "source" ? W : 0, y: height(n) / 2, side: kind === "source" ? "right" : "left" }),
    hitRegion: (n: StepNode, _x, y) => {
      if (y < HEADER) return "header";
      const row = Math.floor((y - HEADER) / ROW);
      return row >= 0 && row < n.data.rows.length ? `row-${row}` : null;
    },
    draw(n: StepNode, p, state) {
      stateDraws.total++;
      stateDraws.byNode[n.id] = (stateDraws.byNode[n.id] ?? 0) + 1;
      const h = height(n);
      if (state.lod === 2) {
        // Far away: a block of color with one big word.
        p.rect(0, 0, W, h, { fill: hex("#6366f1"), radius: 10 });
        p.text(n.data.label, W / 2, h / 2, { font: { family: FAMILY, size: 30, weight: 700 }, color: WHITE, align: "center", maxWidth: W - 10 });
        return;
      }
      p.rect(0, 0, W, h, { fill: WHITE, stroke: state.selected || state.hovered ? INDIGO : LINE, strokeWidth: state.hovered ? 2 : 1, radius: 10 });
      p.rect(1, 1, W - 2, HEADER - 1, { fill: hex(state.hoveredRegion === "header" ? "#c7d2fe" : "#eef2ff"), radius: [9, 9, 0, 0] });
      p.text(n.data.label, 12, HEADER / 2, { font: LABEL, color: INK });
      n.data.rows.forEach((row, i) => {
        const y = HEADER + i * ROW;
        // Middle distance: bars instead of text.
        if (state.lod === 1) {
          p.rect(12, y + 8, 60 + ((i * 37) % 90), 8, { fill: hex("#cbd5e1"), radius: 4 });
          return;
        }
        if (state.hoveredRegion === `row-${i}`) p.rect(4, y + 1, W - 8, ROW - 2, { fill: hex("#fef3c7"), radius: 5 });
        p.text(row, 12, y + ROW / 2, { font: SMALL, color: MUTED });
      });
      // Connection points appear only under the pointer.
      if (state.hovered) for (const at of handles(n)) p.ellipse(at.x - 6, at.y - 6, 12, 12, { fill: WHITE, stroke: INDIGO, strokeWidth: 2 });
    },
  },
};

export const statesBoard: FeatureBoard = {
  id: "states",
  label: "Hover & zoom",
  hint: "Point at a step: its handles and the row under the pointer light up. Zoom out past 60% and 30% for simpler drawings",
  nodeTypes,
  edgeTypes: plainEdges,
  build() {
    const steps = ["Trigger", "Validate", "Enrich", "Score", "Route", "Notify", "Archive", "Report", "Review"];
    const nodes: FlowNode[] = [title("t1", 0, -44, "Hover handles, hovered rows, three levels of detail")];
    const edges: FlowEdge[] = [];
    steps.forEach((label, i) => {
      nodes.push({ id: label, type: "step", position: { x: (i % 3) * 270, y: Math.floor(i / 3) * 170 }, data: { label, rows: ["id: string", "status: active", "retries: 3"] } } as StepNode);
      if (i > 0 && i % 3 !== 0) edges.push({ id: `e${i}`, source: steps[i - 1] as string, target: label });
    });
    return { nodes, edges };
  },
};
