/**
 * Hand drawing: turns pointer positions into a smooth stroke, and a stroke into a node.
 * The line being drawn and the finished node use the same shape, so nothing jumps when
 * the pen is lifted.
 */
import { parseColor } from "./color";
import type { ColorInput, FlowNode, NodeRenderer, RGBA, Stroke, StrokeData, StrokeNode, StrokePoint, XY } from "./types";

export const DEFAULT_STROKE_COLOR = "#1e293b";
export const DEFAULT_STROKE_WIDTH = 3;
const SELECTED: RGBA = [0.388, 0.4, 0.945, 1];
/** Room around the line in its node, so a thin one is easy to hit. */
const PADDING = 4;

export const strokeColor = (color: ColorInput, opacity = 1): RGBA => {
  const [r, g, b, a] = typeof color === "string" ? parseColor(color) : color;
  return [r, g, b, a * opacity];
};

/** Half the line's width at a point. Half pressure gives the plain width. */
export const strokeRadius = (width: number, pressure: number | undefined): number => (width / 2) * (pressure === undefined ? 1 : 0.35 + 1.3 * pressure);

/** Collects pointer positions (flow units) into the points of a stroke. */
export class StrokeBuilder {
  readonly points: StrokePoint[] = [];
  private x = 0;
  private y = 0;
  private pressure = 0;
  private last: XY | null = null;
  private readonly lag: number;
  private readonly spacing: number;
  private readonly scale: number;

  /** `smoothing` is 0 to 1; `zoom` the zoom while drawing, as jitter is a matter of pixels. */
  constructor(smoothing: number, zoom: number, private readonly usePressure: boolean) {
    this.lag = (Math.max(0, Math.min(1, smoothing)) * 12) / zoom;
    this.spacing = 2 / zoom;
    this.scale = 10 ** Math.max(2, 2 + Math.ceil(Math.log10(zoom)));
  }

  add(x: number, y: number, pressure: number): void {
    if (!Number.isFinite(x + y)) return;
    if (!this.last) {
      this.x = x;
      this.y = y;
      this.pressure = pressure;
      this.last = { x, y };
      this.push(x, y);
      return;
    }
    this.last = { x, y };
    const distance = Math.hypot(x - this.x, y - this.y);
    // Follows the pointer at a fixed distance, whatever rate the device reports at.
    const k = this.lag > 0 ? 1 - Math.exp(-distance / this.lag) : 1;
    this.x += (x - this.x) * k;
    this.y += (y - this.y) * k;
    this.pressure += (pressure - this.pressure) * 0.4;
    const previous = this.points[this.points.length - 1] as StrokePoint;
    if (Math.hypot(this.x - previous[0], this.y - previous[1]) >= this.spacing) this.push(this.x, this.y);
  }

  /** The points so far, ending exactly where the pointer is. */
  current(): StrokePoint[] {
    const previous = this.points[this.points.length - 1];
    if (!previous || !this.last) return [];
    if (Math.hypot(this.last.x - previous[0], this.last.y - previous[1]) < this.spacing / 4) return [...this.points];
    return [...this.points, this.point(this.last.x, this.last.y)];
  }

  private push(x: number, y: number): void {
    this.points.push(this.point(x, y));
  }

  private point(x: number, y: number): StrokePoint {
    const round = (v: number) => Math.round(v * this.scale) / this.scale;
    return this.usePressure ? [round(x), round(y), Math.round(this.pressure * 1000) / 1000] : [round(x), round(y)];
  }
}

const n = (v: number) => String(Math.round(v * 1000) / 1000);

