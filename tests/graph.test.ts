import { describe, expect, it } from "vitest";
import {
  applyEdgeChanges,
  applyNodeChanges,
  getConnectedEdges,
  getIncomers,
  getNodesBounds,
  getOutgoers,
  getViewportForBounds,
  isEdge,
  isNode,
  reconnectEdge,
  type FlowEdge,
  type FlowNode,
} from "thoth-flow";

const nodes: FlowNode[] = [
  { id: "a", position: { x: 0, y: 0 }, width: 100, height: 50, data: {} },
  { id: "b", position: { x: 200, y: 0 }, width: 100, height: 50, data: {} },
  { id: "c", position: { x: 0, y: 200 }, width: 100, height: 50, data: {} },
];
const edges: FlowEdge[] = [
  { id: "ab", source: "a", target: "b" },
  { id: "ac", source: "a", target: "c" },
  { id: "cb", source: "c", target: "b" },
];

describe("graph utilities", () => {
  it("finds incomers, outgoers and connected edges", () => {
    expect(getIncomers({ id: "b" }, nodes, edges).map((n) => n.id)).toEqual(["a", "c"]);
    expect(getOutgoers({ id: "a" }, nodes, edges).map((n) => n.id)).toEqual(["b", "c"]);
    expect(getConnectedEdges([{ id: "c" }], edges).map((e) => e.id)).toEqual(["ac", "cb"]);
  });

  it("measures bounds and fits them into a view", () => {
    const bounds = getNodesBounds(nodes);
    expect(bounds).toEqual({ x: 0, y: 0, width: 300, height: 250 });
    expect(getNodesBounds([])).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    const viewport = getViewportForBounds(bounds, 600, 500, 0.1, 2, 0);
    expect(viewport.zoom).toBe(2);
    expect(viewport.x).toBe(0);
    expect(viewport.y).toBe(0);
  });

  it("reconnects an edge, replacing its id unless asked not to", () => {
    const connection = { source: "b", target: "c", sourceHandle: null, targetHandle: null };
    const moved = reconnectEdge({ id: "ab" }, connection, edges);
    expect(moved[0]).toMatchObject({ source: "b", target: "c", id: "thoth-flow__edge-b-c" });
    expect(moved[1]).toBe(edges[1]);
    expect(reconnectEdge({ id: "ab" }, connection, edges, { shouldReplaceId: false })[0]?.id).toBe("ab");
  });

  it("tells nodes from edges", () => {
    expect(isNode(nodes[0])).toBe(true);
    expect(isNode(edges[0])).toBe(false);
    expect(isEdge(edges[0])).toBe(true);
    expect(isEdge(nodes[0])).toBe(false);
  });
});

describe("remove changes", () => {
  it("drop nodes and edges and keep the rest untouched", () => {
    const keptNodes = applyNodeChanges([{ id: "b", type: "remove" }], nodes);
    expect(keptNodes.map((n) => n.id)).toEqual(["a", "c"]);
    expect(keptNodes[0]).toBe(nodes[0]);
    const keptEdges = applyEdgeChanges([{ id: "ab", type: "remove" }, { id: "ac", type: "select", selected: true }], edges);
    expect(keptEdges.map((e) => e.id)).toEqual(["ac", "cb"]);
    expect(keptEdges[0]?.selected).toBe(true);
  });
});
