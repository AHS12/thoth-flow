/** Edges with any number of bends the user can drag, and edges that attach wherever they face the other node. */
import type { EdgeRenderers, FlowEdge, FlowNode, NodeRenderers, XY } from "thoth-flow";
import { cardTypes, hex, INDIGO, INK, LABEL, LINE, title, WHITE, type LabelData, type NodeOf, type EdgeOf } from "./common";
import type { FeatureBoard } from ".";

type BentEdge = EdgeOf<{ bends?: XY[]; cost?: string }>;

const nodeTypes: NodeRenderers = {
  ...cardTypes,
  tilted: {
    measure: () => ({ width: 130, height: 56 }),
    rotation: (n: NodeOf<LabelData & { angle: number }>) => n.data.angle,
    draw(n: NodeOf<LabelData & { angle: number }>, p, { selected }) {
      p.rect(0, 0, 130, 56, { fill: hex("#ecfeff"), stroke: selected ? INDIGO : hex("#0891b2"), strokeWidth: 1.5, radius: 2 });
      p.text(n.data.label, 65, 28, { font: LABEL, color: INK, align: "center" });
    },
  },
};

/** Counts how often routes and ends are worked out, to check that only moving nodes cause it. */
export const routeCalls: { route: number; ends: number; edges: string[] } = { route: 0, ends: 0, edges: [] };

const edgeTypes: EdgeRenderers = {
  bent: {
    style: (_, { selected }) => ({ color: selected ? INDIGO : hex("#64748b"), width: 2 }),
    borderRadius: 14,
    route(edge: BentEdge) {
      routeCalls.route++;
      routeCalls.edges.push(edge.id);
      return edge.data?.bends ?? null;
    },
    controls: (edge: BentEdge) => (edge.data?.bends ?? []).map((bend, i) => ({ id: `bend-${i}`, x: bend.x, y: bend.y, radius: 7 })),
    decorate(edge: BentEdge, g, p, { selected }) {
      if (selected) for (const bend of edge.data?.bends ?? []) p.ellipse(bend.x - 6, bend.y - 6, 12, 12, { fill: WHITE, stroke: INDIGO, strokeWidth: 2 });
      // A chevron in the line's own direction, just before its end.
      const at = g.pointAt(g.length - 40);
      const c = Math.cos(g.endAngle) * 7;
      const s = Math.sin(g.endAngle) * 7;
      p.polyline([{ x: at.x - c - s, y: at.y - s + c }, { x: at.x, y: at.y }, { x: at.x - c + s, y: at.y - s - c }], { stroke: hex("#e11d48"), strokeWidth: 2 });
    },
  },
  floating: {
    style: (_, { selected }) => ({ color: selected ? INDIGO : LINE, width: 2 }),
    path: "straight",
    ends: "floating",
  },
  centre: {
    style: () => ({ color: hex("#0891b2"), width: 1.5 }),
    path: "bezier",
    // The same by hand: middle of the side nearest the other node.
    ends(edge: FlowEdge, a, b) {
      routeCalls.ends++;
      routeCalls.edges.push(edge.id);
      const right = a.x + a.width / 2 < b.x + b.width / 2;
      return {
        source: { x: right ? a.x + a.width : a.x, y: a.y + a.height / 2, side: right ? "right" : "left" },
        target: { x: right ? b.x : b.x + b.width, y: b.y + b.height / 2, side: right ? "left" : "right" },
      };
    },
  },
};

const node = (id: string, x: number, y: number, label = id): FlowNode => ({ id, type: "card", position: { x, y }, data: { label } });

export const routesBoard: FeatureBoard = {
  id: "routes",
  label: "Routes",
  hint: "Click the long edge and drag any of its five bends. Drag the nodes on the right: their edges follow the nearest side",
  nodeTypes,
  edgeTypes,
  onEdgeControlDrag: (drag, edges) =>
    edges.map((edge) => {
      const bends = edge.id === drag.edge.id ? (edge.data as BentEdge["data"])?.bends : undefined;
      // The grip's index is the bend's index.
      return bends ? { ...edge, data: { ...edge.data, bends: bends.map((bend, i) => (i === drag.index ? { x: drag.x, y: drag.y } : bend)) } } : edge;
    }),
  build() {
    const tilted = (id: string, x: number, y: number, angle: number): FlowNode => ({ id, type: "tilted", position: { x, y }, data: { label: `${angle}°`, angle } });
    return {
      nodes: [
        title("t1", 0, -50, "route(): five bends, rounded corners"),
        node("Order", 0, 0), node("Invoice", 420, 300), node("Cart", 0, 300), node("Stock", 420, 0),
        title("t2", 660, -50, 'ends: "floating", also on rotated nodes'),
        node("Hub", 870, 140), tilted("r1", 660, 0, 30), tilted("r2", 1090, 20, -45), tilted("r3", 660, 290, 90), tilted("r4", 1090, 290, 15), node("Top", 870, -4), node("Bottom", 870, 320),
      ],
      edges: [
        { id: "bent", source: "Order", target: "Invoice", type: "bent", label: "5 bends", markerEnd: { type: "arrowclosed", width: 20, height: 20 }, markerStart: "arrow", data: { bends: [{ x: 210, y: 23 }, { x: 210, y: 110 }, { x: 60, y: 150 }, { x: 60, y: 230 }, { x: 320, y: 230 }] } },
        { id: "plain", source: "Cart", target: "Stock", type: "bent", label: "no bends", markerEnd: "arrowclosed" },
        ...["r1", "r2", "r3", "r4", "Top", "Bottom"].map((id) => ({ id: `hub-${id}`, source: "Hub", target: id, type: id === "r4" ? "centre" : "floating", markerEnd: { type: "arrowclosed" as const, width: 18, height: 18 } })),
      ],
    };
  },
};
