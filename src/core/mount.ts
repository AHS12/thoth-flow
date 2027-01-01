/**
 * `mount()` is the framework-free entry point. It builds the canvas, the
 * flow-space layer and the screen-space overlay inside a container element and
 * returns a handle. Every framework wrapper in this package is a thin layer
 * over it: it forwards props to `update()` and puts its children into
 * `overlay` / `viewportLayer`.
 */
import { Engine, type EngineCallbacks, type KeyCode } from "./engine";
import { Controls, type ControlsOptions } from "./controls";
import { MiniMap, type MiniMapOptions } from "./minimap";
import { applyEdgeChanges, applyNodeChanges } from "./changes";
import { diffById } from "./diff";
import { History, type HistoryOptions, type HistoryState } from "./history";
import { BackgroundPainter, type BackgroundOptions } from "./background";
import { NodeToolbars, panelStyle, type NodeToolbarHandle, type NodeToolbarOptions, type PanelPosition } from "./overlays";
import { spacingOptions } from "./spacing";
import type {
  Connection,
  ConnectionLineStyle,
  CoordinateExtent,
  DrawingOptions,
  EdgePathType,
  FinalConnectionState,
  OnConnectStartParams,
  DeleteElements,
  EdgeChange,
  EdgeControlDrag,
  EdgeRenderers,
  EdgeSpacing,
  FlowEdge,
  FlowInstance,
  FlowNode,
  FrameStats,
  NodeChange,
  NodeHoverInfo,
  NodeRenderers,
  OnBeforeDelete,
  RendererKind,
  SelectionParams,
  Stroke,
  Viewport,
} from "./types";

export type { BackgroundOptions } from "./background";

/** Event callbacks. Names and arguments follow `<ReactFlow>`. */
export interface FlowCallbacks {
  onNodesChange?: ((changes: NodeChange[]) => void) | undefined;
  onEdgesChange?: ((changes: EdgeChange[]) => void) | undefined;
  onSelectionChange?: ((selection: SelectionParams) => void) | undefined;
  onConnect?: ((connection: Connection) => void) | undefined;
  /** A connection is being started from a handle, by dragging or by clicking it. */
  onConnectStart?: ((event: MouseEvent, params: OnConnectStartParams) => void) | undefined;
  /** A connection attempt ended: connected, dropped on empty canvas, or cancelled. */
  onConnectEnd?: ((event: MouseEvent | KeyboardEvent, state: FinalConnectionState) => void) | undefined;
  /**
   * Whether two handles may be connected. Asked when the pointer reaches a new handle,
   * not on every move. Rejected handles do not snap and do not call `onConnect`.
   */
  isValidConnection?: ((connection: Connection) => boolean) | undefined;
  /** The end of an edge was picked up to be moved to another handle. */
  onReconnectStart?: ((event: MouseEvent, edge: FlowEdge, handleType: "source" | "target") => void) | undefined;
  /** An edge end was dropped on a handle: update the edge (`reconnectEdge` does it). */
  onReconnect?: ((oldEdge: FlowEdge, newConnection: Connection) => void) | undefined;
  /** A reconnection ended, on a handle or not; `state.isValid` says whether `onReconnect` ran. */
  onReconnectEnd?: ((event: MouseEvent, edge: FlowEdge, handleType: "source" | "target", state: FinalConnectionState) => void) | undefined;
  /** `info` names the part of the node that was clicked (see `NodeRenderer.hitRegion`). */
  onNodeClick?: ((event: MouseEvent, node: FlowNode, info: NodeHoverInfo) => void) | undefined;
  onNodeDoubleClick?: ((event: MouseEvent, node: FlowNode, info: NodeHoverInfo) => void) | undefined;
  onNodeDragStart?: ((event: MouseEvent, node: FlowNode, nodes: FlowNode[]) => void) | undefined;
  onNodeDrag?: ((event: MouseEvent, node: FlowNode, nodes: FlowNode[]) => void) | undefined;
  onNodeDragStop?: ((event: MouseEvent, node: FlowNode, nodes: FlowNode[]) => void) | undefined;
  onNodeMouseEnter?: ((event: MouseEvent, node: FlowNode, info: NodeHoverInfo) => void) | undefined;
  onNodeMouseMove?: ((event: MouseEvent, node: FlowNode, info: NodeHoverInfo) => void) | undefined;
  onNodeMouseLeave?: ((event: MouseEvent, node: FlowNode) => void) | undefined;
  onNodeContextMenu?: ((event: MouseEvent, node: FlowNode, info: NodeHoverInfo) => void) | undefined;
  onEdgeClick?: ((event: MouseEvent, edge: FlowEdge) => void) | undefined;
  onEdgeMouseEnter?: ((event: MouseEvent, edge: FlowEdge) => void) | undefined;
  onEdgeMouseLeave?: ((event: MouseEvent, edge: FlowEdge) => void) | undefined;
  onEdgeContextMenu?: ((event: MouseEvent, edge: FlowEdge) => void) | undefined;
  /** Drag of a control point declared by an edge renderer's `controls`. */
  onEdgeControlDrag?: ((drag: EdgeControlDrag) => void) | undefined;
  /** A stroke drawn with the pen of the `drawing` option: add it with `strokeToNode`, or make your own node. */
  onDraw?: ((stroke: Stroke) => void) | undefined;
  onPaneClick?: ((event: MouseEvent) => void) | undefined;
  onPaneContextMenu?: ((event: MouseEvent) => void) | undefined;
  onPaneMouseMove?: ((event: MouseEvent) => void) | undefined;
  onViewportChange?: ((viewport: Viewport) => void) | undefined;
  /** Called after every rendered frame. */
  onFrame?: ((stats: FrameStats) => void) | undefined;
  /** Called once, when the canvas is ready. */
  onInit?: ((instance: FlowInstance) => void) | undefined;
  /**
   * Runs before the Delete key or `deleteElements` removes anything. Return `false`
   * to cancel, `true` to go ahead, or the subset to delete. May return a promise.
   */
  onBeforeDelete?: OnBeforeDelete | undefined;
  onNodesDelete?: ((nodes: FlowNode[]) => void) | undefined;
  onEdgesDelete?: ((edges: FlowEdge[]) => void) | undefined;
  onDelete?: ((elements: DeleteElements) => void) | undefined;
  /** Whether undo and redo have anything to do changed; for toolbar buttons. */
  onHistoryChange?: ((state: HistoryState) => void) | undefined;
  /** The controls panel's lock button was pressed; `interactive` is the new state. */
  onInteractiveChange?: ((interactive: boolean) => void) | undefined;
  /**
   * WebGL2 could not start (or its context was lost and did not come back),
   * so the canvas switched to the Canvas 2D fallback. Everything keeps
   * working, only slower. `error` says why the GPU path was given up.
   */
  onFallback?: ((error: Error) => void) | undefined;
  /**
   * The canvas cannot draw at all: neither WebGL2 nor the Canvas 2D fallback
   * could start. Use it to show something else instead.
   *
   * Also called with an `ImageError` when a picture drawn with `painter.image()` fails to
   * load or may not be read (another site without CORS headers). The canvas keeps working
   * then, and shows the placeholder: check `error.name === "ImageError"`.
   */
  onError?: ((error: Error) => void) | undefined;
}

