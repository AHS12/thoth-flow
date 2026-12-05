/**
 * Shows the Canvas 2D fallback working, next to the default WebGL2 renderer:
 * 1. default (WebGL2), 2. forced fallback (renderer: "canvas2d"),
 * 3. a simulated device without WebGL2, where mount() falls back by itself.
 * The benchmark measures both renderers on every scene and size.
 */
import "@examples/shared/demo.css";
import { applyNodeChanges, mount, type FlowEdge, type FlowHandle, type FlowNode, type FrameStats, type RendererKind } from "thoth-flow";
import { PALETTES, SCENES, sceneById, type Scene } from "@examples/shared";

const palette = PALETTES.light;
const background = { gap: 20, size: 1.5, color: palette.dots };
const NAMES: Record<RendererKind, string> = { webgl2: "WebGL2 (GPU)", canvas2d: "Canvas 2D (CPU)" };

/** Runs `start` as if the browser had no WebGL: every WebGL context request returns null. */
function withoutWebGL<T>(start: () => T): T {
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
    if (type === "webgl2" || type === "webgl" || type === "experimental-webgl") return null;
    return (original as (...args: unknown[]) => unknown).call(this, type, ...rest);
  } as typeof original;
  try {
    return start();
  } finally {
    HTMLCanvasElement.prototype.getContext = original;
  }
}

// ---------------------------------------------------------------- the three panels

interface Panel {
  id: string;
  renderer: RendererKind;
  simulateNoGpu: boolean;
  flow: FlowHandle | null;
  nodes: FlowNode[];
  fallback: string;
}

const panels: Panel[] = [
  { id: "gpu", renderer: "webgl2", simulateNoGpu: false, flow: null, nodes: [], fallback: "" },
  { id: "cpu", renderer: "canvas2d", simulateNoGpu: false, flow: null, nodes: [], fallback: "" },
  { id: "nogpu", renderer: "webgl2", simulateNoGpu: true, flow: null, nodes: [], fallback: "" },
];

let scene: Scene = sceneById("workflow");

function showMeta(panel: Panel, stats?: FrameStats) {
  const meta = document.getElementById(`meta-${panel.id}`)!;
  const renderer = panel.flow?.getRenderer();
  const drawing = renderer ? `Drawing with <b>${NAMES[renderer]}</b>` : "Not running";
  const frame = stats ? ` · ${stats.visibleNodes} nodes · ${stats.frameMs.toFixed(1)} ms` : "";
  const fallback = panel.fallback ? `<br><span class="fallback">onFallback: ${panel.fallback}</span>` : "";
  meta.innerHTML = drawing + frame + fallback;
}

function startPanel(panel: Panel) {
  panel.flow?.destroy();
  panel.fallback = "";
  const graph = scene.build(scene.sizes[0] ?? 14);
  panel.nodes = graph.nodes;
  const area = document.getElementById(panel.id)!;
  let last = 0;
  const create = () =>
    mount(area, {
      nodes: graph.nodes,
      edges: graph.edges,
      ...scene.renderers("light"),
      background,
      renderer: panel.renderer,
      onNodesChange: (changes) => panel.flow?.update({ nodes: (panel.nodes = applyNodeChanges(changes, panel.nodes)) }),
      onFrame: (stats) => {
        const now = performance.now();
        if (now - last > 250) {
          last = now;
          showMeta(panel, stats);
        }
      },
      onFallback: (error) => {
        panel.fallback = error.message;
        showMeta(panel);
      },
      onError: (error) => {
        document.getElementById(`meta-${panel.id}`)!.textContent = `onError: ${error.message}`;
      },
    });
  panel.flow = panel.simulateNoGpu ? withoutWebGL(create) : create();
  showMeta(panel);
}

const sceneBar = document.getElementById("scenes")!;
for (const s of SCENES) {
  const button = document.createElement("button");
  button.textContent = s.label;
  button.onclick = () => {
    scene = s;
    for (const b of sceneBar.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b === button));
    panels.forEach(startPanel);
  };
  button.setAttribute("aria-pressed", String(s === scene));
  sceneBar.append(button, " ");
}
panels.forEach(startPanel);

// ---------------------------------------------------------------- benchmark

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
};

type Variant = { id: "gpu" | "cpu" | "soft"; label: string; renderer: RendererKind; software: boolean };
const VARIANTS: Variant[] = [
  { id: "gpu", label: "WebGL2", renderer: "webgl2", software: false },
  { id: "cpu", label: "Canvas 2D", renderer: "canvas2d", software: false },
  { id: "soft", label: "Canvas 2D, software raster", renderer: "canvas2d", software: true },
];
type Zoom = "fit" | "0.35" | "1";
const ZOOMS: Zoom[] = ["fit", "0.35", "1"];

