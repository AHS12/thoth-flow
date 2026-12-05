import type { EdgeRenderers, FlowEdge, FlowNode, NodeRenderers } from "thoth-flow";
import type { ThemeName } from "../theme";

export interface Scene {
  id: string;
  label: string;
  /** One-line description shown next to the canvas. */
  blurb: string;
  /** Node counts offered by the playground, smallest first. */
  sizes: readonly number[];
  build(count: number): { nodes: FlowNode[]; edges: FlowEdge[] };
  renderers(theme: ThemeName): { nodeTypes: NodeRenderers; edgeTypes: EdgeRenderers };
}
