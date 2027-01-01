/**
 * Framework-agnostic core: owns the canvas, viewport, culling, display-list
 * caching, hit testing and pointer interaction. React (or anything else)
 * only feeds it data and listens to callbacks.
 */
import { Atlas, clearTextCaches, fontMetrics } from "./atlas";
import { Batch, MODE_DASH, MODE_LINE, MODE_RECT, MODE_SHADOW, MODE_TEXT, MODE_TRIANGLE, type RenderBatch } from "./batch";
import { CanvasBatch } from "./canvas-batch";
import { Recorder, type Cmd, type ImageCmd, type PathCmd } from "./display-list";
import { getViewportForBounds } from "./graph";
import { DEFAULT_STROKE_COLOR, DEFAULT_STROKE_WIDTH, StrokeBuilder, StrokePreview } from "./drawing";
import { fitImage, ImageStore, type ImageError } from "./images";
import { clearRoute, type Box } from "./orthogonal";
import { parseColor } from "./color";
import { DIR, distanceToPolylineSq, edgePathGeometry, endDirection, floatingEnds, routeGeometry, stepRoute, type RouteInput } from "./path";
import { laneOffset, sameSpacing, shiftInterior, simplifyOrthogonal, slideDirection, spreadAlong, type SpacingOptions } from "./spacing";
import { commandsToSvg, polylineToSvg, SvgDefs, triangleToSvg } from "./svg";
import { MITER_LIMIT } from "./svg-path";
import {
  type Connection,
  type DrawingOptions,
  type EdgeChange,
  type EdgeControl,
  type EdgeControlDrag,
  type ColorInput,
  type ConnectionLineStyle,
  type CoordinateExtent,
  type FinalConnectionState,
  type OnConnectStartParams,
  type EdgeGeometry,
  type EdgeMarker,
  type EdgeMarkerType,
  type EdgeOffset,
  type EdgePathType,
  type EdgeRenderer,
  type EdgeRenderers,
  type EdgeStyle,
  type FitViewOptions,
  type FlowEdge,
  type FlowNode,
  type FontSpec,
  type FrameStats,
  type HandleDef,
  type HandlePosition,
  type ImageSource,
  type NodeBox,
  type NodeDrawState,
  type DeleteElements,
  type ImageExportOptions,
  type NodeChange,
  type OnBeforeDelete,
  type Rect,
  type NodeHoverInfo,
  type NodeRenderer,
  type NodeRenderers,
  type ResizeSpec,
  type RGBA,
  type SelectionParams,
  type Stroke,
  type RendererKind,
  type Side,
  type Viewport,
  type XY,
} from "./types";

interface NodeCache {
  version: number;
  nodeWidth: number | undefined;
  nodeHeight: number | undefined;
  width: number;
  height: number;
  list: Cmd[] | null;
  selected: boolean;
  dragging: boolean;
  revision: string | number | undefined;
  handles: readonly HandleDef[] | null;
  /** Which of the values below the renderer looked at (READ_*); the others may change without a redraw. */
  reads: number;
  hovered: boolean;
  region: string | null;
  lod: number;
  /** Pictures in the list; undefined until it was first recorded. */
  images: readonly ImageSource[] | undefined;
}

const READ_HOVER = 1;
const READ_REGION = 2;
const READ_LOD = 4;

/** What a renderer's `draw` is given. Notes what it reads, so a node redraws only for changes it shows. */
interface DrawState {
  reads: number;
  hovered: boolean;
  region: string | null;
  lod: number;
  readonly state: NodeDrawState;
}

function createDrawState(selected: boolean, dragging: boolean): DrawState {
  const draw: DrawState = {
    reads: 0,
    hovered: false,
    region: null,
    lod: 0,
    // Plain getters on an object literal, so a renderer may also spread it.
    state: {
      selected,
      dragging,
      get hovered() {
        draw.reads |= READ_HOVER;
        return draw.hovered;
      },
      get hoveredRegion() {
        draw.reads |= READ_REGION;
        return draw.region;
      },
      get lod() {
        draw.reads |= READ_LOD;
        return draw.lod;
      },
    },
  };
  return draw;
}

interface EdgeCache {
  source: FlowNode;
  target: FlowNode;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  edge: FlowEdge;
  version: number;
  geometry: EdgeGeometry;
  decoration: Cmd[] | null;
  controls: readonly EdgeControl[] | null;
  decorationSelected: boolean;
  /** Pictures the decoration draws. */
  images: readonly ImageSource[] | null;
  slot: EdgeSlot | undefined;
  /** Only for edges that need it: most diagrams have thousands that do not, read every frame. */
  more: EdgeExtra | null;
  /** Arrowheads in flow units, computed with the geometry; null when the edge has none. */
  markers: MarkerGeometry[] | null;
  /** Bounding box of the path in flow units, so hit tests can skip far-away edges cheaply. */
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** What decides the route of an edge with `ends`, `edgeSpacing` or a node being resized. */
interface EdgeExtra {
  /** Where the edge attaches. */
  a: HandlePosition;
  b: HandlePosition;
  /** Node sizes the route was made for. */
  sw: number;
  sh: number;
  tw: number;
  th: number;
  /** The renderer has `ends`, so the route also depends on the nodes' rotation (kept as one number). */
  ends: boolean;
  turn: number;
  /** Nodes that move in or out of this area may change the route. Null without `nodeClearance`. */
  region: Box | null;
  /** To be routed again when there is time: until then it shows its ordinary route, or the one it had. */
  pending: boolean;
}

interface MarkerGeometry {
  closed: boolean;
  tipX: number;
  tipY: number;
  leftX: number;
  leftY: number;
  rightX: number;
  rightY: number;
  /** Null: use the edge's colour. */
  color: RGBA | null;
  /** Line width of an open arrow in flow units; null: the edge's width. */
  lineWidth: number | null;
  /** Length of the arrow, for skipping it when it would be under a couple of pixels. */
  size: number;
}

const PATH_TYPES: ReadonlySet<string> = new Set<EdgePathType>(["smoothstep", "step", "straight", "bezier", "simplebezier"]);
const LABEL_FONT: FontSpec = { family: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', size: 10 };
const LABEL_COLOR: RGBA = [0.13, 0.13, 0.13, 1];
const LABEL_BG: RGBA = [1, 1, 1, 1];

function colorOf(input: ColorInput | undefined, fallback: RGBA): RGBA {
  if (input === undefined) return fallback;
  return typeof input === "string" ? parseColor(input, fallback) : input;
}

function markerSpec(marker: EdgeMarkerType | EdgeMarker | undefined): EdgeMarker | null {
  if (!marker) return null;
  return typeof marker === "string" ? { type: marker } : marker;
}

/**
 * An arrowhead with its tip on (x, y), pointing along (dx, dy). Same shape as
 * XY Flow's SVG markers ("-5,-4 0,0 -5,4" in a 20-unit box of `width` × `height`,
 * scaled by the edge's stroke width as `markerUnits="strokeWidth"` does).
 */
function markerAt(spec: EdgeMarker, x: number, y: number, dx: number, dy: number, edgeWidth: number): MarkerGeometry {
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  const scale = Math.max(edgeWidth, 1);
  const back = (5 / 20) * (spec.width ?? 12.5) * scale;
  const half = (4 / 20) * (spec.height ?? 12.5) * scale;
  const closed = spec.type === "arrowclosed";
  // The closed marker is also stroked in XY Flow; grow it by that outline so both look the same size.
  const grow = closed ? 0.5 * (spec.strokeWidth ?? 1) * ((spec.width ?? 12.5) / 20) * scale : 0;
  const bx = x - ux * (back + grow);
  const by = y - uy * (back + grow);
  return {
    closed,
    tipX: x + ux * grow,
    tipY: y + uy * grow,
    leftX: bx - uy * (half + grow),
    leftY: by + ux * (half + grow),
    rightX: bx + uy * (half + grow),
    rightY: by - ux * (half + grow),
    color: spec.color === undefined ? null : colorOf(spec.color, [0, 0, 0, 1]),
    lineWidth: spec.strokeWidth ?? null,
    size: back,
  };
}

/** An edge's place among its neighbours (`edgeSpacing`). Replaced, never changed, so caches can compare it. */
interface EdgeSlot {
  /** How far the line runs to the left of where it would be alone. */
  lane: number;
  /** Half the width of the whole bundle. */
  half: number;
  /** The same for each attach point, among the edges that share it. */
  sourceLane: number;
  targetLane: number;
  /** Attach points along their side, from the node's corner; null keeps the handle's. */
  sourceAt: number | null;
  targetAt: number | null;
}

interface NodeBoxSeen extends Box {
  /** Background nodes (negative `zIndex`) are not in an edge's way. */
  background: boolean;
  data: unknown;
}

interface SpacingState {
  edges: readonly FlowEdge[];
  version: number;
  layout: number;
  /** Edges that may be spaced, by node id. */
  byNode: Map<string, FlowEdge[]>;
  /** Edges between the same two nodes, where there are several (`parallel`). */
  bundles: (readonly FlowEdge[])[];
  slots: Map<string, EdgeSlot>;
}

interface Override {
  x: number;
  y: number;
  w?: number;
  h?: number;
}

export interface EngineCallbacks {
  onNodesChange?: ((changes: NodeChange[]) => void) | undefined;
  onEdgesChange?: ((changes: EdgeChange[]) => void) | undefined;
  onSelectionChange?: ((selection: SelectionParams) => void) | undefined;
  onConnect?: ((connection: Connection) => void) | undefined;
  onConnectStart?: ((event: MouseEvent, params: OnConnectStartParams) => void) | undefined;
  onConnectEnd?: ((event: MouseEvent | KeyboardEvent, state: FinalConnectionState) => void) | undefined;
  isValidConnection?: ((connection: Connection) => boolean) | undefined;
  /** The undo or redo key combination was pressed inside the canvas. */
  onUndo?: (() => void) | undefined;
  onRedo?: (() => void) | undefined;
  onReconnectStart?: ((event: MouseEvent, edge: FlowEdge, handleType: "source" | "target") => void) | undefined;
  onReconnect?: ((oldEdge: FlowEdge, newConnection: Connection) => void) | undefined;
  onReconnectEnd?: ((event: MouseEvent, edge: FlowEdge, handleType: "source" | "target", state: FinalConnectionState) => void) | undefined;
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
  onEdgeControlDrag?: ((drag: EdgeControlDrag) => void) | undefined;
  onDraw?: ((stroke: Stroke) => void) | undefined;
  /** A stroke or a sweep of the eraser is about to change the data. */
  onStep?: (() => void) | undefined;
  onPaneClick?: ((event: MouseEvent) => void) | undefined;
  onPaneContextMenu?: ((event: MouseEvent) => void) | undefined;
  onPaneMouseMove?: ((event: MouseEvent) => void) | undefined;
  onViewportChange?: ((viewport: Viewport) => void) | undefined;
  /** The GPU dropped the WebGL context (driver reset, GPU process crash). Drawing stops until it is restored. */
  onContextLost?: (() => void) | undefined;
  onContextRestored?: (() => void) | undefined;
  /** Called after every rendered frame. */
  onFrame?: ((viewport: Viewport, stats: FrameStats) => void) | undefined;
  onBeforeDelete?: OnBeforeDelete | undefined;
  onNodesDelete?: ((nodes: FlowNode[]) => void) | undefined;
  onEdgesDelete?: ((edges: FlowEdge[]) => void) | undefined;
  onDelete?: ((elements: DeleteElements) => void) | undefined;
  /** A picture drawn with `painter.image()` cannot be shown. */
  onImageError?: ((error: ImageError) => void) | undefined;
  /** The GPU cannot run a shader this diagram needs. Drawing has stopped. */
  onRendererFailed?: ((error: Error) => void) | undefined;
}

export interface EngineOptions {
  minZoom: number;
  maxZoom: number;
  panOnDrag: boolean;
  /** Drag on the pane draws a selection box when panning is off (Shift always does). */
  selectionOnDrag: boolean;
  nodesDraggable: boolean;
  nodesConnectable: boolean;
  elementsSelectable: boolean;
  zoomOnDoubleClick: boolean;
  /** Wheel zooms the canvas. When false the page scrolls instead; pinch (Ctrl + wheel) still zooms. */
  zoomOnScroll: boolean;
  snapGrid: readonly [number, number] | null;
  /** How close (flow units) a dragged connection must come to a target handle. */
  connectionRadius: number;
  /** Edge decorations (badges) are skipped below this zoom. */
  edgeLabelMinZoom: number;
  /**
   * "props": `node.selected` / `edge.selected` are the source of truth and
   * `select` changes are emitted, exactly like XY Flow.
   * "internal": the engine keeps the selection itself and only reports it
   * through `onSelectionChange`, which avoids touching node data at all.
   */
  selectionMode: "props" | "internal";
  /** "full": a box selects nodes entirely inside it (default). "partial": touching the box is enough. */
  boxSelectionMode: "full" | "partial";
  /** Pointer travel in CSS px before a press on a node becomes a drag. */
  nodeDragThreshold: number;
  /** Scroll the view while a dragged node, connection or selection box nears the canvas edge. */
  autoPanOnNodeDrag: boolean;
  autoPanOnConnect: boolean;
  autoPanOnSelect: boolean;
  /** Fastest auto-pan, in CSS px per frame. */
  autoPanSpeed: number;
  /** Wheel and two-finger trackpad scroll pan instead of zooming. */
  panOnScroll: boolean;
  panOnScrollMode: "free" | "vertical" | "horizontal";
  panOnScrollSpeed: number;
  /** Trackpad pinch (Ctrl + wheel) zooms. */
  zoomOnPinch: boolean;
  /** Held while dragging on the pane (or a node) to draw a selection box. */
  selectionKeyCode: KeyCode | null;
  /** Held while clicking to add to or remove from the selection. */
  multiSelectionKeyCode: KeyCode | null;
  /** Held while dragging to pan, even over nodes or with `panOnDrag` off. */
  panActivationKeyCode: KeyCode | null;
  /** Held to zoom with the wheel when `zoomOnScroll` is off or `panOnScroll` is on. */
  zoomActivationKeyCode: KeyCode | null;
  /** Deletes the selected nodes and edges. */
  deleteKeyCode: KeyCode | null;
  /**
   * Where nodes may be dragged or resized to: a flow-space rectangle, or "viewport"
   * to keep them inside the visible part of the canvas (a Thoth Flow extension).
   */
  nodeExtent: CoordinateExtent | "viewport" | null;
  /** "strict": source handles connect to target handles. "loose": any handle connects to any other. */
  connectionMode: "strict" | "loose";
  /** Click a handle, then another, to connect them. */
  connectOnClick: boolean;
  connectionLineType: EdgePathType;
  connectionLineStyle: ConnectionLineStyle | null;
  /** Ends of edges can be dragged to other handles (each edge's `reconnectable` overrides it). */
  edgesReconnectable: boolean;
  /** How close (CSS px) a press must be to an edge end to pick it up. */
  reconnectRadius: number;
  /** Selected edges are drawn above nodes. */
  elevateEdgesOnSelect: boolean;
  /** Selected (and dragged) nodes are drawn above the other nodes. */
  elevateNodesOnSelect: boolean;
  /** Key combinations such as "Mod+z" ("Mod" is Ctrl, or Cmd on a Mac). Null: off. */
  undoKeyCode: KeyCode | null;
  redoKeyCode: KeyCode | null;
  /** Where the view may go, in flow units. */
  translateExtent: CoordinateExtent | null;
  /** Space between edges and around nodes; null is off. */
  edgeSpacing: SpacingOptions | null;
  /** Hand drawing; null is off. */
  drawing: DrawingOptions | null;
}

/** A key name (`KeyboardEvent.key` or `.code`, e.g. "Delete", "Space", "Shift") or a list of alternatives. */
export type KeyCode = string | readonly string[];

const DEFAULT_OPTIONS: EngineOptions = {
  minZoom: 0.01,
  maxZoom: 2,
  panOnDrag: true,
  selectionOnDrag: false,
  nodesDraggable: true,
  nodesConnectable: true,
  elementsSelectable: true,
  zoomOnDoubleClick: true,
  zoomOnScroll: true,
  snapGrid: null,
  connectionRadius: 20,
  edgeLabelMinZoom: 0.3,
  selectionMode: "props",
  boxSelectionMode: "full",
  nodeDragThreshold: 3,
  autoPanOnNodeDrag: true,
  autoPanOnConnect: true,
  autoPanOnSelect: true,
  autoPanSpeed: 15,
  panOnScroll: false,
  panOnScrollMode: "free",
  panOnScrollSpeed: 0.5,
  zoomOnPinch: true,
  selectionKeyCode: "Shift",
  multiSelectionKeyCode: ["Meta", "Control"],
  panActivationKeyCode: "Space",
  zoomActivationKeyCode: ["Meta", "Control"],
  deleteKeyCode: ["Backspace", "Delete"],
  nodeExtent: null,
  translateExtent: null,
  connectionMode: "strict",
  connectOnClick: true,
  connectionLineType: "smoothstep",
  connectionLineStyle: null,
  edgesReconnectable: false,
  reconnectRadius: 10,
  elevateEdgesOnSelect: false,
  elevateNodesOnSelect: true,
  undoKeyCode: null,
  redoKeyCode: null,
  edgeSpacing: null,
  drawing: null,
};

/** A connection being made, by dragging or by clicking two handles. */
interface Connecting {
  nodeId: string;
  handle: HandleDef;
  to: XY;
  target: { nodeId: string; handle: HandleDef } | null;
  /** Whether `target` may be connected; only asked again when the target changes. */
  valid: boolean;
  /** `nodeId/handleId` of the target `valid` was computed for. */
  checked: string;
}

/** A limit as edges, every one optional (±Infinity). */
interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const UNBOUNDED: Bounds = { x0: -Infinity, y0: -Infinity, x1: Infinity, y1: Infinity };

function boundsOfExtent(extent: CoordinateExtent): Bounds {
  return { x0: extent[0][0], y0: extent[0][1], x1: extent[1][0], y1: extent[1][1] };
}

function intersect(a: Bounds, b: Bounds): Bounds {
  return { x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) };
}

/** Clamps a move so a box spanning [lo, hi] stays within [min, max]; a box wider than the room keeps its start edge in. */
function clampMove(move: number, lo: number, hi: number, min: number, max: number): number {
  const least = min - lo;
  const most = max - hi;
  if (least > most) return least;
  return Math.min(most, Math.max(least, move));
}

const MODIFIERS: Record<string, "shiftKey" | "ctrlKey" | "metaKey" | "altKey"> = { Shift: "shiftKey", Control: "ctrlKey", Meta: "metaKey", Alt: "altKey" };

function keyList(code: KeyCode | null): readonly string[] {
  return code === null ? [] : typeof code === "string" ? [code] : code;
}

/** True when a key event is one of `code`'s keys. "Space" also matches the " " key. */
function isKey(code: KeyCode | null, event: KeyboardEvent): boolean {
  return keyList(code).some((k) => event.key === k || event.code === k || (k === "Space" && event.key === " "));
}

/**
 * True when a key event is one of `code`'s combinations, such as "Mod+z" or
 * "Mod+Shift+z". "Mod" is Ctrl or Cmd. Shift and Alt must match exactly, so
 * "Mod+z" is not also "Mod+Shift+z".
 */
function isCombo(code: KeyCode | null, event: KeyboardEvent): boolean {
  return keyList(code).some((combo) => {
    const parts = combo.split("+");
    const key = (parts.pop() ?? "").toLowerCase();
    const mods = new Set(parts.map((m) => m.toLowerCase()));
    if (event.key.toLowerCase() !== key && event.code.toLowerCase() !== key && event.code.toLowerCase() !== `key${key}`) return false;
    const ctrl = mods.has("control") || mods.has("ctrl");
    const meta = mods.has("meta") || mods.has("cmd");
    if (mods.has("mod") ? !(event.ctrlKey || event.metaKey) : event.ctrlKey !== ctrl || event.metaKey !== meta) return false;
    return event.shiftKey === mods.has("shift") && event.altKey === mods.has("alt");
  });
}

/** Editable targets keep their keys: typing in an input must never delete nodes. */
function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

const CELL = 1000;
const MAX_CELLS_PER_NODE = 64;
/** Below this on-screen size text is drawn as a faint bar; below GONE it is skipped. */
const GREEK_PX = 4.5;
const GONE_PX = 1.5;
const TEXT_SETTLE_MS = 120;
const RASTER_BUDGET = 600;
/** Nodes whose shorter side is below this many device pixels are drawn as a single chip. */
const LOD_CHIP_PX = 14;
const DRAG_THRESHOLD = 3;
/** Distance from the canvas edge (CSS px) where auto-pan starts. */
const AUTO_PAN_MARGIN = 40;
/** Default `interactionWidth` of an edge, in CSS px (half of it on each side of the line). */
const EDGE_HIT_WIDTH = 12;
const DOUBLE_CLICK_MS = 300;
/** Radius of a connection handle's hit area, in flow units (XY Flow handles are 10px wide). */
const HANDLE_HIT = 6;
const RESIZE_HANDLE_PX = 12;
const MAX_EXPORT_PX = 8192;
/** Room around the two nodes an edge's route may use, for skipping edges that are off screen. */
const EDGE_SLACK = 60;
/** The same with `nodeClearance`, before the detour is known. */
const DETOUR_SLACK = 400;
/** Time per frame for finding routes around nodes; the rest follow in the next frames. */
const ROUTING_BUDGET_MS = 8;
/** A node drawing more pictures than this keeps only the latest ones between its looks. */
const MAX_KEPT_IMAGES = 32;
/** When more nodes than this moved, every route is checked again. */
const MANY_MOVED = 200;
/** Unused pictures are dropped this long after the data changed, so an undo right away finds them still loaded. */
const IMAGE_SWEEP_MS = 1000;

const CONNECTION_LINE: RGBA = [0.694, 0.694, 0.718, 1];
const CONNECTION_INVALID: RGBA = [0.937, 0.267, 0.267, 1];
/** Id of a stand-in handle for an edge end attached to no declared handle; reported as `null`. */
const NO_HANDLE = "\u0000";
const RECONNECT_GRIP_PX = 4;
const SELECTION_FILL: RGBA = [0, 0.349, 0.863, 0.08];
const SELECTION_STROKE: RGBA = [0, 0.349, 0.863, 0.8];
const NO_RADIUS = [0, 0, 0, 0] as const;
const OPPOSITE: Record<Side, Side> = { left: "right", right: "left", top: "bottom", bottom: "top" };

/** Whether `box` touches `area` (partially) or lies entirely inside it. */
function overlaps(box: Rect, area: Rect, partially: boolean): boolean {
  if (partially) {
    return box.x <= area.x + area.width && box.x + box.width >= area.x && box.y <= area.y + area.height && box.y + box.height >= area.y;
  }
  return box.x >= area.x && box.y >= area.y && box.x + box.width <= area.x + area.width && box.y + box.height <= area.y + area.height;
}

/** How far (CSS px) beside a node with a `hitTest` a press still counts. */
const NODE_HIT_SLACK = 4;
/** A second finger this soon (ms) after the first means a pinch, not a stroke; later it is a resting hand. */
const PINCH_GRACE_MS = 250;

/** Cursor of the drawing tool: a circle of the eraser's size, or a cross. Empty when off. */
function drawingCursor(drawing: DrawingOptions | null): string {
  if (!drawing) return "";
  if (drawing.tool !== "eraser") return "crosshair";
  const size = Math.round(Math.max(6, Math.min(120, drawing.eraserSize ?? 16))) + 2;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - 1}" fill="rgba(255,255,255,.5)" stroke="#475569"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${Math.floor(size / 2)} ${Math.floor(size / 2)}, crosshair`;
}

