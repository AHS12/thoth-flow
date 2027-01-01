/**
 * The retained drawing commands a node or edge renderer produces. The engine
 * replays them into the GPU batch every frame, and the SVG exporter turns the
 * same list into vector markup.
 */
import { fitText, measureText } from "./atlas";
import { pathShape, type FillRule, type LineCap, type LineJoin, type PathShape } from "./svg-path";
import {
  type FontSpec,
  type IconDef,
  type ImageSource,
  type ImageStyle,
  type Painter,
  type PathOptions,
  type PathStyle,
  type RectStyle,
  type RGBA,
  type ShadowStyle,
  type TextStyle,
  type XY,
} from "./types";

/** A filled and / or stroked path: `shape` scaled by (sx, sy) with its origin at (x, y). */
export interface PathCmd {
  k: 5;
  x: number;
  y: number;
  shape: PathShape;
  sx: number;
  sy: number;
  fill: RGBA | null;
  rule: FillRule;
  stroke: RGBA | null;
  sw: number;
  join: LineJoin;
  cap: LineCap;
  dash: readonly [number, number] | null;
}

export interface ImageCmd {
  k: 6;
  x: number;
  y: number;
  w: number;
  h: number;
  src: ImageSource;
  fit: "fill" | "contain" | "cover";
  /** [topLeft, topRight, bottomRight, bottomLeft] */
  r: readonly [number, number, number, number];
  opacity: number;
  placeholder: RGBA | null;
}

export type Cmd =
  | { k: 0; x: number; y: number; w: number; h: number; fill: RGBA; stroke: RGBA; sw: number; r: readonly [number, number, number, number]; dash: number }
  | { k: 1; x: number; y: number; str: string; font: FontSpec; color: RGBA; width: number; bg: RGBA | undefined }
  | { k: 3; x: number; y: number; w: number; h: number; color: RGBA; r: number; blur: number }
  | { k: 4; x: number; y: number; size: number; icon: IconDef; color: RGBA }
  | PathCmd
  | ImageCmd;

/** A circle in a 1 x 1 box; stretched, it is every ellipse. */
const ELLIPSE = pathShape("M0 .5A.5 .5 0 1 1 1 .5A.5 .5 0 1 1 0 .5Z");

const CLEAR: RGBA = [0, 0, 0, 0];

export class Recorder implements Painter {
  cmds: Cmd[] = [];
  /** Every image the list draws, so the engine knows which ones are still in use. */
  images: ImageSource[] = [];

  rect(x: number, y: number, w: number, h: number, style: RectStyle): void {
    const r = style.radius ?? 0;
    const sw = style.stroke ? style.strokeWidth ?? 1 : 0;
    this.cmds.push({
      k: 0, x, y, w, h,
      fill: style.fill ?? CLEAR,
      stroke: style.stroke ?? style.fill ?? CLEAR,
      sw,
      r: typeof r === "number" ? [r, r, r, r] : r,
      dash: style.dash ?? 0,
    });
  }

  shadow(x: number, y: number, w: number, h: number, style: ShadowStyle): void {
    const spread = style.spread ?? 0;
    this.cmds.push({
      k: 3,
      x: x + (style.offsetX ?? 0) - spread,
      y: y + (style.offsetY ?? 0) - spread,
      w: w + spread * 2,
      h: h + spread * 2,
      color: style.color,
      r: Math.max(0, (style.radius ?? 0) + spread),
      blur: style.blur,
    });
  }

  text(str: string, x: number, yCenter: number, style: TextStyle): number {
    const shown = style.maxWidth !== undefined ? fitText(str, style.font, style.maxWidth) : str;
    if (shown === "") return 0;
    const width = measureText(shown, style.font);
    const left = style.align === "center" ? x - width / 2 : style.align === "right" ? x - width : x;
    this.cmds.push({ k: 1, x: left, y: yCenter, str: shown, font: style.font, color: style.color, width, bg: style.background });
    return width;
  }

  icon(icon: IconDef, x: number, y: number, size: number, color: RGBA): void {
    this.cmds.push({ k: 4, x, y, size, icon, color });
  }

  path(d: string, x: number, y: number, w: number, h: number, style: PathOptions): void {
    const box = style.viewBox;
    if (!box) {
      this.shape(pathShape(d), x, y, 1, 1, style);
      return;
    }
    let sx = w / box[0];
    let sy = h / box[1];
    if (style.preserveAspect) {
      const fit = Math.min(sx, sy);
      x += (w - box[0] * fit) / 2;
      y += (h - box[1] * fit) / 2;
      sx = fit;
      sy = fit;
    }
    this.shape(pathShape(d), x, y, sx, sy, style);
  }

  ellipse(x: number, y: number, w: number, h: number, style: PathStyle): void {
    this.shape(ELLIPSE, x, y, w, h, style);
  }

  polyline(points: readonly XY[], style: PathStyle & { closed?: boolean | undefined }): void {
    const ops: number[] = [];
    const pts: number[] = [];
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const { x, y } of points) {
      if (!Number.isFinite(x + y)) continue;
      ops.push(ops.length === 0 ? 0 : 1);
      pts.push(x, y);
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    if (ops.length < 2) return;
    if (style.closed) ops.push(4);
    this.shape({ ops, pts, bounds: [x0, y0, x1, y1] }, 0, 0, 1, 1, style);
  }

  private shape(shape: PathShape, x: number, y: number, sx: number, sy: number, style: PathStyle): void {
    const stroke = style.stroke ?? null;
    const sw = stroke ? (style.strokeWidth ?? 1) : 0;
    const fill = style.fill ?? null;
    if (shape.ops.length === 0 || !(sx > 0) || !(sy > 0) || (!fill && !(sw > 0))) return;
    const dash = style.dash;
    this.cmds.push({
      k: 5, x, y, shape, sx, sy, fill,
      rule: style.fillRule ?? "nonzero",
      stroke, sw,
      join: style.lineJoin ?? "miter",
      cap: style.lineCap ?? "butt",
      dash: dash && dash[0] > 0 && dash[1] > 0 ? dash : null,
    });
  }

  image(src: ImageSource, x: number, y: number, w: number, h: number, style: ImageStyle = {}): void {
    if (!(w > 0) || !(h > 0)) return;
    const r = style.radius ?? 0;
    this.images.push(src);
    this.cmds.push({
      k: 6, x, y, w, h, src,
      fit: style.fit ?? "fill",
      r: typeof r === "number" ? [r, r, r, r] : r,
      opacity: style.opacity ?? 1,
      placeholder: style.placeholder ?? null,
    });
  }

  measureText(str: string, font: FontSpec): number {
    return measureText(str, font);
  }
}
