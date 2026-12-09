/**
 * Runs lab scenarios in the current page, through the public API only (`mount`,
 * `update`, `setViewport`, synthetic pointer events for drags), and reads the
 * engine's own frame statistics. Nothing here is special-cased in the library.
 *
 * Every phase is driven one step per animation frame, so FPS is what the browser
 * really displayed, and "engine ms" is the CPU time the canvas spent drawing each
 * frame (the `frameMs` the library reports through `onFrame`).
 */
import { mount, type FlowHandle, type FrameStats, type RendererKind } from "thoth-flow";
import { buildDataset } from "./datasets";
import type { Scenario } from "./scenarios";
import { snapRefreshRate } from "./report";

export interface Percentiles {
  p50: number;
  p95: number;
  p99: number;
  max: number;
}

export interface PhaseResult {
  frames: number;
  /** Frames per second the browser displayed during the phase. */
  fps: number;
  /** Time between displayed frames. */
  frameIntervalMs: Percentiles;
  /** CPU time the canvas spent per drawn frame. */
  engineMs: Percentiles;
  /** Share of the phase's wall time spent drawing, in percent. */
  engineCpuPercent: number;
  instances: number;
  drawCalls: number;
  /** Filled by the command-line runner from Chrome's own counters; null in the page. */
  mainThreadCpuPercent: number | null;
}

export interface ScenarioResult {
  id: string;
  label: string;
  group: string;
  size: number;
  renderer: RendererKind;
  /** The backend that actually drew (a WebGL2 run can fall back to Canvas 2D). */
  rendererUsed: RendererKind | null;
  nodes: number;
  edges: number;
  /** `mount()` call until it returned. */
  mountMs: number;
  /** `mount()` call until the first frame was on screen. */
  initialRenderMs: number;
  /** `update({ nodes })` with 10 % of the nodes changed: the call itself, then the frame that shows it. */
  updateMs: number;
  updateFrameMs: number;
  /** JS heap in MB (Chrome only): before mounting, after the run, and the difference. */
  memory: { beforeMB: number; afterMB: number; deltaMB: number } | null;
  phases: Record<string, PhaseResult>;
  contextLoss?: { restoreMs: number; recovered: boolean } | undefined;
  error?: string | undefined;
}

export interface RunEnvironment {
  userAgent: string;
  gpu: string | null;
  devicePixelRatio: number;
  canvas: { width: number; height: number };
  cores: number | null;
  /** True when animation frames were throttled (hidden tab or window): timings are not reliable. */
  throttled: boolean;
  /** Screen refresh rate in Hz, measured before the run: FPS can never be higher. */
  refreshHz?: number | undefined;
  date: string;
  library: string;
  /** Git commit of the measured build, when the command-line runner knows it. */
  commit?: string | null;
}

export interface RunOptions {
  /** Frames per phase. Default 120. */
  frames?: number;
  /** Canvas size in CSS px. Default 1280 × 720. */
  width?: number;
  height?: number;
  /** Called before and after each phase, so an outside runner can sample its own counters. */
  hook?: (event: { scenario: string; phase: string; at: "start" | "end" }) => Promise<Partial<PhaseResult> | void> | Partial<PhaseResult> | void;
  onProgress?: (done: number, total: number, current: ScenarioResult) => void;
  /** Stops between scenarios when it returns true. */
  cancelled?: () => boolean;
}

const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const round = (n: number, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;

function percentiles(values: number[]): Percentiles {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q: number) => round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0);
  return { p50: at(0.5), p95: at(0.95), p99: at(0.99), max: round(sorted[sorted.length - 1] ?? 0) };
}

function heapMB(): number | null {
  const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
  return memory ? memory.usedJSHeapSize / 1048576 : null;
}

/** Animation frames per second right now; well under 50 means the page is throttled. */
export async function measureFrameRate(ms = 500): Promise<number> {
  const start = await nextFrame();
  let frames = 0;
  let now = start;
  while (now - start < ms) {
    now = await nextFrame();
    frames++;
  }
  return (frames * 1000) / (now - start);
}

/** Describes the machine and browser; the GPU name comes from WebGL's debug info when the browser exposes it. */
export async function describeEnvironment(width: number, height: number, library: string): Promise<RunEnvironment> {
  let gpu: string | null = null;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    gpu = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : null;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    gpu = null;
  }
  const fps = await measureFrameRate(1000);
  return {
    userAgent: navigator.userAgent,
    gpu,
    devicePixelRatio: window.devicePixelRatio || 1,
    canvas: { width, height },
    cores: navigator.hardwareConcurrency ?? null,
    throttled: document.visibilityState !== "visible" || fps < 45,
    refreshHz: snapRefreshRate(fps),
    date: new Date().toISOString(),
    library,
  };
}

/** Collects the stats of every frame the canvas draws, for one phase at a time. */
class FrameLog {
  stats: FrameStats[] = [];
  firstFrameAt = 0;
  record = (stats: FrameStats) => {
    if (!this.firstFrameAt) this.firstFrameAt = performance.now();
    this.stats.push({ ...stats });
  };
  take(): FrameStats[] {
    const out = this.stats;
    this.stats = [];
    return out;
  }
}

