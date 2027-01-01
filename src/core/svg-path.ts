/**
 * SVG path data for the painter's `path()`: parsing, flattening to polylines and
 * turning strokes into outlines that can be filled.
 *
 * Everything here is plain geometry with no canvas or GPU in it. A path is parsed
 * once into absolute move / line / quadratic / cubic / close segments; both
 * renderers and the SVG export work from that one form.
 */

const MOVE = 0;
const LINE = 1;
const QUAD = 2;
const CUBIC = 3;
const CLOSE = 4;

/** Coordinates each operation takes from `pts`. */
const ARITY = [2, 2, 4, 6, 0] as const;

export type FillRule = "nonzero" | "evenodd";
export type LineJoin = "miter" | "round" | "bevel";
export type LineCap = "butt" | "round" | "square";

/** Same limit for WebGL2, Canvas 2D and SVG export; the Canvas 2D default. */
export const MITER_LIMIT = 10;

/** Parsed path data, in the units it was written in. Cached per string, so it also serves as a cache key. */
export interface PathShape {
  readonly ops: readonly number[];
  readonly pts: readonly number[];
  /** Box around every point and control point: [x0, y0, x1, y1]. Never smaller than the drawing. */
  readonly bounds: readonly [number, number, number, number];
}

/** One connected run of a flattened path. */
export interface Subpath {
  /** [x0, y0, x1, y1, ...] */
  pts: number[];
  closed: boolean;
  /** 1 for a point inside a curve, where the stroke bends smoothly whatever the line join is. */
  soft: number[];
}

const COMMAND = /[MmLlHhVvCcSsQqTtAaZz]/;
const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
const SEPARATOR = /[\s,]*/y;

/**
 * Parses SVG path data. As the SVG specification asks, a mistake ends the path there:
 * everything before it is still drawn.
 */
export function parsePath(d: string): PathShape {
  const ops: number[] = [];
  const pts: number[] = [];
  let i = 0;
  const skip = () => {
    SEPARATOR.lastIndex = i;
    SEPARATOR.test(d);
    i = SEPARATOR.lastIndex;
  };
  const number = (): number | null => {
    skip();
    NUMBER.lastIndex = i;
    const match = NUMBER.exec(d);
    if (!match) return null;
    i = NUMBER.lastIndex;
    return Number(match[0]);
  };
  /** Arc flags are a single 0 or 1 and may be written with nothing after them ("a1 1 0 01.5.5"). */
  const flag = (): number | null => {
    skip();
    const c = d[i];
    if (c !== "0" && c !== "1") return null;
    i++;
    return c === "1" ? 1 : 0;
  };

  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  /** Last control point, for the smooth commands S and T. */
  let cx = 0;
  let cy = 0;
  let last = "";
  let command = "";
  let open = false;

  /** After Z a path may go on without M: the next run starts where the last one did. */
  const ensureOpen = () => {
    if (open) return;
    ops.push(MOVE);
    pts.push(x, y);
    open = true;
  };

  parsing: while (true) {
    skip();
    if (i >= d.length) break;
    const c = d[i] as string;
    if (COMMAND.test(c)) {
      command = c;
      i++;
    } else if (command === "" || command === "Z" || command === "z") {
      break;
    }
    // Path data has to begin with a move.
    if (last === "" && command !== "M" && command !== "m") break;
    const relative = command >= "a";
    const ox = relative ? x : 0;
    const oy = relative ? y : 0;
    const kind = command.toUpperCase();
    const n: number[] = [];
    const wanted = kind === "Z" ? 0 : kind === "H" || kind === "V" ? 1 : kind === "M" || kind === "L" || kind === "T" ? 2 : kind === "S" || kind === "Q" ? 4 : kind === "C" ? 6 : 7;
    for (let k = 0; k < wanted; k++) {
      const value = kind === "A" && (k === 3 || k === 4) ? flag() : number();
      if (value === null) break parsing;
      n.push(value);
    }
    const a = n as [number, number, number, number, number, number, number];

    switch (kind) {
      case "M":
        x = a[0] + ox;
        y = a[1] + oy;
        startX = x;
        startY = y;
        ops.push(MOVE);
        pts.push(x, y);
        open = true;
        // Further pairs after a move are lines.
        command = relative ? "l" : "L";
        break;
      case "Z":
        if (open) ops.push(CLOSE);
        open = false;
        x = startX;
        y = startY;
        break;
      case "L":
      case "H":
      case "V":
        ensureOpen();
        if (kind === "L") {
          x = a[0] + ox;
          y = a[1] + oy;
        } else if (kind === "H") x = a[0] + ox;
        else y = a[0] + oy;
        ops.push(LINE);
        pts.push(x, y);
        break;
      case "C":
      case "S": {
        ensureOpen();
        const smooth = kind === "S";
        const mirrored = last === "C" || last === "S";
        const x1 = smooth ? (mirrored ? 2 * x - cx : x) : a[0] + ox;
        const y1 = smooth ? (mirrored ? 2 * y - cy : y) : a[1] + oy;
        const k = smooth ? 0 : 2;
        cx = (n[k] as number) + ox;
        cy = (n[k + 1] as number) + oy;
        x = (n[k + 2] as number) + ox;
        y = (n[k + 3] as number) + oy;
        ops.push(CUBIC);
        pts.push(x1, y1, cx, cy, x, y);
        break;
      }
      case "Q":
      case "T": {
        ensureOpen();
        if (kind === "Q") {
          cx = a[0] + ox;
          cy = a[1] + oy;
          x = a[2] + ox;
          y = a[3] + oy;
        } else {
          const mirrored = last === "Q" || last === "T";
          cx = mirrored ? 2 * x - cx : x;
          cy = mirrored ? 2 * y - cy : y;
          x = a[0] + ox;
          y = a[1] + oy;
        }
        ops.push(QUAD);
        pts.push(cx, cy, x, y);
        break;
      }
      case "A": {
        ensureOpen();
        const ex = a[5] + ox;
        const ey = a[6] + oy;
        arc(ops, pts, x, y, a[0], a[1], a[2], a[3], a[4], ex, ey);
        x = ex;
        y = ey;
        break;
      }
    }
    last = kind;
  }

  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let k = 0; k < pts.length; k += 2) {
    const px = pts[k] as number;
    const py = pts[k + 1] as number;
    if (px < x0) x0 = px;
    if (px > x1) x1 = px;
    if (py < y0) y0 = py;
    if (py > y1) y1 = py;
  }
  return { ops, pts, bounds: pts.length ? [x0, y0, x1, y1] : [0, 0, 0, 0] };
}

