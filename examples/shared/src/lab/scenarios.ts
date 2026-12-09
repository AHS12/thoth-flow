/** The benchmark matrix: what is measured, at which sizes, on which renderer. */
import type { RendererKind } from "thoth-flow";
import type { DatasetId } from "./datasets";

export type ScenarioKind = "view" | "drag" | "context-loss";

export interface Scenario {
  /** Stable id, used in result files: `<group>-<size>-<renderer>`. */
  id: string;
  group: string;
  label: string;
  dataset: DatasetId;
  /** Node count, or edge count for the edge-heavy group. */
  size: number;
  kind: ScenarioKind;
  renderer: RendererKind;
}

interface Group {
  group: string;
  /** Heading of the group. */
  title: string;
  label: (size: string) => string;
  dataset: DatasetId;
  sizes: readonly number[];
  kind: ScenarioKind;
  /** Context loss only exists on WebGL2. */
  webglOnly?: boolean;
}

export const GROUPS: readonly Group[] = [
  { group: "simple", title: "Simple nodes", label: (n) => `Simple nodes, ${n}`, dataset: "simple", sizes: [1000, 5000, 10000, 20000], kind: "view" },
  { group: "rich", title: "Database tables", label: (n) => `Database tables, ${n}`, dataset: "rich", sizes: [500, 1000, 5000], kind: "view" },
  { group: "edges", title: "Edge-heavy graphs", label: (n) => `Edge-heavy, ${n} edges`, dataset: "edges", sizes: [10000, 50000, 100000], kind: "view" },
  { group: "mixed", title: "Mixed node types", label: (n) => `Mixed node types, ${n}`, dataset: "mixed", sizes: [5000, 10000], kind: "view" },
  { group: "drag", title: "Continuous dragging", label: (n) => `Dragging 50 tables among ${n}`, dataset: "rich", sizes: [1000, 5000], kind: "drag" },
  { group: "context-loss", title: "GPU context loss", label: (n) => `GPU context loss and recovery, ${n} tables`, dataset: "rich", sizes: [5000], kind: "context-loss", webglOnly: true },
];

const short = (n: number) => (n >= 1000 ? `${n / 1000}K` : String(n));

/** Every scenario, on WebGL2 and on the Canvas 2D fallback. */
export const SCENARIOS: readonly Scenario[] = GROUPS.flatMap((g) =>
  (g.webglOnly ? (["webgl2"] as const) : (["webgl2", "canvas2d"] as const)).flatMap((renderer) =>
    g.sizes.map((size) => ({
      id: `${g.group}-${short(size)}-${renderer}`,
      group: g.group,
      label: g.label(size.toLocaleString("en-US")),
      dataset: g.dataset,
      size,
      kind: g.kind,
      renderer,
    })),
  ),
);

/** A short run that still touches every group: the smallest size of each, on both renderers. */
export const QUICK: readonly string[] = GROUPS.flatMap((g) =>
  (g.webglOnly ? ["webgl2"] : ["webgl2", "canvas2d"]).map((r) => `${g.group}-${short(g.sizes[0] ?? 0)}-${r}`),
);