/** A gap between frames longer than this means the browser paused the page (locked screen, minimised window). */
const STALL_MS = 1000;

/**
 * Runs a phase; when the browser paused the page during it, runs it again (up to twice)
 * so one locked screen does not turn a 40 fps phase into 1.5 fps.
 */
async function runPhase(
  name: string,
  scenario: Scenario,
  log: FrameLog,
  frames: number,
  step: (i: number) => void,
  options: RunOptions,
): Promise<PhaseResult> {
  let result = await measurePhase(name, scenario, log, frames, step, options);
  for (let attempt = 0; attempt < 2 && result.frameIntervalMs.max > STALL_MS; attempt++) {
    result = await measurePhase(name, scenario, log, frames, step, options);
  }
  return result;
}

async function measurePhase(
  name: string,
  scenario: Scenario,
  log: FrameLog,
  frames: number,
  step: (i: number) => void,
  options: RunOptions,
): Promise<PhaseResult> {
  const outside = await options.hook?.({ scenario: scenario.id, phase: name, at: "start" });
  log.take();
  const stamps: number[] = [];
  const start = performance.now();
  for (let i = 0; i < frames; i++) {
    step(i);
    stamps.push(await nextFrame());
  }
  // One more frame so the last step is drawn and counted.
  stamps.push(await nextFrame());
  const wall = performance.now() - start;
  const drawn = log.take();
  const after = await options.hook?.({ scenario: scenario.id, phase: name, at: "end" });
  const intervals = stamps.slice(1).map((t, i) => t - (stamps[i] as number));
  const engine = drawn.map((s) => s.frameMs);
  const last = drawn[drawn.length - 1];
  return {
    frames: drawn.length,
    fps: round(((stamps.length - 1) * 1000) / ((stamps[stamps.length - 1] as number) - (stamps[0] as number)), 1),
    frameIntervalMs: percentiles(intervals),
    engineMs: percentiles(engine),
    engineCpuPercent: round((engine.reduce((a, b) => a + b, 0) / wall) * 100, 1),
    instances: last?.instances ?? 0,
    drawCalls: last?.drawCalls ?? 0,
    mainThreadCpuPercent: null,
    ...(outside ?? {}),
    ...(after ?? {}),
  };
}

/** Drags 50 nodes (one selection) across the canvas with pointer events, through the normal drag path. */
async function dragPhase(handle: FlowHandle, scenario: Scenario, log: FrameLog, frames: number, options: RunOptions): Promise<PhaseResult> {
  const canvas = handle.element.querySelector("canvas") as HTMLCanvasElement;
  const visible = handle.getNodes().slice(0, 50).map((n) => n.id);
  handle.setSelection({ nodes: visible });
  handle.fitView({ nodes: visible.map((id) => ({ id })), padding: 0.4 });
  await nextFrame();
  await nextFrame();
  const first = handle.getNodesBounds([{ id: visible[0] ?? "" }]);
  const from = handle.flowToScreenPosition({ x: (first?.x ?? 0) + 20, y: (first?.y ?? 0) + 10 });
  const fire = (type: string, x: number, y: number) =>
    canvas.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 77, button: 0, buttons: type === "pointerup" ? 0 : 1, bubbles: true, pointerType: "mouse" }));
  fire("pointerdown", from.x, from.y);
  // A small circle keeps the selection on screen however long the phase runs.
  const result = await runPhase("drag", scenario, log, frames, (i) => {
    const a = (i / 30) * Math.PI;
    fire("pointermove", from.x + 40 + Math.cos(a) * 60, from.y + Math.sin(a) * 60);
  }, options);
  fire("pointerup", from.x, from.y);
  return result;
}

/** Loses the WebGL context on purpose, restores it, and times how long until a full frame is back. */
async function contextLossCheck(handle: FlowHandle, log: FrameLog): Promise<{ restoreMs: number; recovered: boolean }> {
  const canvas = handle.element.querySelector("canvas") as HTMLCanvasElement;
  const gl = canvas.getContext("webgl2");
  const ext = gl?.getExtension("WEBGL_lose_context");
  if (!ext) return { restoreMs: -1, recovered: false };
  handle.redraw();
  await nextFrame();
  await nextFrame();
  const before = handle.getStats().instances;
  ext.loseContext();
  await wait(200);
  log.take();
  const start = performance.now();
  ext.restoreContext();
  let restoreMs = -1;
  for (let i = 0; i < 300 && restoreMs < 0; i++) {
    await nextFrame();
    const drawn = log.take();
    if (drawn.some((s) => s.instances > 0)) restoreMs = performance.now() - start;
  }
  const recovered = restoreMs >= 0 && handle.getRenderer() === "webgl2" && Math.abs(handle.getStats().instances - before) <= Math.max(2, before * 0.01);
  return { restoreMs: round(restoreMs, 1), recovered };
}