/** An elliptical arc as cubic curves, by the SVG specification's endpoint-to-centre conversion. */
function arc(ops: number[], pts: number[], x0: number, y0: number, rx: number, ry: number, degrees: number, large: number, sweep: number, x1: number, y1: number): void {
  if (x0 === x1 && y0 === y1) return;
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (rx === 0 || ry === 0) {
    ops.push(LINE);
    pts.push(x1, y1);
    return;
  }
  const phi = (degrees * Math.PI) / 180;
  const sin = Math.sin(phi);
  const cos = Math.cos(phi);
  const hx = (x0 - x1) / 2;
  const hy = (y0 - y1) / 2;
  const ux = cos * hx + sin * hy;
  const uy = -sin * hx + cos * hy;
  // Radii too small to reach the end point grow until they do.
  const grow = (ux * ux) / (rx * rx) + (uy * uy) / (ry * ry);
  if (grow > 1) {
    rx *= Math.sqrt(grow);
    ry *= Math.sqrt(grow);
  }
  const rx2 = rx * rx;
  const ry2 = ry * ry;
  const den = rx2 * uy * uy + ry2 * ux * ux;
  const root = Math.sqrt(Math.max(0, (rx2 * ry2 - den) / den)) * (large === sweep ? -1 : 1);
  const px = (root * rx * uy) / ry;
  const py = (-root * ry * ux) / rx;
  const cx = cos * px - sin * py + (x0 + x1) / 2;
  const cy = sin * px + cos * py + (y0 + y1) / 2;
  const from = Math.atan2((uy - py) / ry, (ux - px) / rx);
  let turn = Math.atan2((-uy - py) / ry, (-ux - px) / rx) - from;
  if (sweep && turn < 0) turn += Math.PI * 2;
  if (!sweep && turn > 0) turn -= Math.PI * 2;

  const pieces = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 2) - 1e-9));
  const step = turn / pieces;
  const k = (4 / 3) * Math.tan(step / 4);
  const at = (ex: number, ey: number) => [cx + cos * rx * ex - sin * ry * ey, cy + sin * rx * ex + cos * ry * ey] as const;
  for (let i = 0; i < pieces; i++) {
    const a = from + step * i;
    const b = a + step;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const cb = Math.cos(b);
    const sb = Math.sin(b);
    const end = i === pieces - 1 ? ([x1, y1] as const) : at(cb, sb);
    ops.push(CUBIC);
    pts.push(...at(ca - k * sa, sa + k * ca), ...at(cb + k * sb, sb - k * cb), ...end);
  }
}

