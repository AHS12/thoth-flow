/**
 * thoth-flow/element: the `<thoth-flow>` custom element, for Angular, Solid,
 * Lit, plain HTML or any framework without its own wrapper.
 *
 * Importing this entry registers the element. Data goes in as properties
 * (`el.nodes = [...]`); events come out as DOM `CustomEvent`s named after
 * XY Flow's callbacks in kebab case (`nodes-change`, `node-click`, ...), with
 * the callback's arguments in `event.detail`. Light-DOM children are shown in
 * screen space above the canvas; children with `slot="viewport"` pan and zoom
 * with the diagram.
 */
import {
  FLOW_OPTION_KEYS,
  mount,
  panelStyle,
  type FlowCallbacks,
  type FlowEdge,
  type FlowNode,
  type FlowHandle,
  type FlowInstance,
  type FlowOptions,
  type NodeToolbarHandle,
  type NodeToolbarOptions,
  type PanelPosition,
  type Side,
} from "thoth-flow";

/**
 * Callbacks that answer, so they are properties of the element and not events:
 * `onBeforeDelete` (return `false` to cancel, `true` or a subset to delete) and
 * `isValidConnection` (return whether two handles may be connected).
 */
type Answering = "onBeforeDelete" | "isValidConnection";

/** Properties of the element. */
type DataOptions = Omit<FlowOptions, Exclude<keyof FlowCallbacks, Answering>>;

/** Callback name → event name and the names of its arguments in `event.detail`. */
const EVENTS = {
  onNodesChange: ["nodes-change", ["changes"]],
  onEdgesChange: ["edges-change", ["changes"]],
  onSelectionChange: ["selection-change", ["selection"]],
  onConnect: ["connect", ["connection"]],
  onConnectStart: ["connect-start", ["event", "params"]],
  onConnectEnd: ["connect-end", ["event", "state"]],
  onReconnectStart: ["reconnect-start", ["event", "edge", "handleType"]],
  onReconnect: ["reconnect", ["oldEdge", "newConnection"]],
  onReconnectEnd: ["reconnect-end", ["event", "edge", "handleType", "state"]],
  onNodeClick: ["node-click", ["event", "node", "info"]],
  onNodeDoubleClick: ["node-double-click", ["event", "node", "info"]],
  onNodeDragStart: ["node-drag-start", ["event", "node", "nodes"]],
  onNodeDrag: ["node-drag", ["event", "node", "nodes"]],
  onNodeDragStop: ["node-drag-stop", ["event", "node", "nodes"]],
  onNodeMouseEnter: ["node-mouse-enter", ["event", "node", "info"]],
  onNodeMouseMove: ["node-mouse-move", ["event", "node", "info"]],
  onNodeMouseLeave: ["node-mouse-leave", ["event", "node"]],
  onNodeContextMenu: ["node-context-menu", ["event", "node", "info"]],
  onEdgeClick: ["edge-click", ["event", "edge"]],
  onEdgeMouseEnter: ["edge-mouse-enter", ["event", "edge"]],
  onEdgeMouseLeave: ["edge-mouse-leave", ["event", "edge"]],
  onEdgeContextMenu: ["edge-context-menu", ["event", "edge"]],
  onEdgeControlDrag: ["edge-control-drag", ["drag"]],
  onDraw: ["draw", ["stroke"]],
  onPaneClick: ["pane-click", ["event"]],
  onPaneContextMenu: ["pane-context-menu", ["event"]],
  onPaneMouseMove: ["pane-mouse-move", ["event"]],
  onViewportChange: ["viewport-change", ["viewport"]],
  onFrame: ["frame", ["stats"]],
  onInit: ["init", ["instance"]],
  onFallback: ["fallback", ["error"]],
  onError: ["error", ["error"]],
  onNodesDelete: ["nodes-delete", ["nodes"]],
  onEdgesDelete: ["edges-delete", ["edges"]],
  onDelete: ["delete", ["elements"]],
  onInteractiveChange: ["interactive-change", ["interactive"]],
  onHistoryChange: ["history-change", ["state"]],
} as const satisfies Record<Exclude<keyof FlowCallbacks, Answering>, readonly [string, readonly string[]]>;

