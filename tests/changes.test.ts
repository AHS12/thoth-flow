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

describe("add and replace changes", () => {
  it("inserts at an index, appends without one, and replaces by id", () => {
    const c: FlowNode = { id: "c", position: { x: 1, y: 1 }, data: {} };
    const d: FlowNode = { id: "d", position: { x: 2, y: 2 }, data: {} };
    const a2: FlowNode = { id: "a", position: { x: 9, y: 9 }, data: { v: 2 } };
    const next = applyNodeChanges(
      [
        { type: "add", item: c, index: 0 },
        { type: "add", item: d },
        { id: "a", type: "replace", item: a2 },
      ],
      nodes,
    );
    expect(next.map((n) => n.id)).toEqual(["c", "a", "b", "d"]);
    expect(next[1]).toBe(a2);
    expect(next[2]).toBe(nodes[1]);
  });

  it("applies later changes on top of a replacement, and removes win", () => {
    const a2: FlowNode = { id: "a", position: { x: 9, y: 9 }, data: {} };
    const next = applyNodeChanges(
      [
        { id: "a", type: "replace", item: a2 },
        { id: "a", type: "select", selected: true },
        { id: "b", type: "remove" },
      ],
      nodes,
    );
    expect(next).toHaveLength(1);
    expect(next[0]).toMatchObject({ position: { x: 9, y: 9 }, selected: true });
  });

  it("works for edges", () => {
    const edges: FlowEdge[] = [{ id: "e", source: "a", target: "b" }];
    const f: FlowEdge = { id: "f", source: "b", target: "a" };
    const e2: FlowEdge = { id: "e", source: "a", target: "b", label: "x" };
    const next = applyEdgeChanges([{ type: "add", item: f }, { id: "e", type: "replace", item: e2 }], edges);
    expect(next).toEqual([e2, f]);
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