/** Everything `mount()` and the framework components accept. */
export interface FlowOptions extends FlowCallbacks {
  /**
   * The nodes to show (controlled: apply `onNodesChange` and pass the new array back).
   * Leave it out to let the flow keep its own nodes, starting from `defaultNodes`.
   */
  nodes?: readonly FlowNode[] | undefined;
  /** The edges to show; leave it out to let the flow keep its own, starting from `defaultEdges`. */
  edges?: readonly FlowEdge[] | undefined;
  /** Starting nodes when `nodes` is not given: the flow then applies its own changes. Read once. */
  defaultNodes?: readonly FlowNode[] | undefined;
  /** Starting edges when `edges` is not given. Read once. */
  defaultEdges?: readonly FlowEdge[] | undefined;
  nodeTypes: NodeRenderers;
  /** `default` is used for edges without a matching type. */
  edgeTypes: EdgeRenderers;
  /** Read once, at mount. */
  defaultViewport?: Viewport | undefined;
  /**
   * Controlled viewport. Whenever this value changes, the canvas moves there. In between,
   * the user can still pan and zoom and `onViewportChange` reports it, so the view never
   * lags behind the pointer waiting for the host. Also used as the starting viewport.
   */
  viewport?: Viewport | undefined;
  /**
   * Where nodes may be dragged or resized to, as `[[left, top], [right, bottom]]` in flow
   * units, or "viewport" to keep them inside the visible part of the canvas.
   */
  nodeExtent?: CoordinateExtent | "viewport" | undefined;
  /** Where the view may pan to, as `[[left, top], [right, bottom]]` in flow units. */
  translateExtent?: CoordinateExtent | undefined;
  /** Fit all nodes at mount when no `defaultViewport` is given. Default true. Read once. */
  fitView?: boolean | undefined;
  minZoom?: number | undefined;
  maxZoom?: number | undefined;
  panOnDrag?: boolean | undefined;
  selectionOnDrag?: boolean | undefined;
  nodesDraggable?: boolean | undefined;
  nodesConnectable?: boolean | undefined;
  elementsSelectable?: boolean | undefined;
  zoomOnDoubleClick?: boolean | undefined;
  /** Wheel zooms the canvas (default). When false the page scrolls instead; pinch still zooms. */
  zoomOnScroll?: boolean | undefined;
  snapToGrid?: boolean | undefined;
  snapGrid?: readonly [number, number] | undefined;
  connectionRadius?: number | undefined;
  /** "strict" (default): sources connect to targets. "loose": any handle to any other handle. */
  connectionMode?: "strict" | "loose" | undefined;
  /** Click a handle, then another, to connect them. Default true. Escape cancels. */
  connectOnClick?: boolean | undefined;
  /** Path of the line drawn while connecting. Default "smoothstep". */
  connectionLineType?: EdgePathType | undefined;
  connectionLineStyle?: ConnectionLineStyle | undefined;
  /**
   * Edge ends can be dragged to other handles. Default false, so existing apps see no
   * change; each edge's `reconnectable` overrides it.
   */
  edgesReconnectable?: boolean | undefined;
  /** How close (px) a press must be to an edge end to pick it up. Default 10. */
  reconnectRadius?: number | undefined;
  /**
   * Undo and redo, off by default: `true` or `{ limit, mergeMs }`. Records content changes
   * from any source (selection and viewport are never steps) and adds the undo / redo keys
   * and the instance's `undo()`, `redo()`, `batch()`. A Thoth Flow extension.
   */
  history?: boolean | HistoryOptions | undefined;
  /** Default "Mod+z" while `history` is on ("Mod" is Ctrl, or Cmd on a Mac); null turns it off. */
  undoKeyCode?: KeyCode | null | undefined;
  /** Default ["Mod+Shift+z", "Mod+y"] while `history` is on; null turns it off. */
  redoKeyCode?: KeyCode | null | undefined;
  /** Draw selected edges above the nodes. Default false. */
  elevateEdgesOnSelect?: boolean | undefined;
  /** Draw selected and dragged nodes above the other nodes. Default true. */
  elevateNodesOnSelect?: boolean | undefined;
  /**
   * "props" (default) mirrors XY Flow: `node.selected` is the source of truth
   * and `select` changes are emitted. "internal" keeps the selection inside
   * the canvas and reports it only via `onSelectionChange`, so selecting
   * never touches your node array.
   */
  selectionMode?: "props" | "internal" | undefined;
  /** "full" (default): the selection box must contain a node. "partial": touching it is enough. */
  boxSelectionMode?: "full" | "partial" | undefined;
  /** Pointer travel in px before pressing a node turns into a drag. Default 3. */
  nodeDragThreshold?: number | undefined;
  /** Scroll the view when a dragged node nears the canvas edge. Default true. */
  autoPanOnNodeDrag?: boolean | undefined;
  /** Scroll the view when a connection being drawn nears the canvas edge. Default true. */
  autoPanOnConnect?: boolean | undefined;
  /** Scroll the view when the selection box nears the canvas edge. Default true. */
  autoPanOnSelect?: boolean | undefined;
  /** Fastest auto-pan in px per frame. Default 15. */
  autoPanSpeed?: number | undefined;
  /** Wheel and two-finger trackpad scroll pan the view; pinch still zooms. Default false. */
  panOnScroll?: boolean | undefined;
  /** Default "free". */
  panOnScrollMode?: "free" | "vertical" | "horizontal" | undefined;
  /** Default 0.5. */
  panOnScrollSpeed?: number | undefined;
  /** Trackpad pinch zooms. Default true. */
  zoomOnPinch?: boolean | undefined;
  /** Held while dragging to draw a selection box. Default "Shift"; null turns it off. */
  selectionKeyCode?: KeyCode | null | undefined;
  /** Held while clicking to add to the selection. Default ["Meta", "Control"]. */
  multiSelectionKeyCode?: KeyCode | null | undefined;
  /** Held while dragging to pan anywhere. Default "Space". */
  panActivationKeyCode?: KeyCode | null | undefined;
  /** Held to zoom with the wheel when wheel zoom is off. Default ["Meta", "Control"]. */
  zoomActivationKeyCode?: KeyCode | null | undefined;
  /**
   * Deletes the selected nodes and edges. Default ["Backspace", "Delete"]; null turns
   * it off. Only acts after a press inside this canvas and never while typing in a field.
   */
  deleteKeyCode?: KeyCode | null | undefined;
  /** Edge labels and renderer decorations are skipped below this zoom. Default 0.3. */
  edgeLabelMinZoom?: number | undefined;
  /**
   * Keeps edges apart: `parallel` for edges joining the same nodes, `distribute` for edges
   * sharing a side of a node, `nodeClearance` for the gap to the nodes a step edge passes.
   * Off by default. A Thoth Flow extension.
   */
  edgeSpacing?: EdgeSpacing | undefined;
  /**
   * Draw on the canvas by hand with a mouse, pen or finger, or erase. Off (null) by default.
   * While it is on, dragging draws instead of panning or moving nodes; Space, the middle
   * button, the wheel and two fingers still move the view. A Thoth Flow extension.
   */
  drawing?: DrawingOptions | null | undefined;
  /**
   * Pattern behind the canvas: dots (default), lines or crosses; pass an array to stack
   * several (for example a fine and a coarse grid). `null` or omitted draws none.
   */
  background?: BackgroundOptions | readonly BackgroundOptions[] | null | undefined;
  /**
   * "webgl2" (default) draws on the GPU and falls back to Canvas 2D by itself
   * when WebGL2 is unavailable. "canvas2d" forces the CPU fallback, for
   * testing or to compare. Read once, at mount.
   */
  renderer?: RendererKind | undefined;
  /**
   * Shows a minimap in a corner: `true` for the defaults, or options to place
   * and style it. Off by default. Can be switched on and off at any time.
   */
  minimap?: boolean | MiniMapOptions | undefined;
  /**
   * Shows zoom, fit view and lock buttons in a corner (XY Flow's `<Controls>`):
   * `true` for the defaults, or options. Off by default.
   */
  controls?: boolean | ControlsOptions | undefined;
}