const MAX_SHAPES = 4000;
/** Characters of path data to remember. A drawing in progress is a new, longer string at every move. */
const MAX_REMEMBERED = 2_000_000;
let remembered = 0;
const shapes = new Map<string, PathShape>();

/** `parsePath`, remembered per string: a shape library parses each of its shapes once. */
export function pathShape(d: string): PathShape {
  let shape = shapes.get(d);
  if (!shape) {
    remembered += d.length;
    if (shapes.size >= MAX_SHAPES || remembered > MAX_REMEMBERED) {
      shapes.clear();
      remembered = d.length;
    }
    shape = parsePath(d);
    shapes.set(d, shape);
  }
  return shape;
}

/** Calls back for every segment, scaled and moved. */
export function walkPath(
  shape: PathShape,
  sx: number,
  sy: number,
  ox: number,
  oy: number,
  to: { moveTo(x: number, y: number): void; lineTo(x: number, y: number): void; quadraticCurveTo(a: number, b: number, x: number, y: number): void; bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number): void; closePath(): void },
): void {
  const { ops, pts } = shape;
  let i = 0;
  const px = (k: number) => (pts[i + k] as number) * sx + ox;
  const py = (k: number) => (pts[i + k] as number) * sy + oy;
  for (const op of ops) {
    if (op === MOVE) to.moveTo(px(0), py(1));
    else if (op === LINE) to.lineTo(px(0), py(1));
    else if (op === QUAD) to.quadraticCurveTo(px(0), py(1), px(2), py(3));
    else if (op === CUBIC) to.bezierCurveTo(px(0), py(1), px(2), py(3), px(4), py(5));
    else to.closePath();
    i += ARITY[op as 0 | 1 | 2 | 3 | 4];
  }
}

const MAX_CURVE_STEPS = 512;

/** Segments a curve needs to stay within `tolerance` of itself (Wang's formula); `bend` is its largest second difference. */
function curveSteps(degree: 2 | 3, bend: number, tolerance: number): number {
  const factor = degree === 2 ? 0.25 : 0.75;
  return Math.min(MAX_CURVE_STEPS, Math.max(1, Math.ceil(Math.sqrt((factor * bend) / tolerance))));
}

/** Turns a path into polylines no further than `tolerance` (in the scaled units) from the real curve. */
export function flattenPath(shape: PathShape, sx: number, sy: number, tolerance: number): Subpath[] {
  const out: Subpath[] = [];
  let current: Subpath | null = null;
  let x = 0;
  let y = 0;
  const push = (px: number, py: number, soft: number) => {
    current?.pts.push(px, py);
    current?.soft.push(soft);
    x = px;
    y = py;
  };
  walkPath(shape, sx, sy, 0, 0, {
    moveTo(px, py) {
      current = { pts: [], closed: false, soft: [] };
      out.push(current);
      push(px, py, 0);
    },
    lineTo: (px, py) => push(px, py, 0),
    quadraticCurveTo(ax, ay, bx, by) {
      const x0 = x;
      const y0 = y;
      const steps = curveSteps(2, Math.hypot(x0 - 2 * ax + bx, y0 - 2 * ay + by), tolerance);
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const u = 1 - t;
        push(u * u * x0 + 2 * u * t * ax + t * t * bx, u * u * y0 + 2 * u * t * ay + t * t * by, 1);
      }
      push(bx, by, 0);
    },
    bezierCurveTo(ax, ay, bx, by, ex, ey) {
      const x0 = x;
      const y0 = y;
      const bend = Math.max(Math.hypot(x0 - 2 * ax + bx, y0 - 2 * ay + by), Math.hypot(ax - 2 * bx + ex, ay - 2 * by + ey));
      const steps = curveSteps(3, bend, tolerance);
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const u = 1 - t;
        const a = u * u * u;
        const b = 3 * u * u * t;
        const c = 3 * u * t * t;
        const d = t * t * t;
        push(a * x0 + b * ax + c * bx + d * ex, a * y0 + b * ay + c * by + d * ey, 1);
      }
      push(ex, ey, 0);
    },
    closePath() {
      if (current) current.closed = true;
      current = null;
    },
  });
  return out;
}

const MAX_DASHES = 20000;

