/**
 * Shapes for the WebGL2 renderer, without triangles.
 *
 * A shape is stored in a float texture as its flattened outline, cut into horizontal
 * bands. The fragment shader reads only the edges of the bands its pixel touches and
 * adds up how much of the pixel lies to the right of each one: the exact area the
 * shape covers, which is what the 2D canvas computes too. That gives both fill rules,
 * smooth edges at any zoom and no re-tessellation while zooming, and a shape stays one
 * quad in the batch's single draw call.
 *
 * Fills are stored in the units the path was written in, so every size of a shape
 * shares one copy. Strokes keep their width when a shape is stretched, so they are
 * stored per size and style.
 */
import { dashPath, flattenPath, strokeOutline, type PathShape } from "./svg-path";
import type { PathCmd } from "./display-list";

/** Texels per row of the data texture; the shader splits indices with the same numbers. */
export const DATA_WIDTH = 2048;
const START_ROWS = 64;
/** 2048 x 4096 texels hold about eight million edges. */
const MAX_ROWS = 4096;
const MAX_BANDS = 512;

/** How far a flattened curve may be from the real one, in device pixels. */
const TOLERANCE_PX = 0.1;
/** Curves are fine enough for this many device pixels per flow unit (zoom 2 on a high-density screen) from the start. */
const BASE_SCALE = 4;