export interface FlowHandle extends FlowInstance {
  /** The element `mount()` created inside the container. */
  readonly element: HTMLDivElement;
  /** Screen-space layer above the canvas, for toolbars, panels and the like. */
  readonly overlay: HTMLDivElement;
  /** Flow-space layer: its content pans and zooms with the diagram. */
  readonly viewportLayer: HTMLDivElement;
  /** False when nothing could start; `onError` has been called. */
  readonly ready: boolean;
  /** "webgl2", "canvas2d" after a fallback, or null when nothing could start. */
  readonly renderer: RendererKind | null;
  /**
   * Keeps `element` (already in the overlay or anywhere inside the flow) next to a node,
   * as XY Flow's `<NodeToolbar>` does. Framework wrappers use it for their `NodeToolbar`.
   */
  attachNodeToolbar(element: HTMLElement, options: NodeToolbarOptions): NodeToolbarHandle;
  /** Merges new options in. Pass only what changed. */
  update(options: Partial<FlowOptions>): void;
  /** Stops drawing, frees GPU memory and removes the created elements. */
  destroy(): void;
}

/**
 * Every option `update()` reacts to, for wrapper authors: forward these when
 * they change. `defaultViewport`, `fitView` and `renderer` are read once at mount.
 */
export const FLOW_OPTION_KEYS = [
  "nodes",
  "viewport",
  "nodeExtent",
  "translateExtent",
  "edges",
  "nodeTypes",
  "edgeTypes",
  "minZoom",
  "maxZoom",
  "panOnDrag",
  "selectionOnDrag",
  "nodesDraggable",
  "nodesConnectable",
  "elementsSelectable",
  "zoomOnDoubleClick",
  "zoomOnScroll",
  "snapToGrid",
  "snapGrid",
  "connectionRadius",
  "connectionLineStyle",
  "connectionLineType",
  "connectOnClick",
  "connectionMode",
  "history",
  "undoKeyCode",
  "redoKeyCode",
  "elevateEdgesOnSelect",
  "elevateNodesOnSelect",
  "edgesReconnectable",
  "reconnectRadius",
  "selectionMode",
  "boxSelectionMode",
  "nodeDragThreshold",
  "autoPanOnNodeDrag",
  "autoPanOnConnect",
  "autoPanOnSelect",
  "autoPanSpeed",
  "panOnScroll",
  "panOnScrollMode",
  "panOnScrollSpeed",
  "zoomOnPinch",
  "selectionKeyCode",
  "multiSelectionKeyCode",
  "panActivationKeyCode",
  "zoomActivationKeyCode",
  "deleteKeyCode",
  "edgeLabelMinZoom",
  "edgeSpacing",
  "drawing",
  "background",
  "minimap",
  "controls",
] as const satisfies readonly (keyof FlowOptions)[];

