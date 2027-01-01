/**
 * Keeps step edges away from the nodes they pass (`edgeSpacing.nodeClearance`).
 *
 * An edge keeps its ordinary route as long as that is clear. Only when a node is in the
 * way is a new one searched: A* over the few lines that matter (the edges of the nodes
 * found so far, grown by the clearance), preferring short paths with few bends. Nodes are
 * added as a path runs into them, so the search stays small however big the diagram is.
 */
import { DIR } from "./path";
import { simplifyOrthogonal } from "./spacing";
import type { HandlePosition, Side, XY } from "./types";

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface ClearanceInput {
  source: HandlePosition;
  target: HandlePosition;
  sourceOffset: number;
  targetOffset: number;
  clearance: number;
  /** The ordinary route, both ends included. */
  base: readonly XY[];
  /** The two nodes the edge joins. */
  own: readonly Box[];
  /** Every other node touching the area that the edge has to avoid. The same node is always the same object. */
  nodesIn(area: Box): Box[];
}

export interface ClearanceResult {
  /** The new route, or null to keep the ordinary one. */
  points: XY[] | null;
  /** Nodes moving in or out of this area may change the answer. */
  region: Box;
}

const BEND_COST = 40;
const MAX_NODES = 80;
const MAX_ROUNDS = 40;

const grow = (b: Box, by: number): Box => ({ x0: b.x0 - by, y0: b.y0 - by, x1: b.x1 + by, y1: b.y1 + by });

/** How much a box can grow before the point is inside it; negative when it is inside already. */
function gapTo(b: Box, p: XY): number {
  return Math.max(b.x0 - p.x, p.x - b.x1, b.y0 - p.y, p.y - b.y1);
}

/** Whether an axis-parallel segment passes through the inside of a box. Running along its edge is fine. */
function crosses(b: Box, p: XY, q: XY): boolean {
  const e = 1e-6;
  return Math.min(p.x, q.x) < b.x1 - e && Math.max(p.x, q.x) > b.x0 + e && Math.min(p.y, q.y) < b.y1 - e && Math.max(p.y, q.y) > b.y0 + e;
}

function include(region: Box, points: readonly XY[]): void {
  for (const p of points) {
    region.x0 = Math.min(region.x0, p.x);
    region.y0 = Math.min(region.y0, p.y);
    region.x1 = Math.max(region.x1, p.x);
    region.y1 = Math.max(region.y1, p.y);
  }
}

export function clearRoute(input: ClearanceInput): ClearanceResult {
  const { source, target, clearance, base, nodesIn } = input;
  const region: Box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  include(region, base);

  // A node right in front of a handle leaves less room to come out of it.
  const sourceRun = runLength(source, input.sourceOffset, clearance, nodesIn);
  const targetRun = runLength(target, input.targetOffset, clearance, nodesIn);
  const start = { x: source.x + DIR[source.side].x * sourceRun, y: source.y + DIR[source.side].y * sourceRun };
  const end = { x: target.x + DIR[target.side].x * targetRun, y: target.y + DIR[target.side].y * targetRun };
  include(region, [start, end]);

  const attempt = (wanted: number): XY[] | null => {
    /** The box to stay out of, or null for a node that cannot be avoided (the edge starts inside it). */
    const zone = (b: Box): Box | null => {
      const room = Math.min(gapTo(b, start), gapTo(b, end));
      return room < 0 ? null : grow(b, Math.min(wanted, room));
    };
    const known = new Map<Box, Box>();
    /** Nodes in the way of a path that are not known yet. */
    const hits = (points: readonly XY[]): number => {
      const before = known.size;
      for (let i = 1; i < points.length; i++) {
        const p = points[i - 1] as XY;
        const q = points[i] as XY;
        const area = grow({ x0: Math.min(p.x, q.x), y0: Math.min(p.y, q.y), x1: Math.max(p.x, q.x), y1: Math.max(p.y, q.y) }, wanted);
        for (const node of nodesIn(area)) {
          if (known.has(node)) continue;
          const z = zone(node);
          if (z && crosses(z, p, q)) known.set(node, z);
        }
      }
      return known.size - before;
    };

    const shortened = sourceRun < input.sourceOffset || targetRun < input.targetOffset;
    // The runs out of the handles are given; what lies between them can be changed.
    if (hits([start, ...base.slice(1, -1), end]) === 0 && !shortened) return [];
    for (const node of input.own) {
      const z = zone(node);
      if (z) known.set(node, z);
    }
    for (let round = 0; round < MAX_ROUNDS && known.size <= MAX_NODES; round++) {
      const path = search(start, source.side, end, target.side, [...known.values()]);
      if (!path) return null;
      include(region, path);
      if (hits(path) === 0) return simplifyOrthogonal([source, ...path, target]);
    }
    return null;
  };

  // In a tight spot a smaller gap is better than running over the nodes.
  let points = attempt(clearance);
  if (!points) points = attempt(clearance / 2) ?? attempt(1);
  return { points: points && points.length > 0 ? points : null, region: grow(region, clearance + 1) };
}

