/**
 * The minimap: a small overview of the whole diagram with the visible area
 * marked, like XY Flow's `<MiniMap>`. It is a separate little 2D canvas in a
 * corner of the flow. Nodes are drawn into a cached image only when the
 * layout changes; each frame just copies that image and draws the viewport,
 * so it stays cheap with tens of thousands of nodes.
 */
import type { Engine } from "./engine";
import type { FlowNode, RGBA } from "./types";

export interface MiniMapOptions {
  /** Corner of the canvas. Default "bottom-right". */
  position?: "top-left" | "top-right" | "bottom-left" | "bottom-right" | undefined;
  /** Size in CSS pixels. Default 200 × 150. */
  width?: number | undefined;
  height?: number | undefined;
  /**
   * Colour of a node. Default: the node renderer's `lodColor` (the colour it
   * uses when zoomed far out), or grey when it has none.
   */
  nodeColor?: string | ((node: FlowNode) => string) | undefined;
  /** Background of the minimap. Default white. */
  backgroundColor?: string | undefined;
  /** Shade over the part of the diagram that is outside the view. */
  maskColor?: string | undefined;
  /** Outline of the visible area. */
  maskStrokeColor?: string | undefined;
  maskStrokeWidth?: number | undefined;
  /** Border of the minimap box. */
  borderColor?: string | undefined;
  /** Drag or click on the minimap to move the view. Default true. */
  pannable?: boolean | undefined;
  /** Wheel over the minimap to zoom the view. Default true. */
  zoomable?: boolean | undefined;
  /** Accessible name of the minimap. Default "Mini map". */
  ariaLabel?: string | undefined;
}

const MARGIN = 12;
const PADDING = 6;
const DEFAULT_NODE: RGBA = [0.58, 0.64, 0.72, 1];

function css(c: RGBA): string {
  return `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${c[3]})`;
}

interface Mapping {
  scale: number;
  /** Flow coordinate shown at the minimap's left / top edge. */
  x: number;
  y: number;
}

export class MiniMap {
  readonly element: HTMLDivElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private nodesLayer: HTMLCanvasElement;
  private options: MiniMapOptions = {};
  private mapping: Mapping = { scale: 1, x: 0, y: 0 };
  private cacheKey = "";
  private dragging: number | null = null;

  constructor(
    host: HTMLElement,
    private readonly engine: () => Engine | null,
    options: MiniMapOptions,
  ) {
    this.element = document.createElement("div");
    this.element.className = "thoth-flow__minimap";
    this.element.setAttribute("role", "img");
    this.canvas = document.createElement("canvas");
    this.canvas.style.cssText = "display:block;width:100%;height:100%;";
    this.element.append(this.canvas);
    const ctx = this.canvas.getContext("2d");
    if (!ctx) throw new Error("thoth-flow: 2D canvas is unavailable for the minimap");
    this.ctx = ctx;
    this.nodesLayer = document.createElement("canvas");
    this.element.addEventListener("pointerdown", this.onPointerDown);
    this.element.addEventListener("pointermove", this.onPointerMove);
    this.element.addEventListener("pointerup", this.onPointerUp);
    this.element.addEventListener("pointercancel", this.onPointerUp);
    this.element.addEventListener("wheel", this.onWheel, { passive: false });
    this.setOptions(options);
    host.append(this.element);
  }

  setOptions(options: MiniMapOptions): void {
    this.options = options;
    const width = options.width ?? 200;
    const height = options.height ?? 150;
    const position = options.position ?? "bottom-right";
    const [vertical, horizontal] = position.split("-") as ["top" | "bottom", "left" | "right"];
    this.element.style.cssText =
      `position:absolute;${vertical}:${MARGIN}px;${horizontal}:${MARGIN}px;width:${width}px;height:${height}px;` +
      `border-radius:6px;overflow:hidden;pointer-events:auto;touch-action:none;cursor:${options.pannable === false ? "default" : "pointer"};` +
      `background:${options.backgroundColor ?? "#ffffff"};` +
      `box-shadow:0 0 0 1px ${options.borderColor ?? "rgba(15,23,42,0.12)"},0 4px 12px rgba(15,23,42,0.12);`;
    this.element.setAttribute("aria-label", options.ariaLabel ?? "Mini map");
    this.cacheKey = "";
    this.draw();
  }