/** Every callback `mount()` accepts, for wrapper authors. */
export const FLOW_CALLBACK_KEYS = [
  "onNodesChange",
  "onEdgesChange",
  "onSelectionChange",
  "onConnect",
  "onConnectStart",
  "onConnectEnd",
  "isValidConnection",
  "onReconnectStart",
  "onReconnect",
  "onReconnectEnd",
  "onNodeClick",
  "onNodeDoubleClick",
  "onNodeDragStart",
  "onNodeDrag",
  "onNodeDragStop",
  "onNodeMouseEnter",
  "onNodeMouseMove",
  "onNodeMouseLeave",
  "onNodeContextMenu",
  "onEdgeClick",
  "onEdgeMouseEnter",
  "onEdgeMouseLeave",
  "onEdgeContextMenu",
  "onEdgeControlDrag",
  "onDraw",
  "onPaneClick",
  "onPaneContextMenu",
  "onPaneMouseMove",
  "onViewportChange",
  "onFrame",
  "onInit",
  "onFallback",
  "onError",
  "onBeforeDelete",
  "onNodesDelete",
  "onEdgesDelete",
  "onDelete",
  "onInteractiveChange",
  "onHistoryChange",
] as const satisfies readonly (keyof FlowCallbacks)[];

const CONTEXT_RESTORE_GRACE_MS = 4000;
const NO_STATS: FrameStats = { frameMs: 0, instances: 0, drawCalls: 0, visibleNodes: 0, visibleEdges: 0, totalNodes: 0, totalEdges: 0, renderer: "webgl2" };
const ORIGIN: Viewport = { x: 0, y: 0, zoom: 1 };

const ENGINE_OPTION_KEYS = [
  "nodeExtent",
  "translateExtent",
  "minZoom",
  "maxZoom",
  "panOnDrag",
  "selectionOnDrag",
  "nodesDraggable",
  "nodesConnectable",
  "elementsSelectable",
  "zoomOnDoubleClick",
  "zoomOnScroll",
  "snapToGrid",
  "snapGrid",
  "connectionRadius",
  "connectionLineStyle",
  "connectionLineType",
  "connectOnClick",
  "connectionMode",
  "history",
  "undoKeyCode",
  "redoKeyCode",
  "elevateEdgesOnSelect",
  "elevateNodesOnSelect",
  "edgesReconnectable",
  "reconnectRadius",
  "selectionMode",
  "boxSelectionMode",
  "nodeDragThreshold",
  "autoPanOnNodeDrag",
  "autoPanOnConnect",
  "autoPanOnSelect",
  "autoPanSpeed",
  "panOnScroll",
  "panOnScrollMode",
  "panOnScrollSpeed",
  "zoomOnPinch",
  "selectionKeyCode",
  "multiSelectionKeyCode",
  "panActivationKeyCode",
  "zoomActivationKeyCode",
  "deleteKeyCode",
  "edgeLabelMinZoom",
  "edgeSpacing",
  "drawing",
] as const satisfies readonly (keyof FlowOptions)[];

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

/**
 * Creates a Thoth Flow canvas inside `container`. The container should have a
 * size; the canvas fills it and follows its size changes.
 */
