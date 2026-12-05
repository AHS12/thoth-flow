/**
 * State helpers with the same names and behaviour as XY Flow's, for apps that
 * keep nodes and edges in their own state and apply the canvas's changes.
 */
import type { Connection, EdgeChange, FlowEdge, FlowNode, NodeChange } from "./types";

/** Returns a new node array with the changes applied. Unchanged nodes keep their identity. */
export function applyNodeChanges<N extends FlowNode>(changes: readonly NodeChange[], nodes: readonly N[]): N[] {
  if (changes.length === 0) return nodes.slice();
  const byId = new Map<string, NodeChange[]>();
  const removed = new Set<string>();
  for (const change of changes) {
    if (change.type === "remove") {
      removed.add(change.id);
      continue;
    }
    const list = byId.get(change.id);
    if (list) list.push(change);
    else byId.set(change.id, [change]);
  }
  const out: N[] = [];
  for (const node of nodes) {
    if (removed.has(node.id)) continue;
    const list = byId.get(node.id);
    if (!list) {
      out.push(node);
      continue;
    }
    let next: N = { ...node };
    for (const change of list) {
      switch (change.type) {
        case "position":
          next = { ...next, position: change.position };
          break;
        case "dimensions":
          next = { ...next, width: change.dimensions.width, height: change.dimensions.height };
          break;
        case "select":
          next = { ...next, selected: change.selected };
          break;
      }
    }
    out.push(next);
  }
  return out;
}

/** Returns a new edge array with the changes applied. Unchanged edges keep their identity. */
export function applyEdgeChanges<E extends FlowEdge>(changes: readonly EdgeChange[], edges: readonly E[]): E[] {
  if (changes.length === 0) return edges.slice();
  const selected = new Map<string, boolean>();
  const removed = new Set<string>();
  for (const change of changes) {
    if (change.type === "remove") removed.add(change.id);
    else selected.set(change.id, change.selected);
  }
  const out: E[] = [];
  for (const edge of edges) {
    if (removed.has(edge.id)) continue;
    const value = selected.get(edge.id);
    out.push(value === undefined ? edge : { ...edge, selected: value });
  }
  return out;
}

function sameEndpoints(a: FlowEdge, b: Connection): boolean {
  return (
    a.source === b.source &&
    a.target === b.target &&
    (a.sourceHandle ?? null) === (b.sourceHandle ?? null) &&
    (a.targetHandle ?? null) === (b.targetHandle ?? null)
  );
}

/**
 * Adds an edge for a connection unless an identical one already exists.
 * Without an `id` one is generated from the endpoints, like XY Flow does.
 */
export function addEdge<E extends FlowEdge>(edge: (Connection & Partial<FlowEdge>) | E, edges: readonly E[]): E[] {
  if (edges.some((existing) => sameEndpoints(existing, { sourceHandle: null, targetHandle: null, ...edge }))) {
    return edges.slice();
  }
  const id = edge.id ?? `thoth-flow__edge-${edge.source}${edge.sourceHandle ?? ""}-${edge.target}${edge.targetHandle ?? ""}`;
  return [...edges, { ...edge, id } as E];
}