  /** Redraws the minimap; call after every rendered frame of the flow. */
  draw(): void {
    const engine = this.engine();
    const width = this.options.width ?? 200;
    const height = this.options.height ?? 150;
    const dpr = window.devicePixelRatio || 1;
    const pw = Math.max(1, Math.round(width * dpr));
    const ph = Math.max(1, Math.round(height * dpr));
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
      this.nodesLayer.width = pw;
      this.nodesLayer.height = ph;
      this.cacheKey = "";
    }
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pw, ph);
    if (!engine) return;

    // The visible area in flow units.
    const viewport = engine.getViewport();
    const size = engine.getSize();
    const vx = -viewport.x / viewport.zoom;
    const vy = -viewport.y / viewport.zoom;
    const vw = size.width / viewport.zoom;
    const vh = size.height / viewport.zoom;

    // Fit the nodes and the visible area, so the view box is always on the map.
    const nodes = engine.getBounds();
    let x0 = vx;
    let y0 = vy;
    let x1 = vx + vw;
    let y1 = vy + vh;
    if (nodes) {
      x0 = Math.min(x0, nodes.x);
      y0 = Math.min(y0, nodes.y);
      x1 = Math.max(x1, nodes.x + nodes.width);
      y1 = Math.max(y1, nodes.y + nodes.height);
    }
    const scale = Math.min((width - PADDING * 2) / Math.max(1, x1 - x0), (height - PADDING * 2) / Math.max(1, y1 - y0));
    const mapping: Mapping = {
      scale,
      x: (x0 + x1) / 2 - width / 2 / scale,
      y: (y0 + y1) / 2 - height / 2 / scale,
    };
    this.mapping = mapping;
    const toX = (fx: number) => (fx - mapping.x) * scale * dpr;
    const toY = (fy: number) => (fy - mapping.y) * scale * dpr;

    // Nodes: redrawn into the cached layer only when the layout or the mapping changes.
    const key = `${engine.layoutRevision()}|${scale.toPrecision(6)}|${mapping.x.toFixed(2)}|${mapping.y.toFixed(2)}|${pw}x${ph}`;
    if (key !== this.cacheKey) {
      this.cacheKey = key;
      const layer = this.nodesLayer.getContext("2d");
      if (layer) {
        layer.setTransform(1, 0, 0, 1, 0, 0);
        layer.clearRect(0, 0, pw, ph);
        const option = this.options.nodeColor;
        let lastStyle = "";
        engine.forEachNodeRect((node, x, y, w, h, lod) => {
          const style = typeof option === "function" ? option(node) : (option ?? css(lod ?? DEFAULT_NODE));
          if (style !== lastStyle) {
            layer.fillStyle = style;
            lastStyle = style;
          }
          const rx = toX(x);
          const ry = toY(y);
          layer.fillRect(rx, ry, Math.max(dpr, w * scale * dpr), Math.max(dpr, h * scale * dpr));
        });
      }
    }
    ctx.drawImage(this.nodesLayer, 0, 0);

    // Shade everything outside the view, then outline the view.
    const rx = toX(vx);
    const ry = toY(vy);
    const rw = vw * scale * dpr;
    const rh = vh * scale * dpr;
    ctx.beginPath();
    ctx.rect(0, 0, pw, ph);
    ctx.rect(rx, ry, rw, rh);
    ctx.fillStyle = this.options.maskColor ?? "rgba(100,116,139,0.16)";
    ctx.fill("evenodd");
    const stroke = (this.options.maskStrokeWidth ?? 1.5) * dpr;
    ctx.strokeStyle = this.options.maskStrokeColor ?? "rgba(88,71,232,0.85)";
    ctx.lineWidth = stroke;
    ctx.strokeRect(rx + stroke / 2, ry + stroke / 2, Math.max(0, rw - stroke), Math.max(0, rh - stroke));
  }

  destroy(): void {
    this.element.remove();
  }

  /** Centres the flow's view on the flow point under a minimap pointer position. */
  private centreOn(event: PointerEvent): void {
    const engine = this.engine();
    if (!engine) return;
    const box = this.element.getBoundingClientRect();
    const { scale, x, y } = this.mapping;
    const fx = (event.clientX - box.left) / scale + x;
    const fy = (event.clientY - box.top) / scale + y;
    const viewport = engine.getViewport();
    const size = engine.getSize();
    engine.setViewport({ x: size.width / 2 - fx * viewport.zoom, y: size.height / 2 - fy * viewport.zoom, zoom: viewport.zoom });
  }

  private onPointerDown = (event: PointerEvent): void => {
    if (this.options.pannable === false || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    this.dragging = event.pointerId;
    this.element.setPointerCapture(event.pointerId);
    this.centreOn(event);
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (this.dragging !== event.pointerId) return;
    this.centreOn(event);
  };

  private onPointerUp = (event: PointerEvent): void => {
    if (this.dragging !== event.pointerId) return;
    this.dragging = null;
    if (this.element.hasPointerCapture(event.pointerId)) this.element.releasePointerCapture(event.pointerId);
  };

  private onWheel = (event: WheelEvent): void => {
    if (this.options.zoomable === false) return;
    const engine = this.engine();
    if (!engine) return;
    event.preventDefault();
    event.stopPropagation();
    const unit = event.deltaMode === 1 ? 0.05 : event.deltaMode ? 1 : 0.002;
    const factor = Math.pow(2, -event.deltaY * unit);
    engine.zoomTo(engine.getViewport().zoom * factor);
  };
}
