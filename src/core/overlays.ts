/**
 * Screen-space helpers above the canvas: panels pinned to a side or corner (XY Flow's
 * `<Panel>`) and toolbars that follow nodes (XY Flow's `<NodeToolbar>`). Both are plain
 * DOM in the flow's overlay layer. A toolbar is moved with one transform per frame, and
 * only while one is attached, so they cost nothing when unused and stay crisp at any zoom.
 */
import type { Engine } from "./engine";
import type { Side } from "./types";

export type PanelPosition = "top-left" | "top-center" | "top-right" | "bottom-left" | "bottom-center" | "bottom-right" | "center-left" | "center-right";

/** CSS for an element pinned to `position` inside the flow, `margin` px from the edges. */
export function panelStyle(position: PanelPosition = "top-left", margin = 15): string {
  const [vertical, horizontal] = position.split("-") as ["top" | "bottom" | "center", "left" | "right" | "center"];
  let css = `position:absolute;z-index:5;pointer-events:auto;margin:0;`;
  if (vertical === "center") css += `top:50%;`;
  else css += `${vertical}:${margin}px;`;
  if (horizontal === "center") css += `left:50%;`;
  else css += `${horizontal}:${margin}px;`;
  const tx = horizontal === "center" ? "-50%" : "0";
  const ty = vertical === "center" ? "-50%" : "0";
  if (tx !== "0" || ty !== "0") css += `transform:translate(${tx},${ty});`;
  return css;
}

export interface NodeToolbarOptions {
  /** The node, or nodes, the toolbar belongs to. With several it is placed against their bounding box. */
  nodeId: string | readonly string[];
  /**
   * Shown or hidden from outside. By default it shows while exactly these nodes are
   * selected and not being dragged, as in XY Flow.
   */
  isVisible?: boolean | undefined;
  /** Side of the node. Default "top". */
  position?: Side | undefined;
  /** Along that side. Default "center". */
  align?: "start" | "center" | "end" | undefined;
  /** Gap between node and toolbar in px. Default 10. */
  offset?: number | undefined;
}

export interface NodeToolbarHandle {
  update(options: NodeToolbarOptions): void;
  destroy(): void;
}

interface Toolbar {
  element: HTMLElement;
  options: NodeToolbarOptions;
}

/** Keeps attached toolbars next to their nodes. */
export class NodeToolbars {
  private items = new Set<Toolbar>();

  constructor(private readonly engine: () => Engine | null) {}

  get size(): number {
    return this.items.size;
  }

  attach(element: HTMLElement, options: NodeToolbarOptions): NodeToolbarHandle {
    element.style.position = "absolute";
    element.style.left = "0";
    element.style.top = "0";
    element.style.zIndex = "6";
    element.style.pointerEvents = "auto";
    element.style.willChange = "transform";
    const item: Toolbar = { element, options };
    this.items.add(item);
    this.place(item);
    return {
      update: (next) => {
        item.options = next;
        this.place(item);
      },
      destroy: () => {
        this.items.delete(item);
      },
    };
  }

  /** Called after every frame. */
  draw(): void {
    for (const item of this.items) this.place(item);
  }

  private place(item: Toolbar): void {
    const engine = this.engine();
    const style = item.element.style;
    const o = item.options;
    const ids = typeof o.nodeId === "string" ? [o.nodeId] : o.nodeId;
    const box = engine && ids.length ? engine.getNodesBounds(ids.map((id) => ({ id }))) : null;
    if (!engine || !box) {
      style.display = "none";
      return;
    }
    const visible = o.isVisible ?? (!engine.isDraggingNodes() && engine.selectedNodeCount() === ids.length && ids.every((id) => engine.isNodeSelected(id)));
    const { x: vx, y: vy, zoom } = engine.getViewport();
    const size = engine.getSize();
    const left = box.x * zoom + vx;
    const top = box.y * zoom + vy;
    const right = left + box.width * zoom;
    const bottom = top + box.height * zoom;
    if (!visible || right < 0 || bottom < 0 || left > size.width || top > size.height) {
      style.display = "none";
      return;
    }
    const side = o.position ?? "top";
    const align = o.align ?? "center";
    const gap = o.offset ?? 10;
    const along = (start: number, end: number) => (align === "start" ? start : align === "end" ? end : (start + end) / 2);
    const shift = align === "start" ? "0%" : align === "end" ? "-100%" : "-50%";
    let x: number;
    let y: number;
    let tx: string;
    let ty: string;
    if (side === "top" || side === "bottom") {
      x = along(left, right);
      tx = shift;
      y = side === "top" ? top - gap : bottom + gap;
      ty = side === "top" ? "-100%" : "0%";
    } else {
      y = along(top, bottom);
      ty = shift;
      x = side === "left" ? left - gap : right + gap;
      tx = side === "left" ? "-100%" : "0%";
    }
    // Whole pixels keep the toolbar's text crisp.
    style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(${tx}, ${ty})`;
    style.display = "";
  }
}