const cellKey = (cx: number, cy: number) => (cx + 0x8000) * 0x10000 + (cy + 0x8000);

type Mode = "pending" | "drag" | "pan" | "box" | "resize" | "control" | "connect" | "reconnect" | "draw" | "erase" | "none";

interface Press {
  pointerId: number;
  button: number;
  startX: number;
  startY: number;
  startFlow: XY;
  viewport: Viewport;
  mode: Mode;
  /** The selection key was held at the press: the drag draws a selection box. */
  boxKey: boolean;
  /** The pan activation key was held at the press: the drag pans. */
  panKey: boolean;
  nodeIndex: number;
  edge: FlowEdge | null;
  drag?: {
    primary: string;
    starts: Map<string, XY>;
    /** Box around the dragged nodes at the start, for clamping the group as one block. */
    box: Bounds;
    /** Moves allowed by the nodes' own `extent`s, as a range of dx and dy; null when none has one. */
    own: Bounds | null;
  };
  resize?: { id: string; dirX: number; dirY: number; x: number; y: number; w: number; h: number; spec: ResizeSpec; sin: number; cos: number };
  control?: { edge: FlowEdge; controlId: string; index: number; x: number; y: number; labelX: number; labelY: number };
  connect?: Connecting;
  /** An edge end picked up to move to another handle. */
  reconnect?: { edge: FlowEdge; end: "source" | "target" };
  /** The handle pressed while a click-to-connect was waiting for its second handle. */
  connectEnd?: { nodeId: string; handle: HandleDef };
  box?: { x: number; y: number };
  /** The pen or eraser at work. `nodes` and `edges` are what this sweep of the eraser touched. */
  sketch?: { started: number; touch: boolean; last: XY; build?: StrokeBuilder; stroke?: Omit<Stroke, "points">; nodes: string[]; edges: string[] };
}

/** Thrown by the Engine constructor when WebGL2 is not available; `mount()` then falls back to Canvas 2D. */
export class WebGL2UnavailableError extends Error {
  constructor(message = "thoth-flow: WebGL2 is not available") {
    super(message);
    this.name = "WebGL2UnavailableError";
  }
}

export class Engine {
  /** Which backend draws this canvas. Fixed for the engine's lifetime. */
  readonly renderer: RendererKind;
  private gl: WebGL2RenderingContext | null = null;
  private batch: RenderBatch;
  private atlas: Atlas;
  private options: EngineOptions = { ...DEFAULT_OPTIONS };
  private callbacks: EngineCallbacks = {};

  private nodes: readonly FlowNode[] = [];
  private nodeIndex = new Map<string, number>();
  private bx = new Float64Array(0);
  private by = new Float64Array(0);
  private bw = new Float64Array(0);
  private bh = new Float64Array(0);
  private stamp = new Uint32Array(0);
  private stampValue = 0;
  private grid = new Map<number, number[]>();
  private large: number[] = [];

  private edges: readonly FlowEdge[] = [];
  private edgeById = new Map<string, FlowEdge>();
  private edgeCache = new Map<string, EdgeCache>();
  private visibleEdges: EdgeCache[] = [];

  private nodeRenderers: Record<string, NodeRenderer> = {};
  private edgeRenderers: Record<string, EdgeRenderer> = {};
  private nodeCache = new WeakMap<object, NodeCache>();
  private version = 1;
  /** Bumped when node positions or sizes may have changed; read by overlays such as the minimap. */
  private layoutStamp = 0;

  private selNodes = new Set<string>();
  private selEdges = new Set<string>();
  /** Temporary positions / sizes shown instead of the node data (drag, resize, host overrides). */
  private overrides = new Map<string, Override>();

  private viewport: Viewport = { x: 0, y: 0, zoom: 1 };
  private cssWidth = 1;
  private cssHeight = 1;
  private deviceWidth = 1;
  private deviceHeight = 1;
  /** Device pixels per CSS pixel of the canvas buffer: the scale everything is drawn at. */
  private dpr = 1;
  /** Last `window.devicePixelRatio` seen, to notice monitor or zoom changes between resizes. */
  private windowDpr = 1;
  private textScale = 0;
  private lastZoomChange = 0;
  private settleTimer: ReturnType<typeof setTimeout> | null = null;

  private raf = 0;
  private animation = 0;
  private destroyed = false;
  private contextLost = false;
  private exporting = false;
  private resizeObserver: ResizeObserver;
  private stats: FrameStats;

  private press: Press | null = null;
  private touches = new Map<number, XY>();
  private pinch: { distance: number; midX: number; midY: number; viewport: Viewport } | null = null;
  private hoverNodeId: string | null = null;
  private hoverEdgeId: string | null = null;
  /** What renderers are told is hovered. Unlike `hoverNodeId` it stays while the pointer is on one of the node's grips or handles. */
  private drawHover: { id: string | null; region: string | null } = { id: null, region: null };
  /** Handed to `lodColor`, which runs for every far-away node every frame. */
  private chip = [createDrawState(false, false), createDrawState(true, false), createDrawState(false, true), createDrawState(true, true)] as const;

  private images: ImageStore;
  private sweepTimer: ReturnType<typeof setTimeout> | null = null;

  private spacing: SpacingState | null = null;
  private seenBoxes = new Map<string, NodeBoxSeen>();
  /** Whether an edge's own `route` decided its path, remembered per edge object. */
  private ownRoute = new WeakMap<FlowEdge, boolean>();
  private offsetSlacks = new WeakMap<FlowEdge, number>();
  /** Milliseconds left this frame for routing around nodes. */
  private routingBudget = 0;
  private lastClick = { time: 0, key: "" };
  /** Non-modifier keys currently held (key and code names), for Space-to-pan and similar. */
  private keys = new Set<string>();
  /** True after a press inside this canvas until a press elsewhere: keyboard shortcuts apply. */
  private active = false;
  private autoPanFrame = 0;
  /** First handle of a click-to-connect, waiting for the second click. */
  private clickConnect: Connecting | null = null;
  private lastMove: { event: PointerEvent; x: number; y: number } | null = null;

  /** 1 for a node with `hidden: true`; the index, culling and hit tests skip them. */
  private hiddenFlags = new Uint8Array(0);
  private hiddenCount = 0;
  /** True when some edge has a non-zero `zIndex`: edges are then drawn in three layers. */
  private edgeLayers = false;
  /** Edges that can be drawn: not hidden and not attached to a hidden node. Same array as `edges` when nothing is hidden. */
  private drawEdges: readonly FlowEdge[] = [];

  /**
   * `renderer` picks the backend: "webgl2" (the default, GPU) or "canvas2d"
   * (the CPU fallback). A canvas element can only ever hold one kind of
   * context, so falling back after a failed WebGL2 start needs a new canvas;
   * `mount()` takes care of that.
   */
  constructor(private readonly canvas: HTMLCanvasElement, options: { renderer?: RendererKind } = {}) {
    const atlasSize = (window.devicePixelRatio || 1) > 1 ? 4096 : 2048;
    if (options.renderer === "canvas2d") {
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("thoth-flow: neither WebGL2 nor Canvas 2D is available");
      this.renderer = "canvas2d";
      this.atlas = new Atlas(atlasSize);
      this.batch = new CanvasBatch(ctx);
    } else {
      const gl = canvas.getContext("webgl2", { antialias: false, alpha: true, premultipliedAlpha: true, depth: false, stencil: false });
      if (!gl) throw new WebGL2UnavailableError();
      this.renderer = "webgl2";
      this.gl = gl;
      const maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
      this.atlas = new Atlas(Math.min(maxTexture, atlasSize));
      try {
        this.batch = new Batch(gl, this.atlas.size);
      } catch (error) {
        // Shader compile or link failure: the GPU path is unusable on this device.
        throw new WebGL2UnavailableError(error instanceof Error ? error.message : String(error));
      }
    }

    this.images = new ImageStore(
      () => this.requestRender(),
      (error) => this.callbacks.onImageError?.(error),
      (image) => this.batch.releaseImage(image),
    );

    this.stats = { frameMs: 0, instances: 0, drawCalls: 0, visibleNodes: 0, visibleEdges: 0, totalNodes: 0, totalEdges: 0, renderer: this.renderer };

    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointercancel", this.onPointerUp);
    canvas.addEventListener("pointerleave", this.onPointerLeave);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    canvas.addEventListener("contextmenu", this.onContextMenu);
    canvas.addEventListener("webglcontextlost", this.onContextLost);
    canvas.addEventListener("webglcontextrestored", this.onContextRestored);
    document.fonts?.addEventListener?.("loadingdone", this.onFontsLoaded);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onWindowBlur);
    document.addEventListener("pointerdown", this.onDocumentPointerDown, true);