const DATA_KEYS = [...FLOW_OPTION_KEYS, "defaultNodes", "defaultEdges", "defaultViewport", "fitView", "renderer", "onBeforeDelete", "isValidConnection"] as const satisfies readonly (keyof DataOptions)[];

const STYLE = `:host{display:block;position:relative;}.root{position:absolute;inset:0;}`;

// HTMLElement does not exist during server rendering; the class is only defined in the browser.
const Base: typeof HTMLElement = typeof HTMLElement === "undefined" ? (class {} as typeof HTMLElement) : HTMLElement;

export class ThothFlowElement extends Base {
  private options: DataOptions = { nodeTypes: {}, edgeTypes: {} };
  private handle: FlowHandle | null = null;
  private root: HTMLDivElement | null = null;
  private pending = false;

  /** The canvas's imperative API, or null while it is not mounted. */
  get instance(): FlowInstance | null {
    return this.handle;
  }

  /** Sets several options at once with one update. */
  setOptions(options: Partial<DataOptions>): void {
    this.options = { ...this.options, ...options };
    this.handle?.update(options);
  }

  connectedCallback(): void {
    // Properties set before the element was defined are own properties that hide the accessors.
    for (const key of DATA_KEYS) {
      if (Object.prototype.hasOwnProperty.call(this, key)) {
        const value: unknown = (this as Record<string, unknown>)[key];
        delete (this as Record<string, unknown>)[key];
        this.setOptions({ [key]: value } as Partial<DataOptions>);
      }
    }
    if (!this.shadowRoot) {
      const shadow = this.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = STYLE;
      this.root = document.createElement("div");
      this.root.className = "root";
      shadow.append(style, this.root);
    }
    // Wait a microtask so properties set right after the element is attached are part of the first frame.
    if (this.pending || this.handle) return;
    this.pending = true;
    queueMicrotask(() => {
      this.pending = false;
      if (!this.isConnected || this.handle || !this.root) return;
      this.start(this.root);
    });
  }

  disconnectedCallback(): void {
    this.handle?.destroy();
    this.handle = null;
  }

  private start(root: HTMLDivElement): void {
    const callbacks: Partial<FlowCallbacks> = {};
    for (const [key, [name, argNames]] of Object.entries(EVENTS)) {
      (callbacks as Record<string, (...args: unknown[]) => void>)[key] = (...args: unknown[]) => {
        const detail: Record<string, unknown> = {};
        argNames.forEach((arg, i) => (detail[arg] = args[i]));
        this.dispatchEvent(new CustomEvent(name, { detail, bubbles: false, composed: true }));
      };
    }
    this.handle = mount(root, {
      ...this.options,
      ...callbacks,
      onBeforeDelete: (elements) => this.options.onBeforeDelete?.(elements) ?? true,
      isValidConnection: (connection) => this.options.isValidConnection?.(connection) ?? true,
    });
    const screen = document.createElement("slot");
    const flow = document.createElement("slot");
    flow.name = "viewport";
    flow.style.pointerEvents = "auto";
    this.handle.overlay.append(screen);
    this.handle.viewportLayer.append(flow);
  }
}

type Events = typeof EVENTS;
type CallbackArgs<K extends keyof Events> = Parameters<NonNullable<FlowCallbacks[K]>>;
type Detail<K extends keyof Events> = {
  [I in keyof Events[K][1] & `${number}` as Events[K][1][I] & string]: CallbackArgs<K>[I & keyof CallbackArgs<K>];
};

/** Event name → the `CustomEvent` `<thoth-flow>` dispatches for it. */
export type ThothFlowEventMap = {
  [K in keyof Events as Events[K][0]]: CustomEvent<Detail<K>>;
};

// Declaration merge: the option accessors defined below, and typed events.
/**
 * The element's properties. `nodes` and `edges` always read as arrays: what was set,
 * or, when the flow keeps its own data (`defaultNodes`), the data it holds now.
 */
type ElementProperties = Omit<DataOptions, "nodes" | "edges"> & { nodes: readonly FlowNode[]; edges: readonly FlowEdge[] };

