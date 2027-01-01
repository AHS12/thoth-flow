/**
 * Geometry behind the `edgeSpacing` option: spreading edges along a side, and running
 * edges that join the same nodes next to each other. Plain functions; the engine decides
 * which edges they apply to and when to run them again.
 */
import { DIR } from "./path";
import type { EdgeSpacing, Side, XY } from "./types";

/** `edgeSpacing` with its defaults filled in. */
export interface SpacingOptions {
  parallel: number;
  distribute: { gap: number | null; padding: number } | null;
  nodeClearance: number;
}

const positive = (value: number | undefined) => (value !== undefined && value > 0 ? value : 0);

/** Null when nothing is switched on. */
export function spacingOptions(input: EdgeSpacing | null | undefined): SpacingOptions | null {
  if (!input) return null;
  const spread = input.distribute;
  const options: SpacingOptions = {
    parallel: positive(input.parallel),
    distribute: !spread ? null : spread === true ? { gap: null, padding: 8 } : { gap: positive(spread.gap) || null, padding: Math.max(0, spread.padding ?? 8) },
    nodeClearance: positive(input.nodeClearance),
  };
  return options.parallel || options.distribute || options.nodeClearance ? options : null;
}

/** Hosts often pass a new object on every render, so options are compared by value. */
export function sameSpacing(a: SpacingOptions | null, b: SpacingOptions | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.parallel === b.parallel && a.nodeClearance === b.nodeClearance && a.distribute?.gap === b.distribute?.gap && a.distribute?.padding === b.distribute?.padding;
}

/** How far from the middle the `index`-th of `count` lines lies when they are `gap` apart. */
export function laneOffset(index: number, count: number, gap: number): number {
  // Adding 0 turns -0 into 0.
  return (index - (count - 1) / 2) * gap + 0;
}

/** Evenly spread positions along a side of `length`: over all of it, or `gap` apart around its middle. */
export function spreadAlong(count: number, length: number, options: { gap: number | null; padding: number }): number[] {
  const padding = Math.min(options.padding, length / 2);
  const room = length - padding * 2;
  const wanted = options.gap ?? room / count;
  const gap = count > 1 ? Math.min(wanted, room / (count - 1)) : 0;
  return Array.from({ length: count }, (_, i) => length / 2 + laneOffset(i, count, gap));
}

/**
 * Which way along a side an edge end moves when its line moves to the left of its
 * direction of travel: 1 for down or right, -1 for up or left. Moving both ends by it
 * keeps neighbouring lines from crossing.
 */
export function slideDirection(side: Side, end: "source" | "target"): 1 | -1 {
  const out = DIR[side];
  // Left of (dx, dy) is (dy, -dx); an edge travels into its target, against the side.
  const along = out.x !== 0 ? -out.x : out.y;
  return (end === "source" ? along : -along) > 0 ? 1 : -1;
}

/** Drops repeated points and points in the middle of a straight line. */
export function simplifyOrthogonal(points: readonly XY[]): XY[] {
  const out: XY[] = [];
  for (const p of points) {
    const b = out[out.length - 1];
    if (b && b.x === p.x && b.y === p.y) continue;
    const a = out[out.length - 2];
    const goesOn = a && b && ((a.x === b.x && b.x === p.x && (b.y - a.y) * (p.y - b.y) > 0) || (a.y === b.y && b.y === p.y && (b.x - a.x) * (p.x - b.x) > 0));
    if (goesOn) out.pop();
    out.push(p);
  }
  return out;
}

/**
 * Moves the inner segments of a (simplified) step path sideways by `shift`, to the left
 * of their direction. The first and last segment stay, as they belong to the attach points.
 */
export function shiftInterior(points: readonly XY[], shift: number): XY[] {
  const out = points.map((p) => ({ x: p.x, y: p.y }));
  if (shift === 0) return out;
  for (let i = 1; i < points.length - 2; i++) {
    const a = points[i] as XY;
    const b = points[i + 1] as XY;
    const from = out[i] as XY;
    const to = out[i + 1] as XY;
    if (a.x === b.x) {
      const x = a.x + (b.y > a.y ? shift : -shift);
      from.x = x;
      to.x = x;
    } else if (a.y === b.y) {
      const y = a.y + (b.x > a.x ? -shift : shift);
      from.y = y;
      to.y = y;
    }
  }
  return out;
}
