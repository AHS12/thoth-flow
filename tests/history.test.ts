import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyEdgeChanges, applyNodeChanges, type EdgeChange, type FlowEdge, type FlowNode, type NodeChange } from "thoth-flow";
import { History } from "../src/core/history";

const node = (id: string, x = 0): FlowNode => ({ id, position: { x, y: 0 }, data: {} });

/** A controlled host: it applies the changes and hands the arrays back, like `onNodesChange`. */
function setup() {
  let nodes: FlowNode[] = [node("a"), node("b")];
  let edges: FlowEdge[] = [{ id: "e", source: "a", target: "b" }];
  const states: boolean[][] = [];
  const history = new History(
    nodes,
    edges,
    { mergeMs: 100 },
    (n: NodeChange[], e: EdgeChange[]) => {
      if (n.length) set(applyNodeChanges(n, nodes));
      if (e.length) setEdges(applyEdgeChanges(e, edges));
    },
    (s) => states.push([s.canUndo, s.canRedo]),
  );
  const set = (next: FlowNode[]) => {
    nodes = next;
    history.observeNodes(nodes);
  };
  const setEdges = (next: FlowEdge[]) => {
    edges = next;
    history.observeEdges(edges);
  };
  return { history, set, setEdges, nodes: () => nodes, edges: () => edges, states };
}

describe("History", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("undoes and redoes a move, and the echo is not a new step", () => {
    const h = setup();
    h.set(h.nodes().map((n) => (n.id === "a" ? { ...n, position: { x: 50, y: 0 } } : n)));
    vi.advanceTimersByTime(200);
    expect(h.history.canUndo()).toBe(true);
    expect(h.history.undo()).toBe(true);
    expect(h.nodes()[0]?.position).toEqual({ x: 0, y: 0 });
    expect(h.history.canUndo()).toBe(false);
    expect(h.history.redo()).toBe(true);
    expect(h.nodes()[0]?.position).toEqual({ x: 50, y: 0 });
    expect(h.history.canRedo()).toBe(false);
  });

  it("merges a burst into one step and ignores selection", () => {
    const h = setup();
    for (let i = 1; i <= 5; i++) {
      h.set(h.nodes().map((n) => (n.id === "a" ? { ...n, position: { x: i, y: 0 } } : n)));
      vi.advanceTimersByTime(50);
    }
    h.set(h.nodes().map((n) => ({ ...n, selected: true })));
    vi.advanceTimersByTime(200);
    h.history.undo();
    expect(h.nodes()[0]?.position).toEqual({ x: 0, y: 0 });
    // Selection is kept as it is now.
    expect(h.nodes()[0]?.selected).toBe(true);
    expect(h.history.canUndo()).toBe(false);
  });

  it("brings back deleted nodes with their edges, in place", () => {
    const h = setup();
    h.set(h.nodes().filter((n) => n.id !== "a"));
    h.setEdges([]);
    vi.advanceTimersByTime(200);
    h.history.undo();
    expect(h.nodes().map((n) => n.id)).toEqual(["a", "b"]);
    expect(h.edges().map((e) => e.id)).toEqual(["e"]);
  });

  it("drops a step whose changes cancel out, and a new edit clears redo", () => {
    const h = setup();
    const start = h.nodes();
    h.set(h.nodes().map((n) => (n.id === "a" ? { ...n, position: { x: 9, y: 0 } } : n)));
    h.set(start.map((n) => ({ ...n })));
    vi.advanceTimersByTime(200);
    expect(h.history.canUndo()).toBe(false);

    h.set(h.nodes().concat(node("c")));
    vi.advanceTimersByTime(200);
    h.history.undo();
    expect(h.history.canRedo()).toBe(true);
    h.set(h.nodes().concat(node("d")));
    expect(h.history.canRedo()).toBe(false);
  });

  it("keeps at most `limit` steps", () => {
    const h = setup();
    h.history.setOptions({ mergeMs: 100, limit: 2 });
    for (const id of ["c", "d", "e"]) {
      h.set(h.nodes().concat(node(id)));
      vi.advanceTimersByTime(200);
    }
    expect(h.history.undo()).toBe(true);
    expect(h.history.undo()).toBe(true);
    expect(h.history.undo()).toBe(false);
    expect(h.nodes().map((n) => n.id)).toEqual(["a", "b", "c"]);
  });
});