/**
 * Runs `start` with every 2D canvas created as `willReadFrequently`, which makes
 * Chrome rasterise it on the CPU instead of the GPU: the closest a GPU machine
 * gets to the Canvas 2D fallback on a device without one.
 */
function withSoftwareCanvas<T>(start: () => T): T {
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, options?: Record<string, unknown>) {
    const next = type === "2d" ? { ...options, willReadFrequently: true } : options;
    return (original as (...args: unknown[]) => unknown).call(this, type, next);
  } as typeof original;
  try {
    return start();
  } finally {
    HTMLCanvasElement.prototype.getContext = original;
  }
}

interface Result {
  /** Median CPU time the engine spent on one frame. */
  ms: number;
  /** Frames per second actually delivered (median time between frames). */
  fps: number;
  visible: number;
}

async function measure(variant: Variant, s: Scene, count: number, zoom: Zoom): Promise<Result> {
  const area = document.getElementById("bench-area")!;
  const times: number[] = [];
  let visible = 0;
  const graph = s.build(count);
  const create = () =>
    mount(area, {
      nodes: graph.nodes as FlowNode[],
      edges: graph.edges as FlowEdge[],
      ...s.renderers("light"),
      renderer: variant.renderer,
      fitView: false,
      minZoom: 0.002,
      onFrame: (stats) => {
        times.push(stats.frameMs);
        visible = stats.visibleNodes;
      },
    });
  const flow = variant.software ? withSoftwareCanvas(create) : create();
  try {
    await nextFrame();
    await nextFrame();
    flow.fitView({ padding: 0.05 });
    if (zoom !== "fit") {
      const v = flow.getViewport();
      const target = Number(zoom);
      // Zoom in around the centre of the fitted view.
      const cx = (450 - v.x) / v.zoom;
      const cy = (280 - v.y) / v.zoom;
      flow.setViewport({ x: 450 - cx * target, y: 280 - cy * target, zoom: target });
    }
    // Let text rasterisation settle, then time 40 panning frames.
    for (let i = 0; i < 12; i++) await nextFrame();
    await new Promise((r) => setTimeout(r, 200));
    for (let i = 0; i < 6; i++) await nextFrame();
    times.length = 0;
    const stamps: number[] = [];
    const start = flow.getViewport();
    for (let i = 0; i < 40; i++) {
      flow.setViewport({ ...start, x: start.x + Math.sin(i / 6) * 40, y: start.y + Math.cos(i / 6) * 20 });
      await nextFrame();
      stamps.push(performance.now());
    }
    const gaps = stamps.slice(1).map((t, i) => t - (stamps[i] as number));
    return { ms: median(times), fps: 1000 / Math.max(1, median(gaps)), visible };
  } finally {
    flow.destroy();
  }
}

document.getElementById("run")!.onclick = async () => {
  const status = document.getElementById("bench-status")!;
  const results = document.getElementById("results")!;
  const markdown = document.getElementById("markdown")!;
  const rows: string[] = [];
  const head = VARIANTS.map((v) => `${v.label} ms / fps`);
  const md = [
    `| Scene | Nodes | Zoom | On screen | ${head.join(" | ")} |`,
    `| --- | ---: | --- | ---: | ${VARIANTS.map(() => "---:").join(" | ")} |`,
  ];
  const cell = (r: Result) => `${r.ms.toFixed(1)} / ${Math.round(r.fps)}`;
  for (const s of SCENES) {
    for (const count of s.sizes.slice(1)) {
      for (const zoom of ZOOMS) {
        status.textContent = `${s.label}, ${count.toLocaleString()} nodes, zoom ${zoom}…`;
        const measured: Result[] = [];
        for (const v of VARIANTS) measured.push(await measure(v, s, count, zoom));
        const zoomLabel = zoom === "fit" ? "fit all" : zoom;
        const visible = (measured[0] as Result).visible.toLocaleString();
        rows.push(
          `<tr><td>${s.label}</td><td>${count.toLocaleString()}</td><td>${zoomLabel}</td><td>${visible}</td>` +
            measured.map((r) => `<td${r.fps < 30 ? ' class="slow"' : ""}>${cell(r)}</td>`).join("") +
            "</tr>",
        );
        md.push(`| ${s.label} | ${count.toLocaleString()} | ${zoomLabel} | ${visible} | ${measured.map(cell).join(" | ")} |`);
        results.innerHTML =
          `<table><thead><tr><th>Scene</th><th>Nodes</th><th>Zoom</th><th>On screen</th>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead>` +
          `<tbody>${rows.join("")}</tbody></table>`;
      }
    }
  }
  status.textContent = "done. Orange: under 30 fps.";
  const table = md.join("\n");
  markdown.textContent = table;
  markdown.hidden = false;
  (window as unknown as { benchmark: string }).benchmark = table;
};
