/**
 * State helpers with the same names and behaviour as XY Flow's, for apps that
 * keep nodes and edges in their own state and apply the canvas's changes.
 */
import type { AddChange, Connection, EdgeChange, FlowEdge, FlowNode, NodeChange } from "./types";

/**
 * Removes, replaces and inserts elements, then hands every remaining element with
 * changes of its own to `update`. Unchanged elements keep their identity.
 */
function applyChanges<T extends { id: string }, C extends { type: string; id?: string }>(
  changes: readonly C[],
  items: readonly T[],
  update: (item: T, changes: readonly C[]) => T,
): T[] {
  if (changes.length === 0) return items.slice();
  const byId = new Map<string, C[]>();
  const removed = new Set<string>();
  const replaced = new Map<string, T>();
  const added: AddChange<T>[] = [];
  for (const change of changes) {
    if (change.type === "add") {
      added.push(change as unknown as AddChange<T>);
      continue;
    }
    const id = change.id as string;
    if (change.type === "remove") removed.add(id);
    else if (change.type === "replace") replaced.set(id, (change as unknown as { item: T }).item);
    else {
      const list = byId.get(id);
      if (list) list.push(change);
      else byId.set(id, [change]);
    }
  }
  const out: T[] = [];
  for (const item of items) {
    if (removed.has(item.id)) continue;
    const base = replaced.get(item.id) ?? item;
    const list = byId.get(item.id);
    out.push(list ? update(base, list) : base);
  }
  // Inserted in the order given; an index past the end appends, like XY Flow.
  for (const change of added) {
    if (change.index === undefined || change.index >= out.length) out.push(change.item);
    else out.splice(Math.max(0, change.index), 0, change.item);
  }
  return out;
}

/** Returns a new node array with the changes applied. Unchanged nodes keep their identity. */
// Two overloads so the node type is always taken from `nodes`, never widened by the changes.
export function applyNodeChanges<N extends FlowNode>(changes: readonly NodeChange[], nodes: readonly N[]): N[];
export function applyNodeChanges<N extends FlowNode>(changes: readonly NodeChange<N>[], nodes: readonly N[]): N[];
export function applyNodeChanges<N extends FlowNode>(changes: readonly NodeChange<N>[] | readonly NodeChange[], nodes: readonly N[]): N[] {
  return applyChanges(changes as readonly NodeChange<N>[], nodes, (node, list) => {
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
    return next;
  });
}

/** Returns a new edge array with the changes applied. Unchanged edges keep their identity. */
export function applyEdgeChanges<E extends FlowEdge>(changes: readonly EdgeChange[], edges: readonly E[]): E[];
export function applyEdgeChanges<E extends FlowEdge>(changes: readonly EdgeChange<E>[], edges: readonly E[]): E[];
export function applyEdgeChanges<E extends FlowEdge>(changes: readonly EdgeChange<E>[] | readonly EdgeChange[], edges: readonly E[]): E[] {
  return applyChanges(changes as readonly EdgeChange<E>[], edges, (edge, list) => {
    let selected: boolean | undefined;
    for (const change of list) if (change.type === "select") selected = change.selected;
    return selected === undefined ? edge : { ...edge, selected };
  });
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
