/**
 * Graph utilities with XY Flow's names and behaviour. Pure functions over
 * plain node and edge arrays: they never touch a canvas, so they work in
 * stores, workers and tests, and are dropped from bundles that do not use them.
 */
import type { Connection, FlowEdge, FlowNode, Rect, Viewport } from "./types";

/** True for a node: it has a position and no source / target. */
export function isNode(element: unknown): element is FlowNode {
  return typeof element === "object" && element !== null && "id" in element && "position" in element && !("source" in element);
}

/** True for an edge: it has an id, a source and a target. */
export function isEdge(element: unknown): element is FlowEdge {
  return typeof element === "object" && element !== null && "id" in element && "source" in element && "target" in element;
}

/** Nodes with an edge pointing into `node`. */
export function getIncomers<N extends FlowNode>(node: { id: string }, nodes: readonly N[], edges: readonly FlowEdge[]): N[] {
  const ids = new Set<string>();
  for (const edge of edges) if (edge.target === node.id) ids.add(edge.source);
  return nodes.filter((n) => ids.has(n.id));
}

/** Nodes that `node` has an edge pointing to. */
export function getOutgoers<N extends FlowNode>(node: { id: string }, nodes: readonly N[], edges: readonly FlowEdge[]): N[] {
  const ids = new Set<string>();
  for (const edge of edges) if (edge.source === node.id) ids.add(edge.target);
  return nodes.filter((n) => ids.has(n.id));
}

/** Edges that start or end at any of the given nodes. */
export function getConnectedEdges<E extends FlowEdge>(nodes: readonly { id: string }[], edges: readonly E[]): E[] {
  const ids = new Set(nodes.map((n) => n.id));
  return edges.filter((edge) => ids.has(edge.source) || ids.has(edge.target));
}

/**
 * Bounding box of the nodes. A node without `width` / `height` counts as a point
 * unless `measure` supplies its size; on a mounted canvas `instance.getNodesBounds()`
 * uses the sizes its renderers measured.
 */
export function getNodesBounds(
  nodes: readonly FlowNode[],
  measure?: (node: FlowNode) => { width: number; height: number },
): Rect {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const node of nodes) {
    const size = measure?.(node) ?? { width: node.width ?? 0, height: node.height ?? 0 };
    x0 = Math.min(x0, node.position.x);
    y0 = Math.min(y0, node.position.y);
    x1 = Math.max(x1, node.position.x + size.width);
    y1 = Math.max(y1, node.position.y + size.height);
  }
  if (x0 === Infinity) return { x: 0, y: 0, width: 0, height: 0 };
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/**
 * The viewport that fits `bounds` into a `width` × `height` view, centred.
 * `padding` is a fraction of the view, as in XY Flow (0.1 = 10%).
 */
export function getViewportForBounds(bounds: Rect, width: number, height: number, minZoom: number, maxZoom: number, padding = 0.1): Viewport {
  const zoomX = width / (Math.max(bounds.width, 1) * (1 + padding));
  const zoomY = height / (Math.max(bounds.height, 1) * (1 + padding));
  const zoom = Math.min(maxZoom, Math.max(minZoom, Math.min(zoomX, zoomY)));
  return {
    x: width / 2 - (bounds.x + bounds.width / 2) * zoom,
    y: height / 2 - (bounds.y + bounds.height / 2) * zoom,
    zoom,
  };
}

/**
 * Moves an existing edge to a new connection. With `shouldReplaceId` (default
 * true) the edge gets the id `addEdge` would give that connection.
 */
export function reconnectEdge<E extends FlowEdge>(
  oldEdge: { id: string },
  connection: Connection,
  edges: readonly E[],
  options: { shouldReplaceId?: boolean } = {},
): E[] {
  const found = edges.find((edge) => edge.id === oldEdge.id);
  if (!found || !connection.source || !connection.target) return edges.slice();
  const id =
    options.shouldReplaceId === false
      ? found.id
      : `thoth-flow__edge-${connection.source}${connection.sourceHandle ?? ""}-${connection.target}${connection.targetHandle ?? ""}`;
  const next = { ...found, id, source: connection.source, target: connection.target, sourceHandle: connection.sourceHandle, targetHandle: connection.targetHandle };
  return edges.map((edge) => (edge === found ? next : edge));
}