export function mount(container: HTMLElement, initial: FlowOptions): FlowHandle {
  let current: FlowOptions = { ...initial };
  const p = () => current;

  const element = document.createElement("div");
  element.className = "thoth-flow";
  element.style.cssText = "position:relative;width:100%;height:100%;overflow:hidden;";

  const createCanvas = () => {
    const created = document.createElement("canvas");
    created.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;";
    return created;
  };
  let canvas = createCanvas();

  // Flow-space layer: its transform follows the viewport every frame.
  const viewportLayer = document.createElement("div");
  viewportLayer.className = "thoth-flow__viewport";
  viewportLayer.style.cssText = "position:absolute;top:0;left:0;width:0;height:0;transform-origin:0 0;pointer-events:none;";

  const overlay = document.createElement("div");
  overlay.className = "thoth-flow__overlay";
  overlay.style.cssText = "position:absolute;inset:0;pointer-events:none;";

  element.append(canvas, viewportLayer, overlay);
  container.append(element);

  let engine: Engine | null = null;
  // Uncontrolled: without `nodes` / `edges` the flow keeps the arrays itself and applies its own changes.
  let ownNodes: readonly FlowNode[] | null = current.nodes === undefined ? (current.defaultNodes ?? []) : null;
  let ownEdges: readonly FlowEdge[] | null = current.edges === undefined ? (current.defaultEdges ?? []) : null;
  const nodesNow = (): readonly FlowNode[] => ownNodes ?? current.nodes ?? [];
  const edgesNow = (): readonly FlowEdge[] => ownEdges ?? current.edges ?? [];
  let lostTimer: ReturnType<typeof setTimeout> | null = null;
  let destroyed = false;
  let minimap: MiniMap | null = null;
  let controls: Controls | null = null;
  /** Set by the controls panel's lock button: dragging, connecting and selecting are off. */
  let locked = false;

  /** Creates, restyles or removes the minimap to match the `minimap` option. */
  const syncMiniMap = () => {
    const option = current.minimap;
    if (!option) {
      minimap?.destroy();
      minimap = null;
      return;
    }
    const settings: MiniMapOptions = option === true ? {} : option;
    if (minimap) minimap.setOptions(settings);
    else minimap = new MiniMap(element, () => engine, settings);
  };

  /** Creates, restyles or removes the controls panel to match the `controls` option. */
  const syncControls = () => {
    const option = current.controls;
    if (!option) {
      controls?.destroy();
      controls = null;
      return;
    }
    const settings: ControlsOptions = option === true ? {} : option;
    if (controls) {
      controls.setOptions(settings);
      return;
    }
    controls = new Controls(
      element,
      {
        zoomIn: () => engine?.zoomIn(),
        zoomOut: () => engine?.zoomOut(),
        fitView: (options) => engine?.fitView(options),
        setInteractive: (interactive) => {
          locked = !interactive;
          engine?.setOptions(engineOptions(current));
          p().onInteractiveChange?.(interactive);
        },
      },
      settings,
      !locked,
    );
  };

  const background = new BackgroundPainter(element);
  const toolbars = new NodeToolbars(() => engine);
  const paintBackground = (viewport: Viewport) => background.paint(p().background, viewport);

  const engineOptions = (o: FlowOptions) => ({
    minZoom: o.minZoom ?? 0.01,
    maxZoom: o.maxZoom ?? 2,
    panOnDrag: o.panOnDrag ?? true,
    selectionOnDrag: o.selectionOnDrag ?? false,
    nodesDraggable: !locked && (o.nodesDraggable ?? true),
    nodesConnectable: !locked && (o.nodesConnectable ?? true),
    elementsSelectable: !locked && (o.elementsSelectable ?? true),
    zoomOnDoubleClick: o.zoomOnDoubleClick ?? true,
    zoomOnScroll: o.zoomOnScroll ?? true,
    connectionRadius: o.connectionRadius ?? 20,
    selectionMode: o.selectionMode ?? "props",
    snapGrid: o.snapToGrid ? (o.snapGrid ?? ([15, 15] as const)) : null,
    boxSelectionMode: o.boxSelectionMode ?? "full",
    nodeDragThreshold: o.nodeDragThreshold ?? 3,
    autoPanOnNodeDrag: o.autoPanOnNodeDrag ?? true,
    autoPanOnConnect: o.autoPanOnConnect ?? true,
    autoPanOnSelect: o.autoPanOnSelect ?? true,
    autoPanSpeed: o.autoPanSpeed ?? 15,
    panOnScroll: o.panOnScroll ?? false,
    panOnScrollMode: o.panOnScrollMode ?? "free",
    panOnScrollSpeed: o.panOnScrollSpeed ?? 0.5,
    zoomOnPinch: o.zoomOnPinch ?? true,
    // `undefined` means the default; `null` switches the key off.
    selectionKeyCode: o.selectionKeyCode === undefined ? "Shift" : o.selectionKeyCode,
    multiSelectionKeyCode: o.multiSelectionKeyCode === undefined ? ["Meta", "Control"] : o.multiSelectionKeyCode,
    panActivationKeyCode: o.panActivationKeyCode === undefined ? "Space" : o.panActivationKeyCode,
    zoomActivationKeyCode: o.zoomActivationKeyCode === undefined ? ["Meta", "Control"] : o.zoomActivationKeyCode,
    deleteKeyCode: o.deleteKeyCode === undefined ? ["Backspace", "Delete"] : o.deleteKeyCode,
    edgeLabelMinZoom: o.edgeLabelMinZoom ?? 0.3,
    connectionMode: o.connectionMode ?? "strict",
    connectOnClick: o.connectOnClick ?? true,
    connectionLineType: o.connectionLineType ?? "smoothstep",
    connectionLineStyle: o.connectionLineStyle ?? null,
    edgesReconnectable: o.edgesReconnectable ?? false,
    reconnectRadius: o.reconnectRadius ?? 10,
    elevateEdgesOnSelect: o.elevateEdgesOnSelect ?? false,
    elevateNodesOnSelect: o.elevateNodesOnSelect ?? true,
    // The keys only exist while history is on.
    undoKeyCode: !o.history ? null : o.undoKeyCode === undefined ? "Mod+z" : o.undoKeyCode,
    redoKeyCode: !o.history ? null : o.redoKeyCode === undefined ? ["Mod+Shift+z", "Mod+y"] : o.redoKeyCode,
    nodeExtent: o.nodeExtent ?? null,
    translateExtent: o.translateExtent ?? null,
    edgeSpacing: spacingOptions(o.edgeSpacing),
    drawing: locked ? null : (o.drawing ?? null),
  });

  const callbacks: EngineCallbacks = {
    onNodesChange: (changes) => {
      if (ownNodes) {
        ownNodes = applyNodeChanges(changes, ownNodes);
        history?.observeNodes(ownNodes);
        engine?.setNodes(ownNodes);
      }
      p().onNodesChange?.(changes);
    },
    onEdgesChange: (changes) => {
      if (ownEdges) {
        ownEdges = applyEdgeChanges(changes, ownEdges);
        history?.observeEdges(ownEdges);
        engine?.setEdges(ownEdges);
      }
      p().onEdgesChange?.(changes);
    },
    onSelectionChange: (selection) => p().onSelectionChange?.(selection),
    onConnect: (connection) => p().onConnect?.(connection),
    onConnectStart: (event, params) => p().onConnectStart?.(event, params),
    onConnectEnd: (event, state) => p().onConnectEnd?.(event, state),
    // Wrappers forward every callback, so "no answer" must mean "allowed".
    isValidConnection: (connection) => p().isValidConnection?.(connection) ?? true,
    onReconnectStart: (event, edge, handleType) => p().onReconnectStart?.(event, edge, handleType),
    onReconnect: (oldEdge, connection) => p().onReconnect?.(oldEdge, connection),
    onReconnectEnd: (event, edge, handleType, state) => p().onReconnectEnd?.(event, edge, handleType, state),
    onNodeClick: (event, node, info) => p().onNodeClick?.(event, node, info),
    onNodeDoubleClick: (event, node, info) => p().onNodeDoubleClick?.(event, node, info),
    onNodeDragStart: (event, node, all) => p().onNodeDragStart?.(event, node, all),
    onNodeDrag: (event, node, all) => p().onNodeDrag?.(event, node, all),
    onNodeDragStop: (event, node, all) => p().onNodeDragStop?.(event, node, all),
    onNodeMouseEnter: (event, node, info) => p().onNodeMouseEnter?.(event, node, info),
    onNodeMouseMove: (event, node, info) => p().onNodeMouseMove?.(event, node, info),
    onNodeMouseLeave: (event, node) => p().onNodeMouseLeave?.(event, node),
    onNodeContextMenu: (event, node, info) => p().onNodeContextMenu?.(event, node, info),
    onEdgeClick: (event, edge) => p().onEdgeClick?.(event, edge),
    onEdgeMouseEnter: (event, edge) => p().onEdgeMouseEnter?.(event, edge),
    onEdgeMouseLeave: (event, edge) => p().onEdgeMouseLeave?.(event, edge),
    onEdgeContextMenu: (event, edge) => p().onEdgeContextMenu?.(event, edge),
    onEdgeControlDrag: (drag) => p().onEdgeControlDrag?.(drag),
    onDraw: (stroke) => p().onDraw?.(stroke),
    onStep: () => history?.step(),
    onPaneClick: (event) => p().onPaneClick?.(event),
    onPaneContextMenu: (event) => p().onPaneContextMenu?.(event),
    onPaneMouseMove: (event) => p().onPaneMouseMove?.(event),
    onViewportChange: (viewport) => p().onViewportChange?.(viewport),
    onBeforeDelete: (elements) => {
      const before = p().onBeforeDelete;
      return before ? before(elements) : true;
    },
    onNodesDelete: (nodes) => p().onNodesDelete?.(nodes),
    onEdgesDelete: (edges) => p().onEdgesDelete?.(edges),
    onDelete: (elements) => p().onDelete?.(elements),
    onImageError: (error) => p().onError?.(error),
    onRendererFailed: (error) => fallBack(error),
    // Keyboard undo follows the lock: a locked canvas does not change its data from the keyboard.
    onUndo: () => {
      if (!locked) history?.undo();
    },
    onRedo: () => {
      if (!locked) history?.redo();
    },
    // A lost context normally returns within moments; if it does not, carry on with Canvas 2D.
    onContextLost: () => {
      if (lostTimer) clearTimeout(lostTimer);
      lostTimer = setTimeout(() => {
        lostTimer = null;
        fallBack(new Error("thoth-flow: the WebGL context was lost and not restored"));
      }, CONTEXT_RESTORE_GRACE_MS);
    },
    onContextRestored: () => {
      if (lostTimer) clearTimeout(lostTimer);
      lostTimer = null;
    },
    onFrame: (viewport, stats) => {
      paintBackground(viewport);
      // Keep flow-space DOM locked to the canvas, on the same pixel grid.
      const dpr = window.devicePixelRatio || 1;
      viewportLayer.style.transform = `translate(${Math.round(viewport.x * dpr) / dpr}px, ${Math.round(viewport.y * dpr) / dpr}px) scale(${viewport.zoom})`;
      minimap?.draw();
      if (toolbars.size) toolbars.draw();
      p().onFrame?.(stats);
    },
  };

  type Job<T> = (items: T[]) => T[];
  let nodeJobs: Job<FlowNode>[] = [];
  let edgeJobs: Job<FlowEdge>[] = [];
  let flushQueued = false;

  /**
   * Runs the data helpers' queued updates. Every call in one task is applied in one go,
   * so a loop of `updateNode` calls rebuilds the canvas's index once, and the result
   * reaches the host as `add` / `replace` / `remove` changes like any other edit.
   */
  const flushJobs = () => {
    flushQueued = false;
    if (destroyed) return;
    if (nodeJobs.length) {
      const jobs = nodeJobs;
      nodeJobs = [];
      const before = nodesNow();
      let after = before.slice();
      for (const job of jobs) after = job(after);
      const changes = diffById(before, after);
      if (changes.length) callbacks.onNodesChange?.(changes);
    }
    if (edgeJobs.length) {
      const jobs = edgeJobs;
      edgeJobs = [];
      const before = edgesNow();
      let after = before.slice();
      for (const job of jobs) after = job(after);
      const changes = diffById(before, after);
      if (changes.length) callbacks.onEdgesChange?.(changes);
    }
  };
  const queueNodes = (job: Job<FlowNode>) => {
    nodeJobs.push(job);
    if (!flushQueued) {
      flushQueued = true;
      queueMicrotask(flushJobs);
    }
  };
  const queueEdges = (job: Job<FlowEdge>) => {
    edgeJobs.push(job);
    if (!flushQueued) {
      flushQueued = true;
      queueMicrotask(flushJobs);
    }
  };
  /** Applies a partial update (or replacement) to the element with this id. */
  const patch = <T extends { id: string }>(items: T[], id: string, make: (item: T) => T): T[] =>
    items.map((item) => (item.id === id ? make(item) : item));

  let history: History | null = null;
  /** Starts, retunes or stops undo / redo to match the `history` option. */
  const syncHistory = () => {
    const option = current.history;
    if (!option) {
      if (history) {
        history.destroy();
        history = null;
        p().onHistoryChange?.({ canUndo: false, canRedo: false });
      }
      return;
    }
    const settings: HistoryOptions = option === true ? {} : option;
    if (history) {
      history.setOptions(settings);
      return;
    }
    history = new History(
      nodesNow(),
      edgesNow(),
      settings,
      (nodeChanges, edgeChanges) => {
        if (nodeChanges.length) callbacks.onNodesChange?.(nodeChanges);
        if (edgeChanges.length) callbacks.onEdgesChange?.(edgeChanges);
      },
      (state) => p().onHistoryChange?.(state),
    );
  };

  const requireEngine = (): Engine => {
    if (!engine) throw new Error("thoth-flow: the canvas is not running");
    return engine;
  };

  const handle: FlowHandle = {
    element,
    overlay,
    viewportLayer,
    get ready() {
      return engine !== null;
    },
    get renderer() {
      return engine?.renderer ?? null;
    },
    getNodes: () => engine?.getNodes() ?? [],
    getNode: (id) => engine?.getNode(id),
    getEdges: () => engine?.getEdges() ?? [],
    getEdge: (id) => engine?.getEdge(id),
    getViewport: () => engine?.getViewport() ?? ORIGIN,
    getZoom: () => engine?.getViewport().zoom ?? 1,
    setViewport: (viewport, options) => engine?.setViewport(viewport, options),
    fitView: (options) => engine?.fitView(options),
    setCenter: (x, y, options) => engine?.setCenter(x, y, options),
    fitBounds: (bounds, options) => engine?.fitBounds(bounds, options),
    getNodesBounds: (nodes) => engine?.getNodesBounds(nodes) ?? null,
    deleteElements: (elements) => engine?.deleteElements(elements) ?? Promise.resolve({ deletedNodes: [], deletedEdges: [] }),
    getIntersectingNodes: (node, partially) => engine?.getIntersectingNodes(node, partially) ?? [],
    isNodeIntersecting: (node, area, partially) => engine?.isNodeIntersecting(node, area, partially) ?? false,
    zoomIn: (options) => engine?.zoomIn(options),
    zoomOut: (options) => engine?.zoomOut(options),
    zoomTo: (zoom, options) => engine?.zoomTo(zoom, options),
    screenToFlowPosition: (point) => engine?.screenToFlowPosition(point) ?? point,
    flowToScreenPosition: (point) => engine?.flowToScreenPosition(point) ?? point,
    setSelection: (selection) => engine?.setSelection(selection),
    getSelection: () => engine?.getSelection() ?? { nodes: [], edges: [] },
    setNodePositionOverrides: (positions) => engine?.setNodePositionOverrides(positions),
    toPng: (options) => requireEngine().toPng(options),
    toSvg: (options) => requireEngine().toSvg(options),
    loadImages: () => engine?.loadImages() ?? Promise.resolve(),
    setNodes: (payload) => queueNodes(typeof payload === "function" ? payload : () => [...payload]),
    setEdges: (payload) => queueEdges(typeof payload === "function" ? payload : () => [...payload]),
    addNodes: (payload) => queueNodes((ns) => ns.concat(payload)),
    addEdges: (payload) => queueEdges((es) => es.concat(payload)),
    updateNode: (id, update, options) =>
      queueNodes((ns) =>
        patch(ns, id, (node) => {
          const next = typeof update === "function" ? update(node) : update;
          return options?.replace ? ({ ...next, id } as FlowNode) : { ...node, ...next };
        }),
      ),
    updateNodeData: (id, update, options) =>
      queueNodes((ns) =>
        patch(ns, id, (node) => {
          const next = typeof update === "function" ? update(node) : update;
          return { ...node, data: options?.replace ? next : { ...node.data, ...next } };
        }),
      ),
    updateEdge: (id, update, options) =>
      queueEdges((es) =>
        patch(es, id, (edge) => {
          const next = typeof update === "function" ? update(edge) : update;
          return options?.replace ? ({ ...next, id } as FlowEdge) : { ...edge, ...next };
        }),
      ),
    updateEdgeData: (id, update, options) =>
      queueEdges((es) =>
        patch(es, id, (edge) => {
          const next = typeof update === "function" ? update(edge) : update;
          return { ...edge, data: options?.replace ? next : { ...edge.data, ...next } };
        }),
      ),
    attachNodeToolbar: (el, options) => toolbars.attach(el, options),
    undo: () => history?.undo() ?? false,
    redo: () => history?.redo() ?? false,
    canUndo: () => history?.canUndo() ?? false,
    canRedo: () => history?.canRedo() ?? false,
    clearHistory: () => history?.clear(),
    batch: (fn) => {
      if (history) history.batch(fn, flushJobs);
      else {
        fn();
        flushJobs();
      }
    },
    toObject: () => ({ nodes: engine?.getNodes() ?? [...nodesNow()], edges: [...edgesNow()], viewport: engine?.getViewport() ?? ORIGIN }),
    redraw: () => engine?.requestRender(),
    getStats: () => engine?.getStats() ?? NO_STATS,
    getRenderer: () => engine?.renderer ?? null,

    update(next) {
      if (destroyed) return;
      const prev = current;
      current = { ...prev, ...next };
      if (!engine) return;
      if (current.nodeTypes !== prev.nodeTypes || current.edgeTypes !== prev.edgeTypes) {
        engine.setRenderers(current.nodeTypes, current.edgeTypes);
      }
      // Passing `nodes` (or `edges`) at any point makes them controlled from then on.
      if (current.history !== prev.history) syncHistory();
      if (current.nodes !== prev.nodes && current.nodes !== undefined) {
        ownNodes = null;
        history?.observeNodes(current.nodes);
        engine.setNodes(current.nodes);
      }
      if (current.edges !== prev.edges && current.edges !== undefined) {
        ownEdges = null;
        history?.observeEdges(current.edges);
        engine.setEdges(current.edges);
      }
      if (ENGINE_OPTION_KEYS.some((key) => current[key] !== prev[key])) {
        engine.setOptions(engineOptions(current));
      }
      // A controlled viewport is applied when it changes; the host echoing back what the canvas reported is a no-op.
      const view = current.viewport;
      if (view && (!prev.viewport || view.x !== prev.viewport.x || view.y !== prev.viewport.y || view.zoom !== prev.viewport.zoom)) {
        const shown = engine.getViewport();
        if (view.x !== shown.x || view.y !== shown.y || view.zoom !== shown.zoom) engine.setViewport(view);
      }
      if (current.background !== prev.background) engine.requestRender();
      if (current.minimap !== prev.minimap) syncMiniMap();
      if (current.controls !== prev.controls) syncControls();
    },

    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (lostTimer) clearTimeout(lostTimer);
      history?.destroy();
      history = null;
      // mount() created this canvas and it is about to be removed, so give the GPU context back now.
      engine?.destroy({ releaseContext: true });
      engine = null;
      minimap?.destroy();
      minimap = null;
      controls?.destroy();
      controls = null;
      element.remove();
    },
  };

  /** Hands the current data and options to a freshly created engine. */
  const configure = (created: Engine) => {
    created.setCallbacks(callbacks);
    created.setOptions(engineOptions(current));
    created.setRenderers(current.nodeTypes, current.edgeTypes);
    created.setNodes(nodesNow());
    created.setEdges(edgesNow());
  };

  /**
   * Switches to the Canvas 2D fallback. A canvas element keeps the first kind
   * of context it was asked for, so the fallback always gets a new element.
   */
  const fallBack = (reason: Error): boolean => {
    if (destroyed) return false;
    const previous = engine;
    const viewport = previous?.getViewport();
    const selection = previous?.getSelection();
    previous?.destroy({ releaseContext: true });
    engine = null;
    const replacement = createCanvas();
    canvas.replaceWith(replacement);
    canvas = replacement;
    let created: Engine;
    try {
      created = new Engine(canvas, { renderer: "canvas2d" });
    } catch (error) {
      queueMicrotask(() => p().onError?.(toError(error)));
      return false;
    }
    engine = created;
    configure(created);
    if (viewport) created.setViewport(viewport);
    if (selection && (selection.nodes.length || selection.edges.length)) created.setSelection(selection);
    // Report on the next microtask so the caller has the handle before callbacks run.
    queueMicrotask(() => p().onFallback?.(reason));
    return true;
  };

  if (current.renderer === "canvas2d") {
    try {
      engine = new Engine(canvas, { renderer: "canvas2d" });
    } catch (error) {
      queueMicrotask(() => p().onError?.(toError(error)));
      return handle;
    }
  } else {
    try {
      engine = new Engine(canvas, { renderer: "webgl2" });
    } catch (error) {
      if (!fallBack(toError(error))) return handle;
    }
  }

  const started = engine as Engine;
  syncHistory();
  syncMiniMap();
  syncControls();
  if (started.renderer === "webgl2" || current.renderer === "canvas2d") configure(started);
  const initialViewport = current.viewport ?? current.defaultViewport;
  if (initialViewport) {
    started.setViewport(initialViewport);
  } else if (current.fitView !== false) {
    // Wait a frame so the canvas has been measured.
    requestAnimationFrame(() => requestAnimationFrame(() => engine === started && started.fitView()));
  }
  current.onInit?.(handle);
  return handle;
}

/**
 * Adds a panel pinned to a side or corner of the flow (XY Flow's `<Panel>`), for
 * buttons, legends and the like. Put your content inside the returned element; remove
 * it to take the panel away.
 */
export function createPanel(handle: FlowHandle, options: { position?: PanelPosition | undefined } = {}): HTMLDivElement {
  const panel = document.createElement("div");
  panel.className = "thoth-flow__panel";
  panel.style.cssText = panelStyle(options.position);
  handle.overlay.append(panel);
  return panel;
}