/** Cuts polylines into dashes. Each dash is an open run of its own, so it gets the line cap. */
export function dashPath(subpaths: readonly Subpath[], dash: readonly [number, number]): Subpath[] {
  const [on, off] = dash;
  if (!(on > 0) || !(off > 0)) return [...subpaths];
  const out: Subpath[] = [];
  for (const sub of subpaths) {
    const pts = sub.closed ? [...sub.pts, sub.pts[0] as number, sub.pts[1] as number] : sub.pts;
    let length = 0;
    for (let i = 2; i < pts.length; i += 2) length += Math.hypot((pts[i] as number) - (pts[i - 2] as number), (pts[i + 1] as number) - (pts[i - 1] as number));
    // A pattern far finer than the path is only noise: keep it solid instead of making a million pieces.
    if (length / (on + off) > MAX_DASHES) {
      out.push(sub);
      continue;
    }
    let drawing = true;
    let left = on;
    let run: Subpath | null = { pts: [pts[0] as number, pts[1] as number], closed: false, soft: [0] };
    for (let i = 2; i < pts.length; i += 2) {
      let x0 = pts[i - 2] as number;
      let y0 = pts[i - 1] as number;
      const x1 = pts[i] as number;
      const y1 = pts[i + 1] as number;
      let rest = Math.hypot(x1 - x0, y1 - y0);
      while (rest > left) {
        const t = left / rest;
        x0 += (x1 - x0) * t;
        y0 += (y1 - y0) * t;
        rest -= left;
        if (drawing && run) {
          run.pts.push(x0, y0);
          run.soft.push(0);
          out.push(run);
          run = null;
        } else {
          run = { pts: [x0, y0], closed: false, soft: [0] };
        }
        drawing = !drawing;
        left = drawing ? on : off;
      }
      left -= rest;
      if (drawing && run) {
        run.pts.push(x1, y1);
        run.soft.push(sub.soft[i / 2] ?? 0);
      }
    }
    if (drawing && run && run.pts.length > 2) out.push(run);
  }
  return out;
}

/**
 * The outline of a stroke, as closed polygons to fill with the nonzero rule. Every
 * polygon winds the same way, so overlapping pieces never cancel out.
 */