export async function runScenario(container: HTMLElement, scenario: Scenario, options: RunOptions = {}): Promise<ScenarioResult> {
  const frames = options.frames ?? 120;
  const data = buildDataset(scenario.dataset, scenario.size);
  const host = document.createElement("div");
  host.style.cssText = `position:relative;width:${options.width ?? 1280}px;height:${options.height ?? 720}px;`;
  container.replaceChildren(host);
  const result: ScenarioResult = {
    id: scenario.id,
    label: scenario.label,
    group: scenario.group,
    size: scenario.size,
    renderer: scenario.renderer,
    rendererUsed: null,
    nodes: data.nodes.length,
    edges: data.edges.length,
    mountMs: 0,
    initialRenderMs: 0,
    updateMs: 0,
    updateFrameMs: 0,
    memory: null,
    phases: {},
  };
  const log = new FrameLog();
  let handle: FlowHandle | null = null;
  try {
    await wait(50);
    const heapBefore = heapMB();
    let nodes = data.nodes;
    const t0 = performance.now();
    handle = mount(host, {
      nodes,
      edges: data.edges,
      nodeTypes: data.nodeTypes,
      edgeTypes: data.edgeTypes,
      renderer: scenario.renderer,
      fitView: false,
      defaultViewport: { x: 0, y: 0, zoom: 1 },
      // Low enough that 100,000 edges fit on screen.
      minZoom: 0.001,
      onFrame: log.record,
    });
    result.mountMs = round(performance.now() - t0);
    for (let i = 0; i < 200 && !log.firstFrameAt; i++) await nextFrame();
    result.initialRenderMs = round(log.firstFrameAt - t0);
    result.rendererUsed = handle.getRenderer();

    // The canvas learns its size from a ResizeObserver; fitting before that would fit a 1-px canvas.
    const canvas = handle.element.querySelector("canvas") as HTMLCanvasElement;
    for (let i = 0; i < 60 && canvas.clientWidth > 0 && Math.abs(canvas.width - Math.round(canvas.clientWidth * (window.devicePixelRatio || 1))) > 2; i++) await nextFrame();
    await nextFrame();
    // Everything in view: the worst case for drawing.
    handle.fitView({ padding: 0.05 });
    await nextFrame();
    await nextFrame();
    const overview = handle.getViewport();
    const h = handle;

    if (scenario.kind === "view") {
      result.phases.idle = await runPhase("idle", scenario, log, frames, () => h.redraw(), options);
      result.phases.pan = await runPhase("pan", scenario, log, frames, (i) => h.setViewport({ ...overview, x: overview.x + Math.sin(i / 12) * 200, y: overview.y + Math.cos(i / 12) * 120 }), options);
      result.phases.zoom = await runPhase("zoom", scenario, log, frames, (i) => {
        // In and back out to the overview, never below it, so the zoom limit never bends the path.
        const zoom = overview.zoom * (1 + 0.8 * (1 - Math.cos(i / 10)));
        const cx = (options.width ?? 1280) / 2;
        const cy = (options.height ?? 720) / 2;
        h.setViewport({ x: cx - (cx - overview.x) * (zoom / overview.zoom), y: cy - (cy - overview.y) * (zoom / overview.zoom), zoom });
      }, options);
      // Close up, where every node draws its full detail and text.
      const detail = { x: 0, y: 0, zoom: 1 };
      h.setViewport(detail);
      result.phases.detailPan = await runPhase("detailPan", scenario, log, frames, (i) => h.setViewport({ ...detail, x: -(i * 8), y: -(i * 3) }), options);
    } else if (scenario.kind === "drag") {
      result.phases.drag = await dragPhase(h, scenario, log, frames, options);
    } else {
      result.phases.idle = await runPhase("idle", scenario, log, Math.min(frames, 30), () => h.redraw(), options);
      result.contextLoss = await contextLossCheck(h, log);
    }

    // Changing 10 % of the nodes, as an app saving edits would.
    h.setViewport(overview);
    await nextFrame();
    const changed = nodes.map((n, i) => (i % 10 === 0 ? { ...n, data: { ...n.data } } : n));
    log.take();
    const u0 = performance.now();
    h.update({ nodes: changed });
    result.updateMs = round(performance.now() - u0);
    nodes = changed;
    await nextFrame();
    await nextFrame();
    result.updateFrameMs = round(log.take()[0]?.frameMs ?? 0);

    const heapAfter = heapMB();
    if (heapBefore !== null && heapAfter !== null) result.memory = { beforeMB: round(heapBefore, 1), afterMB: round(heapAfter, 1), deltaMB: round(heapAfter - heapBefore, 1) };
  } catch (error) {
    result.error = error instanceof Error ? error.message : String(error);
  } finally {
    handle?.destroy();
    container.replaceChildren();
  }
  return result;
}

export async function runScenarios(container: HTMLElement, scenarios: readonly Scenario[], options: RunOptions = {}): Promise<ScenarioResult[]> {
  const out: ScenarioResult[] = [];
  for (const scenario of scenarios) {
    if (options.cancelled?.()) break;
    const result = await runScenario(container, scenario, options);
    out.push(result);
    options.onProgress?.(out.length, scenarios.length, result);
  }
  return out;
}
