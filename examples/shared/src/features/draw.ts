/** Hand drawing with a mouse, pen or finger, on and between ordinary nodes. */
import { strokeRenderer, strokeToNode, type DrawingOptions, type FlowNode, type Stroke } from "thoth-flow";
import { cardTypes, plainEdges, title } from "./common";
import type { FeatureBoard } from ".";

const COLORS = { ink: "#1e293b", red: "#dc2626", marker: "#facc15" };

export const TOOLS: readonly { label: string; value: DrawingOptions | null }[] = [
  { label: "Pen", value: { color: COLORS.ink, width: 3 } },
  { label: "Red", value: { color: COLORS.red, width: 6 } },
  { label: "Marker", value: { color: COLORS.marker, width: 22, opacity: 0.45 } },
  { label: "Eraser", value: { tool: "eraser", eraserSize: 24 } },
  { label: "Select", value: null },
];

/** A few lines to start with, as `onDraw` would have given them. */
function samples(): FlowNode[] {
  const line = (id: string, color: string, width: number, opacity: number, at: (t: number) => [number, number, number?]): FlowNode => {
    const points = Array.from({ length: 120 }, (_, i) => at(i / 119)) as Stroke["points"];
    return strokeToNode({ points, color, width, opacity, pointerType: "pen" }, { id });
  };
  return [
    line("circle", COLORS.red, 5, 1, (t) => [95 + Math.cos(t * 6.6 - 2) * (100 + t * 8), 93 + Math.sin(t * 6.6 - 2) * (48 + t * 6)]),
    line("wave", "#4f46e5", 9, 1, (t) => [330 + t * 260, 240 + Math.sin(t * 14) * 26, 0.5 - 0.45 * Math.cos(t * 28)]),
    line("marked", COLORS.marker, 22, 0.45, (t) => [338 + t * 105, 94 + Math.sin(t * 9) * 1.5]),
  ];
}

export const drawBoard: FeatureBoard = {
  id: "draw",
  label: "Draw",
  hint: "Draw with the mouse, a pen or a finger. Space or two fingers move the view; Ctrl+Z takes a line back",
  nodeTypes: { ...cardTypes, stroke: strokeRenderer },
  edgeTypes: plainEdges,
  tools: TOOLS,
  build: () => ({
    nodes: [
      title("t1", 30, 0, "Lines are nodes: select, move, resize, erase"),
      { id: "a", type: "card", position: { x: 30, y: 70 }, data: { label: "Order" } },
      { id: "b", type: "card", position: { x: 325, y: 70 }, data: { label: "Invoice" } },
      { id: "c", type: "card", position: { x: 620, y: 70 }, data: { label: "Archive" } },
      ...samples(),
    ],
    edges: [
      { id: "ab", source: "a", target: "b" },
      { id: "bc", source: "b", target: "c" },
    ],
  }),
};
