/** `edgeSpacing`: parallel edges, shared sides, and room around the nodes an edge passes. */
import type { EdgeRenderers, FlowEdge, FlowNode } from "thoth-flow";
import { cardTypes, hex, INDIGO, LINE, plainEdges, title } from "./common";
import type { FeatureBoard } from ".";

const style: EdgeRenderers["default"]["style"] = (_, { selected }) => ({ color: selected ? INDIGO : LINE, width: selected ? 2 : 1.5 });
const edgeTypes: EdgeRenderers = {
  ...plainEdges,
  step: { style, path: "step" },
  smooth: { style, path: "smoothstep", borderRadius: 10 },
  line: { style, path: "straight" },
  curve: { style, path: "bezier" },
  ends: { style: () => ({ color: hex("#e11d48"), width: 2 }), path: "smoothstep", borderRadius: 10, offset: { source: 60, target: 15 } },
};

const node = (id: string, x: number, y: number, size: { width?: number; height?: number } = {}): FlowNode => ({ id, type: "card", position: { x, y }, data: { label: id }, ...size });

export const spacingBoard: FeatureBoard = {
  id: "spacing",
  label: "Spacing",
  hint: "Switch the options on and off, and drag nodes: only edges of the moved nodes are worked out again",
  nodeTypes: cardTypes,
  edgeTypes,
  spacings: [
    { label: "All on", value: { parallel: 14, distribute: true, nodeClearance: 18 } },
    { label: "Off", value: undefined },
    { label: "Parallel", value: { parallel: 14 } },
    { label: "Distribute", value: { distribute: true } },
    { label: "Clearance", value: { nodeClearance: 18 } },
  ],
  build() {
    const nodes: FlowNode[] = [title("t1", 0, -50, "Three edges between the same nodes")];
    const edges: FlowEdge[] = [];
    ["smooth", "line", "curve"].forEach((type, row) => {
      const [a, b] = [`A${row}`, `B${row}`];
      nodes.push(node(a, 0, row * 130, { height: 70 }), node(b, 330, row * 130 + 30, { height: 70 }));
      for (let k = 0; k < 3; k++) edges.push({ id: `${a}-${k}`, source: k === 1 ? b : a, target: k === 1 ? a : b, type: type, markerEnd: "arrowclosed", ...(k === 1 ? { sourceHandle: "left", targetHandle: "right" } : {}) });
    });
    nodes.push(title("t2", 560, -50, "Ten edges into one side"), node("Target", 900, 130, { height: 150 }));
    for (let i = 0; i < 10; i++) {
      nodes.push(node(`s${i}`, 560, i * 44, { width: 90, height: 32 }));
      edges.push({ id: `in${i}`, source: `s${i}`, target: "Target", type: "curve" });
    }
    nodes.push(title("t3", 0, 430, "Room around a node in the way"));
    nodes.push(node("From", 0, 500), node("Obstacle", 200, 480, { height: 90 }), node("To", 420, 500));
    edges.push({ id: "around", source: "From", target: "To", type: "smooth", markerEnd: "arrowclosed", label: "around" });
    nodes.push(title("t4", 640, 480, "offset: { source: 60, target: 15 }"));
    nodes.push(node("Left", 900, 530), node("Right", 700, 620));
    edges.push({ id: "offsets", source: "Left", target: "Right", type: "ends", markerEnd: "arrowclosed" });
    return { nodes, edges };
  },
};