    this.resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || this.exporting) return;
      const device = entry.devicePixelContentBoxSize?.[0];
      const windowDpr = window.devicePixelRatio || 1;
      this.windowDpr = windowDpr;
      this.cssWidth = Math.max(1, entry.contentRect.width);
      this.cssHeight = Math.max(1, entry.contentRect.height);
      this.deviceWidth = Math.max(1, device ? device.inlineSize : Math.round(this.cssWidth * windowDpr));
      this.deviceHeight = Math.max(1, device ? device.blockSize : Math.round(this.cssHeight * windowDpr));
      // Draw at the ratio the buffer really has. The device-pixel box and devicePixelRatio can
      // disagree (browser device emulation, some zoom levels); trusting the latter would draw the
      // scene too large or too small for the buffer.
      this.dpr = this.deviceWidth / this.cssWidth;
      if (this.options.translateExtent) this.reclampViewport();
      this.requestRender();
    });
    try {
      this.resizeObserver.observe(canvas, { box: "device-pixel-content-box" });
    } catch {
      this.resizeObserver.observe(canvas);
    }
  }

  // ---------------------------------------------------------------- data

  setCallbacks(callbacks: EngineCallbacks): void {
    this.callbacks = callbacks;
  }

  setOptions(options: Partial<EngineOptions>): void {
    const extent = this.options.translateExtent;
    const spacing = this.options.edgeSpacing;
    const cursor = drawingCursor(this.options.drawing);
    this.options = { ...this.options, ...options };
    if (!sameSpacing(spacing, this.options.edgeSpacing)) {
      this.spacing = null;
      this.seenBoxes.clear();
      this.edgeCache.clear();
    }
    if (this.options.translateExtent !== extent) this.reclampViewport();
    if (drawingCursor(this.options.drawing) !== cursor && !this.press) this.canvas.style.cursor = drawingCursor(this.options.drawing);
    this.requestRender();
  }

  /**
   * Renderers are written against the caller's own node and edge types; the
   * engine only ever hands each one the nodes of its own `type`, so widening
   * them to the base shapes here is safe.
   */
  setRenderers(nodes: NodeRenderers, edges: EdgeRenderers): void {
    this.nodeRenderers = nodes as Record<string, NodeRenderer>;
    this.edgeRenderers = edges as Record<string, EdgeRenderer>;
    this.invalidate();
  }

  /** Drops every cached display list and measurement (theme or font change). */
  invalidate(): void {
    this.layoutStamp++;
    this.version++;
    this.edgeCache.clear();
    this.ownRoute = new WeakMap();
    this.offsetSlacks = new WeakMap();
    this.rebuildIndex();
    this.sweepImages();
    this.requestRender();
  }

  setNodes(nodes: readonly FlowNode[]): void {
    if (nodes === this.nodes) return;
    this.nodes = nodes;
    // New data supersedes temporary positions, unless a gesture is still producing them.
    const mode = this.press?.mode;
    if (mode !== "drag" && mode !== "resize") this.clearOverrides();
    this.rebuildIndex();
    if (this.preview?.busy) this.previewDone = true;
    for (const id of this.erasedNodes) if (!this.nodeIndex.has(id)) this.erasedNodes.delete(id);
    if (this.options.selectionMode === "props") {
      this.selNodes.clear();
      for (const node of nodes) if (node.selected) this.selNodes.add(node.id);
    }
    this.sweepImages();
    this.requestRender();
  }

  setEdges(edges: readonly FlowEdge[]): void {
    if (edges === this.edges) return;
    this.edges = edges;
    this.edgeById.clear();
    this.edgeLayers = false;
    for (const edge of edges) {
      this.edgeById.set(edge.id, edge);
      if (edge.zIndex !== undefined && edge.zIndex !== 0) this.edgeLayers = true;
    }
    this.refreshDrawEdges();
    for (const id of this.erasedEdges) if (!this.edgeById.has(id)) this.erasedEdges.delete(id);
    if (this.edgeCache.size > edges.length * 2 + 64) this.edgeCache.clear();
    if (this.options.selectionMode === "props") {
      this.selEdges.clear();
      for (const edge of edges) if (edge.selected) this.selEdges.add(edge.id);
    }
    this.sweepImages();
    this.requestRender();
  }

  getNodes(): FlowNode[] {
    return this.nodes.map((node) => {
      const selected = this.selNodes.has(node.id);
      return selected === (node.selected === true) ? node : { ...node, selected };
    });
  }

  getNode(id: string): FlowNode | undefined {
    const i = this.nodeIndex.get(id);
    return i === undefined ? undefined : this.nodes[i];
  }

  getEdges(): FlowEdge[] {
    return [...this.edges];
  }

  getEdge(id: string): FlowEdge | undefined {
    return this.edgeById.get(id);
  }

  // ----------------------------------------------------------- selection

  getSelection(): { nodes: string[]; edges: string[] } {
    return { nodes: [...this.selNodes], edges: [...this.selEdges] };
  }

  /** Programmatic selection: updates the view without firing selection callbacks. */
  setSelection(selection: { nodes?: readonly string[]; edges?: readonly string[] }): void {
    this.selNodes = new Set(selection.nodes ?? []);
    this.selEdges = new Set(selection.edges ?? []);
    this.requestRender();
  }

  /** Selection made by the user: updates, then reports what changed. */
  private select(nodes: Set<string>, edges: Set<string>): void {
    const nodeChanges: NodeChange[] = [];
    const edgeChanges: EdgeChange[] = [];
    for (const id of this.selNodes) if (!nodes.has(id)) nodeChanges.push({ id, type: "select", selected: false });
    for (const id of nodes) if (!this.selNodes.has(id)) nodeChanges.push({ id, type: "select", selected: true });
    for (const id of this.selEdges) if (!edges.has(id)) edgeChanges.push({ id, type: "select", selected: false });
    for (const id of edges) if (!this.selEdges.has(id)) edgeChanges.push({ id, type: "select", selected: true });
    if (nodeChanges.length === 0 && edgeChanges.length === 0) return;
    this.selNodes = nodes;
    this.selEdges = edges;
    this.requestRender();
    if (this.options.selectionMode === "props") {
      if (nodeChanges.length) this.callbacks.onNodesChange?.(nodeChanges);
      if (edgeChanges.length) this.callbacks.onEdgesChange?.(edgeChanges);
    }
    this.callbacks.onSelectionChange?.({
      nodes: [...nodes].map((id) => this.getNode(id)).filter((node): node is FlowNode => node !== undefined),
      edges: [...edges].map((id) => this.edgeById.get(id)).filter((edge): edge is FlowEdge => edge !== undefined),
    });
  }

  // -------------------------------------------------------------- layout

  private rendererOf(node: FlowNode): NodeRenderer | undefined {
    return this.nodeRenderers[node.type ?? "default"];
  }

  private edgeRendererOf(edge: FlowEdge): EdgeRenderer | undefined {
    return this.edgeRenderers[edge.type ?? "default"] ?? this.edgeRenderers["default"];
  }

  private cacheFor(node: FlowNode): NodeCache {
    let cache = this.nodeCache.get(node.data);
    if (!cache || cache.version !== this.version || cache.nodeWidth !== node.width || cache.nodeHeight !== node.height) {
      const renderer = this.rendererOf(node);
      const size = renderer ? renderer.measure(node) : { width: node.width ?? 150, height: node.height ?? 40 };
      // Until the node is drawn again, its pictures count as in use.
      const images = cache?.images;
      cache = {
        version: this.version,
        nodeWidth: node.width,
        nodeHeight: node.height,
        width: size.width,
        height: size.height,
        list: null,
        selected: false,
        dragging: false,
        revision: undefined,
        handles: null,
        reads: 0,
        hovered: false,
        region: null,
        lod: 0,
        images,
      };
      this.nodeCache.set(node.data, cache);
    }
    return cache;
  }

  private rebuildIndex(): void {
    this.layoutStamp++;
    const nodes = this.nodes;
    const n = nodes.length;
    if (this.bx.length < n) {
      const capacity = Math.max(n, this.bx.length * 2);
      this.bx = new Float64Array(capacity);
      this.by = new Float64Array(capacity);
      this.bw = new Float64Array(capacity);
      this.bh = new Float64Array(capacity);
      this.stamp = new Uint32Array(capacity);
      this.hiddenFlags = new Uint8Array(capacity);
    }
    this.nodeIndex.clear();
    this.grid.clear();
    this.large = [];
    const hiddenBefore = this.hiddenCount;
    this.hiddenCount = 0;
    for (let i = 0; i < n; i++) {
      const node = nodes[i] as FlowNode;
      const cache = this.cacheFor(node);
      this.nodeIndex.set(node.id, i);
      this.bx[i] = node.position.x;
      this.by[i] = node.position.y;
      this.bw[i] = cache.width;
      this.bh[i] = cache.height;
      // Hidden nodes stay addressable by id but never enter the spatial index.
      if (node.hidden === true) {
        this.hiddenFlags[i] = 1;
        this.hiddenCount++;
        continue;
      }
      this.hiddenFlags[i] = 0;
      const cx0 = Math.floor(node.position.x / CELL);
      const cy0 = Math.floor(node.position.y / CELL);
      const cx1 = Math.floor((node.position.x + cache.width) / CELL);
      const cy1 = Math.floor((node.position.y + cache.height) / CELL);
      if ((cx1 - cx0 + 1) * (cy1 - cy0 + 1) > MAX_CELLS_PER_NODE) {
        this.large.push(i);
        continue;
      }
      for (let cx = cx0; cx <= cx1; cx++) {
        for (let cy = cy0; cy <= cy1; cy++) {
          const key = cellKey(cx, cy);
          const bucket = this.grid.get(key);
          if (bucket) bucket.push(i);
          else this.grid.set(key, [i]);
        }
      }
    }
    if (this.hiddenCount > 0 || hiddenBefore > 0) this.refreshDrawEdges();
  }

  /** Rebuilds the drawable edge list. Runs on data changes only, never per frame. */
  private refreshDrawEdges(): void {
    const edges = this.edges;
    let anyHidden = this.hiddenCount > 0;
    if (!anyHidden) for (const edge of edges) if (edge.hidden === true) { anyHidden = true; break; }
    if (!anyHidden) {
      this.drawEdges = edges;
      return;
    }
    this.drawEdges = edges.filter((edge) => edge.hidden !== true && !this.isHiddenNode(edge.source) && !this.isHiddenNode(edge.target));
  }

  private isVisibleEdge(id: string): boolean {
    const edge = this.edgeById.get(id);
    return edge !== undefined && edge.hidden !== true && !this.isHiddenNode(edge.source) && !this.isHiddenNode(edge.target);
  }

  private isHiddenNode(id: string): boolean {
    if (this.hiddenCount === 0) return false;
    const i = this.nodeIndex.get(id);
    return i !== undefined && this.hiddenFlags[i] === 1;
  }

  private overrideOf(i: number): Override | undefined {
    return this.overrides.size === 0 ? undefined : this.overrides.get((this.nodes[i] as FlowNode).id);
  }

  private nodeX(i: number): number {
    return this.overrideOf(i)?.x ?? (this.bx[i] as number);
  }

  private nodeY(i: number): number {
    return this.overrideOf(i)?.y ?? (this.by[i] as number);
  }

  private nodeW(i: number): number {
    return this.overrideOf(i)?.w ?? (this.bw[i] as number);
  }

  private nodeH(i: number): number {
    return this.overrideOf(i)?.h ?? (this.bh[i] as number);
  }

  /** The node as currently shown: temporary position and size applied. */
  private liveNode(i: number): FlowNode {
    const node = this.nodes[i] as FlowNode;
    const o = this.overrideOf(i);
    if (!o) return node;
    return { ...node, position: { x: o.x, y: o.y }, ...(o.w !== undefined ? { width: o.w } : {}), ...(o.h !== undefined ? { height: o.h } : {}) };
  }

  private orderOf(i: number): number {
    const node = this.nodes[i] as FlowNode;
    const z = node.zIndex ?? 0;
    const raised = z >= 0 && this.options.elevateNodesOnSelect && (this.selNodes.has(node.id) || this.press?.drag?.starts.has(node.id) === true);
    return z + (raised ? 1000 : 0);
  }

  /** Indices of nodes whose bounds intersect the flow-space rectangle. */
  private query(x0: number, y0: number, x1: number, y1: number, out: number[]): void {
    out.length = 0;
    const n = this.nodes.length;
    const test = (i: number) => {
      const x = this.bx[i] as number;
      const y = this.by[i] as number;
      if (x <= x1 && x + (this.bw[i] as number) >= x0 && y <= y1 && y + (this.bh[i] as number) >= y0) out.push(i);
    };
    const cx0 = Math.floor(x0 / CELL);
    const cy0 = Math.floor(y0 / CELL);
    const cx1 = Math.floor(x1 / CELL);
    const cy1 = Math.floor(y1 / CELL);
    const cells = (cx1 - cx0 + 1) * (cy1 - cy0 + 1);
    if (cells > n || cells > 20000) {
      const hidden = this.hiddenCount > 0 ? this.hiddenFlags : null;
      for (let i = 0; i < n; i++) if (!hidden || hidden[i] === 0) test(i);
    } else {
      const mark = ++this.stampValue;
      for (let cx = cx0; cx <= cx1; cx++) {
        for (let cy = cy0; cy <= cy1; cy++) {
          const bucket = this.grid.get(cellKey(cx, cy));
          if (!bucket) continue;
          for (const i of bucket) {
            if (this.stamp[i] === mark) continue;
            this.stamp[i] = mark;
            test(i);
          }
        }
      }
      for (const i of this.large) test(i);
    }
    // Overridden nodes have left their indexed position; test them where they are now.
    if (this.overrides.size > 0) {
      const seen = new Set(out);
      for (const [id, o] of this.overrides) {
        const i = this.nodeIndex.get(id);
        if (i === undefined || (this.hiddenCount > 0 && this.hiddenFlags[i] === 1)) continue;
        const inside = o.x <= x1 && o.x + this.nodeW(i) >= x0 && o.y <= y1 && o.y + this.nodeH(i) >= y0;
        if (inside && !seen.has(i)) out.push(i);
        else if (!inside && seen.has(i)) out.splice(out.indexOf(i), 1);
      }
    }
  }

  // ------------------------------------------------------------ viewport

  getViewport(): Viewport {
    return { ...this.viewport };
  }

  getStats(): FrameStats {
    return this.stats;
  }

  setViewport(viewport: Viewport, options?: { duration?: number }): void {
    const target = { ...viewport, zoom: this.clampZoom(viewport.zoom) };
    cancelAnimationFrame(this.animation);
    const duration = options?.duration ?? 0;
    if (duration <= 0) {
      this.applyViewport(target);
      return;
    }
    const from = { ...this.viewport };
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.applyViewport({
        x: from.x + (target.x - from.x) * e,
        y: from.y + (target.y - from.y) * e,
        zoom: from.zoom + (target.zoom - from.zoom) * e,
      });
      if (t < 1 && !this.destroyed) this.animation = requestAnimationFrame(step);
    };
    this.animation = requestAnimationFrame(step);
  }

  private clampZoom(zoom: number): number {
    return Math.min(this.options.maxZoom, Math.max(this.options.minZoom, zoom));
  }

  /**
   * Keeps the visible area inside `translateExtent`. On an axis where the extent is
   * smaller than the view, the extent is centred instead of pinned to one edge.
   */
  private clampViewport(v: Viewport): Viewport {
    const extent = this.options.translateExtent;
    if (!extent) return v;
    const z = v.zoom;
    const axis = (pos: number, size: number, lo: number, hi: number) => {
      const most = -lo * z;
      const least = size - hi * z;
      if (least > most) return (least + most) / 2;
      return Math.min(most, Math.max(least, pos));
    };
    const x = axis(v.x, this.cssWidth, extent[0][0], extent[1][0]);
    const y = axis(v.y, this.cssHeight, extent[0][1], extent[1][1]);
    return x === v.x && y === v.y ? v : { x, y, zoom: z };
  }

  /** Re-applies the view limits after the canvas or the limits changed. */
  private reclampViewport(): void {
    const clamped = this.clampViewport(this.viewport);
    if (clamped !== this.viewport) this.applyViewport(clamped);
  }

  private applyViewport(next: Viewport): void {
    next = this.clampViewport(next);
    if (next.zoom !== this.viewport.zoom) this.lastZoomChange = performance.now();
    this.viewport = next;
    this.callbacks.onViewportChange?.({ ...next });
    this.requestRender();
  }

  private zoomAt(px: number, py: number, zoom: number, duration = 0): void {
    const z = this.clampZoom(zoom);
    const k = z / this.viewport.zoom;
    this.setViewport({ x: px - (px - this.viewport.x) * k, y: py - (py - this.viewport.y) * k, zoom: z }, { duration });
  }

  zoomTo(zoom: number, options?: { duration?: number }): void {
    this.zoomAt(this.cssWidth / 2, this.cssHeight / 2, zoom, options?.duration ?? 0);
  }

  zoomIn(options?: { duration?: number }): void {
    this.zoomTo(this.viewport.zoom * 1.2, { duration: options?.duration ?? 200 });
  }

  zoomOut(options?: { duration?: number }): void {
    this.zoomTo(this.viewport.zoom / 1.2, { duration: options?.duration ?? 200 });
  }

  /** Bounding box of the given nodes (all when omitted), or null when there are none. */
  private boundsOf(ids?: readonly { id: string }[]): { x: number; y: number; width: number; height: number } | null {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    const include = (i: number) => {
      x0 = Math.min(x0, this.nodeX(i));
      y0 = Math.min(y0, this.nodeY(i));
      x1 = Math.max(x1, this.nodeX(i) + this.nodeW(i));
      y1 = Math.max(y1, this.nodeY(i) + this.nodeH(i));
    };
    if (ids) {
      for (const { id } of ids) {
        const i = this.nodeIndex.get(id);
        if (i !== undefined) include(i);
      }
    } else {
      for (let i = 0; i < this.nodes.length; i++) if (this.hiddenFlags[i] !== 1) include(i);
    }
    return x0 === Infinity ? null : { x: x0, y: y0, width: Math.max(1, x1 - x0), height: Math.max(1, y1 - y0) };
  }

  setCenter(x: number, y: number, options: { zoom?: number; duration?: number } = {}): void {
    const zoom = this.clampZoom(options.zoom ?? this.viewport.zoom);
    this.setViewport({ x: this.cssWidth / 2 - x * zoom, y: this.cssHeight / 2 - y * zoom, zoom }, { duration: options.duration ?? 0 });
  }

  fitBounds(bounds: Rect, options: { padding?: number; duration?: number } = {}): void {
    const viewport = getViewportForBounds(bounds, this.cssWidth, this.cssHeight, this.options.minZoom, this.options.maxZoom, options.padding ?? 0.1);
    this.setViewport(viewport, { duration: options.duration ?? 0 });
  }

  getNodesBounds(nodes?: readonly { id: string }[]): Rect | null {
    return this.boundsOf(nodes);
  }

  /** The rectangle of a node as shown (overrides applied), or the rectangle itself. */
  private areaOf(target: { id: string } | Rect): Rect | null {
    if ("id" in target) {
      const i = this.nodeIndex.get(target.id);
      return i === undefined ? null : { x: this.nodeX(i), y: this.nodeY(i), width: this.nodeW(i), height: this.nodeH(i) };
    }
    return target;
  }

  getIntersectingNodes(target: { id: string } | Rect, partially = true): FlowNode[] {
    const area = this.areaOf(target);
    if (!area) return [];
    const hits: number[] = [];
    this.query(area.x, area.y, area.x + area.width, area.y + area.height, hits);
    const self = "id" in target ? target.id : null;
    const out: FlowNode[] = [];
    for (const i of hits) {
      const node = this.nodes[i] as FlowNode;
      if (node.id === self) continue;
      const box = { x: this.nodeX(i), y: this.nodeY(i), width: this.nodeW(i), height: this.nodeH(i) };
      if (overlaps(box, area, partially)) out.push(this.liveNode(i));
    }
    return out;
  }

  isNodeIntersecting(target: { id: string } | Rect, area: Rect, partially = true): boolean {
    const box = this.areaOf(target);
    return box !== null && overlaps(box, area, partially);
  }

  /**
   * Removes nodes and edges: the Delete key and `deleteElements` both end here.
   * Edges of deleted nodes go with them; `deletable: false` elements stay;
   * `onBeforeDelete` can cancel or narrow the set. Emits `remove` changes.
   */
  async deleteElements(elements: { nodes?: readonly { id: string }[]; edges?: readonly { id: string }[] }): Promise<{ deletedNodes: FlowNode[]; deletedEdges: FlowEdge[] }> {
    const none = { deletedNodes: [], deletedEdges: [] };
    const nodes: FlowNode[] = [];
    for (const { id } of elements.nodes ?? []) {
      const node = this.getNode(id);
      if (node && node.deletable !== false) nodes.push(node);
    }
    const wanted = new Set((elements.edges ?? []).map((e) => e.id));
    let request: DeleteElements = { nodes, edges: this.edgesToDelete(nodes, wanted) };
    if (request.nodes.length === 0 && request.edges.length === 0) return none;

    const before = this.callbacks.onBeforeDelete;
    if (before) {
      // Await only a real promise, so a synchronous answer deletes in the same task as the key press.
      const pending = before(request);
      const answer = pending instanceof Promise ? await pending : pending;
      if (answer === false || this.destroyed) return none;
      if (answer !== true) {
        // Whatever the host keeps, edges never outlive their nodes.
        request = { nodes: answer.nodes, edges: this.edgesToDelete(answer.nodes, new Set(answer.edges.map((e) => e.id))) };
      }
    }
    if (request.nodes.length === 0 && request.edges.length === 0) return none;

    let selectionChanged = false;
    for (const node of request.nodes) selectionChanged = this.selNodes.delete(node.id) || selectionChanged;
    for (const edge of request.edges) selectionChanged = this.selEdges.delete(edge.id) || selectionChanged;
    const cb = this.callbacks;
    if (request.nodes.length) cb.onNodesChange?.(request.nodes.map((node) => ({ id: node.id, type: "remove" })));
    if (request.edges.length) cb.onEdgesChange?.(request.edges.map((edge) => ({ id: edge.id, type: "remove" })));
    if (request.nodes.length) cb.onNodesDelete?.(request.nodes);
    if (request.edges.length) cb.onEdgesDelete?.(request.edges);
    cb.onDelete?.(request);
    if (selectionChanged) {
      cb.onSelectionChange?.({
        nodes: [...this.selNodes].map((id) => this.getNode(id)).filter((node): node is FlowNode => node !== undefined),
        edges: [...this.selEdges].map((id) => this.edgeById.get(id)).filter((edge): edge is FlowEdge => edge !== undefined),
      });
    }
    this.requestRender();
    return { deletedNodes: request.nodes, deletedEdges: request.edges };
  }

  /** The wanted (deletable) edges plus every edge attached to a deleted node. */
  private edgesToDelete(nodes: readonly FlowNode[], wanted: ReadonlySet<string>): FlowEdge[] {
    const gone = new Set(nodes.map((node) => node.id));
    const out: FlowEdge[] = [];
    for (const edge of this.edges) {
      if (gone.has(edge.source) || gone.has(edge.target)) out.push(edge);
      else if (wanted.has(edge.id) && edge.deletable !== false) out.push(edge);
    }
    return out;
  }

  fitView(options: FitViewOptions = {}): void {
    const bounds = this.boundsOf(options.nodes);
    if (!bounds) return;
    const padding = options.padding ?? 0.1;
    const zoom = Math.min(
      options.maxZoom ?? this.options.maxZoom,
      Math.max(
        options.minZoom ?? this.options.minZoom,
        Math.min(this.cssWidth / (bounds.width * (1 + padding)), this.cssHeight / (bounds.height * (1 + padding))),
      ),
    );
    this.setViewport(
      { x: this.cssWidth / 2 - (bounds.x + bounds.width / 2) * zoom, y: this.cssHeight / 2 - (bounds.y + bounds.height / 2) * zoom, zoom },
      { duration: options.duration ?? 0 },
    );
  }

  /** Converts a client (page) coordinate into flow space. */
  screenToFlowPosition(point: XY): XY {
    const rect = this.canvas.getBoundingClientRect();
    return this.localToFlow(point.x - rect.left, point.y - rect.top);
  }

  flowToScreenPosition(point: XY): XY {
    const rect = this.canvas.getBoundingClientRect();
    return { x: point.x * this.viewport.zoom + this.viewport.x + rect.left, y: point.y * this.viewport.zoom + this.viewport.y + rect.top };
  }

  private localToFlow(x: number, y: number): XY {
    return { x: (x - this.viewport.x) / this.viewport.zoom, y: (y - this.viewport.y) / this.viewport.zoom };
  }

  setNodePositionOverrides(positions: ReadonlyMap<string, XY> | null): void {
    // Keep the entries of an active drag or resize; replace everything else.
    const keep = this.press?.drag?.starts;
    const resizing = this.press?.resize?.id;
    for (const id of [...this.overrides.keys()]) {
      if (!keep?.has(id) && id !== resizing) this.overrides.delete(id);
    }
    if (positions) for (const [id, p] of positions) this.overrides.set(id, { x: p.x, y: p.y });
    this.layoutStamp++;
    this.requestRender();
  }

  // ------------------------------------------------------------ overlays

  /**
   * A number that changes whenever node positions or sizes may have changed.
   * While a drag or resize is in progress it changes on every call, because the
   * moved nodes are only held as temporary overrides.
   */
  private clearOverrides(): void {
    if (this.overrides.size === 0) return;
    this.overrides.clear();
    this.layoutStamp++;
  }

  layoutRevision(): number {
    if (this.overrides.size > 0) this.layoutStamp++;
    return this.layoutStamp;
  }

  /** Bounding box of every node in flow units, or null when there are none. */
  getBounds(): { x: number; y: number; width: number; height: number } | null {
    return this.boundsOf();
  }

  /**
   * Calls `visit` for every node with its current rectangle (flow units, overrides
   * applied) and the flat colour its renderer uses when zoomed far out
   * (`lodColor`), or null when the renderer has none.
   */
  forEachNodeRect(visit: (node: FlowNode, x: number, y: number, w: number, h: number, color: RGBA | null, selected: boolean) => void): void {
    for (let i = 0; i < this.nodes.length; i++) {
      if (this.hiddenFlags[i] === 1) continue;
      const node = this.nodes[i] as FlowNode;
      const selected = this.selNodes.has(node.id);
      const color = this.rendererOf(node)?.lodColor?.(node, this.chipState(selected, false, false, 0)) ?? null;
      visit(node, this.nodeX(i), this.nodeY(i), this.nodeW(i), this.nodeH(i), color, selected);
    }
  }

  /** Number of selected nodes; for overlays such as node toolbars. */
  selectedNodeCount(): number {
    return this.selNodes.size;
  }

  isNodeSelected(id: string): boolean {
    return this.selNodes.has(id);
  }

  /** True while the user is dragging nodes. */
  isDraggingNodes(): boolean {
    return this.press?.mode === "drag";
  }

  /** Size of the canvas in CSS pixels. */
  getSize(): { width: number; height: number } {
    return { width: this.cssWidth, height: this.cssHeight };
  }

  // ------------------------------------------------------------- picking

  private pickNode(flow: XY): number {
    const candidates: number[] = [];
    this.query(flow.x, flow.y, flow.x, flow.y, candidates);
    let best = -1;
    let bestOrder = -Infinity;
    for (const i of candidates) {
      const x = this.nodeX(i);
      const y = this.nodeY(i);
      if (flow.x < x || flow.y < y || flow.x > x + this.nodeW(i) || flow.y > y + this.nodeH(i)) continue;
      const order = this.orderOf(i);
      if ((order > bestOrder || (order === bestOrder && i > best)) && this.onNode(i, flow, NODE_HIT_SLACK / this.viewport.zoom)) {
        best = i;
        bestOrder = order;
      }
    }
    return best;
  }

  /** Asks the renderer whether a point in the node's box is on the node. */
  private onNode(i: number, flow: XY, tolerance: number): boolean {
    const node = this.nodes[i] as FlowNode;
    const renderer = this.rendererOf(node);
    return !renderer?.hitTest || renderer.hitTest(node, flow.x - this.nodeX(i), flow.y - this.nodeY(i), tolerance);
  }

  private pickEdge(flow: XY, layer: number | null = null): FlowEdge | null {
    const zoom = this.viewport.zoom;
    let best: FlowEdge | null = null;
    // Distances relative to each edge's own reach, so a wide hit band never beats a closer thin one unfairly.
    let bestScore = 1;
    for (const entry of this.visibleEdges) {
      if (layer !== null && this.edgeLayer(entry.edge) !== layer) continue;
      const reach = (entry.edge.interactionWidth ?? EDGE_HIT_WIDTH) / 2 / zoom;
      // Box test first: most edges are nowhere near the pointer, and this skips the polyline walk.
      if (flow.x < entry.minX - reach || flow.x > entry.maxX + reach || flow.y < entry.minY - reach || flow.y > entry.maxY + reach) continue;
      const score = distanceToPolylineSq(entry.geometry.points, flow.x, flow.y) / (reach * reach);
      if (score <= bestScore) {
        bestScore = score;
        best = entry.edge;
      }
    }
    return best;
  }

  /** Node (preferring foreground ones) or, failing that, edge under a point. */
  private pick(flow: XY): { nodeIndex: number; edge: FlowEdge | null } {
    // Edges drawn above the nodes are hit before them.
    if (this.layered()) {
      const top = this.pickEdge(flow, 1);
      if (top) return { nodeIndex: -1, edge: top };
    }
    let nodeIndex = this.pickNode(flow);
    let edge: FlowEdge | null = null;
    // Background nodes (negative z, e.g. zones) sit under edges.
    if (nodeIndex < 0 || ((this.nodes[nodeIndex] as FlowNode).zIndex ?? 0) < 0) {
      edge = this.pickEdge(flow);
      if (edge) nodeIndex = -1;
    }
    return { nodeIndex, edge };
  }

  private handlesOf(i: number): readonly HandleDef[] {
    const node = this.nodes[i] as FlowNode;
    const cache = this.cacheFor(node);
    if (!cache.handles) cache.handles = this.rendererOf(node)?.connectionHandles?.(node) ?? [];
    return cache.handles;
  }

  /** Nearest connection handle of `type` (any type when null) within `radius` flow units of a point. */
  private pickHandle(flow: XY, type: "source" | "target" | null, radius: number): { nodeId: string; handle: HandleDef } | null {
    const candidates: number[] = [];
    this.query(flow.x - radius, flow.y - radius, flow.x + radius, flow.y + radius, candidates);
    let best: { nodeId: string; handle: HandleDef } | null = null;
    let bestDistance = radius * radius;
    for (const i of candidates) {
      const ox = this.nodeX(i);
      const oy = this.nodeY(i);
      for (const handle of this.handlesOf(i)) {
        if (type !== null && handle.type !== type) continue;
        const dx = ox + handle.x - flow.x;
        const dy = oy + handle.y - flow.y;
        const d = dx * dx + dy * dy;
        if (d <= bestDistance) {
          bestDistance = d;
          best = { nodeId: (this.nodes[i] as FlowNode).id, handle };
        }
      }
    }
    return best;
  }

  /** Handle a connection can start from: source handles, or any handle in loose mode. */
  private pickStartHandle(flow: XY): { nodeId: string; handle: HandleDef } | null {
    return this.pickHandle(flow, this.options.connectionMode === "loose" ? null : "source", HANDLE_HIT);
  }

  /** Handle a connection from `from` may end on, within `radius`: not the start handle itself. */
  private pickEndHandle(from: Connecting, flow: XY, radius: number): { nodeId: string; handle: HandleDef } | null {
    const loose = this.options.connectionMode === "loose";
    const found = this.pickHandle(flow, loose ? null : from.handle.type === "source" ? "target" : "source", radius);
    if (!found || (found.nodeId === from.nodeId && found.handle.id === from.handle.id)) return null;
    return found;
  }

  /** The connection between two handles, with the source side first. */
  private connectionOf(from: { nodeId: string; handle: HandleDef }, to: { nodeId: string; handle: HandleDef }): Connection {
    // In loose mode a drag can start on a target handle; turn it around so `source` stays a source when it can.
    const swap = from.handle.type === "target" && to.handle.type === "source";
    const a = swap ? to : from;
    const b = swap ? from : to;
    return { source: a.nodeId, sourceHandle: a.handle.id === NO_HANDLE ? null : a.handle.id, target: b.nodeId, targetHandle: b.handle.id === NO_HANDLE ? null : b.handle.id };
  }

  /** Whether the given end of an edge may be dragged to another handle. */
  private reconnectableEnd(edge: FlowEdge, end: "source" | "target"): boolean {
    const own = edge.reconnectable;
    if (own === undefined) return this.options.edgesReconnectable;
    return own === true || own === end;
  }

  /** An end of a reconnectable edge near a point; selected edges first, as they sit on top. */
  private pickReconnect(flow: XY): Press["reconnect"] | null {
    if (!this.options.nodesConnectable) return null;
    const r = this.options.reconnectRadius / this.viewport.zoom;
    let best: Press["reconnect"] | null = null;
    let bestScore = Infinity;
    for (const entry of this.visibleEdges) {
      const edge = entry.edge;
      if (!this.options.edgesReconnectable && edge.reconnectable === undefined) continue;
      const pts = entry.geometry.points;
      const n = pts.length;
      const ends = [
        ["source", pts[0] as number, pts[1] as number],
        ["target", pts[n - 2] as number, pts[n - 1] as number],
      ] as const;
      for (const [end, x, y] of ends) {
        if (!this.reconnectableEnd(edge, end)) continue;
        const d = Math.hypot(x - flow.x, y - flow.y);
        if (d > r) continue;
        const score = d - (this.selEdges.has(edge.id) ? r : 0);
        if (score < bestScore) {
          bestScore = score;
          best = { edge, end };
        }
      }
    }
    return best;
  }

  /** The handle an edge is attached to at one end, as a connection can start from it. */
  private edgeHandle(edge: FlowEdge, end: "source" | "target"): { nodeId: string; handle: HandleDef } | null {
    const nodeId = end === "source" ? edge.source : edge.target;
    const handleId = end === "source" ? edge.sourceHandle : edge.targetHandle;
    const i = this.nodeIndex.get(nodeId);
    if (i === undefined) return null;
    const declared = this.handlesOf(i).find((h) => h.type === end && h.id === (handleId ?? h.id));
    if (declared && (handleId != null || this.handlesOf(i).filter((h) => h.type === end).length === 1)) return { nodeId, handle: declared };
    // No matching declared handle: describe the anchor the edge is drawn to.
    const node = this.nodes[i] as FlowNode;
    const at = this.endpoint(node, i, handleId, end);
    return { nodeId, handle: { id: handleId ?? NO_HANDLE, type: end, x: at.x - this.nodeX(i), y: at.y - this.nodeY(i), side: at.side } };
  }

  /** Points a connection at `flow`: finds the handle there and asks `isValidConnection` when it changed. */
  private aim(c: Connecting, flow: XY): void {
    c.to = flow;
    c.target = this.pickEndHandle(c, flow, this.options.connectionRadius);
    const key = c.target ? `${c.target.nodeId}/${c.target.handle.id}` : "";
    if (key === c.checked) return;
    c.checked = key;
    const check = this.callbacks.isValidConnection;
    c.valid = c.target !== null && (!check || check(this.connectionOf(c, c.target)));
  }

  /** Reports how a connection attempt ended, and connects when it ended on a valid handle. */
  private finishConnect(c: Connecting, event: MouseEvent | KeyboardEvent, connect: boolean): void {
    const i = this.nodeIndex.get(c.nodeId);
    const made = connect && c.target !== null && c.valid;
    if (made && c.target) this.callbacks.onConnect?.(this.connectionOf(c, c.target));
    if (i === undefined) return;
    const ti = c.target ? this.nodeIndex.get(c.target.nodeId) : undefined;
    this.callbacks.onConnectEnd?.(event, {
      isValid: made,
      fromNode: this.nodes[i] as FlowNode,
      fromHandle: c.handle,
      toNode: ti === undefined ? null : (this.nodes[ti] as FlowNode),
      toHandle: c.target?.handle ?? null,
      to: { ...c.to },
    });
  }

  private startConnect(event: MouseEvent, start: { nodeId: string; handle: HandleDef }, flow: XY): Connecting {
    this.callbacks.onConnectStart?.(event, { nodeId: start.nodeId, handleId: start.handle.id, handleType: start.handle.type });
    return { ...start, to: flow, target: null, valid: false, checked: "" };
  }

  private cancelClickConnect(event: MouseEvent | KeyboardEvent): void {
    const pending = this.clickConnect;
    if (!pending) return;
    this.clickConnect = null;
    pending.target = null;
    this.finishConnect(pending, event, false);
    this.requestRender();
  }

  private resizeSpecOf(i: number): ResizeSpec | null {
    const node = this.nodes[i] as FlowNode;
    return this.rendererOf(node)?.resize?.(node, this.chipState(true, false, false, 0)) ?? null;
  }

  /** Rotation a renderer gives a node, about the node's centre in flow units. Null when unrotated. */
  private rotationOf(i: number): { sin: number; cos: number; cx: number; cy: number } | null {
    const node = this.nodes[i] as FlowNode;
    const degrees = this.rendererOf(node)?.rotation?.(node) ?? 0;
    if (degrees === 0) return null;
    const radians = (degrees * Math.PI) / 180;
    return {
      sin: Math.sin(radians),
      cos: Math.cos(radians),
      cx: this.nodeX(i) + this.nodeW(i) / 2,
      cy: this.nodeY(i) + this.nodeH(i) / 2,
    };
  }

  /** Resize grip of a selected node under a point: corners first, then sides. */
  private pickResize(point: XY): Press["resize"] | null {
    if (this.selNodes.size === 0 || this.selNodes.size > 64) return null;
    const grip = RESIZE_HANDLE_PX / 2 / this.viewport.zoom + 2 / this.viewport.zoom;
    const side = 4 / this.viewport.zoom;
    for (const id of this.selNodes) {
      const i = this.nodeIndex.get(id);
      if (i === undefined || this.hiddenFlags[i] === 1) continue;
      const spec = this.resizeSpecOf(i);
      if (!spec) continue;
      const x = this.nodeX(i);
      const y = this.nodeY(i);
      const w = this.nodeW(i);
      const h = this.nodeH(i);
      // The grips turn with the node, so test the pointer in the node's own unrotated frame.
      const rotation = this.rotationOf(i);
      let flow = point;
      if (rotation) {
        const qx = point.x - rotation.cx;
        const qy = point.y - rotation.cy;
        flow = {
          x: rotation.cx + qx * rotation.cos + qy * rotation.sin,
          y: rotation.cy - qx * rotation.sin + qy * rotation.cos,
        };
      }
      const nearLeft = Math.abs(flow.x - x);
      const nearRight = Math.abs(flow.x - (x + w));
      const nearTop = Math.abs(flow.y - y);
      const nearBottom = Math.abs(flow.y - (y + h));
      const insideX = flow.x >= x - grip && flow.x <= x + w + grip;
      const insideY = flow.y >= y - grip && flow.y <= y + h + grip;
      if (!insideX || !insideY) continue;
      const cornerX = nearLeft <= grip ? -1 : nearRight <= grip ? 1 : 0;
      const cornerY = nearTop <= grip ? -1 : nearBottom <= grip ? 1 : 0;
      const base = { id, x, y, w, h, spec, sin: rotation?.sin ?? 0, cos: rotation?.cos ?? 1 };
      if (cornerX !== 0 && cornerY !== 0) return { ...base, dirX: cornerX, dirY: cornerY };
      const sideX = nearLeft <= side ? -1 : nearRight <= side ? 1 : 0;
      const sideY = nearTop <= side ? -1 : nearBottom <= side ? 1 : 0;
      if (sideX !== 0 || sideY !== 0) return { ...base, dirX: sideX, dirY: sideX !== 0 ? 0 : sideY };
    }
    return null;
  }

  private controlsOf(entry: EdgeCache): readonly EdgeControl[] {
    const selected = this.selEdges.has(entry.edge.id);
    if (!selected) return [];
    if (!entry.controls) entry.controls = this.edgeRendererOf(entry.edge)?.controls?.(entry.edge, entry.geometry, { selected }) ?? [];
    return entry.controls;
  }

  private pickControl(flow: XY): Press["control"] | null {
    if (this.selEdges.size === 0) return null;
    for (const entry of this.visibleEdges) {
      const controls = this.controlsOf(entry);
      for (let index = 0; index < controls.length; index++) {
        const control = controls[index] as EdgeControl;
        const dx = control.x - flow.x;
        const dy = control.y - flow.y;
        const r = Math.max(control.radius, 6 / this.viewport.zoom);
        if (dx * dx + dy * dy <= r * r) {
          return { edge: entry.edge, controlId: control.id, index, x: control.x, y: control.y, labelX: entry.geometry.labelX, labelY: entry.geometry.labelY };
        }
      }
    }
    return null;
  }

  // --------------------------------------------------------- interaction

  private local(event: MouseEvent): XY {
    const rect = this.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  private nodesOf(ids: Iterable<string>): FlowNode[] {
    const out: FlowNode[] = [];
    for (const id of ids) {
      const i = this.nodeIndex.get(id);
      if (i !== undefined) out.push(this.liveNode(i));
    }
    return out;
  }

  private preview: StrokePreview | null = null;
  /** The preview's finished lines are in the nodes of the next frame. */
  private previewDone = false;
  /** Touched by the eraser: not drawn while the app removes them. */
  private erasedNodes = new Set<string>();
  private erasedEdges = new Set<string>();

  /** What a press does with the `drawing` option on: draw, erase, or move the view. Null: as without it. */
  private drawingMode(event: PointerEvent): "draw" | "erase" | "pan" | null {
    const drawing = this.options.drawing;
    // The other end of a pen is button 5.
    if (!drawing || (event.button !== 0 && event.button !== 5) || this.isHeld(this.options.panActivationKeyCode, event)) return null;
    if (drawing.pointers && !drawing.pointers.some((type) => type === event.pointerType)) return "pan";
    return drawing.tool === "eraser" || event.button === 5 ? "erase" : "draw";
  }

  private startSketch(press: Press, event: PointerEvent): void {
    const o = this.options.drawing as DrawingOptions;
    const sketch: NonNullable<Press["sketch"]> = { started: performance.now(), touch: event.pointerType === "touch", last: press.startFlow, nodes: [], edges: [] };
    press.sketch = sketch;
    // A hand that was resting on the screen must not move the view under the pen.
    this.pinch = null;
    if (press.mode === "erase") {
      this.eraseAlong(sketch, sketch.last);
      return;
    }
    const pressure = event.pointerType === "pen" && o.pressure !== false;
    const build = new StrokeBuilder(o.smoothing ?? 0.5, this.viewport.zoom, pressure);
    const stroke = { color: o.color ?? DEFAULT_STROKE_COLOR, width: o.width ?? DEFAULT_STROKE_WIDTH, opacity: o.opacity ?? 1, pointerType: event.pointerType || "mouse" };
    sketch.build = build;
    sketch.stroke = stroke;
    build.add(press.startFlow.x, press.startFlow.y, event.pressure);
    this.preview ??= new StrokePreview(this.canvas, () => ({ ...this.viewport, dpr: this.dpr }));
    this.preview.start(() => ({ ...stroke, points: build.current() }));
  }

  private moveSketch(sketch: NonNullable<Press["sketch"]>, event: PointerEvent): void {
    // Everything the device measured since the last frame, not only the latest position.
    const all = event.type === "pointermove" ? (event.getCoalescedEvents?.() ?? []) : [];
    const rect = this.canvas.getBoundingClientRect();
    for (const e of all.length > 0 ? all : [event]) {
      const flow = this.localToFlow(e.clientX - rect.left, e.clientY - rect.top);
      if (!sketch.build) this.eraseAlong(sketch, flow);
      // Lifting the pen reports no pressure; the line keeps what it had.
      else if (event.type === "pointermove") sketch.build.add(flow.x, flow.y, e.pressure);
      sketch.last = flow;
    }
    if (sketch.build) this.preview?.request();
  }

  private endSketch(press: Press, event: PointerEvent): void {
    const sketch = press.sketch as NonNullable<Press["sketch"]>;
    this.moveSketch(sketch, event);
    if (sketch.build && sketch.stroke) {
      const stroke: Stroke = { ...sketch.stroke, points: sketch.build.current() };
      this.preview?.finish(stroke);
      this.callbacks.onStep?.();
      this.callbacks.onDraw?.(stroke);
      return;
    }
    if (sketch.nodes.length === 0 && sketch.edges.length === 0) return;
    this.callbacks.onStep?.();
    void this.removeErased(sketch.nodes, sketch.edges);
  }

  /** Asks for the removal of what one sweep touched, and shows again whatever stays. */
  private async removeErased(nodes: string[], edges: string[]): Promise<void> {
    let goneNodes = new Set<string>();
    let goneEdges = new Set<string>();
    try {
      const { deletedNodes, deletedEdges } = await this.deleteElements({ nodes: nodes.map((id) => ({ id })), edges: edges.map((id) => ({ id })) });
      goneNodes = new Set(deletedNodes.map((node) => node.id));
      goneEdges = new Set(deletedEdges.map((edge) => edge.id));
    } finally {
      // Refused by `onBeforeDelete`, or it failed.
      this.showErased(nodes.filter((id) => !goneNodes.has(id)), edges.filter((id) => !goneEdges.has(id)));
    }
    // An app that ignores the change keeps its nodes.
    setTimeout(() => this.showErased(nodes, edges), 300);
  }

  private showErased(nodes: readonly string[], edges: readonly string[]): void {
    let changed = false;
    for (const id of nodes) changed = this.erasedNodes.delete(id) || changed;
    for (const id of edges) changed = this.erasedEdges.delete(id) || changed;
    if (changed) this.requestRender();
  }

  /** Marks what the eraser touches on its way to `b`. */
  private eraseAlong(sketch: NonNullable<Press["sketch"]>, b: XY): void {
    const a = sketch.last;
    const radius = (this.options.drawing?.eraserSize ?? 16) / 2 / this.viewport.zoom;
    const steps = Math.min(400, Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (radius / 2))));
    const at = (k: number): XY => ({ x: a.x + ((b.x - a.x) * k) / steps, y: a.y + ((b.y - a.y) * k) / steps });
    const hits: number[] = [];
    this.query(Math.min(a.x, b.x) - radius, Math.min(a.y, b.y) - radius, Math.max(a.x, b.x) + radius, Math.max(a.y, b.y) + radius, hits);
    const before = sketch.nodes.length + sketch.edges.length;
    for (const i of hits) {
      const node = this.nodes[i] as FlowNode;
      if (!this.rendererOf(node)?.erasable || node.deletable === false || this.erasedNodes.has(node.id)) continue;
      const x = this.nodeX(i);
      const y = this.nodeY(i);
      for (let k = 0; k <= steps; k++) {
        const p = at(k);
        const dx = Math.max(x - p.x, 0, p.x - x - this.nodeW(i));
        const dy = Math.max(y - p.y, 0, p.y - y - this.nodeH(i));
        if (dx * dx + dy * dy > radius * radius || !this.onNode(i, p, radius)) continue;
        this.erasedNodes.add(node.id);
        sketch.nodes.push(node.id);
        break;
      }
    }
    for (const entry of this.visibleEdges) {
      const edge = entry.edge;
      if (!this.edgeRendererOf(edge)?.erasable || edge.deletable === false || this.erasedEdges.has(edge.id)) continue;
      const reach = radius + this.edgeStyle(edge).width / 2;
      for (let k = 0; k <= steps; k++) {
        const p = at(k);
        if (p.x < entry.minX - reach || p.x > entry.maxX + reach || p.y < entry.minY - reach || p.y > entry.maxY + reach) continue;
        if (distanceToPolylineSq(entry.geometry.points, p.x, p.y) > reach * reach) continue;
        this.erasedEdges.add(edge.id);
        sketch.edges.push(edge.id);
        break;
      }
    }
    if (sketch.nodes.length + sketch.edges.length > before) this.requestRender();
  }

  private onPointerDown = (event: PointerEvent): void => {
    const busy = this.press?.sketch;
    if (busy) {
      // One line at a time, but a second finger right after the first pinches, and a pen goes
      // before the hand that touched first. The same pointer again: its release never came.
      const pinches = busy.touch && event.pointerType === "touch" && performance.now() - busy.started < PINCH_GRACE_MS;
      const pen = busy.touch && event.pointerType === "pen";
      if (!pinches && !pen && this.press?.pointerId !== event.pointerId) return;
      this.cancelPress();
    }
    // A third finger on the screen does not draw.
    if (this.pinch && this.options.drawing && event.pointerType === "touch") return;
    if (event.pointerType === "touch") {
      this.touches.set(event.pointerId, this.local(event));
      if (this.touches.size === 2) {
        this.cancelPress();
        const [a, b] = [...this.touches.values()] as [XY, XY];
        this.pinch = { distance: Math.hypot(b.x - a.x, b.y - a.y) || 1, midX: (a.x + b.x) / 2, midY: (a.y + b.y) / 2, viewport: { ...this.viewport } };
        return;
      }
    }
    const drawing = this.drawingMode(event);
    if (!drawing && event.button !== 0 && event.button !== 1) return;
    this.active = true;
    cancelAnimationFrame(this.animation);
    const p = this.local(event);
    const flow = this.localToFlow(p.x, p.y);
    const press: Press = {
      pointerId: event.pointerId,
      button: event.button,
      startX: p.x,
      startY: p.y,
      startFlow: flow,
      viewport: { ...this.viewport },
      mode: "pending",
      boxKey: this.isHeld(this.options.selectionKeyCode, event),
      panKey: this.isHeld(this.options.panActivationKeyCode, event),
      nodeIndex: -1,
      edge: null,
    };
    if (drawing) {
      press.mode = drawing;
      if (drawing !== "pan") this.startSketch(press, event);
    } else if (event.button === 0 && !press.panKey) {
      const resize = this.options.nodesDraggable ? this.pickResize(flow) : null;
      const control = resize ? null : this.pickControl(flow);
      const pending = this.clickConnect;
      const end = pending && this.options.nodesConnectable ? this.pickEndHandle(pending, flow, HANDLE_HIT) : null;
      const reconnect = resize || control || end ? null : this.pickReconnect(flow);
      const handle = resize || control || end || reconnect || !this.options.nodesConnectable ? null : this.pickStartHandle(flow);
      if (end) press.connectEnd = end;
      else if (resize) press.resize = resize;
      else if (control) press.control = control;
      else if (reconnect) press.reconnect = reconnect;
      else if (handle) press.connect = { ...handle, to: flow, target: null, valid: false, checked: "" };
      else {
        const hit = this.pick(flow);
        press.nodeIndex = hit.nodeIndex;
        press.edge = hit.edge;
      }
    }
    this.press = press;
    try {
      this.canvas.setPointerCapture(event.pointerId);
    } catch {
      // Not every pointer can be captured (e.g. synthetic events); dragging still works inside the canvas.
    }
  };

  /** Decides what a press turns into once the pointer has moved far enough. */
  private beginGesture(press: Press, event: PointerEvent): void {
    if (press.resize) {
      press.mode = "resize";
    } else if (press.control) {
      press.mode = "control";
      this.callbacks.onEdgeControlDrag?.({ ...press.control, phase: "start", dx: 0, dy: 0 });
    } else if (press.reconnect) {
      // The end that stays put is where the new connection starts from.
      const { edge, end } = press.reconnect;
      const fixed = this.edgeHandle(edge, end === "source" ? "target" : "source");
      if (fixed) {
        press.mode = "reconnect";
        this.cancelClickConnect(event);
        press.connect = { ...fixed, to: press.startFlow, target: null, valid: false, checked: "" };
        this.callbacks.onReconnectStart?.(event, edge, end);
      } else {
        press.mode = "none";
      }
    } else if (press.connect) {
      press.mode = "connect";
      this.cancelClickConnect(event);
      press.connect = this.startConnect(event, press.connect, press.startFlow);
    } else {
      const node = press.nodeIndex >= 0 ? (this.nodes[press.nodeIndex] as FlowNode) : null;
      if (press.panKey) {
        press.mode = "pan";
      } else if (press.button === 0 && press.boxKey && this.options.elementsSelectable) {
        // The selection key always draws a selection box, even when the drag starts on a node.
        press.mode = "box";
        press.box = { ...press.startFlow };
      } else if (node && press.button === 0 && this.options.nodesDraggable && node.draggable !== false && this.onDragHandle(press.nodeIndex, press.startFlow)) {
        // Dragging an unselected node selects it first, as XY Flow does.
        if (this.options.elementsSelectable && !this.selNodes.has(node.id)) {
          const additive = this.isHeld(this.options.multiSelectionKeyCode, event);
          this.select(new Set(additive ? [...this.selNodes, node.id] : [node.id]), additive ? new Set(this.selEdges) : new Set());
        }
        const ids = this.selNodes.has(node.id) ? [...this.selNodes] : [node.id];
        const starts = new Map<string, XY>();
        const box: Bounds = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
        let own: Bounds | null = null;
        for (const id of ids) {
          const i = this.nodeIndex.get(id);
          if (i === undefined || (this.nodes[i] as FlowNode).draggable === false) continue;
          const x = this.nodeX(i);
          const y = this.nodeY(i);
          const w = this.nodeW(i);
          const h = this.nodeH(i);
          starts.set(id, { x, y });
          box.x0 = Math.min(box.x0, x);
          box.y0 = Math.min(box.y0, y);
          box.x1 = Math.max(box.x1, x + w);
          box.y1 = Math.max(box.y1, y + h);
          const extent = (this.nodes[i] as FlowNode).extent;
          if (extent) {
            // The moves that keep this node inside its own extent.
            const b = boundsOfExtent(extent);
            const range = { x0: b.x0 - x, y0: b.y0 - y, x1: b.x1 - (x + w), y1: b.y1 - (y + h) };
            own = own ? intersect(own, range) : range;
          }
        }
        press.drag = { primary: node.id, starts, box, own };
        press.mode = "drag";
        this.callbacks.onNodeDragStart?.(event, this.liveNode(press.nodeIndex), this.nodesOf(starts.keys()));
      } else if (node && press.button === 0) {
        // A press on a node that may not be dragged (or outside its drag handle) never pans.
        press.mode = "none";
      } else if (press.button === 0 && this.options.elementsSelectable && !this.options.panOnDrag && this.options.selectionOnDrag) {
        press.mode = "box";
        press.box = { ...press.startFlow };
      } else if (press.button === 1 || this.options.panOnDrag) {
        press.mode = "pan";
      } else {
        press.mode = "none";
      }
    }
    this.canvas.style.cursor = press.mode === "pan" || press.mode === "drag" ? "grabbing" : press.mode === "connect" || press.mode === "reconnect" ? "crosshair" : this.canvas.style.cursor;
  }

  private onPointerMove = (event: PointerEvent): void => {
    const p = this.local(event);
    if (event.pointerType === "touch" && this.touches.has(event.pointerId)) {
      this.touches.set(event.pointerId, p);
      if (this.pinch && this.touches.size === 2) {
        const [a, b] = [...this.touches.values()] as [XY, XY];
        const midX = (a.x + b.x) / 2;
        const midY = (a.y + b.y) / 2;
        const start = this.pinch.viewport;
        const zoom = this.clampZoom((start.zoom * Math.hypot(b.x - a.x, b.y - a.y)) / this.pinch.distance);
        const k = zoom / start.zoom;
        this.applyViewport({ x: midX - (this.pinch.midX - start.x) * k, y: midY - (this.pinch.midY - start.y) * k, zoom });
        return;
      }
    }
    const press = this.press;
    if (!press) {
      if (this.clickConnect) {
        this.aim(this.clickConnect, this.localToFlow(p.x, p.y));
        this.requestRender();
      }
      this.updateHover(event, p);
      return;
    }
    if (press.sketch) {
      if (press.pointerId === event.pointerId) this.moveSketch(press.sketch, event);
      return;
    }
    if (press.mode === "pending") {
      const threshold = press.nodeIndex >= 0 && !press.panKey && !press.boxKey ? this.options.nodeDragThreshold : DRAG_THRESHOLD;
      if (Math.hypot(p.x - press.startX, p.y - press.startY) < threshold) return;
      this.beginGesture(press, event);
    }
    this.lastMove = { event, x: p.x, y: p.y };
    this.updateGesture(press, event, p);
    this.maybeAutoPan(press);
  };

  /** Applies the pointer position to the active gesture. Also re-run by auto-pan after the view moves. */
  private updateGesture(press: Press, event: PointerEvent, p: XY): void {
    const dx = p.x - press.startX;
    const dy = p.y - press.startY;
    const zoom = this.viewport.zoom;
    const flow = this.localToFlow(p.x, p.y);

    if (press.mode === "drag" && press.drag) {
      const start = press.drag.starts.get(press.drag.primary) ?? { x: 0, y: 0 };
      // Measured in flow space, so the node stays under the cursor when the view moves mid-drag.
      let x = start.x + flow.x - press.startFlow.x;
      let y = start.y + flow.y - press.startFlow.y;
      const snap = this.options.snapGrid;
      if (snap) {
        x = Math.round(x / snap[0]) * snap[0];
        y = Math.round(y / snap[1]) * snap[1];
      }
      const move = this.clampDrag(press.drag, x - start.x, y - start.y);
      const moveX = move.x;
      const moveY = move.y;
      for (const [id, origin] of press.drag.starts) this.overrides.set(id, { x: origin.x + moveX, y: origin.y + moveY });
      const primary = this.nodeIndex.get(press.drag.primary);
      if (primary !== undefined) this.callbacks.onNodeDrag?.(event, this.liveNode(primary), this.nodesOf(press.drag.starts.keys()));
      this.requestRender();
    } else if (press.mode === "pan") {
      this.applyViewport({ x: press.viewport.x + dx, y: press.viewport.y + dy, zoom });
    } else if (press.mode === "box" && press.box) {
      press.box = flow;
      const x0 = Math.min(press.startFlow.x, flow.x);
      const y0 = Math.min(press.startFlow.y, flow.y);
      const x1 = Math.max(press.startFlow.x, flow.x);
      const y1 = Math.max(press.startFlow.y, flow.y);
      const hits: number[] = [];
      this.query(x0, y0, x1, y1, hits);
      const selected = new Set<string>();
      const partial = this.options.boxSelectionMode === "partial";
      for (const i of hits) {
        // `query` returns every node touching the box; "full" keeps only those entirely inside.
        if (partial || this.nodeX(i) >= x0 && this.nodeY(i) >= y0 && this.nodeX(i) + this.nodeW(i) <= x1 && this.nodeY(i) + this.nodeH(i) <= y1) {
          selected.add((this.nodes[i] as FlowNode).id);
        }
      }
      this.select(selected, new Set());
      this.requestRender();
    } else if (press.mode === "resize" && press.resize) {
      const r = press.resize;
      // Pointer movement along the node's own (possibly rotated) axes.
      const fx = (dx * r.cos + dy * r.sin) / zoom;
      const fy = (-dx * r.sin + dy * r.cos) / zoom;
      let { x, y, w, h } = r;
      if (r.dirX === 1) w = Math.max(r.spec.minWidth, r.w + fx);
      if (r.dirX === -1) {
        w = Math.max(r.spec.minWidth, r.w - fx);
        x = r.x + (r.w - w);
      }
      if (r.dirY === 1) h = Math.max(r.spec.minHeight, r.h + fy);
      if (r.dirY === -1) {
        h = Math.max(r.spec.minHeight, r.h - fy);
        y = r.y + (r.h - h);
      }
      const limit = this.nodeLimit(r.id);
      if (limit) {
        // Only the edges being dragged move, so only they are held back; the minimum size still wins.
        if (r.dirX === 1) w = Math.max(r.spec.minWidth, Math.min(w, limit.x1 - x));
        if (r.dirX === -1 && x < limit.x0) {
          x = limit.x0;
          w = Math.max(r.spec.minWidth, r.x + r.w - x);
        }
        if (r.dirY === 1) h = Math.max(r.spec.minHeight, Math.min(h, limit.y1 - y));
        if (r.dirY === -1 && y < limit.y0) {
          y = limit.y0;
          h = Math.max(r.spec.minHeight, r.y + r.h - y);
        }
      }
      this.overrides.set(r.id, { x, y, w, h });
      this.requestRender();
    } else if (press.mode === "control" && press.control) {
      this.callbacks.onEdgeControlDrag?.({ ...press.control, phase: "move", x: press.control.x + dx / zoom, y: press.control.y + dy / zoom, dx: dx / zoom, dy: dy / zoom });
    } else if ((press.mode === "connect" || press.mode === "reconnect") && press.connect) {
      this.aim(press.connect, flow);
      this.requestRender();
    }
  }

  /** The visible part of the canvas, in flow units. */
  private visibleBounds(): Bounds {
    const { x, y, zoom } = this.viewport;
    return { x0: -x / zoom, y0: -y / zoom, x1: (this.cssWidth - x) / zoom, y1: (this.cssHeight - y) / zoom };
  }

  /** Where a node may go: the flow's `nodeExtent` narrowed by the node's own `extent`. Null when unlimited. */
  private nodeLimit(id: string): Bounds | null {
    const flow = this.options.nodeExtent;
    const i = this.nodeIndex.get(id);
    const own = i === undefined ? undefined : (this.nodes[i] as FlowNode).extent;
    if (!flow && !own) return null;
    let limit = flow === "viewport" ? this.visibleBounds() : flow ? boundsOfExtent(flow) : UNBOUNDED;
    if (own) limit = intersect(limit, boundsOfExtent(own));
    return limit;
  }

  /**
   * Holds a drag inside the limits. The flow's `nodeExtent` applies to the box around
   * every dragged node, so a selection stops as one block and keeps its shape (XY Flow
   * clamps each node on its own). Nodes' own extents narrow the allowed move further.
   */
  private clampDrag(drag: NonNullable<Press["drag"]>, mx: number, my: number): XY {
    const flow = this.options.nodeExtent;
    if (flow) {
      let limit: Bounds;
      if (flow === "viewport") {
        // Nodes already partly off screen at the start may stay there, but never go further out.
        const visible = this.visibleBounds();
        const b = drag.box;
        limit = { x0: Math.min(visible.x0, b.x0), y0: Math.min(visible.y0, b.y0), x1: Math.max(visible.x1, b.x1), y1: Math.max(visible.y1, b.y1) };
      } else {
        limit = boundsOfExtent(flow);
      }
      mx = clampMove(mx, drag.box.x0, drag.box.x1, limit.x0, limit.x1);
      my = clampMove(my, drag.box.y0, drag.box.y1, limit.y0, limit.y1);
    }
    if (drag.own) {
      mx = drag.own.x0 > drag.own.x1 ? drag.own.x0 : Math.min(drag.own.x1, Math.max(drag.own.x0, mx));
      my = drag.own.y0 > drag.own.y1 ? drag.own.y0 : Math.min(drag.own.y1, Math.max(drag.own.y0, my));
    }
    return { x: mx, y: my };
  }

  /** Whether a gesture of this kind should scroll the view near the edge. */
  private autoPans(press: Press): boolean {
    const o = this.options;
    // A drag held inside the visible area must not move that area: the two would chase each other.
    return (press.mode === "drag" && o.autoPanOnNodeDrag && o.nodeExtent !== "viewport") || ((press.mode === "connect" || press.mode === "reconnect") && o.autoPanOnConnect) || (press.mode === "box" && o.autoPanOnSelect);
  }

  /** Pan velocity (CSS px per frame) for a pointer near the canvas edge; zero away from it. */
  private autoPanVelocity(x: number, y: number): XY {
    const speed = this.options.autoPanSpeed;
    const pull = (d: number) => (d < AUTO_PAN_MARGIN ? speed * Math.min(1, (AUTO_PAN_MARGIN - Math.max(d, 0)) / AUTO_PAN_MARGIN) : 0);
    return {
      x: pull(x) - pull(this.cssWidth - x),
      y: pull(y) - pull(this.cssHeight - y),
    };
  }

  /** Starts the auto-pan loop when a gesture nears the edge. It stops by itself when the pointer leaves the margin. */
  private maybeAutoPan(press: Press): void {
    if (this.autoPanFrame || !this.lastMove || !this.autoPans(press)) return;
    const v = this.autoPanVelocity(this.lastMove.x, this.lastMove.y);
    if (v.x === 0 && v.y === 0) return;
    this.autoPanFrame = requestAnimationFrame(this.autoPanTick);
  }

  private autoPanTick = (): void => {
    this.autoPanFrame = 0;
    const press = this.press;
    const last = this.lastMove;
    if (!press || !last || this.destroyed || !this.autoPans(press)) return;
    const v = this.autoPanVelocity(last.x, last.y);
    if (v.x === 0 && v.y === 0) return;
    this.applyViewport({ x: this.viewport.x + v.x, y: this.viewport.y + v.y, zoom: this.viewport.zoom });
    // The pointer has not moved on screen, but the flow under it has: update the gesture to match.
    this.updateGesture(press, last.event, { x: last.x, y: last.y });
    this.autoPanFrame = requestAnimationFrame(this.autoPanTick);
  };

  /** True when the node has no drag handle, or the point is on it. */
  private onDragHandle(i: number, flow: XY): boolean {
    const node = this.nodes[i] as FlowNode;
    if (!node.dragHandle) return true;
    return this.rendererOf(node)?.hitRegion?.(node, flow.x - this.nodeX(i), flow.y - this.nodeY(i)) === node.dragHandle;
  }

  /** Whether one of `code`'s keys is down. Modifiers are read from the event itself, which is always exact. */
  private isHeld(code: KeyCode | null, event: MouseEvent | KeyboardEvent): boolean {
    for (const k of keyList(code)) {
      const modifier = MODIFIERS[k];
      if (modifier ? event[modifier] : this.keys.has(k)) return true;
    }
    return false;
  }

  private cancelPress(): void {
    const press = this.press;
    if (!press) return;
    this.press = null;
    this.stopAutoPan();
    if (press.mode === "drag" || press.mode === "resize") this.clearOverrides();
    if (press.mode === "draw") this.preview?.cancel();
    if (press.mode === "erase" && press.sketch) this.showErased(press.sketch.nodes, press.sketch.edges);
    this.canvas.style.cursor = drawingCursor(this.options.drawing);
    this.requestRender();
  }

  private onPointerUp = (event: PointerEvent): void => {
    if (event.pointerType === "touch") {
      this.touches.delete(event.pointerId);
      if (this.touches.size < 2) this.pinch = null;
    }
    const press = this.press;
    if (!press || press.pointerId !== event.pointerId) return;
    if (press.sketch && event.type === "pointercancel") {
      this.cancelPress();
      return;
    }
    this.press = null;
    this.stopAutoPan();
    this.canvas.style.cursor = drawingCursor(this.options.drawing);
    if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
    if (press.sketch) {
      this.endSketch(press, event);
      return;
    }
    const cancelled = event.type === "pointercancel";
    this.requestRender();

    if (press.mode === "drag" && press.drag) {
      // The overrides stay until the host hands back nodes with the new positions.
      const moved = this.nodesOf(press.drag.starts.keys());
      const primary = this.nodeIndex.get(press.drag.primary);
      if (primary !== undefined) this.callbacks.onNodeDragStop?.(event, this.liveNode(primary), moved);
      if (cancelled) {
        this.clearOverrides();
        return;
      }
      const changes: NodeChange[] = moved.map((node) => ({ id: node.id, type: "position", position: { ...node.position }, dragging: false }));
      if (changes.length) this.callbacks.onNodesChange?.(changes);
      return;
    }
    if (press.mode === "resize" && press.resize) {
      const o = this.overrides.get(press.resize.id);
      if (!o || cancelled) {
        this.clearOverrides();
        return;
      }
      this.callbacks.onNodesChange?.([
        { id: press.resize.id, type: "dimensions", dimensions: { width: o.w ?? press.resize.w, height: o.h ?? press.resize.h }, resizing: false, setAttributes: true },
        { id: press.resize.id, type: "position", position: { x: o.x, y: o.y }, dragging: false },
      ]);
      return;
    }
    if (press.mode === "control" && press.control) {
      const p = this.local(event);
      const zoom = this.viewport.zoom;
      const dx = (p.x - press.startX) / zoom;
      const dy = (p.y - press.startY) / zoom;
      this.callbacks.onEdgeControlDrag?.({ ...press.control, phase: "end", x: press.control.x + dx, y: press.control.y + dy, dx, dy });
      return;
    }
    if (press.mode === "connect" && press.connect) {
      this.finishConnect(press.connect, event, !cancelled);
      return;
    }
    if (press.mode === "reconnect" && press.connect && press.reconnect) {
      const c = press.connect;
      const { edge, end } = press.reconnect;
      const made = !cancelled && c.target !== null && c.valid;
      if (made && c.target) this.callbacks.onReconnect?.(edge, this.connectionOf(c, c.target));
      const i = this.nodeIndex.get(c.nodeId);
      const ti = c.target ? this.nodeIndex.get(c.target.nodeId) : undefined;
      if (i !== undefined) {
        this.callbacks.onReconnectEnd?.(event, edge, end, {
          isValid: made,
          fromNode: this.nodes[i] as FlowNode,
          fromHandle: c.handle,
          toNode: ti === undefined ? null : (this.nodes[ti] as FlowNode),
          toHandle: c.target?.handle ?? null,
          to: { ...c.to },
        });
      }
      return;
    }
    if (press.mode === "pending" && !cancelled && press.button === 0) {
      // Click-to-connect: the second click lands on a handle, or the first one starts the wait.
      const pending = this.clickConnect;
      if (pending && press.connectEnd) {
        this.clickConnect = null;
        pending.to = press.startFlow;
        pending.target = press.connectEnd;
        pending.checked = "";
        const check = this.callbacks.isValidConnection;
        pending.valid = !check || check(this.connectionOf(pending, pending.target));
        this.finishConnect(pending, event, true);
        this.requestRender();
        return;
      }
      if (press.connect && this.options.connectOnClick) {
        this.cancelClickConnect(event);
        this.clickConnect = this.startConnect(event, press.connect, press.startFlow);
        this.requestRender();
        return;
      }
      // A click anywhere else gives up a waiting connection and is otherwise an ordinary click.
      if (pending) this.cancelClickConnect(event);
    }
    if (press.mode !== "pending" || cancelled || press.button !== 0) return;

    // A press that never moved is a click.
    const node = press.nodeIndex >= 0 ? (this.nodes[press.nodeIndex] as FlowNode) : null;
    const edge = press.edge;
    const additive = this.isHeld(this.options.multiSelectionKeyCode, event);
    const key = node ? `n:${node.id}` : edge ? `e:${edge.id}` : "pane";
    const now = performance.now();
    const isDouble = now - this.lastClick.time < DOUBLE_CLICK_MS && this.lastClick.key === key;
    this.lastClick = { time: isDouble ? 0 : now, key };

    if (this.options.elementsSelectable) {
      if (node) {
        if (additive) {
          const next = new Set(this.selNodes);
          if (next.has(node.id)) next.delete(node.id);
          else next.add(node.id);
          this.select(next, new Set(this.selEdges));
        } else {
          this.select(new Set([node.id]), new Set());
        }
      } else if (edge) {
        if (additive) {
          const next = new Set(this.selEdges);
          if (next.has(edge.id)) next.delete(edge.id);
          else next.add(edge.id);
          this.select(new Set(this.selNodes), next);
        } else {
          this.select(new Set(), new Set([edge.id]));
        }
      } else {
        this.select(new Set(), new Set());
      }
    }
    if (node) {
      // Where the press landed, so a tap without a prior hover still names the region.
      const info = this.hoverInfo(press.nodeIndex, press.startFlow);
      this.callbacks.onNodeClick?.(event, node, info);
      if (isDouble) this.callbacks.onNodeDoubleClick?.(event, node, info);
    } else if (edge) {
      this.callbacks.onEdgeClick?.(event, edge);
    } else {
      this.callbacks.onPaneClick?.(event);
      if (isDouble && this.options.zoomOnDoubleClick) {
        const p = this.local(event);
        this.zoomAt(p.x, p.y, this.viewport.zoom * (event.shiftKey ? 0.5 : 2), 200);
      }
    }
  };

  private updateHover(event: PointerEvent, p: XY): void {
    if (this.options.drawing) {
      // Nothing under the pen can be used, so nothing lights up.
      this.onPointerLeave(event);
      this.canvas.style.cursor = drawingCursor(this.options.drawing);
      return;
    }
    const flow = this.localToFlow(p.x, p.y);
    let cursor = this.options.panOnDrag ? "grab" : "default";
    let nodeIndex = -1;
    let edge: FlowEdge | null = null;
    /** The node shown as hovered: also while the pointer is on its grips or handles. */
    let over = -1;

    const resize = this.options.nodesDraggable ? this.pickResize(flow) : null;
    if (resize) {
      over = this.nodeIndex.get(resize.id) ?? -1;
      cursor = resize.dirX !== 0 && resize.dirY !== 0 ? (resize.dirX === resize.dirY ? "nwse-resize" : "nesw-resize") : resize.dirX !== 0 ? "ew-resize" : "ns-resize";
    } else if (this.pickControl(flow)) {
      cursor = "grab";
    } else if (this.pickReconnect(flow)) {
      cursor = "move";
    } else {
      const hit = this.pick(flow);
      nodeIndex = hit.nodeIndex;
      edge = hit.edge;
      over = nodeIndex;
      const handle = !this.options.nodesConnectable ? null : this.clickConnect ? this.pickEndHandle(this.clickConnect, flow, HANDLE_HIT) : this.pickStartHandle(flow);
      if (handle) {
        cursor = "crosshair";
        if (over < 0) over = this.nodeIndex.get(handle.nodeId) ?? -1;
      }
      else if (edge) cursor = "pointer";
      else if (nodeIndex >= 0) cursor = this.options.nodesDraggable && (this.nodes[nodeIndex] as FlowNode).draggable !== false && this.onDragHandle(nodeIndex, flow) ? "grab" : "default";
    }
    this.canvas.style.cursor = cursor;
    this.setDrawHover(over, flow);

    const node = nodeIndex >= 0 ? (this.nodes[nodeIndex] as FlowNode) : null;
    if ((node?.id ?? null) !== this.hoverNodeId) {
      const previous = this.hoverNodeId ? this.getNode(this.hoverNodeId) : undefined;
      if (previous) this.callbacks.onNodeMouseLeave?.(event, previous);
      this.hoverNodeId = node?.id ?? null;
      if (node) this.callbacks.onNodeMouseEnter?.(event, node, this.hoverInfo(nodeIndex, flow));
    } else if (node && this.callbacks.onNodeMouseMove) {
      this.callbacks.onNodeMouseMove(event, node, this.hoverInfo(nodeIndex, flow));
    }
    if ((edge?.id ?? null) !== this.hoverEdgeId) {
      const previous = this.hoverEdgeId ? this.edgeById.get(this.hoverEdgeId) : undefined;
      if (previous) this.callbacks.onEdgeMouseLeave?.(event, previous);
      this.hoverEdgeId = edge?.id ?? null;
      if (edge) this.callbacks.onEdgeMouseEnter?.(event, edge);
    }
    if (!node && !edge) this.callbacks.onPaneMouseMove?.(event);
  }

  /** Redraws only when the node's renderer shows what changed. */
  private setDrawHover(i: number, flow: XY): void {
    const was = this.drawHover;
    const node = i >= 0 ? (this.nodes[i] as FlowNode) : null;
    const id = node?.id ?? null;
    if (id === null && was.id === null) return;
    // The region is asked for only where a renderer uses the pointer. One that looked only at
    // `hovered` so far may ask for the region once that is true.
    const reads = node ? this.hoverReads(node) : 0;
    const region = node && reads & (READ_HOVER | READ_REGION) ? (this.rendererOf(node)?.hitRegion?.(node, flow.x - this.nodeX(i), flow.y - this.nodeY(i)) ?? null) : null;
    if (id === was.id && region === was.region) return;
    const left = was.id !== null && id !== was.id ? this.getNode(was.id) : undefined;
    this.drawHover = { id, region };
    if (reads & READ_REGION || (reads & READ_HOVER && id !== was.id) || (left && this.hoverReads(left) & (READ_HOVER | READ_REGION))) this.requestRender();
  }

  /** What a node's renderer looked at when it last drew, as its list or as a flat chip. */
  private hoverReads(node: FlowNode): number {
    let reads = this.nodeCache.get(node.data)?.reads ?? 0;
    for (const chip of this.chip) reads |= chip.reads;
    return reads;
  }

  private hoverInfo(i: number, flow: XY): NodeHoverInfo {
    const node = this.nodes[i] as FlowNode;
    const x = flow.x - this.nodeX(i);
    const y = flow.y - this.nodeY(i);
    return { x, y, region: this.rendererOf(node)?.hitRegion?.(node, x, y) ?? null };
  }

  private onPointerLeave = (event: PointerEvent): void => {
    if (this.press) return;
    const node = this.hoverNodeId ? this.getNode(this.hoverNodeId) : undefined;
    const edge = this.hoverEdgeId ? this.edgeById.get(this.hoverEdgeId) : undefined;
    this.hoverNodeId = null;
    this.hoverEdgeId = null;
    this.setDrawHover(-1, { x: 0, y: 0 });
    if (node) this.callbacks.onNodeMouseLeave?.(event, node);
    if (edge) this.callbacks.onEdgeMouseLeave?.(event, edge);
  };

  private onWheel = (event: WheelEvent): void => {
    const o = this.options;
    // Browsers report a trackpad pinch as a wheel event with ctrlKey set.
    const pinch = event.ctrlKey && o.zoomOnPinch;
    const zoomKey = this.isHeld(o.zoomActivationKeyCode, event);
    if (!pinch && o.panOnScroll && !zoomKey) {
      event.preventDefault();
      cancelAnimationFrame(this.animation);
      const scale = event.deltaMode === 1 ? 20 : event.deltaMode ? this.cssHeight : 1;
      let dx = event.deltaX * scale;
      let dy = event.deltaY * scale;
      // Shift + wheel on a mouse scrolls sideways, as on a page.
      if (event.shiftKey && dx === 0 && o.panOnScrollMode !== "vertical") {
        dx = dy;
        dy = 0;
      }
      if (o.panOnScrollMode === "vertical") dx = 0;
      if (o.panOnScrollMode === "horizontal") dy = 0;
      const speed = o.panOnScrollSpeed;
      this.applyViewport({ x: this.viewport.x - dx * speed, y: this.viewport.y - dy * speed, zoom: this.viewport.zoom });
      return;
    }
    if (!pinch && !zoomKey && !(o.zoomOnScroll && !o.panOnScroll)) return;
    if (event.ctrlKey && !o.zoomOnPinch && !zoomKey) return;
    event.preventDefault();
    cancelAnimationFrame(this.animation);
    const p = this.local(event);
    const unit = event.deltaMode === 1 ? 0.05 : event.deltaMode ? 1 : 0.002;
    const factor = Math.pow(2, -event.deltaY * unit * (event.ctrlKey ? 10 : 1));
    this.zoomAt(p.x, p.y, this.viewport.zoom * factor);
  };

  private stopAutoPan(): void {
    cancelAnimationFrame(this.autoPanFrame);
    this.autoPanFrame = 0;
    this.lastMove = null;
  }

  // ------------------------------------------------------------ keyboard

  /** A press anywhere outside this canvas makes another part of the page the keyboard's target. */
  private onDocumentPointerDown = (event: PointerEvent): void => {
    if (event.target !== this.canvas) this.active = false;
  };

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Shift" && event.key !== "Control" && event.key !== "Meta" && event.key !== "Alt") {
      this.keys.add(event.key);
      this.keys.add(event.code);
      if (event.key === " ") this.keys.add("Space");
    }
    if (!this.active || event.defaultPrevented || isEditable(event.target)) return;
    if (this.press?.sketch) {
      // Keys wait until the line is done; Escape gives it up.
      if (event.key === "Escape") this.cancelPress();
      return;
    }
    if (event.key === "Escape" && this.clickConnect) {
      this.cancelClickConnect(event);
      return;
    }
    if (!event.repeat && this.press === null) {
      if (isCombo(this.options.redoKeyCode, event)) {
        event.preventDefault();
        this.callbacks.onRedo?.();
        return;
      }
      if (isCombo(this.options.undoKeyCode, event)) {
        event.preventDefault();
        this.callbacks.onUndo?.();
        return;
      }
    }
    if (isKey(this.options.panActivationKeyCode, event) && event.key === " ") {
      // Keep the page from scrolling while Space is used to pan the canvas.
      event.preventDefault();
    }
    if (!event.repeat && isKey(this.options.deleteKeyCode, event) && (this.selNodes.size > 0 || this.selEdges.size > 0)) {
      // Only what the user can see: a node selected and then hidden must not vanish from the data unseen.
      const nodes = [...this.selNodes].filter((id) => !this.isHiddenNode(id)).map((id) => ({ id }));
      const edges = [...this.selEdges].filter((id) => this.isVisibleEdge(id)).map((id) => ({ id }));
      if (nodes.length === 0 && edges.length === 0) return;
      event.preventDefault();
      void this.deleteElements({ nodes, edges });
    }
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.key);
    this.keys.delete(event.code);
    if (event.key === " ") this.keys.delete("Space");
  };

  /** Keys released while the window was in the background never send keyup. */
  private onWindowBlur = (): void => {
    this.keys.clear();
  };

  /** The native event is left alone so a host menu can open on it. */
  private onContextMenu = (event: MouseEvent): void => {
    if (this.press?.sketch) {
      // A long press of a finger or pen while drawing.
      event.preventDefault();
      return;
    }
    const p = this.local(event);
    const flow = this.localToFlow(p.x, p.y);
    const hit = this.pick(flow);
    if (hit.nodeIndex >= 0) this.callbacks.onNodeContextMenu?.(event, this.nodes[hit.nodeIndex] as FlowNode, this.hoverInfo(hit.nodeIndex, flow));
    else if (hit.edge) this.callbacks.onEdgeContextMenu?.(event, hit.edge);
    else this.callbacks.onPaneContextMenu?.(event);
  };

  private onContextLost = (event: Event): void => {
    event.preventDefault();
    this.contextLost = true;
    this.callbacks.onContextLost?.();
  };

  private onContextRestored = (): void => {
    if (!this.gl) return;
    this.batch = new Batch(this.gl, this.atlas.size);
    this.atlas.reset();
    this.contextLost = false;
    this.callbacks.onContextRestored?.();
    this.requestRender();
  };

  private onFontsLoaded = (): void => {
    clearTextCaches();
    this.atlas.reset();
    this.invalidate();
  };

  // ----------------------------------------------------------- rendering

  requestRender(): void {
    if (this.raf || this.destroyed) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.render(false);
    });
  }

  private s = 1;
  private tx = 0;
  private ty = 0;
  /** Rotation applied to everything emitted until reset: pivot (device px), sin, cos. */
  private rotX = 0;
  private rotY = 0;
  private rotSin = 0;
  private rotCos = 1;

  private emitRect(x: number, y: number, w: number, h: number, fill: RGBA, stroke: RGBA, sw: number, r: readonly [number, number, number, number], dash: number): void {
    const s = this.s;
    const pw = w * s;
    const ph = h * s;
    if (pw < 0.3 && ph < 0.3) return;
    const x0 = Math.round(x * s + this.tx);
    const y0 = Math.round(y * s + this.ty);
    let x1 = Math.round((x + w) * s + this.tx);
    let y1 = Math.round((y + h) * s + this.ty);
    if (this.rotSin === 0 && (x1 < 0 || y1 < 0 || x0 > this.deviceWidth || y0 > this.deviceHeight)) return;
    // Sub-pixel boxes keep one device pixel and fade by their true coverage instead.
    let coverage = 1;
    if (x1 <= x0) {
      x1 = x0 + 1;
      coverage *= Math.min(1, pw);
    }
    if (y1 <= y0) {
      y1 = y0 + 1;
      coverage *= Math.min(1, ph);
    }
    if (coverage < 0.08) return;
    // Same rule as CSS: shrink all radii together when two on one side would overlap.
    const bw = x1 - x0;
    const bh = y1 - y0;
    const fit = Math.min(
      1,
      bw / Math.max((r[0] + r[1]) * s, 1e-6),
      bw / Math.max((r[3] + r[2]) * s, 1e-6),
      bh / Math.max((r[0] + r[3]) * s, 1e-6),
      bh / Math.max((r[1] + r[2]) * s, 1e-6),
    );
    const rs = s * fit;
    let strokePx = 0;
    let strokeAlpha = 1;
    if (sw > 0) {
      strokePx = Math.max(1, Math.round(sw * s));
      strokeAlpha = Math.max(0.3, Math.min(1, sw * s));
    }
    const o = this.batch.next();
    const data = this.batch.data;
    data[o] = x0;
    data[o + 1] = y0;
    data[o + 2] = x1;
    data[o + 3] = y1;
    data[o + 4] = fill[0];
    data[o + 5] = fill[1];
    data[o + 6] = fill[2];
    data[o + 7] = fill[3] * coverage;
    data[o + 8] = stroke[0];
    data[o + 9] = stroke[1];
    data[o + 10] = stroke[2];
    data[o + 11] = stroke[3] * strokeAlpha * coverage;
    data[o + 12] = r[2] * rs;
    data[o + 13] = r[1] * rs;
    data[o + 14] = r[3] * rs;
    data[o + 15] = r[0] * rs;
    data[o + 16] = MODE_RECT;
    data[o + 17] = strokePx;
    data[o + 18] = 1;
    data[o + 19] = dash * s;
    data[o + 20] = this.rotX;
    data[o + 21] = this.rotY;
    data[o + 22] = this.rotSin;
    data[o + 23] = this.rotCos;
  }

  private emitQuad(mode: number, x0: number, y0: number, x1: number, y1: number, color: RGBA, alpha: number, e0: number, e1: number, e2: number, e3: number, p1: number, pad: number): number {
    const o = this.batch.next();
    const data = this.batch.data;
    data[o] = x0;
    data[o + 1] = y0;
    data[o + 2] = x1;
    data[o + 3] = y1;
    data[o + 4] = color[0];
    data[o + 5] = color[1];
    data[o + 6] = color[2];
    data[o + 7] = color[3] * alpha;
    data[o + 8] = 0;
    data[o + 9] = 0;
    data[o + 10] = 0;
    data[o + 11] = 0;
    data[o + 12] = e0;
    data[o + 13] = e1;
    data[o + 14] = e2;
    data[o + 15] = e3;
    data[o + 16] = mode;
    data[o + 17] = p1;
    data[o + 18] = pad;
    data[o + 19] = 0;
    data[o + 20] = this.rotX;
    data[o + 21] = this.rotY;
    data[o + 22] = this.rotSin;
    data[o + 23] = this.rotCos;
    return o;
  }

  private emitList(list: readonly Cmd[], ox: number, oy: number): void {
    const s = this.s;
    const rotated = this.rotSin !== 0;
    const budget = this.exporting ? Infinity : RASTER_BUDGET;
    for (const c of list) {
      if (c.k === 0) {
        this.emitRect(ox + c.x, oy + c.y, c.w, c.h, c.fill, c.stroke, c.sw, c.r, c.dash);
      } else if (c.k === 1) {
        const px = c.font.size * s;
        if (px < GONE_PX) continue;
        if (px < GREEK_PX) {
          const bar = c.font.size * 0.36;
          const radius = bar / 2;
          const faded: RGBA = [c.color[0], c.color[1], c.color[2], c.color[3] * 0.32];
          this.emitRect(ox + c.x, oy + c.y - bar / 2, c.width, bar, faded, faded, 0, [radius, radius, radius, radius], 0);
          continue;
        }
        // Subpixel (LCD) text only lines up with an unrotated screen; turned nodes use the greyscale mask.
        const entry = this.atlas.text(c.str, c.font, this.textScale, budget, c.color, this.rotSin !== 0 || this.rotCos !== 1 ? undefined : c.bg);
        if (!entry) continue;
        const ratio = s / entry.scale;
        const metrics = fontMetrics(c.font);
        const baseline = oy + c.y + (metrics.ascent - metrics.descent) / 2;
        const x0 = Math.round((ox + c.x) * s + this.tx) - ratio;
        const y0 = Math.round(baseline * s + this.ty) - entry.baseline * ratio;
        const x1 = x0 + entry.w * ratio;
        const y1 = y0 + entry.h * ratio;
        if (!rotated && (x1 < 0 || y1 < 0 || x0 > this.deviceWidth || y0 > this.deviceHeight)) continue;
        this.emitQuad(MODE_TEXT, x0, y0, x1, y1, c.color, 1, entry.x, entry.y, entry.x + entry.w, entry.y + entry.h, entry.opaque ? 1 : 0, 0);
      } else if (c.k === 3) {
        const x0 = (ox + c.x) * s + this.tx;
        const y0 = (oy + c.y) * s + this.ty;
        const blur = c.blur * s;
        if (blur < 0.75) continue;
        const r = Math.min(c.r * s, (c.w * s) / 2, (c.h * s) / 2);
        this.emitQuad(MODE_SHADOW, x0, y0, x0 + c.w * s, y0 + c.h * s, c.color, 1, r, r, r, r, blur, blur);
      } else if (c.k === 5) {
        this.emitPath(c, ox, oy);
      } else if (c.k === 6) {
        this.emitImage(c, ox, oy);
      } else {
        const px = c.size * s;
        if (px < 5) continue;
        const entry = this.atlas.icon(c.icon, px);
        if (!entry) continue;
        const x0 = Math.round((ox + c.x) * s + this.tx) - 1;
        const y0 = Math.round((oy + c.y) * s + this.ty) - 1;
        this.emitQuad(MODE_TEXT, x0, y0, x0 + entry.w, y0 + entry.h, c.color, 1, entry.x, entry.y, entry.x + entry.w, entry.y + entry.h, 0, 0);
      }
    }
  }

  private emitPath(c: PathCmd, ox: number, oy: number): void {
    const s = this.s;
    const x = (ox + c.x) * s + this.tx;
    const y = (oy + c.y) * s + this.ty;
    const [bx0, by0, bx1, by1] = c.shape.bounds;
    // A mitred corner reaches furthest out of the outline.
    const reach = (c.sw / 2) * (c.join === "miter" ? MITER_LIMIT : 1.5) * s;
    const x0 = x + bx0 * c.sx * s;
    const y0 = y + by0 * c.sy * s;
    const x1 = x + bx1 * c.sx * s;
    const y1 = y + by1 * c.sy * s;
    if (Math.max(x1 - x0, y1 - y0) + c.sw * s < 0.3) return;
    if (this.rotSin === 0 && this.rotCos === 1 && (x1 + reach < 0 || y1 + reach < 0 || x0 - reach > this.deviceWidth || y0 - reach > this.deviceHeight)) return;
    if (c.fill && c.fill[3] > 0) this.turnRecord(this.batch.path(c, "fill", x, y, s, c.fill));
    if (c.stroke && c.stroke[3] > 0 && c.sw > 0) this.turnRecord(this.batch.path(c, "stroke", x, y, s, c.stroke));
  }

  /** Gives a record the rotation in effect. */
  private turnRecord(o: number): void {
    if (o < 0) return;
    const data = this.batch.data;
    data[o + 20] = this.rotX;
    data[o + 21] = this.rotY;
    data[o + 22] = this.rotSin;
    data[o + 23] = this.rotCos;
  }

  private emitImage(c: ImageCmd, ox: number, oy: number): void {
    const s = this.s;
    // On whole pixels like rectangles, so a picture fills a frame drawn around it exactly.
    const x0 = Math.round((ox + c.x) * s + this.tx);
    const y0 = Math.round((oy + c.y) * s + this.ty);
    const x1 = Math.max(x0 + 1, Math.round((ox + c.x + c.w) * s + this.tx));
    const y1 = Math.max(y0 + 1, Math.round((oy + c.y + c.h) * s + this.ty));
    if (this.rotSin === 0 && this.rotCos === 1 && (x1 < 0 || y1 < 0 || x0 > this.deviceWidth || y0 > this.deviceHeight)) return;
    const image = this.images.get(c.src);
    if (!image) {
      const p = c.placeholder;
      if (p) {
        const color: RGBA = [p[0], p[1], p[2], p[3] * c.opacity];
        this.emitRect(ox + c.x, oy + c.y, c.w, c.h, color, color, 0, c.r, 0);
      }
      return;
    }
    if (c.w * s < 0.3 || c.h * s < 0.3 || c.opacity <= 0) return;
    const w = x1 - x0;
    const h = y1 - y0;
    const at = fitImage(c.fit, x0, y0, w, h, image.width, image.height);
    const r = c.r;
    const k = s * Math.min(1, c.w / Math.max(r[0] + r[1], 1e-6), c.w / Math.max(r[3] + r[2], 1e-6), c.h / Math.max(r[0] + r[3], 1e-6), c.h / Math.max(r[1] + r[2], 1e-6));
    // Half a level towards the sharper copy: text and edges in pictures stay crisp while shrinking.
    const level = Math.max(0, Math.log2(Math.max(image.width / at.w, image.height / at.h)) - 0.5);
    this.turnRecord(
      this.batch.image(
        image,
        [x0, y0, x1, y1],
        [(x0 - at.x) / at.w, (y0 - at.y) / at.h, (x1 - at.x) / at.w, (y1 - at.y) / at.h],
        [r[2] * k, r[1] * k, r[3] * k, r[0] * k],
        Math.min(1, c.opacity),
        level,
      ),
    );
  }

  /** Pictures each node drew last, also while its new data has not been drawn yet. */
  private nodeImages = new Map<string, readonly ImageSource[]>();

  /** Drops pictures nothing draws any more, shortly after the data changed. */
  private sweepImages(): void {
    if (this.images.size === 0 || this.sweepTimer) return;
    this.sweepTimer = setTimeout(() => {
      this.sweepTimer = null;
      if (this.destroyed) return;
      const used = new Set<ImageSource>();
      for (const [id, images] of this.nodeImages) {
        if (this.nodeIndex.has(id)) for (const src of images) used.add(src);
        else this.nodeImages.delete(id);
      }
      // Copies of a node may share its `data`, and with it the drawing.
      for (const node of this.nodes) for (const src of this.nodeCache.get(node.data)?.images ?? []) used.add(src);
      for (const [id, entry] of this.edgeCache) if (entry.images && this.edgeById.has(id)) for (const src of entry.images) used.add(src);
      this.images.keep(used);
    }, IMAGE_SWEEP_MS);
  }

  /**
   * Loads every picture of the diagram, also of nodes that were never on screen, and
   * waits until each is ready or has failed. For a complete export.
   */
  async loadImages(): Promise<void> {
    // Exports are drawn at full detail, whatever the zoom is now.
    this.fullDetail = true;
    try {
      for (let i = 0; i < this.nodes.length; i++) {
        if (this.hiddenFlags[i] === 1) continue;
        const node = this.nodes[i] as FlowNode;
        this.listFor(i, this.selNodes.has(node.id), false);
        for (const src of this.cacheFor(node).images ?? []) this.images.get(src);
      }
    } finally {
      this.fullDetail = false;
    }
    this.refreshSpacing();
    for (const edge of this.drawEdges) {
      const renderer = this.edgeRendererOf(edge);
      const entry = renderer?.decorate ? this.entryFor(edge) : null;
      if (!entry) continue;
      this.decorationOf(entry);
      for (const src of entry.images ?? []) this.images.get(src);
    }
    await this.images.settled();
  }

  /** Draw lists at `lod` 0 whatever the zoom. */
  private fullDetail = false;

  /** Detail level of a renderer at the current zoom. */
  private lodOf(renderer: NodeRenderer): number {
    const levels = renderer.lodLevels;
    if (!levels || this.exporting || this.fullDetail) return 0;
    let lod = 0;
    for (const level of levels) if (this.viewport.zoom < level) lod++;
    return lod;
  }

  private chipState(selected: boolean, dragging: boolean, hovered: boolean, lod: number): NodeDrawState {
    const chip = this.chip[((selected ? 1 : 0) + (dragging ? 2 : 0)) as 0 | 1 | 2 | 3];
    chip.hovered = hovered;
    chip.region = hovered ? this.drawHover.region : null;
    chip.lod = lod;
    return chip.state;
  }

  /** Display list of a node in its data state (cached) or its live, overridden state. */
  private listFor(i: number, selected: boolean, dragging: boolean): Cmd[] | null {
    const node = this.nodes[i] as FlowNode;
    const renderer = this.rendererOf(node);
    if (!renderer) return null;
    const o = this.overrideOf(i);
    if (o && (o.w !== undefined || o.h !== undefined)) {
      // Mid-resize: the size changes every frame, so draw without caching.
      const recorder = new Recorder();
      const draw = this.drawState(renderer, node, selected, dragging);
      renderer.draw(this.liveNode(i), recorder, draw.state);
      return recorder.cmds;
    }
    const cache = this.cacheFor(node);
    const revision = renderer.version?.(node);
    const stale =
      !cache.list || cache.selected !== selected || cache.dragging !== dragging || cache.revision !== revision ||
      // Most renderers read none of these, and then nothing below is compared.
      (cache.reads !== 0 &&
        (((cache.reads & READ_HOVER) !== 0 && cache.hovered !== (this.drawHover.id === node.id)) ||
          ((cache.reads & READ_REGION) !== 0 && cache.region !== (this.drawHover.id === node.id ? this.drawHover.region : null)) ||
          ((cache.reads & READ_LOD) !== 0 && cache.lod !== this.lodOf(renderer))));
    if (stale) {
      const recorder = new Recorder();
      const draw = this.drawState(renderer, node, selected, dragging);
      renderer.draw(node, recorder, draw.state);
      // A picture may have been replaced by another one.
      if (cache.images?.length) this.sweepImages();
      cache.list = recorder.cmds;
      // What the same node showed hovered, or at another zoom level, is likely to be needed again.
      const before = cache.revision === revision ? cache.images : null;
      cache.images = before && recorder.images !== before && before.length <= MAX_KEPT_IMAGES ? [...new Set([...recorder.images, ...before])] : recorder.images;
      if (cache.images.length > 0) this.nodeImages.set(node.id, cache.images);
      else this.nodeImages.delete(node.id);
      cache.selected = selected;
      cache.dragging = dragging;
      cache.revision = revision;
      cache.reads = draw.reads;
      cache.hovered = draw.hovered;
      cache.region = draw.region;
      cache.lod = draw.lod;
    }
    return cache.list;
  }

  private drawState(renderer: NodeRenderer, node: FlowNode, selected: boolean, dragging: boolean): DrawState {
    const draw = createDrawState(selected, dragging);
    draw.hovered = this.drawHover.id === node.id;
    draw.region = draw.hovered ? this.drawHover.region : null;
    draw.lod = this.lodOf(renderer);
    return draw;
  }

  private emitNode(i: number): void {
    const node = this.nodes[i] as FlowNode;
    const renderer = this.rendererOf(node);
    if (!renderer || (this.erasedNodes.size > 0 && this.erasedNodes.has(node.id))) return;
    const selected = this.selNodes.has(node.id);
    const dragging = this.press?.drag?.starts.has(node.id) === true;
    const x = this.nodeX(i);
    const y = this.nodeY(i);
    const w = this.nodeW(i);
    const h = this.nodeH(i);
    // Far zoomed out a node is only a few pixels: draw one flat chip instead of
    // replaying a display list whose parts are all smaller than a pixel.
    if (renderer.lodColor && Math.min(w, h) * this.s < LOD_CHIP_PX) {
      const color = renderer.lodColor(node, this.chipState(selected, dragging, this.drawHover.id === node.id, this.lodOf(renderer)));
      const radius = Math.min(w, h) * 0.12;
      this.emitRect(x, y, w, h, color, color, 0, [radius, radius, radius, radius], 0);
      return;
    }
    const list = this.listFor(i, selected, dragging);
    if (!list) return;
    const degrees = renderer.rotation?.(node) ?? 0;
    if (degrees !== 0) {
      const radians = (degrees * Math.PI) / 180;
      this.rotX = (x + w / 2) * this.s + this.tx;
      this.rotY = (y + h / 2) * this.s + this.ty;
      this.rotSin = Math.sin(radians);
      this.rotCos = Math.cos(radians);
    }
    this.emitList(list, x, y);
    this.rotX = 0;
    this.rotY = 0;
    this.rotSin = 0;
    this.rotCos = 1;
  }

  private endpoint(node: FlowNode, index: number, handleId: string | null | undefined, kind: "source" | "target"): HandlePosition {
    const local = this.rendererOf(node)?.handle?.(node, handleId, kind) ?? {
      x: kind === "source" ? this.nodeW(index) : 0,
      y: this.nodeH(index) / 2,
      side: kind === "source" ? ("right" as const) : ("left" as const),
    };
    return { x: local.x + this.nodeX(index), y: local.y + this.nodeY(index), side: local.side };
  }

  private boxOf(i: number): NodeBox {
    return { x: this.nodeX(i), y: this.nodeY(i), width: this.nodeW(i), height: this.nodeH(i), rotation: this.turnOf(i) };
  }

  private turnOf(i: number): number {
    const node = this.nodes[i] as FlowNode;
    return this.rendererOf(node)?.rotation?.(node) ?? 0;
  }

  /** Where an edge attaches: its renderer's `ends`, or the handles. */
  private endsOf(edge: FlowEdge, renderer: EdgeRenderer | undefined, si: number, ti: number): { a: HandlePosition; b: HandlePosition; floating: boolean } {
    const ends = renderer?.ends;
    if (ends) {
      const own = ends === "floating" ? floatingEnds(this.boxOf(si), this.boxOf(ti)) : ends(edge, this.boxOf(si), this.boxOf(ti));
      if (own && Number.isFinite(own.source.x + own.source.y + own.target.x + own.target.y)) {
        return { a: own.source, b: own.target, floating: ends === "floating" };
      }
    }
    return {
      a: this.endpoint(this.nodes[si] as FlowNode, si, edge.sourceHandle, "source"),
      b: this.endpoint(this.nodes[ti] as FlowNode, ti, edge.targetHandle, "target"),
      floating: false,
    };
  }

  /** The path an edge renderer's `route` gives, or null when the edge uses a built-in one. */
  private routeOf(edge: FlowEdge, renderer: EdgeRenderer | undefined, a: HandlePosition, b: HandlePosition): EdgeGeometry | null {
    if (!renderer?.route) return null;
    const points = renderer.route(edge, { source: { x: a.x, y: a.y }, target: { x: b.x, y: b.y }, sourceSide: a.side, targetSide: b.side });
    this.ownRoute.set(edge, points !== null);
    // A point that is not a number would take the whole edge with it.
    return points && routeGeometry([a, ...points.filter((p) => Number.isFinite(p.x + p.y)), b], renderer.borderRadius ?? 0);
  }

  /** Cached routing for an edge, recomputed when either endpoint moved or changed. */
  private entryFor(edge: FlowEdge): EdgeCache | null {
    const si = this.nodeIndex.get(edge.source);
    const ti = this.nodeIndex.get(edge.target);
    if (si === undefined || ti === undefined) return null;
    const source = this.nodes[si] as FlowNode;
    const target = this.nodes[ti] as FlowNode;
    const sx = this.nodeX(si);
    const sy = this.nodeY(si);
    const tx = this.nodeX(ti);
    const ty = this.nodeY(ti);
    const slot = this.spacing?.slots.get(edge.id);
    const cached = this.edgeCache.get(edge.id);
    if (
      cached && cached.version === this.version && cached.edge === edge && cached.source === source && cached.target === target &&
      cached.sx === sx && cached.sy === sy && cached.tx === tx && cached.ty === ty &&
      cached.slot === slot &&
      // The same node objects have the same size, except while one is being resized.
      (cached.more ? this.holds(cached.more, si, ti) : this.overrides.size === 0 || !this.resizing(source.id, target.id))
    ) {
      if (cached.more?.pending) this.unrouted = true;
      return cached;
    }

    const renderer = this.edgeRendererOf(edge);
    const ends = this.endsOf(edge, renderer, si, ti);
    const own = this.routeOf(edge, renderer, ends.a, ends.b);
    const built = own ? { geometry: own, a: ends.a, b: ends.b, region: null, pending: false } : this.builtInPath(edge, renderer, ends, slot, si, ti);
    const { geometry } = built;
    const pts = geometry.points;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < pts.length; i += 2) {
      const px = pts[i] as number;
      const py = pts[i + 1] as number;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    const entry: EdgeCache = {
      source, target, sx, sy, tx, ty, edge, version: this.version, slot,
      geometry,
      more:
        renderer?.ends !== undefined || slot || built.region || built.pending || this.resizing(source.id, target.id)
          ? {
              a: built.a,
              b: built.b,
              sw: this.nodeW(si),
              sh: this.nodeH(si),
              tw: this.nodeW(ti),
              th: this.nodeH(ti),
              ends: renderer?.ends !== undefined,
              turn: renderer?.ends !== undefined ? this.turnOf(si) * 1000 + this.turnOf(ti) : 0,
              region: built.region,
              pending: built.pending,
            }
          : null,
      decoration: null,
      // Its pictures stay in use until the new decoration is recorded.
      images: cached?.images ?? null,
      controls: null,
      decorationSelected: false,
      markers: this.markersOf(edge, geometry),
      minX, minY, maxX, maxY,
    };
    this.edgeCache.set(edge.id, entry);
    return entry;
  }

  /** Whether a route is still right for its nodes' sizes and rotation, and need not wait for a better one. */
  private holds(more: EdgeExtra, si: number, ti: number): boolean {
    return (
      more.sw === this.nodeW(si) && more.sh === this.nodeH(si) && more.tw === this.nodeW(ti) && more.th === this.nodeH(ti) &&
      (!more.ends || more.turn === this.turnOf(si) * 1000 + this.turnOf(ti)) &&
      (!more.pending || this.routingBudget <= 0)
    );
  }

  /** Whether either node has a size for the moment that is not its own. */
  private resizing(source: string, target: string): boolean {
    if (this.overrides.size === 0) return false;
    const a = this.overrides.get(source);
    const b = this.overrides.get(target);
    return a?.w !== undefined || a?.h !== undefined || b?.w !== undefined || b?.h !== undefined;
  }

  /** How much further than usual an edge's `offset` takes it out of its nodes. Asked once per edge object. */
  private offsetSlack(edge: FlowEdge, offset: NonNullable<EdgeRenderer["offset"]>): number {
    const slack = (o: EdgeOffset) => (typeof o === "number" ? Math.max(0, o - 20) : Math.max(0, o.source - 20, o.target - 20));
    if (typeof offset !== "function") return slack(offset);
    let known = this.offsetSlacks.get(edge);
    if (known === undefined) {
      known = slack((offset as (edge: FlowEdge) => EdgeOffset)(edge));
      this.offsetSlacks.set(edge, known);
    }
    return known;
  }

  private offsetOf(edge: FlowEdge, renderer: EdgeRenderer | undefined): { source: number; target: number } {
    const offset = typeof renderer?.offset === "function" ? renderer.offset(edge) : renderer?.offset;
    return typeof offset === "object" ? offset : { source: offset ?? 20, target: offset ?? 20 };
  }

  /** One of the built-in paths, with the edge's place among its neighbours applied. */
  private builtInPath(
    edge: FlowEdge,
    renderer: EdgeRenderer | undefined,
    ends: { a: HandlePosition; b: HandlePosition; floating: boolean },
    slot: EdgeSlot | undefined,
    si: number,
    ti: number,
  ): { geometry: EdgeGeometry; a: HandlePosition; b: HandlePosition; region: Box | null; pending: boolean } {
    let { a, b } = ends;
    if (slot) {
      if (ends.floating) {
        const moved = slot.lane !== 0 ? floatingEnds(this.boxOf(si), this.boxOf(ti), slot.lane) : null;
        if (moved) ({ source: a, target: b } = moved);
      } else {
        a = this.slide(si, a, "source", slot.sourceAt, slot.sourceLane);
        b = this.slide(ti, b, "target", slot.targetAt, slot.targetLane);
      }
    }
    const path = this.pathOf(edge, renderer);
    const center = renderer?.center?.(edge);
    const offset = this.offsetOf(edge, renderer);
    const input: RouteInput = {
      source: a, sourceSide: a.side, target: b, targetSide: b.side,
      centerX: center?.x, centerY: center?.y,
      borderRadius: renderer?.borderRadius ?? 5,
      offset,
      ...(renderer?.curvature !== undefined ? { curvature: renderer.curvature } : {}),
    };
    const lane = slot?.lane ?? 0;
    const clearance = this.options.edgeSpacing?.nodeClearance ?? 0;
    // A bend the user placed is where it is for a reason.
    const placed = center?.x !== undefined || center?.y !== undefined;
    const stepped = path === "step" || path === "smoothstep";
    if (!stepped || placed || (lane === 0 && clearance === 0 && (slot?.half ?? 0) === 0)) {
      return { geometry: edgePathGeometry(path, input), a, b, region: null, pending: false };
    }

    const half = slot?.half ?? 0;
    let points = simplifyOrthogonal(stepRoute(input).points);
    if (half > 0 && !(points.length <= 4 && DIR[a.side].x === -DIR[b.side].x && DIR[a.side].y === -DIR[b.side].y)) {
      // The path turns right outside the nodes: leave room there for the whole bundle.
      const wider = { source: offset.source + half, target: offset.target + half };
      input.offset = wider;
      points = simplifyOrthogonal(stepRoute(input).points);
    }
    let changed = false;
    let region: Box | null = null;
    let pending = false;
    if (clearance > 0) {
      if (this.routingBudget > 0) {
        const started = performance.now();
        const runs = input.offset as { source: number; target: number };
        const found = clearRoute({
          source: a, target: b, sourceOffset: runs.source, targetOffset: runs.target,
          clearance: clearance + half,
          base: points,
          own: [this.plainBox(si), this.plainBox(ti)],
          nodesIn: (area) => this.nodesInWay(area, si, ti),
        });
        region = found.region;
        if (found.points) {
          points = found.points;
          changed = true;
        }
        this.routingBudget -= performance.now() - started;
      } else {
        pending = true;
        this.unrouted = true;
      }
    }
    if (lane !== 0 && points.length > 3) {
      points = shiftInterior(points, lane);
      changed = true;
    }
    const geometry = changed ? routeGeometry(points, path === "step" ? 0 : (input.borderRadius ?? 5)) : edgePathGeometry(path, input);
    return { geometry, a, b, region, pending };
  }

  /** Moves an attach point along its side: to a given place, or sideways by `lane` as far as the side allows. */
  private slide(i: number, at: HandlePosition, end: "source" | "target", place: number | null, lane: number): HandlePosition {
    const upright = at.side === "left" || at.side === "right";
    const from = upright ? this.nodeY(i) : this.nodeX(i);
    if (place !== null) return upright ? { ...at, y: from + place } : { ...at, x: from + place };
    if (lane === 0) return at;
    const along = lane * slideDirection(at.side, end);
    return upright ? { ...at, y: at.y + along } : { ...at, x: at.x + along };
  }

  private plainBox(i: number): Box {
    const x0 = this.nodeX(i);
    const y0 = this.nodeY(i);
    return { x0, y0, x1: x0 + this.nodeW(i), y1: y0 + this.nodeH(i) };
  }

  /** Nodes an edge between `si` and `ti` has to go around: not its own, not backgrounds, and not groups around its own. */
  private nodesInWay(area: Box, si: number, ti: number): Box[] {
    const found: number[] = [];
    this.query(area.x0, area.y0, area.x1, area.y1, found);
    const out: Box[] = [];
    const surrounds = (b: Box, i: number) => b.x0 <= this.nodeX(i) && b.y0 <= this.nodeY(i) && b.x1 >= this.nodeX(i) + this.nodeW(i) && b.y1 >= this.nodeY(i) + this.nodeH(i);
    for (const i of found) {
      if (i === si || i === ti) continue;
      const box = this.seenBoxes.get((this.nodes[i] as FlowNode).id);
      if (!box || box.background || surrounds(box, si) || surrounds(box, ti)) continue;
      out.push(box);
    }
    return out;
  }

  // ------------------------------------------------------------- spacing

  /** Brings `edgeSpacing` up to date: looks for what changed, and works out only that again. */
  private refreshSpacing(): void {
    const options = this.options.edgeSpacing;
    if (!options) return;
    const old = this.spacing;
    let rebuilt = !old || old.edges !== this.drawEdges || old.version !== this.version;

    const areas: Box[] = [];
    /** Nodes whose edges may lie differently, and those whose own shape or handles may have changed. */
    const moved = new Set<string>();
    const reshaped = new Set<string>();
    const look = (id: string, i: number | undefined) => {
      const before = this.seenBoxes.get(id);
      if (i === undefined || this.hiddenFlags[i] === 1) {
        if (!before) return;
        this.seenBoxes.delete(id);
        areas.push(before);
        rebuilt = true;
        return;
      }
      const now = this.plainBox(i);
      const node = this.nodes[i] as FlowNode;
      const background = (node.zIndex ?? 0) < 0;
      const still = before !== undefined && before.x0 === now.x0 && before.y0 === now.y0 && before.x1 === now.x1 && before.y1 === now.y1 && before.background === background;
      if (still && before.data === node.data) return;
      if (!still) {
        if (before) areas.push(before);
        areas.push(now);
      }
      moved.add(id);
      // An edge may have been waiting for this node.
      if (!before) rebuilt = true;
      else if (before.data !== node.data || Math.abs(before.x1 - before.x0 - now.x1 + now.x0) > 1e-3 || Math.abs(before.y1 - before.y0 - now.y1 + now.y0) > 1e-3) reshaped.add(id);
      this.seenBoxes.set(id, { ...now, background, data: node.data });
    };
    if (rebuilt || old?.layout !== this.layoutStamp) {
      for (let i = 0; i < this.nodes.length; i++) look((this.nodes[i] as FlowNode).id, i);
      if (this.seenBoxes.size > this.nodes.length - this.hiddenCount) for (const id of [...this.seenBoxes.keys()]) if (!this.nodeIndex.has(id)) look(id, undefined);
    } else {
      for (const id of this.overrides.keys()) look(id, this.nodeIndex.get(id));
    }
    const state = rebuilt || !old ? this.groupEdges(options, old) : old;
    state.layout = this.layoutStamp;
    this.spacing = state;
    if (!rebuilt && options.parallel && reshaped.size > 0) {
      for (const bundle of state.bundles) {
        const edge = bundle[0] as FlowEdge;
        if (reshaped.has(edge.source) || reshaped.has(edge.target)) this.layOut(bundle, state, options.parallel);
      }
    }

    if (options.distribute && (rebuilt || moved.size > 0)) {
      // A node's order along a side depends on where its neighbours are.
      const dirty = new Set<string>();
      if (rebuilt) for (const id of state.byNode.keys()) dirty.add(id);
      else {
        for (const id of moved) {
          const edges = state.byNode.get(id);
          if (!edges) continue;
          dirty.add(id);
          for (const edge of edges) dirty.add(edge.source === id ? edge.target : edge.source);
        }
      }
      for (const id of dirty) this.distribute(id, state, options.distribute);
    }
    if (options.nodeClearance && areas.length > 0) {
      const all = areas.length > MANY_MOVED;
      for (const entry of this.edgeCache.values()) {
        const r = entry.more?.region;
        if (r && (all || areas.some((b) => b.x0 <= r.x1 && b.x1 >= r.x0 && b.y0 <= r.y1 && b.y1 >= r.y0))) (entry.more as EdgeExtra).pending = true;
      }
    }
  }

  /** Sets an edge's slot, keeping the old object when nothing changed so its route stays cached. */
  private setSlot(state: SpacingState, id: string, change: Partial<EdgeSlot>): void {
    const old = state.slots.get(id);
    const next: EdgeSlot = { ...(old ?? { lane: 0, half: 0, sourceLane: 0, targetLane: 0, sourceAt: null, targetAt: null }), ...change };
    if (old && (Object.keys(next) as (keyof EdgeSlot)[]).every((key) => old[key] === next[key])) return;
    state.slots.set(id, next);
  }

  /** Which edges belong together. Depends on the edges and on which nodes exist, not on where they are. */
  private groupEdges(options: SpacingOptions, old: SpacingState | null): SpacingState {
    const state: SpacingState = { edges: this.drawEdges, version: this.version, layout: -1, byNode: new Map(), bundles: [], slots: new Map() };
    const bundles = new Map<string, FlowEdge[]>();
    const add = (map: Map<string, FlowEdge[]>, key: string, edge: FlowEdge) => {
      const list = map.get(key);
      if (list) list.push(edge);
      else map.set(key, [edge]);
    };
    for (const edge of this.drawEdges) {
      const si = this.nodeIndex.get(edge.source);
      const ti = this.nodeIndex.get(edge.target);
      if (si === undefined || ti === undefined || this.hasOwnRoute(edge, si, ti)) continue;
      const previous = old?.version === this.version ? old.slots.get(edge.id) : undefined;
      if (previous) state.slots.set(edge.id, previous);
      if (options.distribute) {
        if (!this.edgeRendererOf(edge)?.ends) {
          add(state.byNode, edge.source, edge);
          if (edge.target !== edge.source) add(state.byNode, edge.target, edge);
        } else if (previous) {
          // It had handles before, and a place along them.
          this.setSlot(state, edge.id, { sourceAt: null, targetAt: null });
        }
      }
      if (options.parallel) add(bundles, edge.source < edge.target ? JSON.stringify([edge.source, edge.target]) : JSON.stringify([edge.target, edge.source]), edge);
    }
    if (!options.parallel) return state;
    for (const bundle of bundles.values()) {
      if (bundle.length > 1) {
        state.bundles.push(bundle);
        this.layOut(bundle, state, options.parallel);
      } else {
        const edge = bundle[0] as FlowEdge;
        if (state.slots.has(edge.id)) this.setSlot(state, edge.id, { lane: 0, half: 0, sourceLane: 0, targetLane: 0 });
      }
    }
    return state;
  }

  /** Gives each edge between the same two nodes its lane. Depends on the nodes' sizes and handles. */
  private layOut(bundle: readonly FlowEdge[], state: SpacingState, parallel: number): void {
    const count = bundle.length;
    // Lanes are counted in one direction, whichever way each edge points.
    const forward = (edge: FlowEdge) => (edge.source === (bundle[0] as FlowEdge).source ? 1 : -1);
    const sharing = new Map<string, { edge: FlowEdge; end: "source" | "target" }[]>();
    const room = new Map<string, number>();
    for (const edge of bundle) {
      const si = this.nodeIndex.get(edge.source) as number;
      const ti = this.nodeIndex.get(edge.target) as number;
      const { a, b } = this.endsOf(edge, this.edgeRendererOf(edge), si, ti);
      for (const [end, at, i] of [["source", a, si], ["target", b, ti]] as const) {
        const x = at.x - this.nodeX(i);
        const y = at.y - this.nodeY(i);
        const key = `${i}|${at.side}|${x.toFixed(2)}|${y.toFixed(2)}`;
        const list = sharing.get(key);
        if (list) list.push({ edge, end });
        else sharing.set(key, [{ edge, end }]);
        const upright = at.side === "left" || at.side === "right";
        const along = upright ? y : x;
        room.set(key, Math.max(0, Math.min(along, (upright ? this.nodeH(i) : this.nodeW(i)) - along) - 4));
      }
    }
    const half = laneOffset(count - 1, count, parallel);
    const ends = new Map<string, { sourceLane: number; targetLane: number }>();
    for (const edge of bundle) ends.set(edge.id, { sourceLane: 0, targetLane: 0 });
    for (const [key, list] of sharing) {
      // Edges that attach in different places (table rows, say) are apart there already.
      const gap = list.length > 1 ? Math.min(parallel, ((room.get(key) as number) * 2) / (list.length - 1)) : 0;
      list.forEach(({ edge, end }, j) => {
        const lanes = ends.get(edge.id) as { sourceLane: number; targetLane: number };
        lanes[end === "source" ? "sourceLane" : "targetLane"] = laneOffset(j, list.length, gap) * forward(edge) + 0;
      });
    }
    bundle.forEach((edge, k) => {
      this.setSlot(state, edge.id, { lane: laneOffset(k, count, parallel) * forward(edge) + 0, half, ...(ends.get(edge.id) as { sourceLane: number; targetLane: number }) });
    });
  }

  /** Whether the edge's renderer gives it a path of its own, which spacing leaves alone. */
  private hasOwnRoute(edge: FlowEdge, si: number, ti: number): boolean {
    const renderer = this.edgeRendererOf(edge);
    if (!renderer?.route) return false;
    const known = this.ownRoute.get(edge);
    if (known !== undefined) return known;
    const { a, b } = this.endsOf(edge, renderer, si, ti);
    return this.routeOf(edge, renderer, a, b) !== null;
  }

  /** Spreads the edges of one node along the sides they attach to. */
  private distribute(id: string, state: SpacingState, options: { gap: number | null; padding: number }): void {
    const i = this.nodeIndex.get(id);
    const edges = state.byNode.get(id);
    if (i === undefined || !edges) return;
    const sides: Record<Side, { edge: FlowEdge; end: "source" | "target"; far: number; lane: number }[]> = { left: [], right: [], top: [], bottom: [] };
    for (const edge of edges) {
      for (const end of ["source", "target"] as const) {
        if (edge[end] !== id) continue;
        const other = this.nodeIndex.get(end === "source" ? edge.target : edge.source);
        if (other === undefined) continue;
        const { side } = this.endpoint(this.nodes[i] as FlowNode, i, end === "source" ? edge.sourceHandle : edge.targetHandle, end);
        const upright = side === "left" || side === "right";
        sides[side].push({
          edge,
          end,
          // In the order the other nodes lie, lines fan out without crossing.
          far: upright ? this.nodeY(other) + this.nodeH(other) / 2 : this.nodeX(other) + this.nodeW(other) / 2,
          lane: (state.slots.get(edge.id)?.lane ?? 0) * slideDirection(side, end),
        });
      }
    }
    for (const side of ["left", "right", "top", "bottom"] as const) {
      const list = sides[side];
      const length = side === "left" || side === "right" ? this.nodeH(i) : this.nodeW(i);
      const spread = list.length > 1;
      if (spread) list.sort((p, q) => p.far - q.far || p.lane - q.lane);
      const places = spread ? spreadAlong(list.length, length, options) : [null];
      list.forEach(({ edge, end }, k) => {
        const place = places[k] as number | null;
        if (place === null && !state.slots.has(edge.id)) return;
        this.setSlot(state, edge.id, end === "source" ? { sourceAt: place } : { targetAt: place });
      });
    }
  }

  /**
   * The path shape: the edge's own renderer decides; an edge whose `type` names a
   * built-in path ("straight", "bezier", ...) and has no renderer of that name uses
   * that path with the default renderer's style. Otherwise smooth step.
   */
  private pathOf(edge: FlowEdge, renderer: EdgeRenderer | undefined): EdgePathType {
    const own = edge.type !== undefined ? this.edgeRenderers[edge.type] : undefined;
    if (!own && edge.type !== undefined && PATH_TYPES.has(edge.type)) return edge.type as EdgePathType;
    const path = renderer?.path;
    if (path === undefined) return "smoothstep";
    return typeof path === "function" ? path(edge) : path;
  }

  private markersOf(edge: FlowEdge, geometry: EdgeGeometry): MarkerGeometry[] | null {
    const start = markerSpec(edge.markerStart);
    const end = markerSpec(edge.markerEnd);
    if (!start && !end) return null;
    const width = this.edgeRendererOf(edge)?.style(edge, { selected: false }).width ?? 1;
    const pts = geometry.points;
    const out: MarkerGeometry[] = [];
    if (start) {
      const d = endDirection(pts, false);
      out.push(markerAt(start, pts[0] as number, pts[1] as number, d.x, d.y, width));
    }
    if (end) {
      const d = endDirection(pts, true);
      out.push(markerAt(end, pts[pts.length - 2] as number, pts[pts.length - 1] as number, d.x, d.y, width));
    }
    return out;
  }

  private collectEdges(x0: number, y0: number, x1: number, y1: number): void {
    const visible = this.visibleEdges;
    visible.length = 0;
    const spacing = this.options.edgeSpacing;
    const detours = spacing !== null && spacing.nodeClearance > 0;
    const erasing = this.erasedNodes.size > 0 || this.erasedEdges.size > 0;
    for (const edge of this.drawEdges) {
      if (erasing && (this.erasedEdges.has(edge.id) || this.erasedNodes.has(edge.source) || this.erasedNodes.has(edge.target))) continue;
      const si = this.nodeIndex.get(edge.source);
      const ti = this.nodeIndex.get(edge.target);
      if (si === undefined || ti === undefined) continue;
      // Cheap reject on the two node boxes (plus routing slack) before any geometry work.
      const sx = this.nodeX(si);
      const sy = this.nodeY(si);
      const tx = this.nodeX(ti);
      const ty = this.nodeY(ti);
      const renderer = this.edgeRendererOf(edge);
      const center = renderer?.center?.(edge);
      let pad = EDGE_SLACK;
      if (renderer?.offset !== undefined) pad += this.offsetSlack(edge, renderer.offset);
      if (spacing) pad += detours ? DETOUR_SLACK : 2 * (this.spacing?.slots.get(edge.id)?.half ?? 0);
      // The route may go anywhere: only its own box can tell.
      const anywhere = center?.x !== undefined || center?.y !== undefined || renderer?.route !== undefined;
      if (
        !anywhere &&
        (Math.max(sx + this.nodeW(si), tx + this.nodeW(ti)) + pad < x0 || Math.min(sx, tx) - pad > x1 ||
          Math.max(sy + this.nodeH(si), ty + this.nodeH(ti)) + pad < y0 || Math.min(sy, ty) - pad > y1)
      ) continue;
      const entry = this.entryFor(edge);
      if (!entry) continue;
      if (
        (anywhere || detours) &&
        (entry.maxX + EDGE_SLACK < x0 || entry.minX - EDGE_SLACK > x1 || entry.maxY + EDGE_SLACK < y0 || entry.minY - EDGE_SLACK > y1)
      ) continue;
      visible.push(entry);
    }
  }

  private edgeStyle(edge: FlowEdge): EdgeStyle {
    const renderer = this.edgeRendererOf(edge);
    return renderer ? renderer.style(edge, { selected: this.selEdges.has(edge.id) }) : { color: [0.6, 0.6, 0.65, 1], width: 1 };
  }

  private emitPolyline(pts: Float32Array, color: RGBA, widthFlow: number, dasharray?: readonly [number, number]): void {
    const s = this.s;
    const width = widthFlow * s;
    const half = Math.max(width, 1) / 2;
    // Thinner than a pixel: keep one pixel and fade by coverage, as an SVG stroke would.
    let alpha = Math.max(0.06, Math.min(1, width));
    // Static dashes (SVG stroke-dasharray). Once a period is under ~3 device pixels the
    // pattern is only noise, so draw it solid at the dash's average coverage instead.
    let dashLength = 0;
    let period = 0;
    if (dasharray && dasharray[0] > 0 && dasharray[1] > 0) {
      const flowPeriod = dasharray[0] + dasharray[1];
      if (flowPeriod * s >= 3) {
        dashLength = dasharray[0] * s;
        period = flowPeriod * s;
      } else {
        alpha *= dasharray[0] / flowPeriod;
      }
    }
    let travelled = 0;
    const last = pts.length - 2;
    let ax = (pts[0] as number) * s + this.tx;
    let ay = (pts[1] as number) * s + this.ty;
    for (let i = 2; i < pts.length; i += 2) {
      const bx = (pts[i] as number) * s + this.tx;
      const by = (pts[i + 1] as number) * s + this.ty;
      // Merge steps shorter than ~1.5px (corner arcs when zoomed out) into one segment.
      if (i < last && Math.abs(bx - ax) + Math.abs(by - ay) < 1.5) continue;
      const fromX = ax;
      const fromY = ay;
      ax = bx;
      ay = by;
      const start = travelled;
      if (period > 0) travelled += Math.hypot(bx - fromX, by - fromY);
      const x0 = Math.min(fromX, bx);
      const x1 = Math.max(fromX, bx);
      const y0 = Math.min(fromY, by);
      const y1 = Math.max(fromY, by);
      if (x1 < -half || y1 < -half || x0 > this.deviceWidth + half || y0 > this.deviceHeight + half) continue;
      if (period > 0) {
        const o = this.emitQuad(MODE_DASH, x0, y0, x1, y1, color, alpha, fromX, fromY, bx, by, half, half + 1);
        const data = this.batch.data;
        data[o + 8] = dashLength;
        data[o + 9] = period;
        data[o + 10] = 0;
        data[o + 19] = start;
      } else {
        this.emitQuad(MODE_LINE, x0, y0, x1, y1, color, alpha, fromX, fromY, bx, by, half, half + 1);
      }
    }
  }

  /**
   * Layer of an edge: -1 below every node (negative `zIndex`), 1 above every node
   * (positive `zIndex`, or selected with `elevateEdgesOnSelect`), 0 between background
   * nodes and the rest, where all edges go when no edge has a `zIndex`.
   */
  private edgeLayer(edge: FlowEdge): number {
    const z = edge.zIndex ?? 0;
    if (z < 0) return -1;
    if (z > 0 || (this.options.elevateEdgesOnSelect && this.selEdges.has(edge.id))) return 1;
    return 0;
  }

  /** Whether edges have to be split into layers this frame. */
  private layered(): boolean {
    return this.edgeLayers || (this.options.elevateEdgesOnSelect && this.selEdges.size > 0);
  }

  /** Draws the visible edges of one layer; `null` draws them all (no layers in use). */
  private emitEdges(layer: number | null): void {
    const s = this.s;
    // The edge whose end is being dragged is shown as the connection line instead.
    const moving = this.press?.mode === "reconnect" ? this.press.reconnect?.edge.id : undefined;
    for (const entry of this.visibleEdges) {
      if (entry.edge.id === moving) continue;
      if (layer !== null && this.edgeLayer(entry.edge) !== layer) continue;
      const style = this.edgeStyle(entry.edge);
      const pts = entry.geometry.points;
      this.emitPolyline(pts, style.color, style.width, style.strokeDasharray);
      if (entry.markers) this.emitMarkers(entry.markers, style);

      const dash = style.dash;
      if (dash && dash.width * s >= 0.75 && !this.exporting) {
        // Marching dashes: the phase advances with time, so keep rendering.
        this.animating = true;
        const period = (dash.length + dash.gap) * s;
        const phase = (((this.frameTime / 1000) * dash.speed) % (dash.length + dash.gap)) * s;
        const dashHalf = Math.max(dash.width * s, 1) / 2;
        let travelled = 0;
        for (let i = 2; i < pts.length; i += 2) {
          const px = (pts[i - 2] as number) * s + this.tx;
          const py = (pts[i - 1] as number) * s + this.ty;
          const qx = (pts[i] as number) * s + this.tx;
          const qy = (pts[i + 1] as number) * s + this.ty;
          const o = this.emitQuad(MODE_DASH, Math.min(px, qx), Math.min(py, qy), Math.max(px, qx), Math.max(py, qy), dash.color, 1, px, py, qx, qy, dashHalf, dashHalf + 1);
          const data = this.batch.data;
          data[o + 8] = dash.length * s;
          data[o + 9] = period;
          data[o + 10] = phase;
          data[o + 19] = travelled;
          travelled += Math.hypot(qx - px, qy - py);
        }
      }
    }
  }

  private emitMarkers(markers: readonly MarkerGeometry[], style: EdgeStyle): void {
    const s = this.s;
    for (const m of markers) {
      // Under a couple of device pixels an arrowhead is noise; skip it like other tiny details.
      if (m.size * s < 2) continue;
      const color = m.color ?? style.color;
      const tx = m.tipX * s + this.tx;
      const ty = m.tipY * s + this.ty;
      const lx = m.leftX * s + this.tx;
      const ly = m.leftY * s + this.ty;
      const rx = m.rightX * s + this.tx;
      const ry = m.rightY * s + this.ty;
      if (Math.max(tx, lx, rx) < -2 || Math.max(ty, ly, ry) < -2 || Math.min(tx, lx, rx) > this.deviceWidth + 2 || Math.min(ty, ly, ry) > this.deviceHeight + 2) continue;
      if (m.closed) {
        const o = this.emitQuad(MODE_TRIANGLE, Math.min(tx, lx, rx), Math.min(ty, ly, ry), Math.max(tx, lx, rx), Math.max(ty, ly, ry), color, 1, tx, ty, lx, ly, 0, 1);
        this.batch.data[o + 8] = rx;
        this.batch.data[o + 9] = ry;
      } else {
        const widthFlow = m.lineWidth ?? style.width;
        const pts = new Float32Array([m.leftX, m.leftY, m.tipX, m.tipY, m.rightX, m.rightY]);
        this.emitPolyline(pts, color, widthFlow);
      }
    }
  }

  /** The built-in label of an edge (XY Flow's `label` props), recorded like a renderer decoration. */
  private recordLabel(edge: FlowEdge, geometry: EdgeGeometry, recorder: Recorder): void {
    const text = edge.label;
    if (!text) return;
    const font = edge.labelStyle?.font ?? LABEL_FONT;
    const color = colorOf(edge.labelStyle?.color, LABEL_COLOR);
    const x = geometry.labelX;
    const y = geometry.labelY;
    let background: RGBA | undefined;
    if (edge.labelShowBg !== false) {
      const bg = edge.labelBgStyle;
      const fill = colorOf(bg?.fill, LABEL_BG);
      const [padX, padY] = edge.labelBgPadding ?? [2, 4];
      const width = recorder.measureText(text, font) + padX * 2;
      const height = font.size * 1.2 + padY * 2;
      const stroke = bg?.stroke !== undefined ? colorOf(bg.stroke, fill) : undefined;
      recorder.rect(x - width / 2, y - height / 2, width, height, {
        fill,
        ...(stroke ? { stroke, strokeWidth: bg?.strokeWidth ?? 1 } : {}),
        radius: edge.labelBgBorderRadius ?? 2,
      });
      // Over an opaque box the text can use the browser's subpixel anti-aliasing.
      if (fill[3] >= 1) background = fill;
    }
    recorder.text(text, x, y, { font, color, align: "center", ...(background ? { background } : {}) });
  }

  private decorationOf(entry: EdgeCache): Cmd[] | null {
    const renderer = this.edgeRendererOf(entry.edge);
    if (!renderer?.decorate && !entry.edge.label) return null;
    const selected = this.selEdges.has(entry.edge.id);
    if (!entry.decoration || entry.decorationSelected !== selected) {
      const recorder = new Recorder();
      this.recordLabel(entry.edge, entry.geometry, recorder);
      renderer?.decorate?.(entry.edge, entry.geometry, recorder, { selected });
      if (entry.images?.length) this.sweepImages();
      entry.decoration = recorder.cmds;
      entry.images = recorder.images;
      entry.controls = null;
      entry.decorationSelected = selected;
    }
    return entry.decoration;
  }

  private emitEdgeDecorations(): void {
    if (this.viewport.zoom < this.options.edgeLabelMinZoom) return;
    for (const entry of this.visibleEdges) {
      const list = this.decorationOf(entry);
      if (list) this.emitList(list, 0, 0);
    }
  }

  /** Resize outlines and grips, the connection being dragged, and the selection box. */
  private emitInteraction(): void {
    const zoom = this.viewport.zoom;
    if (this.selNodes.size > 0 && this.selNodes.size <= 64 && this.options.nodesDraggable && !this.exporting) {
      for (const id of this.selNodes) {
        const i = this.nodeIndex.get(id);
        if (i === undefined || this.hiddenFlags[i] === 1) continue;
        const spec = this.resizeSpecOf(i);
        if (!spec) continue;
        const x = this.nodeX(i);
        const y = this.nodeY(i);
        const w = this.nodeW(i);
        const h = this.nodeH(i);
        const line = 1 / zoom;
        // Turn the outline and grips with the node so they sit on its real corners.
        const rotation = this.rotationOf(i);
        if (rotation) {
          this.rotX = rotation.cx * this.s + this.tx;
          this.rotY = rotation.cy * this.s + this.ty;
          this.rotSin = rotation.sin;
          this.rotCos = rotation.cos;
        }
        this.emitRect(x, y, w, h, [0, 0, 0, 0], spec.color, line, NO_RADIUS, 0);
        const size = RESIZE_HANDLE_PX / zoom;
        const r = size / 2;
        for (const [cx, cy] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]] as const) {
          this.emitRect(cx - r, cy - r, size, size, spec.handleFill, spec.color, 2 / zoom, [r, r, r, r], 0);
        }
        this.rotX = 0;
        this.rotY = 0;
        this.rotSin = 0;
        this.rotCos = 1;
      }
    }

    const mode = this.press?.mode;
    const connect = mode === "connect" || mode === "reconnect" ? this.press?.connect : this.exporting ? null : this.clickConnect;
    if (connect) {
      const i = this.nodeIndex.get(connect.nodeId);
      if (i !== undefined) {
        const moving = this.press?.reconnect ? this.edgeCache.get(this.press.reconnect.edge.id)?.more : undefined;
        // An edge with its own attach points keeps the one that is not being moved.
        const from = moving?.ends
          ? this.press?.reconnect?.end === "source" ? moving.b : moving.a
          : this.endpoint(this.nodes[i] as FlowNode, i, connect.handle.id, connect.handle.type);
        let to: XY = connect.to;
        let toSide: Side = OPPOSITE[from.side];
        // Snap to a target only when it may be connected; a rejected one keeps the line on the pointer.
        if (connect.target && connect.valid) {
          const ti = this.nodeIndex.get(connect.target.nodeId);
          if (ti !== undefined) {
            const anchor = this.endpoint(this.nodes[ti] as FlowNode, ti, connect.target.handle.id, connect.target.handle.type);
            to = anchor;
            toSide = anchor.side;
          }
        }
        const style = this.options.connectionLineStyle;
        const color = connect.target && !connect.valid ? colorOf(style?.invalidStroke, CONNECTION_INVALID) : colorOf(style?.stroke, CONNECTION_LINE);
        const geometry = edgePathGeometry(this.options.connectionLineType, { source: from, sourceSide: from.side, target: to, targetSide: toSide, borderRadius: 5 });
        this.emitPolyline(geometry.points, color, style?.strokeWidth ?? 1, style?.strokeDasharray);
      }
    }

    // Grips on the movable ends of selected edges.
    if (this.selEdges.size > 0 && this.selEdges.size <= 64 && this.options.nodesConnectable && !this.exporting && mode !== "reconnect") {
      const r = RECONNECT_GRIP_PX / zoom;
      for (const id of this.selEdges) {
        const entry = this.edgeCache.get(id);
        if (!entry || !this.visibleEdges.includes(entry)) continue;
        const edge = entry.edge;
        const pts = entry.geometry.points;
        const n = pts.length;
        const color = this.edgeStyle(edge).color;
        if (this.reconnectableEnd(edge, "source")) this.emitRect((pts[0] as number) - r, (pts[1] as number) - r, r * 2, r * 2, [1, 1, 1, 1], color, 1.5 / zoom, [r, r, r, r], 0);
        if (this.reconnectableEnd(edge, "target")) this.emitRect((pts[n - 2] as number) - r, (pts[n - 1] as number) - r, r * 2, r * 2, [1, 1, 1, 1], color, 1.5 / zoom, [r, r, r, r], 0);
      }
    }

    const press = this.press;
    if (press?.mode === "box" && press.box) {
      const x0 = Math.min(press.startFlow.x, press.box.x);
      const y0 = Math.min(press.startFlow.y, press.box.y);
      this.emitRect(x0, y0, Math.abs(press.box.x - press.startFlow.x), Math.abs(press.box.y - press.startFlow.y), SELECTION_FILL, SELECTION_STROKE, 1 / zoom, NO_RADIUS, 0);
    }
  }

  private visibleNodes: number[] = [];
  /** Set during a frame when something on screen needs continuous redraws. */
  private animating = false;
  private frameTime = 0;
  /** Some edges still wait for a route around the nodes. */
  private unrouted = false;

  private render(retried: boolean): void {
    if (this.destroyed || this.contextLost) return;
    const started = performance.now();
    if (!this.exporting) {
      const dpr = window.devicePixelRatio || 1;
      if (dpr !== this.windowDpr) {
        // Monitor or browser-zoom change; the ResizeObserver will follow with exact sizes.
        this.windowDpr = dpr;
        this.dpr = dpr;
        this.deviceWidth = Math.max(1, Math.round(this.cssWidth * dpr));
        this.deviceHeight = Math.max(1, Math.round(this.cssHeight * dpr));
      }
    }
    if (this.canvas.width !== this.deviceWidth || this.canvas.height !== this.deviceHeight) {
      this.canvas.width = this.deviceWidth;
      this.canvas.height = this.deviceHeight;
    }

    const { x, y, zoom } = this.viewport;
    const dpr = this.dpr;
    this.s = zoom * dpr;
    this.tx = Math.round(x * dpr);
    this.ty = Math.round(y * dpr);

    // Text is rasterised at the zoom the view settles on; while zooming, the
    // previous rasterisation is stretched (as browsers do with HTML layers).
    if (this.textScale !== this.s) {
      if (this.exporting || this.textScale === 0 || started - this.lastZoomChange >= TEXT_SETTLE_MS) {
        this.textScale = this.s;
      } else if (!this.settleTimer) {
        this.settleTimer = setTimeout(() => {
          this.settleTimer = null;
          this.requestRender();
        }, TEXT_SETTLE_MS);
      }
    }

    const margin = 24 / zoom;
    const x0 = -x / zoom - margin;
    const y0 = -y / zoom - margin;
    const x1 = (this.cssWidth - x) / zoom + margin;
    const y1 = (this.cssHeight - y) / zoom + margin;

    this.batch.begin();
    this.atlas.beginFrame();
    this.animating = false;
    this.frameTime = started;

    const visible = this.visibleNodes;
    this.query(x0, y0, x1, y1, visible);
    const orders = new Float64Array(visible.length);
    const sorted = visible.map((index, k) => {
      orders[k] = this.orderOf(index);
      return k;
    });
    sorted.sort((a, b) => (orders[a] as number) - (orders[b] as number) || (visible[a] as number) - (visible[b] as number));

    this.routingBudget = this.exporting ? Infinity : ROUTING_BUDGET_MS;
    this.unrouted = false;
    this.refreshSpacing();
    this.collectEdges(x0, y0, x1, y1);

    // Without edge layers this is the single edge pass of earlier versions.
    const layered = this.layered();
    if (layered) this.emitEdges(-1);
    let k = 0;
    for (; k < sorted.length; k++) {
      const slot = sorted[k] as number;
      if ((orders[slot] as number) >= 0) break;
      this.emitNode(visible[slot] as number);
    }
    this.emitEdges(layered ? 0 : null);
    for (; k < sorted.length; k++) this.emitNode(visible[sorted[k] as number] as number);
    if (layered) this.emitEdges(1);
    this.emitEdgeDecorations();
    this.emitInteraction();

    if ((this.atlas.full || this.batch.pathsFull) && !retried) {
      // Out of atlas (or shape) space: drop everything cached and redraw what is on screen now.
      if (this.atlas.full) this.atlas.reset();
      if (this.batch.pathsFull) this.batch.resetPaths();
      this.render(true);
      return;
    }

    try {
      this.batch.present(this.atlas, this.deviceWidth, this.deviceHeight);
    } catch (error) {
      // Nothing compiles on a lost context; its own events take care of that.
      if (this.gl?.isContextLost()) return;
      const failed = this.callbacks.onRendererFailed;
      if (!failed || this.exporting) throw error;
      this.contextLost = true;
      queueMicrotask(() => failed(error instanceof Error ? error : new Error(String(error))));
      return;
    }
    if (this.exporting) return;

    if (this.preview?.busy) {
      if (this.previewDone) this.preview.settle();
      else this.preview.draw();
    }
    this.previewDone = false;

    if (this.atlas.rasterised >= RASTER_BUDGET || this.animating || this.unrouted) this.requestRender();

    this.stats = {
      frameMs: performance.now() - started,
      instances: this.batch.count,
      drawCalls: this.batch.drawCalls,
      visibleNodes: visible.length,
      visibleEdges: this.visibleEdges.length,
      totalNodes: this.nodes.length,
      totalEdges: this.edges.length,
      renderer: this.renderer,
    };
    this.callbacks.onFrame?.(this.viewport, this.stats);
  }

  // -------------------------------------------------------------- export

  /** The nodes, and the edges that may run outside of them. */
  private exportBounds(): Rect | null {
    const bounds = this.boundsOf();
    if (!bounds) return null;
    this.routingBudget = Infinity;
    this.refreshSpacing();
    let x0 = bounds.x;
    let y0 = bounds.y;
    let x1 = x0 + bounds.width;
    let y1 = y0 + bounds.height;
    for (const edge of this.drawEdges) {
      if (!this.options.edgeSpacing && !this.edgeRendererOf(edge)?.route) continue;
      const entry = this.entryFor(edge);
      if (!entry) continue;
      x0 = Math.min(x0, entry.minX);
      y0 = Math.min(y0, entry.minY);
      x1 = Math.max(x1, entry.maxX);
      y1 = Math.max(y1, entry.maxY);
    }
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  }

  /** Renders the whole diagram off-screen and returns it as a PNG data URL. */
  toPng(options: ImageExportOptions = {}): string {
    const bounds = this.exportBounds();
    if (!bounds) throw new Error("thoth-flow: nothing to export");
    const padding = options.padding ?? 40;
    const width = bounds.width + padding * 2;
    const height = bounds.height + padding * 2;
    // Stay inside what browsers allow for a single canvas.
    const scale = Math.min(options.scale ?? 1, MAX_EXPORT_PX / width, MAX_EXPORT_PX / height);

    const saved = { viewport: this.viewport, cssWidth: this.cssWidth, cssHeight: this.cssHeight, deviceWidth: this.deviceWidth, deviceHeight: this.deviceHeight, dpr: this.dpr, textScale: this.textScale, press: this.press, selNodes: this.selNodes, selEdges: this.selEdges, drawHover: this.drawHover };
    const output = document.createElement("canvas");
    const edgeCache = this.edgeCache;
    this.exporting = true;
    try {
      this.press = null;
      this.drawHover = { id: null, region: null };
      this.selNodes = new Set();
      this.selEdges = new Set();
      this.dpr = 1;
      this.cssWidth = width * scale;
      this.cssHeight = height * scale;
      this.deviceWidth = Math.max(1, Math.round(width * scale));
      this.deviceHeight = Math.max(1, Math.round(height * scale));
      this.viewport = { x: (padding - bounds.x) * scale, y: (padding - bounds.y) * scale, zoom: scale };
      // Edges are drawn unselected here: work on copies, so the ones on screen stay as they are.
      this.edgeCache = new Map([...edgeCache].map(([id, entry]) => [id, { ...entry, more: entry.more && { ...entry.more } }]));
      this.render(false);

      output.width = this.deviceWidth;
      output.height = this.deviceHeight;
      const ctx = output.getContext("2d");
      if (!ctx) throw new Error("thoth-flow: 2D canvas is unavailable");
      if (options.backgroundColor) {
        ctx.fillStyle = options.backgroundColor;
        ctx.fillRect(0, 0, output.width, output.height);
      }
      // Must happen in the same task as the draw: the GL buffer is not preserved (Canvas 2D keeps it anyway).
      ctx.drawImage(this.canvas, 0, 0);
    } finally {
      Object.assign(this, saved);
      this.exporting = false;
      this.edgeCache = edgeCache;
      this.requestRender();
    }
    return output.toDataURL("image/png");
  }

  /** Builds a vector SVG of the whole diagram from the same display lists the GPU draws. */
  toSvg(options: ImageExportOptions = {}): string {
    const bounds = this.exportBounds();
    if (!bounds) throw new Error("thoth-flow: nothing to export");
    const padding = options.padding ?? 40;
    const width = bounds.width + padding * 2;
    const height = bounds.height + padding * 2;
    const order = this.nodes.map((_, i) => i).filter((i) => this.hiddenFlags[i] !== 1).sort((a, b) => ((this.nodes[a] as FlowNode).zIndex ?? 0) - ((this.nodes[b] as FlowNode).zIndex ?? 0) || a - b);

    const defs = new SvgDefs(this.images);
    const nodeMarkup = (i: number): string => {
      const node = this.nodes[i] as FlowNode;
      const renderer = this.rendererOf(node);
      if (!renderer) return "";
      const recorder = new Recorder();
      renderer.draw(node, recorder, createDrawState(false, false).state);
      const body = commandsToSvg(recorder.cmds, this.nodeX(i), this.nodeY(i), defs);
      const degrees = renderer.rotation?.(node) ?? 0;
      if (degrees === 0) return body;
      return `<g transform="rotate(${degrees} ${this.nodeX(i) + this.nodeW(i) / 2} ${this.nodeY(i) + this.nodeH(i) / 2})">${body}</g>`;
    };

    let below = "";
    let above = "";
    for (const i of order) {
      if (((this.nodes[i] as FlowNode).zIndex ?? 0) < 0) below += nodeMarkup(i);
      else above += nodeMarkup(i);
    }
    let lines = "";
    let linesBelow = "";
    let linesAbove = "";
    let labels = "";
    const savedSelection = this.selEdges;
    this.selEdges = new Set();
    for (const edge of this.drawEdges) {
      const entry = this.entryFor(edge);
      if (!entry) continue;
      const style = this.edgeStyle(edge);
      let markup = polylineToSvg(entry.geometry.points, style.color, style.width, style.strokeDasharray);
      for (const m of entry.markers ?? []) {
        const color = m.color ?? style.color;
        markup += m.closed
          ? triangleToSvg(m.tipX, m.tipY, m.leftX, m.leftY, m.rightX, m.rightY, color)
          : polylineToSvg(new Float32Array([m.leftX, m.leftY, m.tipX, m.tipY, m.rightX, m.rightY]), color, m.lineWidth ?? style.width);
      }
      const z = edge.zIndex ?? 0;
      if (z < 0) linesBelow += markup;
      else if (z > 0) linesAbove += markup;
      else lines += markup;
      const renderer = this.edgeRendererOf(edge);
      if (renderer?.decorate || edge.label) {
        const recorder = new Recorder();
        this.recordLabel(edge, entry.geometry, recorder);
        renderer?.decorate?.(edge, entry.geometry, recorder, { selected: false });
        labels += commandsToSvg(recorder.cmds, 0, 0, defs);
      }
    }
    this.selEdges = savedSelection;

    const background = options.backgroundColor ? `<rect x="${bounds.x - padding}" y="${bounds.y - padding}" width="${width}" height="${height}" fill="${options.backgroundColor}"/>` : "";
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${bounds.x - padding} ${bounds.y - padding} ${width} ${height}">` +
      defs.markup() + background + linesBelow + below + lines + above + linesAbove + labels +
      "</svg>"
    );
  }

  /**
   * Stops drawing and removes listeners. Pass `releaseContext` when the canvas
   * is being thrown away, to hand its GPU context back immediately instead of
   * waiting for garbage collection; browsers only allow a limited number of
   * live WebGL contexts.
   */
  destroy(options: { releaseContext?: boolean } = {}): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    cancelAnimationFrame(this.animation);
    if (this.settleTimer) clearTimeout(this.settleTimer);
    if (this.sweepTimer) clearTimeout(this.sweepTimer);
    this.preview?.destroy();
    this.images.destroy();
    this.resizeObserver.disconnect();
    const canvas = this.canvas;
    canvas.removeEventListener("pointerdown", this.onPointerDown);
    canvas.removeEventListener("pointermove", this.onPointerMove);
    canvas.removeEventListener("pointerup", this.onPointerUp);
    canvas.removeEventListener("pointercancel", this.onPointerUp);
    canvas.removeEventListener("pointerleave", this.onPointerLeave);
    canvas.removeEventListener("wheel", this.onWheel);
    canvas.removeEventListener("contextmenu", this.onContextMenu);
    canvas.removeEventListener("webglcontextlost", this.onContextLost);
    canvas.removeEventListener("webglcontextrestored", this.onContextRestored);
    document.fonts?.removeEventListener?.("loadingdone", this.onFontsLoaded);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onWindowBlur);
    document.removeEventListener("pointerdown", this.onDocumentPointerDown, true);
    cancelAnimationFrame(this.autoPanFrame);
    // By default the GL context goes with the canvas element: forcing loseContext() on a
    // canvas the caller keeps (React StrictMode mounts twice on one canvas) would break it.
    if (options.releaseContext) this.gl?.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
