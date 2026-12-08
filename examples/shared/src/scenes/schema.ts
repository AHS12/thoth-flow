/** Database schema: table cards with typed columns, like ThothBlueprint. */
import { parseColor, withAlpha, type FlowEdge, type FlowNode, type FontSpec, type HandleDef, type NodeRenderer } from "thoth-flow";
import { MONO, perTheme, random, SANS } from "../theme";
import type { Scene } from "./types";

export interface CardData extends Record<string, unknown> {
  title: string;
  color: string;
  rows: readonly { name: string; type: string }[];
}
export type CardNode = FlowNode & { type: "card"; data: CardData };

const WIDTH = 220;
const HEADER = 34;
const ROW = 26;
const RADIUS = 6;
const HANDLE = 8;
const title: FontSpec = { family: SANS, size: 13, weight: 600 };
const body: FontSpec = { family: SANS, size: 12 };
const mono: FontSpec = { family: MONO, size: 11 };

const heightOf = (node: CardNode) => HEADER + node.data.rows.length * ROW + 6;

const renderers = perTheme((t) => {
  const card: NodeRenderer<CardNode> = {
    measure: (node) => ({ width: WIDTH, height: heightOf(node) }),
    draw(node, p, state) {
      const height = heightOf(node);
      const accent = parseColor(node.data.color);
      p.shadow(0, 0, WIDTH, height, { color: t.shadow, blur: 8, offsetY: 2, radius: RADIUS });
      p.rect(0, 0, WIDTH, height, { fill: t.card, stroke: state.selected ? accent : t.border, strokeWidth: state.selected ? 2 : 1, radius: RADIUS });
      p.rect(0, 0, WIDTH, 4, { fill: accent, radius: [RADIUS, RADIUS, 0, 0] });
      p.text(node.data.title, 12, HEADER / 2 + 2, { font: title, color: t.text, maxWidth: WIDTH - 24, background: t.card });
      node.data.rows.forEach((row, i) => {
        const top = HEADER + i * ROW;
        p.rect(0, top, WIDTH, 1, { fill: t.border });
        const typeWidth = p.text(row.type, WIDTH - 12, top + ROW / 2, { font: mono, color: t.muted, align: "right", background: t.card });
        p.text(row.name, 12, top + ROW / 2, { font: body, color: t.text, maxWidth: WIDTH - 36 - typeWidth, background: t.card });
      });
      const middle = height / 2 - HANDLE / 2;
      const handle = { fill: accent, stroke: t.card, strokeWidth: 1.5, radius: HANDLE / 2 };
      p.rect(-HANDLE / 2, middle, HANDLE, HANDLE, handle);
      p.rect(WIDTH - HANDLE / 2, middle, HANDLE, HANDLE, handle);
    },
    lodColor: (node, state) => (state.selected ? parseColor(node.data.color) : withAlpha(parseColor(node.data.color), 0.7)),
    handle: (node, _id, kind) =>
      kind === "source" ? { x: WIDTH, y: heightOf(node) / 2, side: "right" } : { x: 0, y: heightOf(node) / 2, side: "left" },
    // Names the header so a host can make it the only drag handle (`node.dragHandle = "header"`).
    // Rows answer as `column:<name>`, so click and context-menu handlers know which row was hit.
    hitRegion: (node, _x, y) => {
      if (y < HEADER) return "header";
      const row = node.data.rows[Math.floor((y - HEADER) / ROW)];
      return row ? `column:${row.name}` : "body";
    },
    connectionHandles(node): HandleDef[] {
      const y = heightOf(node) / 2;
      return [
        { id: "in", type: "target", x: 0, y, side: "left" },
        { id: "out", type: "source", x: WIDTH, y, side: "right" },
      ];
    },
  };
  return {
    nodeTypes: { card },
    edgeTypes: {
      default: {
        style: (_edge: FlowEdge, state: { selected: boolean }) =>
          state.selected ? { color: t.edgeSelected, width: 2 } : { color: t.edge, width: 1.5 },
        borderRadius: 8,
      },
      // Loose references (a document id stored without a foreign key): a static dashed line.
      reference: {
        style: (_edge: FlowEdge, state: { selected: boolean }) =>
          state.selected
            ? { color: t.edgeSelected, width: 2, strokeDasharray: [6, 4] as const }
            : { color: t.edge, width: 1.5, strokeDasharray: [6, 4] as const },
        borderRadius: 8,
      },
    },
  };
});

const COLORS = ["#2563eb", "#16a34a", "#db2777", "#ea580c", "#7c3aed", "#0891b2"];
const NAMES = ["users", "orders", "invoices", "products", "payments", "sessions", "teams", "events", "tags", "reviews"];
const FIELDS: readonly { name: string; type: string }[] = [
  { name: "id", type: "uuid" },
  { name: "created_at", type: "timestamp" },
  { name: "name", type: "varchar(120)" },
  { name: "status", type: "enum" },
  { name: "owner_id", type: "uuid" },
  { name: "total", type: "numeric(10,2)" },
];

export function createSchema(count: number): { nodes: CardNode[]; edges: FlowEdge[] } {
  const rand = random(42);
  const columns = Math.max(1, Math.ceil(Math.sqrt(count * 1.6)));
  const nodes: CardNode[] = [];
  const edges: FlowEdge[] = [];
  for (let i = 0; i < count; i++) {
    const rows = FIELDS.slice(0, 2 + Math.floor(rand() * 4));
    nodes.push({
      id: `n${i}`,
      type: "card",
      position: { x: (i % columns) * 300, y: Math.floor(i / columns) * 260 },
      data: { title: `${NAMES[i % NAMES.length]}_${i}`, color: COLORS[i % COLORS.length] ?? "#2563eb", rows },
    });
    if (i > 0 && i % columns !== 0) edges.push({ id: `e${i}-a`, source: `n${i - 1}`, target: `n${i}` });
    if (i >= columns && rand() < 0.5) edges.push({ id: `e${i}-b`, type: "reference", source: `n${i - columns}`, target: `n${i}` });
  }
  return { nodes, edges };
}

export const schemaScene: Scene = {
  id: "schema",
  label: "Database schema",
  blurb: "Table cards with typed columns: the diagrams Thoth Flow was first built for.",
  sizes: [12, 1000, 5000, 10000],
  build: createSchema,
  renderers,
};
