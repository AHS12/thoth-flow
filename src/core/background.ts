/**
 * The pattern behind the canvas (XY Flow's `<Background>`): dots, lines or crosses,
 * one or several stacked. It is a CSS background on the flow's element, so it costs
 * the GPU and the Canvas 2D fallback nothing; only its offset changes while panning,
 * and its images are rebuilt only when the zoom or the options change.
 */
import type { Viewport } from "./types";

export interface BackgroundOptions {
  /** Default "dots". */
  variant?: "dots" | "lines" | "cross" | undefined;
  /** Distance between dots or lines in flow units, or `[x, y]`. Default 20. */
  gap?: number | readonly [number, number] | undefined;
  /** Dot diameter, or cross arm length, in flow units. Default 1 for dots, 6 for crosses. */
  size?: number | undefined;
  /** Line and cross stroke width in px. Default 1. */
  lineWidth?: number | undefined;
  /** Offset of the pattern in flow units, or `[x, y]`. Default 0. */
  offset?: number | readonly [number, number] | undefined;
  /** Any CSS colour. */
  color: string;
  /** Fill behind the pattern, any CSS colour. Only the first background's is used. */
  bgColor?: string | undefined;
}

/** Below this on-screen spacing (px) a pattern is only noise, so it is left out. */
const MIN_GAP_PX = 6;
/** Lines and crosses fade in between MIN_GAP_PX and this spacing instead of popping in dense. */
const FULL_GAP_PX = 16;

const pair = (value: number | readonly [number, number] | undefined, fallback: number): [number, number] =>
  value === undefined ? [fallback, fallback] : typeof value === "number" ? [value, value] : [value[0], value[1]];

interface Layer {
  image: string;
  size: string;
  /** Cell size and offset in px, for the position, which changes on every pan. */
  gx: number;
  gy: number;
  ox: number;
  oy: number;
}

function layerFor(bg: BackgroundOptions, zoom: number): Layer | null {
  const [gapX, gapY] = pair(bg.gap, 20);
  const gx = gapX * zoom;
  const gy = gapY * zoom;
  if (Math.min(gx, gy) < MIN_GAP_PX) return null;
  const [offX, offY] = pair(bg.offset, 0);
  const variant = bg.variant ?? "dots";
  const width = bg.lineWidth ?? 1;
  // Fine lines get lighter as they close up, so zooming out never turns the canvas into a mesh.
  const fade = Math.min(1, (Math.min(gx, gy) - MIN_GAP_PX) / (FULL_GAP_PX - MIN_GAP_PX));
  const color = variant === "dots" || fade >= 1 ? bg.color : `color-mix(in srgb, ${bg.color} ${Math.round(fade * 100)}%, transparent)`;
  let image: string;
  let ox = offX * zoom;
  let oy = offY * zoom;
  if (variant === "lines") {
    // Two thin gradients: one vertical line and one horizontal line per cell.
    image =
      `linear-gradient(to right, ${color} ${width}px, transparent ${width}px),` +
      `linear-gradient(to bottom, ${color} ${width}px, transparent ${width}px)`;
    return { image, size: `${gx}px ${gy}px, ${gx}px ${gy}px`, gx, gy, ox, oy };
  }
  if (variant === "cross") {
    const arm = (bg.size ?? 6) * zoom;
    const half = arm / 2;
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${gx}" height="${gy}">` +
      `<path d="M${gx / 2 - half} ${gy / 2}H${gx / 2 + half}M${gx / 2} ${gy / 2 - half}V${gy / 2 + half}" stroke="${bg.color}" stroke-opacity="${Math.max(0, fade)}" stroke-width="${width}"/></svg>`;
    image = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
    ox -= gx / 2;
    oy -= gy / 2;
  } else {
    const radius = Math.max(0.4, ((bg.size ?? 1) * zoom) / 2);
    image = `radial-gradient(circle, ${bg.color} ${radius - 0.25}px, transparent ${radius + 0.25}px)`;
    ox -= gx / 2;
    oy -= gy / 2;
  }
  return { image, size: `${gx}px ${gy}px`, gx, gy, ox, oy };
}

/** Paints and repaints the background of one flow element. */
export class BackgroundPainter {
  private key: unknown = null;
  private zoom = NaN;
  private layers: Layer[] = [];
  private lineLayers: boolean[] = [];

  constructor(private readonly element: HTMLElement) {}

  paint(option: BackgroundOptions | readonly BackgroundOptions[] | null | undefined, viewport: Viewport): void {
    const style = this.element.style;
    if (option !== this.key || viewport.zoom !== this.zoom) {
      this.key = option;
      this.zoom = viewport.zoom;
      const list = !option ? [] : Array.isArray(option) ? (option as readonly BackgroundOptions[]) : [option as BackgroundOptions];
      this.layers = [];
      this.lineLayers = [];
      for (const bg of list) {
        const layer = layerFor(bg, viewport.zoom);
        if (!layer) continue;
        this.layers.push(layer);
        this.lineLayers.push((bg.variant ?? "dots") === "lines");
      }
      style.backgroundImage = this.layers.length ? this.layers.map((l) => l.image).join(",") : "none";
      style.backgroundSize = this.layers.map((l) => l.size).join(",");
      style.backgroundColor = list[0]?.bgColor ?? "";
    }
    if (this.layers.length === 0) return;
    const positions: string[] = [];
    this.layers.forEach((l, i) => {
      const x = `${viewport.x + l.ox}px`;
      const y = `${viewport.y + l.oy}px`;
      // A lines layer is two images and needs its position twice.
      positions.push(`${x} ${y}`);
      if (this.lineLayers[i]) positions.push(`${x} ${y}`);
    });
    style.backgroundPosition = positions.join(",");
  }
}