/** A smooth open curve through the middles between the points. */
function openCurve(points: readonly StrokePoint[]): string {
  const [x0, y0] = points[0] as StrokePoint;
  let d = `M${n(x0)} ${n(y0)}`;
  // A tap is a line without length: with round caps, a dot.
  if (points.length === 1) return `${d}L${n(x0)} ${n(y0)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i] as StrokePoint;
    const [nx, ny] = points[i + 1] as StrokePoint;
    d += i === points.length - 2 ? `Q${n(x)} ${n(y)} ${n(nx)} ${n(ny)}` : `Q${n(x)} ${n(y)} ${n((x + nx) / 2)} ${n((y + ny) / 2)}`;
  }
  if (points.length === 2) {
    const [x, y] = points[1] as StrokePoint;
    d += `L${n(x)} ${n(y)}`;
  }
  return d;
}

function closedCurve(xy: readonly number[]): string {
  const count = xy.length / 2;
  const at = (i: number) => [xy[(i % count) * 2] as number, xy[(i % count) * 2 + 1] as number] as const;
  const [lx, ly] = at(count - 1);
  const [fx, fy] = at(0);
  let d = `M${n((lx + fx) / 2)} ${n((ly + fy) / 2)}`;
  for (let i = 0; i < count; i++) {
    const [x, y] = at(i);
    const [nx, ny] = at(i + 1);
    d += `Q${n(x)} ${n(y)} ${n((x + nx) / 2)} ${n((y + ny) / 2)}`;
  }
  return `${d}Z`;
}

const circle = (x: number, y: number, r: number) => `M${n(x - r)} ${n(y)}A${n(r)} ${n(r)} 0 1 0 ${n(x + r)} ${n(y)}A${n(r)} ${n(r)} 0 1 0 ${n(x - r)} ${n(y)}Z`;

/**
 * Outline of a line whose width follows the pressure, for filling "nonzero". In bends
 * tighter than the line is wide the inner side folds over and would cancel itself out, so
 * those points get a disc, twice: whatever the fold takes away, one is left.
 */
function outline(points: readonly StrokePoint[], width: number): string {
  const count = points.length;
  const radius = (i: number) => strokeRadius(width, (points[i] as StrokePoint)[2]);
  const [x0, y0] = points[0] as StrokePoint;
  if (count === 1) return circle(x0, y0, radius(0));
  const left: number[] = [];
  const right: number[] = [];
  let discs = "";
  let firstAngle = 0;
  let angle = 0;
  const heading = (i: number) => {
    const a = points[i] as StrokePoint;
    const b = points[i + 1] as StrokePoint;
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  };
  const length = (i: number) => {
    const a = points[i] as StrokePoint;
    const b = points[i + 1] as StrokePoint;
    return Math.hypot(b[0] - a[0], b[1] - a[1]);
  };
  let tight = false;
  for (let i = 0; i < count; i++) {
    const [x, y] = points[i] as StrokePoint;
    const r = radius(i);
    const before = i > 0 ? heading(i - 1) : heading(0);
    const after = i < count - 1 ? heading(i) : before;
    let turn = after - before;
    turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
    angle = before + turn / 2;
    if (i === 0) firstAngle = angle;
    const room = Math.min(i > 0 ? length(i - 1) : Infinity, i < count - 1 ? length(i) : Infinity);
    const bends = Math.abs(turn) * r > room * 0.9;
    const next = i < count - 1 && i > 0 ? bends : false;
    if (bends || tight) discs += circle(x, y, r).repeat(2);
    if (next && !tight && i > 0) {
      const p = points[i - 1] as StrokePoint;
      discs += circle(p[0], p[1], radius(i - 1)).repeat(2);
    }
    tight = next;
    left.push(x + Math.sin(angle) * r, y - Math.cos(angle) * r);
    right.push(x - Math.sin(angle) * r, y + Math.cos(angle) * r);
  }
  const cap = (x: number, y: number, r: number, from: number) => {
    const out: number[] = [];
    for (let k = 1; k < 8; k++) out.push(x + Math.cos(from - (k * Math.PI) / 8) * r, y + Math.sin(from - (k * Math.PI) / 8) * r);
    return out;
  };
  const [xn, yn] = points[count - 1] as StrokePoint;
  // Counter-clockwise on screen, like the discs: along the right side, round the end, back along the left.
  const ring = [...right, ...cap(xn, yn, radius(count - 1), angle + Math.PI / 2)];
  for (let i = count - 1; i >= 0; i--) ring.push(left[i * 2] as number, left[i * 2 + 1] as number);
  ring.push(...cap(x0, y0, radius(0), firstAngle - Math.PI / 2));
  return closedCurve(ring) + discs;
}

/** SVG path of a stroke: to fill when it has pressure, else to stroke at its width. */
export function strokeShape(points: readonly StrokePoint[], width: number): { d: string; fill: boolean } {
  if (points.length === 0) return { d: "", fill: false };
  const fill = (points[0] as StrokePoint)[2] !== undefined;
  return { d: fill ? outline(points, width) : openCurve(points), fill };
}

/** The points of a stroke node, stretched to its present size. */
function scaled(node: FlowNode): readonly StrokePoint[] {
  const { points, size } = node.data as StrokeData;
  const sx = (node.width ?? size[0]) / size[0];
  const sy = (node.height ?? size[1]) / size[1];
  if (sx === 1 && sy === 1) return points;
  return points.map(([x, y, p]) => (p === undefined ? [x * sx, y * sy] : [x * sx, y * sy, p]));
}

let made = 0;

/**
 * Makes the node for a finished stroke, for `nodeTypes: { stroke: strokeRenderer }`.
 * `node` sets or replaces any of its fields, such as `id`, `type` or `zIndex`.
 */
export function strokeToNode(stroke: Stroke, node: Partial<Omit<FlowNode, "data" | "position">> = {}): StrokeNode {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y, p] of stroke.points) {
    const r = strokeRadius(stroke.width, p) + PADDING;
    x0 = Math.min(x0, x - r);
    y0 = Math.min(y0, y - r);
    x1 = Math.max(x1, x + r);
    y1 = Math.max(y1, y + r);
  }
  const round = (v: number) => Math.round(v * 1e4) / 1e4;
  const width = round(x1 - x0);
  const height = round(y1 - y0);
  return {
    id: `stroke-${Date.now().toString(36)}-${(made++).toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    type: "stroke",
    width,
    height,
    ...node,
    position: { x: x0, y: y0 },
    data: {
      points: stroke.points.map(([x, y, p]) => (p === undefined ? [round(x - x0), round(y - y0)] : [round(x - x0), round(y - y0), p])),
      size: [width, height],
      color: stroke.color,
      width: stroke.width,
      opacity: stroke.opacity,
    },
  };
}