export function strokeOutline(subpaths: readonly Subpath[], width: number, join: LineJoin, cap: LineCap, tolerance: number): number[][] {
  const half = width / 2;
  const out: number[][] = [];
  // Largest turn of a round join or cap that stays within the tolerance.
  const arcStep = 2 * Math.acos(Math.max(0, 1 - Math.min(1, tolerance / half)));

  for (const sub of subpaths) {
    const xs: number[] = [];
    const ys: number[] = [];
    const soft: number[] = [];
    for (let i = 0; i < sub.pts.length; i += 2) {
      const x = sub.pts[i] as number;
      const y = sub.pts[i + 1] as number;
      const n = xs.length;
      if (n > 0 && Math.abs((xs[n - 1] as number) - x) < 1e-9 && Math.abs((ys[n - 1] as number) - y) < 1e-9) continue;
      xs.push(x);
      ys.push(y);
      soft.push(sub.soft[i / 2] ?? 0);
    }
    let closed = sub.closed;
    if (closed && xs.length > 1 && Math.abs((xs[0] as number) - (xs[xs.length - 1] as number)) < 1e-9 && Math.abs((ys[0] as number) - (ys[ys.length - 1] as number)) < 1e-9) {
      xs.pop();
      ys.pop();
      soft.pop();
    }
    if (xs.length === 1 && cap !== "butt" && (sub.pts.length > 2 || sub.closed)) {
      // A tap of the pen: a line without length is a dot of the cap's shape, as in SVG.
      const x = xs[0] as number;
      const y = ys[0] as number;
      const steps = cap === "square" ? 4 : Math.max(8, Math.ceil((2 * Math.PI) / arcStep));
      const size = cap === "square" ? half * Math.SQRT2 : half;
      const dot: number[] = [];
      for (let i = 0; i < steps; i++) {
        const a = ((i + 0.5) / steps) * 2 * Math.PI;
        dot.push(x + Math.cos(a) * size, y + Math.sin(a) * size);
      }
      out.push(dot);
    }
    if (xs.length < 2) continue;
    if (xs.length === 2) closed = false;

    const turnArc = (poly: number[], x: number, y: number, nx: number, ny: number, angle: number) => {
      const steps = Math.max(1, Math.ceil(angle / arcStep));
      for (let i = 1; i < steps; i++) {
        const a = (angle * i) / steps;
        const s = Math.sin(a);
        const c = Math.cos(a);
        poly.push(x + (c * nx - s * ny) * half, y + (s * nx + c * ny) * half);
      }
    };

    /** The line `half` to the left of the path, walked forwards or backwards. */
    const side = (poly: number[], backwards: boolean) => {
      const n = xs.length;
      const at = (k: number) => (backwards ? n - 1 - k : k);
      const count = closed ? n : n - 1;
      const dx: number[] = [];
      const dy: number[] = [];
      const len: number[] = [];
      for (let k = 0; k < count; k++) {
        const a = at(k);
        const b = at((k + 1) % n);
        const ex = (xs[b] as number) - (xs[a] as number);
        const ey = (ys[b] as number) - (ys[a] as number);
        const l = Math.hypot(ex, ey);
        dx.push(ex / l);
        dy.push(ey / l);
        len.push(l);
      }
      if (!closed) poly.push((xs[at(0)] as number) + (dy[0] as number) * half, (ys[at(0)] as number) - (dx[0] as number) * half);
      for (let k = closed ? 0 : 1; k < count; k++) {
        const before = (k + count - 1) % count;
        const v = at(k);
        const x = xs[v] as number;
        const y = ys[v] as number;
        const ax = dx[before] as number;
        const ay = dy[before] as number;
        const bx = dx[k] as number;
        const by = dy[k] as number;
        const cross = ax * by - ay * bx;
        const dot = ax * bx + ay * by;
        const nx0 = ay;
        const ny0 = -ax;
        const nx1 = by;
        const ny1 = -bx;
        // A full reversal has no inner side of its own; give the outside to the forward walk.
        const reversal = Math.abs(cross) < 1e-9 && dot < 0;
        const mx = ((nx0 + nx1) / (1 + dot)) * half;
        const my = ((ny0 + ny1) / (1 + dot)) * half;
        if (!reversal && Math.abs(cross) < 1e-9) {
          poly.push(x + nx1 * half, y + ny1 * half);
        } else if (reversal ? !backwards : cross > 0) {
          // Outer side of the bend.
          const kind = soft[v] ? "round" : join;
          const miter = Math.sqrt(2 / Math.max(1e-12, 1 + dot));
          if (kind === "miter" && !reversal && miter <= MITER_LIMIT) {
            poly.push(x + mx, y + my);
          } else {
            poly.push(x + nx0 * half, y + ny0 * half);
            if (kind === "round") turnArc(poly, x, y, nx0, ny0, reversal ? Math.PI : Math.atan2(cross, dot));
            poly.push(x + nx1 * half, y + ny1 * half);
          }
        } else if (!reversal && half * Math.sqrt((1 - dot) / (1 + dot)) <= Math.min(len[before] as number, len[k] as number)) {
          // Inner side with room for the two offset lines to meet.
          poly.push(x + mx, y + my);
        } else {
          // Too tight to meet: go through the vertex, which stays inside the stroke.
          poly.push(x + nx0 * half, y + ny0 * half, x, y, x + nx1 * half, y + ny1 * half);
        }
      }
      if (!closed) {
        const e = at(n - 1);
        const ex = dx[count - 1] as number;
        const ey = dy[count - 1] as number;
        const x = xs[e] as number;
        const y = ys[e] as number;
        poly.push(x + ey * half, y - ex * half);
        if (cap === "round") turnArc(poly, x, y, ey, -ex, Math.PI);
        else if (cap === "square") poly.push(x + (ey + ex) * half, y + (ey - ex) * half, x + (ex - ey) * half, y + (ex + ey) * half);
      }
    };

    if (closed) {
      const left: number[] = [];
      const right: number[] = [];
      side(left, false);
      side(right, true);
      out.push(left, right);
    } else {
      const poly: number[] = [];
      side(poly, false);
      side(poly, true);
      out.push(poly);
    }
  }
  return out;
}

const n2 = (value: number) => (Math.round(value * 1000) / 1000).toString();

/** The path as SVG path data, scaled and moved into place. */
export function pathData(shape: PathShape, sx: number, sy: number, ox: number, oy: number): string {
  let d = "";
  walkPath(shape, sx, sy, ox, oy, {
    moveTo: (x, y) => (d += `M${n2(x)} ${n2(y)}`),
    lineTo: (x, y) => (d += `L${n2(x)} ${n2(y)}`),
    quadraticCurveTo: (a, b, x, y) => (d += `Q${n2(a)} ${n2(b)} ${n2(x)} ${n2(y)}`),
    bezierCurveTo: (a, b, c, e, x, y) => (d += `C${n2(a)} ${n2(b)} ${n2(c)} ${n2(e)} ${n2(x)} ${n2(y)}`),
    closePath: () => (d += "Z"),
  });
  return d;
}
