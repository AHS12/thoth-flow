/**
 * One small board per drawing feature: painter paths and pictures, hover and zoom
 * level, custom edge routes, and edge spacing. Every framework example shows the same
 * boards (`?feature=shapes`), so the wrappers can be compared, on both renderers
 * (`&renderer=canvas2d`).
 */
import type { EdgeControlDrag, EdgeRenderers, EdgeSpacing, FlowEdge, FlowNode, NodeRenderers } from "thoth-flow";
import { imagesBoard } from "./images";
import { routeCalls, routesBoard } from "./routes";
import { drawCounts, shapesBoard } from "./shapes";
import { spacingBoard } from "./spacing";
import { stateDraws, statesBoard } from "./states";

/** How often each board's callbacks ran; on `window.thothCounters` in the vanilla example. */
export const counters = { drawCounts, stateDraws, routeCalls };

export interface FeatureBoard {
  id: string;
  label: string;
  hint: string;
  build(): { nodes: FlowNode[]; edges: FlowEdge[] };
  nodeTypes: NodeRenderers;
  edgeTypes: EdgeRenderers;
  /** Variations of `edgeSpacing` to switch between; the first is shown at the start. */
  spacings?: readonly { label: string; value: EdgeSpacing | undefined }[];
  /** Applies a dragged control point to the edges. */
  onEdgeControlDrag?(drag: EdgeControlDrag, edges: readonly FlowEdge[]): FlowEdge[];
}

export const FEATURES: readonly FeatureBoard[] = [shapesBoard, imagesBoard, statesBoard, routesBoard, spacingBoard];

export const featureById = (id: string | null): FeatureBoard => FEATURES.find((f) => f.id === id) ?? shapesBoard;

/** `?feature=…&renderer=…` of the page, or null when it shows the ordinary demo. */
export function featureFromUrl(): { board: FeatureBoard; renderer: "webgl2" | "canvas2d" } | null {
  const params = new URLSearchParams(location.search);
  const id = params.get("feature");
  return id === null ? null : { board: featureById(id), renderer: params.get("renderer") === "canvas2d" ? "canvas2d" : "webgl2" };
}

/** Address of the same page with another board or renderer. */
export function featureUrl(id: string, renderer: string): string {
  return `?feature=${id}&renderer=${renderer}`;
}