/** A shape in the data texture. Coordinates are relative to (x0, y0). */
export interface StoredShape {
  base: number;
  /** Texels it takes up. */
  size: number;
  bands: number;
  bandHeight: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Cuts closed polygons into bands: one header texel per band (first edge, edge count), then the edges. */
export function encodeShape(polygons: readonly (readonly number[])[]): { data: Float32Array; shape: Omit<StoredShape, "base" | "size"> } | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of polygons) {
    for (let i = 0; i < p.length; i += 2) {
      const x = p[i] as number;
      const y = p[i + 1] as number;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  const height = y1 - y0;
  if (!(height > 0) || !(x1 - x0 > 0) || !Number.isFinite(height) || !Number.isFinite(x1 - x0)) return null;

  const edges: number[] = [];
  let rise = 0;
  for (const p of polygons) {
    const n = p.length;
    if (n < 6) continue;
    let ax = Math.fround((p[n - 2] as number) - x0);
    let ay = Math.fround((p[n - 1] as number) - y0);
    for (let i = 0; i < n; i += 2) {
      const bx = Math.fround((p[i] as number) - x0);
      const by = Math.fround((p[i + 1] as number) - y0);
      // Level edges cover nothing to their right.
      if (ay !== by) {
        edges.push(ax, ay, bx, by);
        rise += Math.abs(by - ay);
      }
      ax = bx;
      ay = by;
    }
  }
  const count = edges.length / 4;
  if (count === 0) return null;

  // A few edges per band, without letting tall edges (which are stored once per band they cross) multiply.
  const crossings = Math.max(1, rise / height);
  const bands = Math.max(1, Math.min(MAX_BANDS, Math.ceil(count / 4), Math.ceil((8 * count) / crossings)));
  const bandHeight = Math.fround(height / bands);
  const rows: number[][] = Array.from({ length: bands }, () => []);
  for (let e = 0; e < edges.length; e += 4) {
    const ex0 = edges[e] as number;
    const ey0 = edges[e + 1] as number;
    const ex1 = edges[e + 2] as number;
    const ey1 = edges[e + 3] as number;
    const lo = Math.min(ey0, ey1);
    const hi = Math.max(ey0, ey1);
    const first = Math.min(bands - 1, Math.floor(lo / bandHeight));
    const last = Math.min(bands - 1, Math.floor(hi / bandHeight));
    const slope = (ex1 - ex0) / (ey1 - ey0);
    for (let b = first; b <= last; b++) {
      // Cut where the band ends, so a pixel touching two bands counts each part once.
      const top = b === first ? lo : Math.fround(b * bandHeight);
      const bottom = b === last ? hi : Math.fround((b + 1) * bandHeight);
      if (!(bottom > top)) continue;
      const xTop = top === ey0 ? ex0 : top === ey1 ? ex1 : ex0 + (top - ey0) * slope;
      const xBottom = bottom === ey0 ? ex0 : bottom === ey1 ? ex1 : ex0 + (bottom - ey0) * slope;
      const row = rows[b] as number[];
      if (ey1 > ey0) row.push(xTop, top, xBottom, bottom);
      else row.push(xBottom, bottom, xTop, top);
    }
  }

  let total = bands;
  for (const row of rows) total += row.length / 4;
  const data = new Float32Array(total * 4);
  let at = bands;
  rows.forEach((row, b) => {
    const order = Array.from({ length: row.length / 4 }, (_, i) => i * 4);
    // Left to right, so the shader can stop at the first edge beyond its pixel.
    order.sort((a, c) => Math.min(row[a] as number, row[a + 2] as number) - Math.min(row[c] as number, row[c + 2] as number));
    data[b * 4] = at;
    data[b * 4 + 1] = order.length;
    for (const from of order) {
      for (let k = 0; k < 4; k++) data[at * 4 + k] = row[from + k] as number;
      at++;
    }
  });
  return { data, shape: { bands, bandHeight, x0, y0, x1, y1 } };
}

/** What a command found in the store last frame, so replaying a list builds no keys. */
interface Memo {
  store: PathStore;
  generation: number;
  level: number;
  fill: StoredShape | null | undefined;
  stroke: StoredShape | null | undefined;
}

const memos = new WeakMap<PathCmd, Memo>();

export class PathStore {
  /** Allocated with the first shape. */
  private data = new Float32Array(0);
  private rows = START_ROWS;
  private used = 0;
  private uploadedRows = 0;
  private dirtyFrom = Infinity;
  private shapes = new WeakMap<PathShape, Map<string, StoredShape | null>>();
  private generation = 0;
  /** Texels the current frame asked for, to tell a busy store from one full of leftovers. */
  private frameUse = 0;
  private texture: WebGLTexture | null = null;
  /** Shapes did not fit this frame: reset and draw again. */
  full = false;

  constructor(private readonly gl: WebGL2RenderingContext) {}

  beginFrame(): void {
    this.full = false;
    this.frameUse = 0;
  }

  reset(): void {
    this.generation++;
    this.used = 0;
    this.dirtyFrom = Infinity;
    this.shapes = new WeakMap();
  }

  /** The fill or stroke of a command at `scale` device pixels per flow unit. Null when there is nothing to draw. */
  get(cmd: PathCmd, part: "fill" | "stroke", scale: number): StoredShape | null {
    // Curves are refined in steps of four, far apart enough that ordinary zooming never re-flattens.
    const level = scale <= BASE_SCALE ? 0 : Math.ceil(Math.log2(scale / BASE_SCALE) / 2);
    let memo = memos.get(cmd);
    if (!memo || memo.store !== this || memo.generation !== this.generation || memo.level !== level) {
      memo = { store: this, generation: this.generation, level, fill: undefined, stroke: undefined };
      memos.set(cmd, memo);
    }
    const hit = memo[part];
    if (hit !== undefined) {
      if (hit) this.frameUse += hit.size;
      return hit;
    }
    const scaleCap = BASE_SCALE * 4 ** level;
    const found = part === "fill" ? this.fill(cmd, scaleCap) : this.stroke(cmd, scaleCap);
    if (found !== undefined) memo[part] = found;
    return found ?? null;
  }

  private fill(cmd: PathCmd, scale: number): StoredShape | null | undefined {
    // Device pixels per path unit, rounded up to a power of four: sizes in between share one copy.
    const step = Math.ceil(Math.log2(Math.max(cmd.sx, cmd.sy, 1e-6) * scale) / 2);
    return this.lookup(cmd.shape, `f${step}`, () => flattenPath(cmd.shape, 1, 1, TOLERANCE_PX / 4 ** step).map((s) => s.pts));
  }

  private stroke(cmd: PathCmd, scale: number): StoredShape | null | undefined {
    const key = `s${scale}|${cmd.sx}|${cmd.sy}|${cmd.sw}|${cmd.join}|${cmd.cap}|${cmd.dash ? cmd.dash.join() : ""}`;
    return this.lookup(cmd.shape, key, () => {
      const tolerance = TOLERANCE_PX / scale;
      const lines = flattenPath(cmd.shape, cmd.sx, cmd.sy, tolerance);
      return strokeOutline(cmd.dash ? dashPath(lines, cmd.dash) : lines, cmd.sw, cmd.join, cmd.cap, tolerance);
    });
  }

  /** `undefined` means "no room this frame". */
  private lookup(shape: PathShape, key: string, build: () => number[][]): StoredShape | null | undefined {
    let perShape = this.shapes.get(shape);
    if (!perShape) {
      perShape = new Map();
      this.shapes.set(shape, perShape);
    }
    const hit = perShape.get(key);
    if (hit !== undefined) return hit;
    const encoded = encodeShape(build());
    if (!encoded) {
      perShape.set(key, null);
      return null;
    }
    const texels = encoded.data.length / 4;
    if (!this.reserve(texels)) {
      this.full = true;
      return undefined;
    }
    const stored: StoredShape = { base: this.used, size: texels, ...encoded.shape };
    this.data.set(encoded.data, this.used * 4);
    this.dirtyFrom = Math.min(this.dirtyFrom, Math.floor(this.used / DATA_WIDTH));
    this.used += texels;
    this.frameUse += texels;
    perShape.set(key, stored);
    return stored;
  }

  /** Makes room: grows while the space is in use, otherwise asks for a reset to drop shapes no longer drawn. */
  private reserve(texels: number): boolean {
    this.allocate();
    const needed = this.used + texels;
    let capacity = this.rows * DATA_WIDTH;
    if (needed <= capacity) return true;
    const stale = this.rows > START_ROWS * 4 && this.frameUse * 2 < this.used;
    if (stale && !this.full) return false;
    let rows = this.rows;
    while (needed > capacity && rows < MAX_ROWS) {
      rows *= 2;
      capacity = rows * DATA_WIDTH;
    }
    if (needed > capacity) return false;
    const grown = new Float32Array(capacity * 4);
    grown.set(this.data.subarray(0, this.used * 4));
    this.data = grown;
    this.rows = rows;
    return true;
  }

  private allocate(): void {
    if (this.data.length === 0) this.data = new Float32Array(DATA_WIDTH * this.rows * 4);
  }

  /** Binds the data texture to the active unit and uploads what was added. */
  bind(): void {
    const gl = this.gl;
    this.allocate();
    if (!this.texture) {
      this.texture = gl.createTexture();
      this.uploadedRows = 0;
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    } else {
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
    }
    if (this.uploadedRows !== this.rows) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, DATA_WIDTH, this.rows, 0, gl.RGBA, gl.FLOAT, this.data);
      this.uploadedRows = this.rows;
    } else if (this.dirtyFrom !== Infinity) {
      const last = Math.ceil(this.used / DATA_WIDTH);
      const from = this.dirtyFrom;
      if (last > from) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, from, DATA_WIDTH, last - from, gl.RGBA, gl.FLOAT, this.data.subarray(from * DATA_WIDTH * 4, last * DATA_WIDTH * 4));
      }
    }
    this.dirtyFrom = Infinity;
  }
}
