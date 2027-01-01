/**
 * Canvas 2D fallback for devices where WebGL2 cannot run.
 *
 * The engine writes exactly the same primitive records it writes for the GPU
 * (see batch.ts for the layout); this batch replays them in order with the
 * 2D canvas API instead of one instanced draw call. Layering, culling, level
 * of detail and the text atlas are shared, so both renderers draw the same
 * scene. It is slower than the GPU path, but everything still renders.
 */
import type { Atlas } from "./atlas";
import { MIN_STROKE_PX, MODE_DASH, MODE_IMAGE, MODE_LINE, MODE_PATH, MODE_RECT, MODE_SHADOW, MODE_TEXT, MODE_TRIANGLE, STRIDE, type RenderBatch } from "./batch";
import type { PathCmd } from "./display-list";
import { mipOf, type ReadyImage } from "./images";
import { MITER_LIMIT, walkPath, type PathShape } from "./svg-path";
import type { RGBA } from "./types";

const MAX_TINTS = 4096;
const MAX_SHADOWS = 512;
/** Sizes of one shape remembered as a Path2D. */
const MAX_PATH_SIZES = 64;

function css(r: number, g: number, b: number, a: number): string {
  return `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;
}

/** Rounded rectangle path; radii are clamped like CSS so they never overlap. */
function roundedPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, tl: number, tr: number, br: number, bl: number): void {
  const max = Math.min(w, h) / 2;
  tl = Math.max(0, Math.min(tl, max));
  tr = Math.max(0, Math.min(tr, max));
  br = Math.max(0, Math.min(br, max));
  bl = Math.max(0, Math.min(bl, max));
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  if (tr) ctx.arcTo(x + w, y, x + w, y + tr, tr);
  ctx.lineTo(x + w, y + h - br);
  if (br) ctx.arcTo(x + w, y + h, x + w - br, y + h, br);
  ctx.lineTo(x + bl, y + h);
  if (bl) ctx.arcTo(x, y + h, x, y + h - bl, bl);
  ctx.lineTo(x, y + tl);
  if (tl) ctx.arcTo(x, y, x + tl, y, tl);
  ctx.closePath();
}

export class CanvasBatch implements RenderBatch {
  drawCalls = 0;
  data = new Float32Array(STRIDE * 4096);
  count = 0;
  /** Atlas cells re-coloured for text and icons drawn without a solid background. */
  private tints = new Map<string, HTMLCanvasElement>();
  private tintGeneration = -1;
  /** Blurred shadow sprites, keyed by size, radius, blur and colour. */
  private shadows = new Map<string, HTMLCanvasElement>();
  /** What path and picture records draw; a record holds its index here. */
  private refs: (PathCmd | ReadyImage)[] = [];
  /** Shapes at the size they are drawn, in flow units. */
  private paths = new WeakMap<PathShape, Map<string, Path2D>>();
  readonly pathsFull = false;

  constructor(private readonly ctx: CanvasRenderingContext2D) {}

  begin(): void {
    this.count = 0;
    this.refs.length = 0;
  }

  resetPaths(): void {
    // Path2D objects go with their shapes; there is no store to fill up.
  }

  releaseImage(): void {
    // The copies belong to the picture itself.
  }

  path(cmd: PathCmd, part: "fill" | "stroke", x: number, y: number, scale: number, color: RGBA): number {
    const o = this.next();
    const d = this.data;
    d[o + 4] = color[0];
    d[o + 5] = color[1];
    d[o + 6] = color[2];
    d[o + 7] = color[3];
    d[o + 12] = x;
    d[o + 13] = y;
    d[o + 14] = scale;
    d[o + 16] = MODE_PATH;
    d[o + 17] = part === "fill" ? 0 : 1;
    d[o + 19] = this.refs.push(cmd) - 1;
    return o;
  }

  image(image: ReadyImage, box: readonly [number, number, number, number], uv: readonly [number, number, number, number], radii: readonly [number, number, number, number], opacity: number, level: number): number {
    const o = this.next();
    const d = this.data;
    for (let i = 0; i < 4; i++) {
      d[o + i] = box[i] as number;
      d[o + 4 + i] = uv[i] as number;
      d[o + 12 + i] = radii[i] as number;
    }
    d[o + 8] = opacity;
    d[o + 9] = level;
    d[o + 16] = MODE_IMAGE;
    d[o + 19] = this.refs.push(image) - 1;
    return o;
  }

  next(): number {
    const offset = this.count * STRIDE;
    if (offset + STRIDE > this.data.length) {
      const grown = new Float32Array(this.data.length * 2);
      grown.set(this.data);
      this.data = grown;
    }
    this.count++;
    return offset;
  }

  present(atlas: Atlas, width: number, height: number): void {
    const ctx = this.ctx;
    const d = this.data;
    if (atlas.generation !== this.tintGeneration) {
      this.tints.clear();
      this.tintGeneration = atlas.generation;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, width, height);
    // Each recorded primitive becomes one 2D drawing operation.
    this.drawCalls = this.count;

    // Consecutive line segments with the same style become one path: far fewer stroke calls.
    let lineKey = "";
    const flushLines = () => {
      if (lineKey) ctx.stroke();
      lineKey = "";
    };

    let rotated = false;
    for (let i = 0; i < this.count; i++) {
      const o = i * STRIDE;
      const mode = Math.round(d[o + 16] as number);
      const sin = d[o + 22] as number;
      const cos = d[o + 23] as number;
      const turn = sin !== 0 || cos !== 1;
      if (turn || rotated) {
        flushLines();
        if (turn) {
          const px = d[o + 20] as number;
          const py = d[o + 21] as number;
          ctx.setTransform(cos, sin, -sin, cos, px - px * cos + py * sin, py - px * sin - py * cos);
        } else {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
        }
        rotated = turn;
      }

      if (mode === MODE_LINE) {
        const color = css(d[o + 4] as number, d[o + 5] as number, d[o + 6] as number, d[o + 7] as number);
        const width = (d[o + 17] as number) * 2;
        const key = `${color}|${width}`;
        if (key !== lineKey) {
          flushLines();
          lineKey = key;
          ctx.beginPath();
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.setLineDash([]);
        }
        ctx.moveTo(d[o + 12] as number, d[o + 13] as number);
        ctx.lineTo(d[o + 14] as number, d[o + 15] as number);
        continue;
      }
      flushLines();

      if (mode === MODE_RECT) this.rect(o);
      else if (mode === MODE_TEXT) this.glyphs(o, atlas);
      else if (mode === MODE_SHADOW) this.shadow(o);
      else if (mode === MODE_DASH) this.dash(o);
      else if (mode === MODE_TRIANGLE) this.triangle(o);
      else if (mode === MODE_PATH) this.drawPath(o);
      else if (mode === MODE_IMAGE) this.picture(o);
    }
    flushLines();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
  }

  private rect(o: number): void {
    const ctx = this.ctx;
    const d = this.data;
    const x0 = d[o] as number;
    const y0 = d[o + 1] as number;
    const w = (d[o + 2] as number) - x0;
    const h = (d[o + 3] as number) - y0;
    // Record order: bottom-right, top-right, bottom-left, top-left (see the shader).
    const br = d[o + 12] as number;
    const tr = d[o + 13] as number;
    const bl = d[o + 14] as number;
    const tl = d[o + 15] as number;
    const fillAlpha = d[o + 7] as number;
    const fill = css(d[o + 4] as number, d[o + 5] as number, d[o + 6] as number, fillAlpha);
    const sw = d[o + 17] as number;
    const strokeAlpha = d[o + 11] as number;
    const dash = d[o + 19] as number;

    if (sw <= 0 || strokeAlpha <= 0) {
      if (fillAlpha <= 0) return;
      ctx.beginPath();
      roundedPath(ctx, x0, y0, w, h, tl, tr, br, bl);
      ctx.fillStyle = fill;
      ctx.fill();
      return;
    }

    // The stroke sits inside the box, like a CSS border.
    const stroke = css(d[o + 8] as number, d[o + 9] as number, d[o + 10] as number, strokeAlpha);
    const inset = Math.min(sw, w / 2, h / 2);
    if (fillAlpha > 0 && w > inset * 2 && h > inset * 2) {
      ctx.beginPath();
      roundedPath(ctx, x0 + inset, y0 + inset, w - inset * 2, h - inset * 2, tl - inset, tr - inset, br - inset, bl - inset);
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (dash > 0) {
      ctx.beginPath();
      roundedPath(ctx, x0 + inset / 2, y0 + inset / 2, w - inset, h - inset, tl - inset / 2, tr - inset / 2, br - inset / 2, bl - inset / 2);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = inset;
      ctx.setLineDash([dash, dash * 0.6]);
      ctx.lineDashOffset = 0;
      ctx.stroke();
      ctx.setLineDash([]);
      return;
    }
    // A ring: the outer shape minus the inner one.
    ctx.beginPath();
    roundedPath(ctx, x0, y0, w, h, tl, tr, br, bl);
    if (w > inset * 2 && h > inset * 2) {
      roundedPath(ctx, x0 + inset, y0 + inset, w - inset * 2, h - inset * 2, tl - inset, tr - inset, br - inset, bl - inset);
    }
    ctx.fillStyle = stroke;
    ctx.fill("evenodd");
  }

  /** Text and icons from the atlas. */
  private glyphs(o: number, atlas: Atlas): void {
    const ctx = this.ctx;
    const d = this.data;
    const dx = d[o] as number;
    const dy = d[o + 1] as number;
    const dw = (d[o + 2] as number) - dx;
    const dh = (d[o + 3] as number) - dy;
    const sx = d[o + 12] as number;
    const sy = d[o + 13] as number;
    const sw = (d[o + 14] as number) - sx;
    const sh = (d[o + 15] as number) - sy;
    if (sw <= 0 || sh <= 0) return;
    if ((d[o + 17] as number) > 0.5) {
      // Already composited over its background by the browser's text engine.
      ctx.drawImage(atlas.canvas, sx, sy, sw, sh, dx, dy, dw, dh);
      return;
    }
    // White glyph mask in the atlas: colour it once and keep the result.
    const r = d[o + 4] as number;
    const g = d[o + 5] as number;
    const b = d[o + 6] as number;
    const key = `${sx},${sy},${sw},${sh}|${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)}`;
    let tinted = this.tints.get(key);
    if (!tinted) {
      if (this.tints.size >= MAX_TINTS) this.tints.clear();
      tinted = document.createElement("canvas");
      tinted.width = Math.ceil(sw);
      tinted.height = Math.ceil(sh);
      const t = tinted.getContext("2d");
      if (!t) return;
      t.drawImage(atlas.canvas, sx, sy, sw, sh, 0, 0, sw, sh);
      t.globalCompositeOperation = "source-in";
      t.fillStyle = css(r, g, b, 1);
      t.fillRect(0, 0, tinted.width, tinted.height);
      this.tints.set(key, tinted);
    }
    ctx.globalAlpha = d[o + 7] as number;
    ctx.drawImage(tinted, 0, 0, sw, sh, dx, dy, dw, dh);
    ctx.globalAlpha = 1;
  }

  /** Soft box shadows, drawn from cached blurred sprites (shadowBlur is too slow to run per node per frame). */
  private shadow(o: number): void {
    const d = this.data;
    const x0 = d[o] as number;
    const y0 = d[o + 1] as number;
    const w = Math.max(1, Math.round((d[o + 2] as number) - x0));
    const h = Math.max(1, Math.round((d[o + 3] as number) - y0));
    const radius = Math.round(d[o + 12] as number);
    const blur = Math.max(1, Math.round(d[o + 17] as number));
    const color = css(d[o + 4] as number, d[o + 5] as number, d[o + 6] as number, d[o + 7] as number);
    const key = `${w}x${h}|${radius}|${blur}|${color}`;
    let sprite = this.shadows.get(key);
    const margin = blur * 2;
    if (!sprite) {
      if (this.shadows.size >= MAX_SHADOWS) this.shadows.clear();
      sprite = document.createElement("canvas");
      sprite.width = w + margin * 2;
      sprite.height = h + margin * 2;
      const s = sprite.getContext("2d");
      if (!s) return;
      // Draw the shape far outside the sprite and let only its shadow land inside.
      const shift = sprite.width + 100;
      s.shadowColor = color;
      s.shadowBlur = blur;
      s.shadowOffsetX = shift;
      s.fillStyle = "#000";
      s.beginPath();
      roundedPath(s, margin - shift, margin, w, h, radius, radius, radius, radius);
      s.fill();
      this.shadows.set(key, sprite);
    }
    this.ctx.drawImage(sprite, x0 - margin, y0 - margin);
  }

  /** Filled triangle (arrowheads). */
  private triangle(o: number): void {
    const ctx = this.ctx;
    const d = this.data;
    ctx.beginPath();
    ctx.moveTo(d[o + 12] as number, d[o + 13] as number);
    ctx.lineTo(d[o + 14] as number, d[o + 15] as number);
    ctx.lineTo(d[o + 8] as number, d[o + 9] as number);
    ctx.closePath();
    ctx.fillStyle = css(d[o + 4] as number, d[o + 5] as number, d[o + 6] as number, d[o + 7] as number);
    ctx.fill();
  }

  /** Moving dashes along one edge segment. */
  private dash(o: number): void {
    const ctx = this.ctx;
    const d = this.data;
    const length = d[o + 8] as number;
    const period = d[o + 9] as number;
    const phase = d[o + 10] as number;
    const start = d[o + 19] as number;
    ctx.beginPath();
    ctx.moveTo(d[o + 12] as number, d[o + 13] as number);
    ctx.lineTo(d[o + 14] as number, d[o + 15] as number);
    ctx.strokeStyle = css(d[o + 4] as number, d[o + 5] as number, d[o + 6] as number, d[o + 7] as number);
    ctx.lineWidth = (d[o + 17] as number) * 2;
    ctx.lineCap = "butt";
    ctx.setLineDash([length, Math.max(0, period - length)]);
    // Same phase rule as the shader: on where (start + s - phase) mod period < length.
    ctx.lineDashOffset = start - phase;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  private path2d(cmd: PathCmd): Path2D {
    let sizes = this.paths.get(cmd.shape);
    if (!sizes) {
      sizes = new Map();
      this.paths.set(cmd.shape, sizes);
    }
    const key = `${cmd.sx}|${cmd.sy}`;
    let path = sizes.get(key);
    if (!path) {
      if (sizes.size >= MAX_PATH_SIZES) sizes.clear();
      path = new Path2D();
      const to = path;
      let startX = 0;
      let startY = 0;
      walkPath(cmd.shape, cmd.sx, cmd.sy, 0, 0, {
        moveTo(x, y) {
          startX = x;
          startY = y;
          to.moveTo(x, y);
        },
        // The canvas drops a line without length, with its caps: a tap of the pen would not show.
        lineTo: (x, y) => to.lineTo(x === startX && y === startY ? x + 1e-3 : x, y),
        quadraticCurveTo: (ax, ay, x, y) => to.quadraticCurveTo(ax, ay, x, y),
        bezierCurveTo: (ax, ay, bx, by, x, y) => to.bezierCurveTo(ax, ay, bx, by, x, y),
        closePath: () => to.closePath(),
      });
      sizes.set(key, path);
    }
    return path;
  }

  /** Painter path. The shape is stretched beforehand, so the stroke keeps an even width. */
  private drawPath(o: number): void {
    const ctx = this.ctx;
    const d = this.data;
    const cmd = this.refs[d[o + 19] as number] as PathCmd;
    const scale = d[o + 14] as number;
    const color = css(d[o + 4] as number, d[o + 5] as number, d[o + 6] as number, d[o + 7] as number);
    ctx.save();
    ctx.translate(d[o + 12] as number, d[o + 13] as number);
    ctx.scale(scale, scale);
    ctx.globalAlpha = 1;
    if (d[o + 17] === 0) {
      ctx.fillStyle = color;
      ctx.fill(this.path2d(cmd), cmd.rule);
    } else {
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(cmd.sw, MIN_STROKE_PX / scale);
      ctx.lineJoin = cmd.join;
      ctx.lineCap = cmd.cap;
      ctx.miterLimit = MITER_LIMIT;
      ctx.setLineDash(cmd.dash ? [...cmd.dash] : []);
      ctx.lineDashOffset = 0;
      ctx.stroke(this.path2d(cmd));
    }
    ctx.restore();
  }

  private picture(o: number): void {
    const ctx = this.ctx;
    const d = this.data;
    const image = this.refs[d[o + 19] as number] as ReadyImage;
    const x0 = d[o] as number;
    const y0 = d[o + 1] as number;
    const w = (d[o + 2] as number) - x0;
    const h = (d[o + 3] as number) - y0;
    const u0 = d[o + 4] as number;
    const v0 = d[o + 5] as number;
    // The whole picture's rectangle, from the part of it that lies at the box corners.
    const pw = w / ((d[o + 6] as number) - u0);
    const ph = h / ((d[o + 7] as number) - v0);
    ctx.save();
    ctx.beginPath();
    // Radii are stored as in a rectangle record: bottom-right, top-right, bottom-left, top-left.
    roundedPath(ctx, x0, y0, w, h, d[o + 15] as number, d[o + 13] as number, d[o + 12] as number, d[o + 14] as number);
    ctx.clip();
    ctx.globalAlpha = d[o + 8] as number;
    ctx.drawImage(mipOf(image, Math.floor(d[o + 9] as number)), x0 - u0 * pw, y0 - v0 * ph, pw, ph);
    ctx.restore();
  }
}
