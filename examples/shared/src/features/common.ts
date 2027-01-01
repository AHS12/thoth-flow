import type { EdgeRenderers, FlowEdge, FlowNode, FontSpec, NodeRenderers, RGBA } from "thoth-flow";

/** A node or edge whose data is known. */
export type NodeOf<D> = FlowNode & { data: D };
export type EdgeOf<D> = FlowEdge & { data?: D };

export const INK: RGBA = [0.059, 0.09, 0.165, 1];
export const MUTED: RGBA = [0.39, 0.45, 0.55, 1];
export const WHITE: RGBA = [1, 1, 1, 1];
export const LINE: RGBA = [0.58, 0.64, 0.72, 1];
export const INDIGO: RGBA = [0.388, 0.4, 0.945, 1];
export const FAMILY = 'Inter, ui-sans-serif, system-ui, "Segoe UI", sans-serif';
export const LABEL: FontSpec = { family: FAMILY, size: 13, weight: 600 };
export const SMALL: FontSpec = { family: FAMILY, size: 11 };

/** A color from "#rrggbb". */
export function hex(color: string, alpha = 1): RGBA {
  const n = parseInt(color.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, alpha];
}

export interface LabelData extends Record<string, unknown> {
  label: string;
}

/** A plain white card with a label in the middle. */
export const cardTypes = {
  card: {
    measure: (n: NodeOf<LabelData>) => ({ width: n.width ?? 130, height: n.height ?? 46 }),
    draw(n: NodeOf<LabelData>, p, { selected }) {
      const w = n.width ?? 130;
      const h = n.height ?? 46;
      p.rect(0, 0, w, h, { fill: WHITE, stroke: selected ? INDIGO : LINE, strokeWidth: selected ? 2 : 1, radius: 8 });
      p.text(n.data.label, w / 2, h / 2, { font: LABEL, color: INK, align: "center", maxWidth: w - 12, background: WHITE });
    },
    /** "left" and "right" name a side; otherwise edges leave on the right and arrive on the left. */
    handle(n: NodeOf<LabelData>, id, kind) {
      const side = id === "left" || id === "right" ? id : kind === "source" ? "right" : "left";
      return { x: side === "right" ? (n.width ?? 130) : 0, y: (n.height ?? 46) / 2, side };
    },
  },
  title: {
    measure: () => ({ width: 320, height: 24 }),
    draw(n: NodeOf<LabelData>, p) {
      p.text(n.data.label, 0, 12, { font: { family: FAMILY, size: 15, weight: 700 }, color: MUTED });
    },
  },
} satisfies NodeRenderers;

export const title = (id: string, x: number, y: number, label: string): FlowNode => ({ id, type: "title", position: { x, y }, data: { label }, draggable: false, selectable: false }) as FlowNode;

export const plainEdges: EdgeRenderers = { default: { style: (_, { selected }) => ({ color: selected ? INDIGO : LINE, width: selected ? 2 : 1.5 }) } };
