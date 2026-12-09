/** Turns lab results into rows for tables and into Markdown for result files. */
import type { RunEnvironment, ScenarioResult } from "./runner";

export interface LabReport {
  environment: RunEnvironment;
  frames: number;
  results: ScenarioResult[];
}

const COMMON_HZ = [30, 50, 60, 72, 75, 90, 100, 120, 144, 160, 165, 170, 175, 180, 200, 240, 280, 300, 360, 480];

/** Rounds a measured frame rate to the standard refresh rate it is within 3 % of, if any. */
export function snapRefreshRate(hz: number): number {
  const nearest = COMMON_HZ.reduce((best, c) => (Math.abs(c - hz) < Math.abs(best - hz) ? c : best));
  return Math.abs(nearest - hz) <= nearest * 0.03 ? nearest : Math.round(hz);
}

/**
 * The screen's refresh rate: measured before the run, or, for older result files,
 * read from the shortest typical gap between frames.
 */
export function refreshRateOf(report: Pick<LabReport, "environment" | "results">): number | null {
  if (report.environment.refreshHz) return report.environment.refreshHz;
  // The most common gap between frames over the whole run: phases that kept up show the screen's own rate.
  let shortest = Infinity;
  for (const r of report.results) for (const p of Object.values(r.phases)) if (p.frameIntervalMs.p50 > 0) shortest = Math.min(shortest, p.frameIntervalMs.p50);
  return Number.isFinite(shortest) ? snapRefreshRate(1000 / shortest) : null;
}

export interface SummaryRow {
  id: string;
  label: string;
  renderer: string;
  nodes: number;
  edges: number;
  /** The phase the row reports: the worst of the view phases, or the drag. */
  phase: string;
  fps: number;
  /** True when FPS is at the screen's refresh rate: the canvas could go faster, the screen cannot. */
  fpsCapped: boolean;
  p50: number;
  p95: number;
  p99: number;
  cpu: string;
  drawCalls: number;
  initialRenderMs: number;
  updateMs: number;
  memoryMB: string;
  note: string;
}

const RENDERER = { webgl2: "WebGL2", canvas2d: "Canvas 2D" } as const;

/**
 * One row per scenario, showing its most demanding phase: the highest median engine
 * time. (The p95 would often pick a close-up phase only for its first frames, when text
 * that was not on screen before is rasterised.)
 */
export function summarize(results: readonly ScenarioResult[], refreshHz: number | null = null): SummaryRow[] {
  return results.map((r) => {
    const entries = Object.entries(r.phases);
    const [phase, worst] = entries.reduce<[string, (typeof entries)[number][1] | undefined]>(
      (best, [name, p]) => (!best[1] || p.engineMs.p50 > best[1].engineMs.p50 ? [name, p] : best),
      ["", undefined],
    );
    let note = r.error ?? "";
    if (r.contextLoss) note = r.contextLoss.recovered ? `Recovered in ${r.contextLoss.restoreMs} ms` : "Did not recover";
    if (!note && r.rendererUsed && r.rendererUsed !== r.renderer) note = `Fell back to ${RENDERER[r.rendererUsed]}`;
    return {
      id: r.id,
      label: r.label,
      renderer: RENDERER[r.renderer],
      nodes: r.nodes,
      edges: r.edges,
      phase,
      fps: worst?.fps ?? 0,
      fpsCapped: refreshHz !== null && (worst?.fps ?? 0) >= refreshHz * 0.97,
      p50: worst?.engineMs.p50 ?? 0,
      p95: worst?.engineMs.p95 ?? 0,
      p99: worst?.engineMs.p99 ?? 0,
      cpu: worst ? `${worst.mainThreadCpuPercent ?? worst.engineCpuPercent}%` : "",
      drawCalls: worst?.drawCalls ?? 0,
      initialRenderMs: r.initialRenderMs,
      updateMs: r.updateMs,
      // The heap at the end: a before/after difference is mostly garbage-collection timing.
      memoryMB: r.memory ? `${r.memory.afterMB}` : "n/a",
      note,
    };
  });
}

export function toMarkdown(report: LabReport): string {
  const env = report.environment;
  const lines = [
    `# Thoth Flow ${env.library} performance lab`,
    "",
    `- Date: ${env.date}`,
    env.commit ? `- Commit: ${env.commit}` : "",
    `- Browser: ${env.userAgent}`,
    `- GPU: ${env.gpu ?? "not exposed by the browser"}`,
    `- Canvas: ${env.canvas.width} × ${env.canvas.height} CSS px at devicePixelRatio ${env.devicePixelRatio}`,
    `- CPU cores: ${env.cores ?? "unknown"}`,
    `- Frames per phase: ${report.frames}`,
    refreshRateOf(report) ? `- Screen refresh rate: ${refreshRateOf(report)} Hz. FPS cannot go above it; a value marked "max" means the canvas kept up with every frame the screen showed.` : "",
    env.throttled ? "- **Warning: animation frames were throttled during this run; timings are not reliable.**" : "",
    "",
    "Engine ms is the CPU time the canvas spent drawing a frame (p50 / p95 / p99). CPU is the main thread's busy share",
    "when measured by the command-line runner, otherwise the drawing share. Heap is the JS heap at the end of the run, dataset included.",
    "",
    "| Scenario | Renderer | Nodes | Edges | Phase | FPS | Engine ms p50 / p95 / p99 | CPU | Draw calls | First frame ms | Update ms | Heap MB | Note |",
    "| --- | --- | ---: | ---: | --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | --- |",
    ...summarize(report.results, refreshRateOf(report)).map(
      (r) =>
        `| ${r.label} | ${r.renderer} | ${r.nodes.toLocaleString("en-US")} | ${r.edges.toLocaleString("en-US")} | ${r.phase} | ${r.fps}${r.fpsCapped ? " (max)" : ""} | ${r.p50} / ${r.p95} / ${r.p99} | ${r.cpu} | ${r.drawCalls.toLocaleString("en-US")} | ${r.initialRenderMs} | ${r.updateMs} | ${r.memoryMB} | ${r.note} |`,
    ),
    "",
  ];
  return lines.filter((l, i) => l !== "" || lines[i - 1] !== "").join("\n");
}
