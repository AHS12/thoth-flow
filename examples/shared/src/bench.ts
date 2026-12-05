/**
 * A small, repeatable frame-time benchmark for the examples. It drives the
 * canvas through its public API (no synthetic pointer events) and reads the
 * engine's own frame stats, so runs before and after a change compare the
 * same work. Call `window.thothBench()` from the console or a test script.
 */
import type { FlowInstance, XY } from "thoth-flow";

export interface BenchPhase {
  /** Median engine time per frame, in ms. */
  median: number;
  p95: number;
  /** Primitives drawn in the last frame of the phase. */
  instances: number;
}

export interface BenchResult {
  viewZoom: number;
  renderer: string | null;
  nodes: number;
  edges: number;
  idle: BenchPhase;
  pan: BenchPhase;
  zooming: BenchPhase;
  drag: BenchPhase;
}

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

async function phase(flow: FlowInstance, frames: number, step: (i: number) => void): Promise<BenchPhase> {
  const times: number[] = [];
  for (let i = 0; i < frames; i++) {
    step(i);
    await frame();
    times.push(flow.getStats().frameMs);
  }
  times.sort((a, b) => a - b);
  const at = (q: number) => Math.round((times[Math.min(times.length - 1, Math.floor(times.length * q))] ?? 0) * 100) / 100;
  return { median: at(0.5), p95: at(0.95), instances: flow.getStats().instances };
}

export async function runBench(flow: FlowInstance, zoom = 0.6, frames = 120): Promise<BenchResult> {
  // A fixed view, so every run draws the same part of the diagram.
  flow.setViewport({ x: 0, y: 0, zoom });
  for (let i = 0; i < 10; i++) await frame();
  const start = flow.getViewport();

  const idle = await phase(flow, frames, () => flow.redraw());
  const pan = await phase(flow, frames, (i) => flow.setViewport({ ...start, x: start.x - i * 6, y: start.y - i * 3 }));
  flow.setViewport(start);
  const zooming = await phase(flow, frames, (i) => flow.setViewport({ ...start, zoom: zoom * (1 + 0.5 * Math.sin(i / 10)) }));
  flow.setViewport(start);

  // Moving 50 nodes each frame through position overrides: the same path a node drag uses.
  const moved = flow.getNodes().slice(0, 50);
  const drag = await phase(flow, frames, (i) => {
    const positions = new Map<string, XY>();
    for (const node of moved) positions.set(node.id, { x: node.position.x + i * 2, y: node.position.y + i });
    flow.setNodePositionOverrides(positions);
  });
  flow.setNodePositionOverrides(null);

  const stats = flow.getStats();
  return { viewZoom: zoom, renderer: flow.getRenderer(), nodes: stats.totalNodes, edges: stats.totalEdges, idle, pan, zooming, drag };
}
