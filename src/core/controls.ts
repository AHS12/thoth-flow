/**
 * The controls panel: zoom in, zoom out, fit view and an interactivity lock,
 * like XY Flow's `<Controls>`. Plain DOM buttons in a corner of the flow; it
 * draws nothing on the canvas and costs nothing per frame.
 */
import type { FitViewOptions } from "./types";

export interface ControlsOptions {
  /** Corner of the canvas. Default "bottom-left". */
  position?: "top-left" | "top-right" | "bottom-left" | "bottom-right" | undefined;
  /** Default "vertical". */
  orientation?: "vertical" | "horizontal" | undefined;
  /** Zoom in and zoom out buttons. Default true. */
  showZoom?: boolean | undefined;
  /** Fit view button. Default true. */
  showFitView?: boolean | undefined;
  /** Lock button that switches dragging, connecting and selecting off and on. Default true. */
  showInteractive?: boolean | undefined;
  /** Options for the fit view button. */
  fitViewOptions?: FitViewOptions | undefined;
  /** Button background. Default white. */
  backgroundColor?: string | undefined;
  /** Icon colour. Default slate. */
  color?: string | undefined;
  /** Accessible name of the panel. Default "Controls". */
  ariaLabel?: string | undefined;
}

export interface ControlsActions {
  zoomIn(): void;
  zoomOut(): void;
  fitView(options?: FitViewOptions): void;
  /** Called with the new state when the lock button is pressed. */
  setInteractive(interactive: boolean): void;
}

const MARGIN = 12;
const ICON = 'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const ICONS = {
  zoomIn: `<svg ${ICON}><path d="M12 5v14M5 12h14"/></svg>`,
  zoomOut: `<svg ${ICON}><path d="M5 12h14"/></svg>`,
  fitView: `<svg ${ICON}><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>`,
  locked: `<svg ${ICON}><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>`,
  unlocked: `<svg ${ICON}><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/></svg>`,
};

export class Controls {
  readonly element: HTMLDivElement;
  private options: ControlsOptions = {};
  private interactive = true;

  constructor(
    host: HTMLElement,
    private readonly actions: ControlsActions,
    options: ControlsOptions,
    interactive: boolean,
  ) {
    this.element = document.createElement("div");
    this.element.className = "thoth-flow__controls";
    this.element.setAttribute("role", "toolbar");
    this.interactive = interactive;
    this.setOptions(options);
    host.append(this.element);
  }

  setOptions(options: ControlsOptions): void {
    this.options = options;
    this.render();
  }

  /** Reflects the lock state when it changes from outside (props). */
  setInteractive(interactive: boolean): void {
    if (interactive === this.interactive) return;
    this.interactive = interactive;
    this.render();
  }

  private render(): void {
    const o = this.options;
    const [vertical, horizontal] = (o.position ?? "bottom-left").split("-") as ["top" | "bottom", "left" | "right"];
    const row = o.orientation === "horizontal";
    const background = o.backgroundColor ?? "#ffffff";
    this.element.style.cssText =
      `position:absolute;${vertical}:${MARGIN}px;${horizontal}:${MARGIN}px;display:flex;flex-direction:${row ? "row" : "column"};` +
      "border-radius:6px;overflow:hidden;pointer-events:auto;" +
      `background:${background};box-shadow:0 0 0 1px rgba(15,23,42,0.12),0 4px 12px rgba(15,23,42,0.12);`;
    this.element.setAttribute("aria-label", o.ariaLabel ?? "Controls");
    this.element.setAttribute("aria-orientation", row ? "horizontal" : "vertical");
    this.element.replaceChildren();
    const color = o.color ?? "#334155";
    const button = (label: string, icon: string, onClick: () => void, pressed?: boolean) => {
      const el = document.createElement("button");
      el.type = "button";
      el.title = label;
      el.setAttribute("aria-label", label);
      if (pressed !== undefined) el.setAttribute("aria-pressed", String(pressed));
      el.innerHTML = icon;
      el.style.cssText =
        `display:flex;align-items:center;justify-content:center;width:26px;height:26px;padding:0;margin:0;border:0;` +
        `background:${background};color:${color};cursor:pointer;`;
      el.addEventListener("click", onClick);
      // Hover feedback without a stylesheet.
      el.addEventListener("pointerenter", () => (el.style.filter = "brightness(0.94)"));
      el.addEventListener("pointerleave", () => (el.style.filter = ""));
      this.element.append(el);
    };
    if (o.showZoom !== false) {
      button("Zoom in", ICONS.zoomIn, () => this.actions.zoomIn());
      button("Zoom out", ICONS.zoomOut, () => this.actions.zoomOut());
    }
    if (o.showFitView !== false) button("Fit view", ICONS.fitView, () => this.actions.fitView({ duration: 300, ...o.fitViewOptions }));
    if (o.showInteractive !== false) {
      button(this.interactive ? "Lock interactivity" : "Unlock interactivity", this.interactive ? ICONS.unlocked : ICONS.locked, () => {
        this.interactive = !this.interactive;
        this.actions.setInteractive(this.interactive);
        this.render();
      }, !this.interactive);
    }
    // Hairlines between buttons, along the panel's direction.
    const buttons = [...this.element.children] as HTMLElement[];
    buttons.forEach((el, i) => {
      if (i > 0) el.style[row ? "borderLeft" : "borderTop"] = "1px solid rgba(15,23,42,0.1)";
    });
  }

  destroy(): void {
    this.element.remove();
  }
}