/** Draws the nodes made by `strokeToNode`. Only the line itself can be clicked, and the eraser removes it. */
export const strokeRenderer: NodeRenderer<StrokeNode> = {
  erasable: true,
  measure: (node) => ({ width: node.width ?? node.data.size[0], height: node.height ?? node.data.size[1] }),
  draw(node, painter, { selected }) {
    const { width, color, opacity } = node.data;
    const { d, fill } = strokeShape(scaled(node), width);
    const ink = strokeColor(color, opacity);
    painter.path(d, 0, 0, 1, 1, fill ? { fill: ink } : { stroke: ink, strokeWidth: width, lineCap: "round", lineJoin: "round" });
    if (selected) painter.rect(0, 0, node.width ?? node.data.size[0], node.height ?? node.data.size[1], { stroke: SELECTED, strokeWidth: 1, fill: [0, 0, 0, 0] });
  },
  resize: () => ({ minWidth: 8, minHeight: 8, color: SELECTED, handleFill: [1, 1, 1, 1] }),
  hitTest(node, x, y, tolerance) {
    const points = scaled(node);
    for (let i = 0; i < points.length; i++) {
      const [ax, ay, p] = points[i] as StrokePoint;
      const [bx, by] = (points[i + 1] ?? points[i]) as StrokePoint;
      const dx = bx - ax;
      const dy = by - ay;
      const len = dx * dx + dy * dy;
      const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len));
      if (Math.hypot(ax + dx * t - x, ay + dy * t - y) <= strokeRadius(node.data.width, p) + tolerance) return true;
    }
    return false;
  },
};

/**
 * Shows the line while it is being drawn, on a canvas of its own above the diagram: the
 * diagram is not redrawn for it, and it looks the same with either renderer.
 */
export class StrokePreview {
  private readonly canvas = document.createElement("canvas");
  private readonly ctx = this.canvas.getContext("2d");
  /** Finished strokes whose node has not arrived yet. */
  private waiting: Stroke[] = [];
  private live: (() => Stroke) | null = null;
  private frame = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly below: HTMLCanvasElement,
    private readonly view: () => { x: number; y: number; zoom: number; dpr: number },
  ) {
    this.canvas.className = "thoth-flow__drawing";
    this.canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;";
    below.after(this.canvas);
  }

  get busy(): boolean {
    return this.live !== null || this.waiting.length > 0;
  }

  start(live: () => Stroke): void {
    this.live = live;
    this.request();
  }

  request(): void {
    if (!this.frame) this.frame = requestAnimationFrame(() => this.draw());
  }

  /** Keeps the finished line until `settle`, or for a moment if the app does not use it. */
  finish(stroke: Stroke): void {
    this.live = null;
    this.waiting.push(stroke);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.settle(), 300);
  }

  /** The app's nodes are on screen: the finished lines are among them, or not wanted. */
  settle(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.waiting = [];
    this.draw();
  }

  cancel(): void {
    this.live = null;
    this.draw();
  }

  draw(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    const { canvas, ctx, below } = this;
    if (!ctx) return;
    if (canvas.width !== below.width || canvas.height !== below.height) {
      canvas.width = below.width;
      canvas.height = below.height;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!this.busy) return;
    const { x, y, zoom, dpr } = this.view();
    ctx.setTransform(zoom * dpr, 0, 0, zoom * dpr, Math.round(x * dpr), Math.round(y * dpr));
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const stroke of this.live ? [...this.waiting, this.live()] : this.waiting) {
      if (stroke.points.length === 0) continue;
      const { d, fill } = strokeShape(stroke.points, stroke.width);
      const [r, g, b, a] = strokeColor(stroke.color, stroke.opacity);
      const color = `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;
      // A canvas leaves out a line without length.
      const path = new Path2D(stroke.points.length === 1 && !fill ? `${d}h0.001` : d);
      if (fill) {
        ctx.fillStyle = color;
        ctx.fill(path);
      } else {
        ctx.strokeStyle = color;
        ctx.lineWidth = stroke.width;
        ctx.stroke(path);
      }
    }
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    if (this.timer) clearTimeout(this.timer);
    this.canvas.remove();
  }
}