export interface ThothFlowElement extends ElementProperties {
  addEventListener<K extends keyof ThothFlowEventMap>(
    type: K,
    listener: (this: ThothFlowElement, event: ThothFlowEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: (this: HTMLElement, event: HTMLElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof ThothFlowEventMap>(
    type: K,
    listener: (this: ThothFlowElement, event: ThothFlowEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: (this: HTMLElement, event: HTMLElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

for (const key of DATA_KEYS) {
  Object.defineProperty(ThothFlowElement.prototype, key, {
    configurable: true,
    enumerable: true,
    get(this: ThothFlowElement) {
      const self = this as unknown as { options: DataOptions; handle: FlowHandle | null };
      const value = self.options[key];
      if (value !== undefined || (key !== "nodes" && key !== "edges")) return value;
      // Uncontrolled: report the flow's own data, as `nodes` / `edges` did when they were always set.
      if (key === "nodes") return self.handle?.toObject().nodes ?? self.options.defaultNodes ?? [];
      return self.handle?.toObject().edges ?? self.options.defaultEdges ?? [];
    },
    set(this: ThothFlowElement, value: unknown) {
      this.setOptions({ [key]: value } as Partial<DataOptions>);
    },
  });
}

/**
 * `<thoth-flow-panel position="top-right">`: content pinned to a side or corner, like
 * XY Flow's `<Panel>`. Place it as a child of `<thoth-flow>`.
 */
export class ThothFlowPanelElement extends Base {
  static get observedAttributes(): string[] {
    return ["position"];
  }

  connectedCallback(): void {
    this.style.cssText = panelStyle((this.getAttribute("position") ?? undefined) as PanelPosition | undefined);
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.connectedCallback();
  }
}

/**
 * `<thoth-flow-node-toolbar node-id="a">`: content that follows a node, like XY Flow's
 * `<NodeToolbar>`. Attributes: `node-id` (several separated by commas), `position`,
 * `align`, `offset`, and `visible="true|false"` to override the default (shown while
 * that node alone is selected). Place it as a child of `<thoth-flow>`.
 */
export class ThothFlowNodeToolbarElement extends Base {
  static get observedAttributes(): string[] {
    return ["node-id", "position", "align", "offset", "visible"];
  }

  private toolbar: NodeToolbarHandle | null = null;

  private options(): NodeToolbarOptions {
    const visible = this.getAttribute("visible");
    const offset = this.getAttribute("offset");
    return {
      nodeId: (this.getAttribute("node-id") ?? "").split(",").map((id) => id.trim()).filter(Boolean),
      isVisible: visible === null ? undefined : visible !== "false",
      position: (this.getAttribute("position") ?? undefined) as Side | undefined,
      align: (this.getAttribute("align") ?? undefined) as NodeToolbarOptions["align"],
      offset: offset === null ? undefined : Number(offset),
    };
  }

  connectedCallback(): void {
    const flow = this.closest("thoth-flow") as ThothFlowElement | null;
    if (!flow) return;
    const attach = () => {
      const handle = flow.instance as FlowHandle | null;
      if (!handle || !this.isConnected || this.toolbar) return;
      this.toolbar = handle.attachNodeToolbar(this, this.options());
    };
    // The flow starts a microtask after it is attached; wait for it when needed.
    if (flow.instance) attach();
    // "init" fires inside mount(), just before the flow keeps its handle.
    else flow.addEventListener("init", () => queueMicrotask(attach), { once: true });
    queueMicrotask(attach);
  }

  disconnectedCallback(): void {
    this.toolbar?.destroy();
    this.toolbar = null;
  }

  attributeChangedCallback(): void {
    this.toolbar?.update(this.options());
  }
}

if (typeof customElements !== "undefined") {
  if (!customElements.get("thoth-flow")) customElements.define("thoth-flow", ThothFlowElement);
  if (!customElements.get("thoth-flow-panel")) customElements.define("thoth-flow-panel", ThothFlowPanelElement);
  if (!customElements.get("thoth-flow-node-toolbar")) customElements.define("thoth-flow-node-toolbar", ThothFlowNodeToolbarElement);
}

declare global {
  interface HTMLElementTagNameMap {
    "thoth-flow": ThothFlowElement;
    "thoth-flow-panel": ThothFlowPanelElement;
    "thoth-flow-node-toolbar": ThothFlowNodeToolbarElement;
  }
}

export type { FlowInstance, FlowOptions } from "thoth-flow";