/** The straight run out of a handle, kept short of a node standing in front of it. */
function runLength(end: HandlePosition, offset: number, clearance: number, nodesIn: ClearanceInput["nodesIn"]): number {
  const d = DIR[end.side];
  const tip = { x: end.x + d.x * (offset + clearance), y: end.y + d.y * (offset + clearance) };
  let run = offset;
  for (const b of nodesIn({ x0: Math.min(end.x, tip.x), y0: Math.min(end.y, tip.y), x1: Math.max(end.x, tip.x), y1: Math.max(end.y, tip.y) })) {
    if (gapTo(b, end) < 0 || !crosses(b, end, tip)) continue;
    const distance = d.x > 0 ? b.x0 - end.x : d.x < 0 ? end.x - b.x1 : d.y > 0 ? b.y0 - end.y : end.y - b.y1;
    run = Math.min(run, Math.max(distance / 2, distance - clearance));
  }
  return run;
}

const STEP_X = [1, 0, -1, 0] as const;
const STEP_Y = [0, 1, 0, -1] as const;
const HEADING: Record<Side, number> = { right: 0, bottom: 1, left: 2, top: 3 };

const sortedUnique = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);

/** Cheapest path from `start` to `end` around the boxes, leaving along `startSide` and arriving against `endSide`. */
export function search(start: XY, startSide: Side, end: XY, endSide: Side, boxes: readonly Box[]): XY[] | null {
  const midX = (start.x + end.x) / 2;
  const midY = (start.y + end.y) / 2;
  const xs = sortedUnique([start.x, end.x, midX, ...boxes.flatMap((b) => [b.x0, b.x1])]);
  const ys = sortedUnique([start.y, end.y, midY, ...boxes.flatMap((b) => [b.y0, b.y1])]);
  const nx = xs.length;
  const ny = ys.length;
  /** Whether the step right of / below each crossing runs through a box. */
  const wallRight = new Uint8Array(nx * ny);
  const wallDown = new Uint8Array(nx * ny);
  for (const b of boxes) {
    for (let j = 0; j < ny; j++) {
      const y = ys[j] as number;
      if (y < b.y0 || y > b.y1) continue;
      for (let i = 0; i < nx; i++) {
        const x = xs[i] as number;
        if (x < b.x0 || x > b.x1) continue;
        // Box edges are grid lines themselves, so a step is either fully inside or outside.
        if (x < b.x1 && y > b.y0 && y < b.y1) wallRight[j * nx + i] = 1;
        if (y < b.y1 && x > b.x0 && x < b.x1) wallDown[j * nx + i] = 1;
      }
    }
  }

  const states = nx * ny * 4;
  const cost = new Float64Array(states).fill(Infinity);
  const from = new Int32Array(states).fill(-1);
  const heap = new Heap();
  const goal = ys.indexOf(end.y) * nx + xs.indexOf(end.x);
  const arrival = (HEADING[endSide] + 2) % 4;
  const first = (ys.indexOf(start.y) * nx + xs.indexOf(start.x)) * 4 + HEADING[startSide];
  cost[first] = 0;
  heap.push(first, 0);
  let best = -1;
  let bestCost = Infinity;
  while (true) {
    const state = heap.pop();
    if (state < 0 || heap.lastKey >= bestCost) break;
    const cell = state >> 2;
    const heading = state & 3;
    const spent = cost[state] as number;
    const i = cell % nx;
    const j = (cell - i) / nx;
    const x = xs[i] as number;
    const y = ys[j] as number;
    const estimate = Math.abs(x - end.x) + Math.abs(y - end.y);
    if (spent + estimate < heap.lastKey - 1e-6) continue;
    if (cell === goal && heading !== HEADING[endSide]) {
      const total = spent + (heading === arrival ? 0 : BEND_COST);
      if (total < bestCost) {
        bestCost = total;
        best = state;
      }
      continue;
    }
    for (let h = 0; h < 4; h++) {
      if (h === (heading + 2) % 4) continue;
      const ni = i + (STEP_X[h] as number);
      const nj = j + (STEP_Y[h] as number);
      if (ni < 0 || nj < 0 || ni >= nx || nj >= ny) continue;
      const wall = h === 0 ? wallRight[cell] : h === 2 ? wallRight[cell - 1] : h === 1 ? wallDown[cell] : wallDown[cell - nx];
      if (wall) continue;
      let next = spent + Math.abs((xs[ni] as number) - x) + Math.abs((ys[nj] as number) - y);
      // Between equally good paths, take the one that bends nearest the middle, as ordinary step edges do.
      if (h !== heading) next += BEND_COST + (Math.abs(x - midX) + Math.abs(y - midY)) * 1e-4;
      const to = (nj * nx + ni) * 4 + h;
      if (next >= (cost[to] as number) - 1e-9) continue;
      cost[to] = next;
      from[to] = state;
      heap.push(to, next + Math.abs((xs[ni] as number) - end.x) + Math.abs((ys[nj] as number) - end.y));
    }
  }
  if (best < 0) return null;
  const path: XY[] = [];
  for (let state = best; state >= 0; state = from[state] as number) {
    const cell = state >> 2;
    path.push({ x: xs[cell % nx] as number, y: ys[Math.floor(cell / nx)] as number });
  }
  return path.reverse();
}

/** Binary heap of numbered states, smallest key first. */
class Heap {
  private items: number[] = [];
  private keys: number[] = [];
  /** Key of the state `pop` returned last. */
  lastKey = 0;

  push(item: number, key: number): void {
    const { items, keys } = this;
    let i = items.length;
    items.push(item);
    keys.push(key);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if ((keys[parent] as number) <= key) break;
      items[i] = items[parent] as number;
      keys[i] = keys[parent] as number;
      i = parent;
    }
    items[i] = item;
    keys[i] = key;
  }

  /** -1 when empty. */
  pop(): number {
    const { items, keys } = this;
    if (items.length === 0) return -1;
    const top = items[0] as number;
    this.lastKey = keys[0] as number;
    const item = items.pop() as number;
    const key = keys.pop() as number;
    const n = items.length;
    if (n > 0) {
      let i = 0;
      while (true) {
        let child = i * 2 + 1;
        if (child >= n) break;
        if (child + 1 < n && (keys[child + 1] as number) < (keys[child] as number)) child++;
        if ((keys[child] as number) >= key) break;
        items[i] = items[child] as number;
        keys[i] = keys[child] as number;
        i = child;
      }
      items[i] = item;
      keys[i] = key;
    }
    return top;
  }
}
