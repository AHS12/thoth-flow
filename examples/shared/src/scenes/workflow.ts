/** CI/CD pipelines: pill-shaped steps with run status and animated edges into running steps. */
import { parseColor, withAlpha, type EdgeRenderer, type FlowEdge, type FlowNode, type FontSpec, type IconDef, type NodeRenderer, type RGBA } from "thoth-flow";
import { perTheme, random, SANS, tint } from "../theme";
import type { Scene } from "./types";

type Status = "success" | "running" | "failed" | "queued";
interface StepData extends Record<string, unknown> {
  title: string;
  status: Status;
  detail: string;
}
type StepNode = FlowNode & { type: "step"; data: StepData };
type FlowEdgeData = FlowEdge & { data: { active: boolean } };

const WIDTH = 196;
const HEIGHT = 52;
const title: FontSpec = { family: SANS, size: 13, weight: 600 };
const small: FontSpec = { family: SANS, size: 11 };

const ICONS: Record<Status, IconDef> = {
  success: { id: "wf-check", viewBox: 24, strokeWidth: 2.5, paths: ["M20 6 9 17l-5-5"] },
  running: { id: "wf-clock", viewBox: 24, strokeWidth: 2.25, paths: ["M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z", "M12 6v6l4 2"] },
  failed: { id: "wf-x", viewBox: 24, strokeWidth: 2.5, paths: ["M18 6 6 18", "m6 6 12 12"] },
  queued: { id: "wf-pause", viewBox: 24, strokeWidth: 2.5, paths: ["M9 5v14", "M15 5v14"] },
};
const STATUS_COLOR: Record<Status, RGBA> = {
  success: parseColor("#16a34a"),
  running: parseColor("#2563eb"),
  failed: parseColor("#dc2626"),
  queued: parseColor("#94a3b8"),
};

const renderers = perTheme((t) => {
  const step: NodeRenderer<StepNode> = {
    measure: () => ({ width: WIDTH, height: HEIGHT }),
    draw(node, p, state) {
      const color = STATUS_COLOR[node.data.status];
      const r = HEIGHT / 2;
      p.shadow(0, 0, WIDTH, HEIGHT, { color: t.shadow, blur: 10, offsetY: 3, radius: r });
      const stroke = state.selected ? t.accent : node.data.status === "running" ? color : t.border;
      p.rect(0, 0, WIDTH, HEIGHT, { fill: t.card, stroke, strokeWidth: state.selected || node.data.status === "running" ? 2 : 1, radius: r });
      const badge = tint(t.card, color, t.name === "dark" ? 0.28 : 0.14);
      p.rect(8, 8, HEIGHT - 16, HEIGHT - 16, { fill: badge, radius: (HEIGHT - 16) / 2 });
      p.icon(ICONS[node.data.status], 18, 18, 16, color);
      p.text(node.data.title, 54, 19, { font: title, color: t.text, maxWidth: WIDTH - 70, background: t.card });
      p.text(node.data.detail, 54, 35, { font: small, color: node.data.status === "failed" ? color : t.muted, maxWidth: WIDTH - 70, background: t.card });
    },
    lodColor: (node) => STATUS_COLOR[node.data.status],
    handle: (_node, _id, kind) => (kind === "source" ? { x: WIDTH, y: HEIGHT / 2, side: "right" } : { x: 0, y: HEIGHT / 2, side: "left" }),
    connectionHandles: () => [
      { id: "in", type: "target", x: 0, y: HEIGHT / 2, side: "left" },
      { id: "out", type: "source", x: WIDTH, y: HEIGHT / 2, side: "right" },
    ],
  };
  const blue = STATUS_COLOR.running;
  const edge: EdgeRenderer<FlowEdgeData> = {
    style: (e, state) => {
      if (state.selected) return { color: t.edgeSelected, width: 2 };
      if (e.data.active) {
        return { color: withAlpha(blue, 0.35), width: 2, dash: { color: blue, width: 2, length: 6, gap: 6, speed: 40 } };
      }
      return { color: t.edge, width: 1.5 };
    },
    borderRadius: 12,
  };
  return { nodeTypes: { step }, edgeTypes: { default: edge } };
});

/** One pipeline: checkout → install → (lint, unit, e2e) → build → deploy. */
const STAGES: readonly { title: string; column: number; row: number }[] = [
  { title: "Checkout", column: 0, row: 1 },
  { title: "Install", column: 1, row: 1 },
  { title: "Lint", column: 2, row: 0 },
  { title: "Unit tests", column: 2, row: 1 },
  { title: "E2E tests", column: 2, row: 2 },
  { title: "Build", column: 3, row: 1 },
  { title: "Deploy", column: 4, row: 1 },
];
const LINKS: readonly [number, number][] = [[0, 1], [1, 2], [1, 3], [1, 4], [2, 5], [3, 5], [4, 5], [5, 6]];
const REPOS = ["web", "api", "billing", "search", "mobile", "auth", "docs", "worker", "gateway", "analytics"];

function createWorkflow(count: number): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const rand = random(7);
  const pipelines = Math.max(1, Math.round(count / STAGES.length));
  const perColumn = Math.max(2, Math.ceil(Math.sqrt(pipelines / 2.5)));
  const nodes: StepNode[] = [];
  const edges: FlowEdgeData[] = [];
  for (let p = 0; p < pipelines; p++) {
    const ox = Math.floor(p / perColumn) * 1400;
    const oy = (p % perColumn) * 300;
    // Where this run stops: done, still running at some stage, or failed at some stage.
    const roll = rand();
    const stopAt = roll < 0.55 ? STAGES.length : 1 + Math.floor(rand() * (STAGES.length - 1));
    const stopKind: Status = roll < 0.55 ? "success" : roll < 0.85 ? "running" : "failed";
    const statusOf = (i: number): Status => {
      if (stopKind === "success") return "success";
      const column = STAGES[i]?.column ?? 0;
      const stopColumn = STAGES[stopAt]?.column ?? 0;
      if (column < stopColumn) return "success";
      if (column === stopColumn) return stopKind;
      return "queued";
    };
    STAGES.forEach((stage, i) => {
      const status = statusOf(i);
      const minutes = 1 + Math.floor(rand() * 6);
      const detail =
        status === "success" ? `${minutes}m ${Math.floor(rand() * 60)}s` : status === "running" ? "Running…" : status === "failed" ? "Failed after 2m 3s" : "Queued";
      nodes.push({
        id: `p${p}-s${i}`,
        type: "step",
        position: { x: ox + stage.column * 250, y: oy + stage.row * 80 },
        data: { title: i === 0 ? `${REPOS[p % REPOS.length]} #${1000 + p}` : stage.title, status, detail },
      });
    });
    for (const [a, b] of LINKS) {
      edges.push({ id: `p${p}-${a}-${b}`, source: `p${p}-s${a}`, target: `p${p}-s${b}`, data: { active: statusOf(b) === "running" } });
    }
  }
  return { nodes, edges };
}

export const workflowScene: Scene = {
  id: "workflow",
  label: "Workflow",
  blurb: "CI/CD pipelines with run status, fan-out and animated edges into running steps.",
  sizes: [14, 1001, 5005, 10003],
  build: createWorkflow,
  renderers,
};
