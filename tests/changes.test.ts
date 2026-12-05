import { describe, expect, it } from "vitest";
import { addEdge, applyEdgeChanges, applyNodeChanges, type FlowEdge, type FlowNode } from "thoth-flow";

const nodes: FlowNode[] = [
  { id: "a", position: { x: 0, y: 0 }, data: {} },
  { id: "b", position: { x: 10, y: 10 }, data: {} },
];

describe("applyNodeChanges", () => {
  it("moves, resizes and selects, keeping untouched nodes identical", () => {
    const next = applyNodeChanges(
      [
        { id: "a", type: "position", position: { x: 5, y: 6 }, dragging: true },
        { id: "a", type: "select", selected: true },
        { id: "a", type: "dimensions", dimensions: { width: 100, height: 50 }, resizing: false, setAttributes: true },
      ],
      nodes,
    );
    expect(next[0]).toMatchObject({ position: { x: 5, y: 6 }, selected: true, width: 100, height: 50 });
    expect(next[1]).toBe(nodes[1]);
    expect(nodes[0]?.position).toEqual({ x: 0, y: 0 });
  });
});

describe("applyEdgeChanges", () => {
  it("selects edges", () => {
    const edges: FlowEdge[] = [{ id: "e", source: "a", target: "b" }];
    expect(applyEdgeChanges([{ id: "e", type: "select", selected: true }], edges)[0]?.selected).toBe(true);
  });
});

describe("addEdge", () => {
  it("adds once and generates an id", () => {
    const connection = { source: "a", target: "b", sourceHandle: null, targetHandle: null };
    const once = addEdge(connection, [] as FlowEdge[]);
    expect(once).toHaveLength(1);
    expect(once[0]?.id).toBeTruthy();
    expect(addEdge(connection, once)).toHaveLength(1);
  });
});
