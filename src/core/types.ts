/**
 * Public types for thoth-flow.
 *
 * The node / edge / change / connection shapes are deliberately structurally
 * compatible with @xyflow/react, so the same application state (and helpers
 * such as `applyNodeChanges`) can drive either renderer.
 * This folder must not import anything from the host application.
 */

export interface XY {
  x: number;
  y: number;
}

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

export type Side = "left" | "right" | "top" | "bottom";

/** A rectangle as two corners, `[[left, top], [right, bottom]]` in flow units (XY Flow's `CoordinateExtent`). */
export type CoordinateExtent = readonly [readonly [number, number], readonly [number, number]];

/** Non-premultiplied colour, every channel 0..1. */
export type RGBA = readonly [number, number, number, number];

export interface FlowNode {
  id: string;
  type?: string | undefined;
  position: XY;
  width?: number | undefined;
  height?: number | undefined;
  data: Record<string, unknown>;
  draggable?: boolean | undefined;
  selected?: boolean | undefined;
  zIndex?: number | undefined;
  /** Not drawn, not hit-tested and not counted in bounds. Its edges are hidden too. */
  hidden?: boolean | undefined;
  /** `false` keeps the Delete key and `deleteElements` from removing the node. */
  deletable?: boolean | undefined;
  /**
   * Only a press on this part of the node starts a drag: a region name returned by the
   * node renderer's `hitRegion` (XY Flow takes a CSS selector here; a canvas has no DOM).
   */
  dragHandle?: string | undefined;
  /**
   * Where this node may be dragged or resized to. Narrows the flow's `nodeExtent`.
   * Positions set in code are not clamped.
   */
  extent?: CoordinateExtent | undefined;
}

/** A colour as any CSS colour string or as an RGBA tuple. */
export type ColorInput = string | RGBA;

/** Arrowhead shapes, as in XY Flow's `MarkerType`. */
export type EdgeMarkerType = "arrow" | "arrowclosed";

/** An arrowhead at an edge end (XY Flow's `EdgeMarker`). Sizes are in flow units. */
export interface EdgeMarker {
  type: EdgeMarkerType;
  /** Default: the edge's own colour. */
  color?: ColorInput | undefined;
  /** Default 12.5. */
  width?: number | undefined;
  /** Default 12.5. */
  height?: number | undefined;
  /** Line width of an open `arrow`. Default: the edge's width. */
  strokeWidth?: number | undefined;
}

/** Text style of a built-in edge label. */
export interface EdgeLabelStyle {
  /** Default: 12 px system sans-serif. */
  font?: FontSpec | undefined;
  /** Default: dark grey. */
  color?: ColorInput | undefined;
}

/** Background box behind a built-in edge label. */
export interface EdgeLabelBgStyle {
  /** Default: white. */
  fill?: ColorInput | undefined;
  stroke?: ColorInput | undefined;
  strokeWidth?: number | undefined;
}

/** Path shapes for edges, named like XY Flow's built-in edge types. */
export type EdgePathType = "smoothstep" | "step" | "straight" | "bezier" | "simplebezier";

/** A rectangle in flow units. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FlowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null | undefined;
  targetHandle?: string | null | undefined;
  type?: string | undefined;
  data?: Record<string, unknown> | undefined;
  selected?: boolean | undefined;
  /**
   * Drawing layer. Negative: below every node. Positive: above every node. 0 (default):
   * above background nodes (negative `zIndex`) and below the others.
   */
  zIndex?: number | undefined;
  /** Not drawn and not hit-tested. Edges of hidden nodes are hidden as well. */
  hidden?: boolean | undefined;
  /** `false` keeps the Delete key and `deleteElements` from removing the edge. */
  deletable?: boolean | undefined;
  /** Text drawn at the middle of the edge. */
  label?: string | undefined;
  labelStyle?: EdgeLabelStyle | undefined;
  /** Draw a box behind the label. Default true. */
  labelShowBg?: boolean | undefined;
  labelBgStyle?: EdgeLabelBgStyle | undefined;
  /** Horizontal and vertical space between the text and the box edge. Default [2, 4]. */
  labelBgPadding?: readonly [number, number] | undefined;
  /** Default 2. */
  labelBgBorderRadius?: number | undefined;
  markerStart?: EdgeMarkerType | EdgeMarker | undefined;
  markerEnd?: EdgeMarkerType | EdgeMarker | undefined;
  /**
   * Whether the ends of this edge can be dragged to other handles: `true` for both ends,
   * or only "source" / "target". Overrides the flow's `edgesReconnectable`.
   */
  reconnectable?: boolean | "source" | "target" | undefined;
  /** Width of the invisible band around the line that reacts to the pointer, in CSS px. Default 12. */
  interactionWidth?: number | undefined;
}

/** Same shape as XY Flow's NodePositionChange. */
export interface NodePositionChange {
  id: string;
  type: "position";
  position: XY;
  dragging: boolean;
}

/** Same shape as XY Flow's NodeDimensionChange (emitted when a resize ends). */
export interface NodeDimensionChange {
  id: string;
  type: "dimensions";
  dimensions: { width: number; height: number };
  resizing: boolean;
  setAttributes: true;
}

/** Same shape as XY Flow's NodeSelectionChange / EdgeSelectionChange. */
export interface SelectionChange {
  id: string;
  type: "select";
  selected: boolean;
}

/** Same shape as XY Flow's NodeRemoveChange / EdgeRemoveChange. */
export interface RemoveChange {
  id: string;
  type: "remove";
}

/** Same shape as XY Flow's NodeAddChange / EdgeAddChange: inserts `item` at `index`, or appends it. */
export interface AddChange<T> {
  type: "add";
  item: T;
  index?: number | undefined;
}

/** Same shape as XY Flow's NodeReplaceChange / EdgeReplaceChange: swaps the element with this id for `item`. */
export interface ReplaceChange<T> {
  id: string;
  type: "replace";
  item: T;
}

export type NodeChange<N extends FlowNode = FlowNode> =
  | NodePositionChange
  | NodeDimensionChange
  | SelectionChange
  | RemoveChange
  | AddChange<N>
  | ReplaceChange<N>;
export type EdgeChange<E extends FlowEdge = FlowEdge> = SelectionChange | RemoveChange | AddChange<E> | ReplaceChange<E>;

/** What a delete removes; `onBeforeDelete` may return a smaller set. */
export interface DeleteElements {
  nodes: FlowNode[];
  edges: FlowEdge[];
}

/**
 * Called before nodes or edges are deleted (Delete key or `deleteElements`). Return
 * `false` to cancel, `true` to go ahead, or the subset to delete instead. May be async.
 */
export type OnBeforeDelete = (elements: DeleteElements) => boolean | DeleteElements | Promise<boolean | DeleteElements>;

/** Same shape as XY Flow's Connection. */
export interface Connection {
  source: string;
  target: string;
  sourceHandle: string | null;
  targetHandle: string | null;
}

/** The handle a connection was started from, as `onConnectStart` reports it. */
export interface OnConnectStartParams {
  nodeId: string;
  handleId: string | null;
  handleType: "source" | "target";
}

/** How a connection attempt ended, as `onConnectEnd` reports it (a subset of XY Flow's `FinalConnectionState`). */
export interface FinalConnectionState {
  /** True when the attempt made a connection (`onConnect` was called). */
  isValid: boolean;
  fromNode: FlowNode;
  fromHandle: HandleDef;
  /** Node and handle it ended on; null when it was dropped on empty canvas or cancelled. */
  toNode: FlowNode | null;
  toHandle: HandleDef | null;
  /** Where the pointer was, in flow units. */
  to: XY;
}

/** Look of the line drawn while a connection is being made. Colours are CSS colours or RGBA tuples. */
export interface ConnectionLineStyle {
  /** Default light grey. */
  stroke?: ColorInput | undefined;
  /** In flow units. Default 1. */
  strokeWidth?: number | undefined;
  /** `[dash, gap]` in flow units. */
  strokeDasharray?: readonly [number, number] | undefined;
  /** Colour while over a handle that `isValidConnection` rejects. Default red. Thoth Flow extension. */
  invalidStroke?: ColorInput | undefined;
}

export interface SelectionParams {
  nodes: FlowNode[];
  edges: FlowEdge[];
}

export interface FontSpec {
  family: string;
  /** Size in flow units (CSS px at zoom 1). */
  size: number;
  weight?: number | string;
}

export interface RectStyle {
  fill?: RGBA;
  stroke?: RGBA;
  strokeWidth?: number;
  /** Uniform radius or [topLeft, topRight, bottomRight, bottomLeft]. */
  radius?: number | readonly [number, number, number, number];
  /** Dash length in flow units; 0 / undefined draws a solid stroke. */
  dash?: number;
}

export interface ShadowStyle {
  color: RGBA;
  blur: number;
  radius?: number;
  offsetX?: number;
  offsetY?: number;
  spread?: number;
}

export interface TextStyle {
  font: FontSpec;
  color: RGBA;
  /** Truncate with an ellipsis beyond this width. */
  maxWidth?: number;
  /**
   * The solid colour directly behind the text. When given, the text is
   * rasterised over that colour, which lets the browser use the same subpixel
   * (LCD) anti-aliasing it applies to HTML text. Only pass it when the whole
   * line box sits inside an opaque area of exactly this colour.
   */
  background?: RGBA;
  align?: "left" | "center" | "right";
}

export interface IconDef {
  id: string;
  /** Size of the square viewBox the paths are authored in. */
  viewBox: number;
  /** SVG path data, stroked (not filled). */
  paths: readonly string[];
  strokeWidth: number;
}

/** Look of a painter path. Give a `fill`, a `stroke` or both; the stroke is drawn on top, centred on the outline. */
export interface PathStyle {
  fill?: RGBA | undefined;
  stroke?: RGBA | undefined;
  /** In flow units, whatever the path is scaled by. Default 1. */
  strokeWidth?: number | undefined;
  /** Default "nonzero". */
  fillRule?: "nonzero" | "evenodd" | undefined;
  /** Default "miter" (limit 10). Points inside a curve always join smoothly. */
  lineJoin?: "miter" | "round" | "bevel" | undefined;
  /** Default "butt". */
  lineCap?: "butt" | "round" | "square" | undefined;
  /** `[dash, gap]` in flow units, like `EdgeStyle.strokeDasharray`. */
  dash?: readonly [dash: number, gap: number] | undefined;
}

export interface PathOptions extends PathStyle {
  /**
   * Width and height of the box the path data was written in; it is stretched to the
   * given size. Without it the data is in flow units and only moved to (x, y).
   */
  viewBox?: readonly [width: number, height: number] | undefined;
  /** Scale both ways by the same amount and centre the path in the box, instead of stretching it. */
  preserveAspect?: boolean | undefined;
}

/** A picture: a URL (also `data:` and `blob:`), or something already loaded. */
export type ImageSource = string | HTMLImageElement | ImageBitmap | HTMLCanvasElement;

export interface ImageStyle {
  /** How the picture fills its box, as CSS `object-fit`. Default "fill". */
  fit?: "fill" | "contain" | "cover" | undefined;
  /** Clips to a rounded rectangle: one radius, or [topLeft, topRight, bottomRight, bottomLeft]. */
  radius?: number | readonly [number, number, number, number] | undefined;
  /** 0 to 1. Default 1. */
  opacity?: number | undefined;
  /** Fills the box while the picture loads, and when it cannot be shown. Default: nothing. */
  placeholder?: RGBA | undefined;
}

/**
 * Drawing surface handed to node and edge renderers. Coordinates are in flow
 * units relative to the node's top-left corner (or absolute for edges).
 * Everything is recorded into a display list that the GPU batch replays, so
 * `draw` only runs when the node's data or state changes — not per frame.
 */
export interface Painter {
  rect(x: number, y: number, w: number, h: number, style: RectStyle): void;
  shadow(x: number, y: number, w: number, h: number, style: ShadowStyle): void;
  /** `yCenter` is the vertical centre of the line box, as in CSS. Returns the drawn width. */
  text(str: string, x: number, yCenter: number, style: TextStyle): number;
  icon(icon: IconDef, x: number, y: number, size: number, color: RGBA): void;
  /**
   * Fills and / or strokes SVG path data. With `viewBox` the path is stretched to `w` x `h`
   * at (x, y); without it `d` is in flow units, moved to (x, y), and `w` / `h` are not used.
   */
  path(d: string, x: number, y: number, w: number, h: number, style: PathOptions): void;
  /** An ellipse filling the box. */
  ellipse(x: number, y: number, w: number, h: number, style: PathStyle): void;
  /** Straight lines through the points; `closed` joins the last one to the first. */
  polyline(points: readonly XY[], style: PathStyle & { closed?: boolean | undefined }): void;
  /**
   * A picture. It loads in the background: the placeholder is drawn first and the canvas
   * redraws by itself when the picture is ready. Sources are shared by everything that
   * draws them; one that is changed in place (a canvas) is not read again.
   */
  image(src: ImageSource, x: number, y: number, w: number, h: number, style?: ImageStyle): void;
  measureText(str: string, font: FontSpec): number;
}

export interface NodeDrawState {
  selected: boolean;
  dragging: boolean;
  /**
   * True while the pointer is over the node. A node redraws when this changes only if its
   * renderer read it, and the same goes for `hoveredRegion` and `lod`.
   */
  hovered: boolean;
  /** The `hitRegion` name under the pointer, or null. */
  hoveredRegion: string | null;
  /** Index into the renderer's `lodLevels`; 0 is the most detailed, and always 0 without `lodLevels`. */
  lod: number;
}

/** A node as it is shown now, in flow units. */
export interface NodeBox extends Rect {
  /** Degrees about the centre, from the renderer's `rotation`. */
  rotation: number;
}

export interface HandlePosition extends XY {
  side: Side;
}

/** A connectable handle, the data counterpart of XY Flow's `<Handle>`. */
export interface HandleDef {
  id: string;
  type: "source" | "target";
  /** Centre of the handle, relative to the node's top-left corner. */
  x: number;
  y: number;
  side: Side;
}

/** Returned by `NodeRenderer.resize` to make a selected node resizable (XY Flow's `<NodeResizer>`). */
export interface ResizeSpec {
  minWidth: number;
  minHeight: number;
  /** Outline and handle border colour. */
  color: RGBA;
  /** Handle fill colour. */
  handleFill: RGBA;
}

/**
 * The GPU counterpart of an XY Flow custom node component: instead of a React
 * component it supplies size, a draw routine and handle positions as data.
 */
export interface NodeRenderer<N extends FlowNode = FlowNode> {
  measure(node: N): { width: number; height: number };
  draw(node: N, painter: Painter, state: NodeDrawState): void;
  /**
   * Colour of the flat chip drawn instead of `draw` when the node is only a
   * few pixels big. Omit to always replay the full display list.
   */
  lodColor?(node: N, state: NodeDrawState): RGBA;
  /**
   * Zoom levels where the drawing gets simpler, highest first. With `[0.6, 0.3]`,
   * `state.lod` is 0 from zoom 0.6 up, 1 from 0.3 up to 0.6, and 2 below 0.3.
   */
  lodLevels?: readonly number[];
  /** Anchor an edge attaches to, relative to the node's top-left corner. */
  handle?(node: N, handleId: string | null | undefined, kind: "source" | "target"): HandlePosition | null;
  /** Handles a connection can be dragged from / dropped on. */
  connectionHandles?(node: N): readonly HandleDef[];
  /** Rotation about the node's centre, in degrees. */
  rotation?(node: N): number;
  /**
   * Anything the drawing depends on besides the node itself (external
   * highlight state, for example). The cached display list is rebuilt when
   * this value changes.
   */
  version?(node: N): string | number;
  /** Return a spec to let the user resize the node while it is selected. */
  resize?(node: N, state: NodeDrawState): ResizeSpec | null;
  /** Names the part of the node at a point (node-local coordinates), for hover UI. */
  hitRegion?(node: N, x: number, y: number): string | null;
  /**
   * Whether a point (node-local coordinates) is on the node, for nodes that do not fill their
   * box: elsewhere the pointer reaches what lies behind. `tolerance` is how far off still
   * counts, in flow units. Omit it and the whole box counts.
   */
  hitTest?(node: N, x: number, y: number, tolerance: number): boolean;
  /** The eraser (`drawing: { tool: "eraser" }`) removes these nodes. Default false. */
  erasable?: boolean;
}

/** A point of a stroke: x, y, and for a pen the pressure from 0 to 1. */
export type StrokePoint = readonly [x: number, y: number, pressure?: number];

/** A line drawn by hand, as `onDraw` reports it. */
export interface Stroke {
  /** In flow units. */
  points: StrokePoint[];
  color: ColorInput;
  /** In flow units. */
  width: number;
  opacity: number;
  /** "mouse", "pen" or "touch". */
  pointerType: string;
}

/** Data of the nodes made by `strokeToNode`. Plain JSON. */
export interface StrokeData extends Record<string, unknown> {
  /** Relative to the node's corner, at the size it was drawn. */
  points: readonly StrokePoint[];
  size: readonly [width: number, height: number];
  color: ColorInput;
  width: number;
  opacity: number;
}

export type StrokeNode = FlowNode & { data: StrokeData };

/** Hand drawing on the canvas (the `drawing` option). */
export interface DrawingOptions {
  /**
   * "pen" (default) draws and reports each stroke to `onDraw`. "eraser" removes the nodes and
   * edges it touches whose renderer is `erasable`.
   */
  tool?: "pen" | "eraser" | undefined;
  /** Default "#1e293b". */
  color?: ColorInput | undefined;
  /** Line width in flow units. Default 3. */
  width?: number | undefined;
  /** 0 to 1. Default 1. */
  opacity?: number | undefined;
  /** How much shaking is evened out, 0 to 1. Default 0.5. */
  smoothing?: number | undefined;
  /** Vary the width with the pressure of a pen. Default true. */
  pressure?: boolean | undefined;
  /** Diameter of the eraser in screen pixels. Default 16. */
  eraserSize?: number | undefined;
  /**
   * What may draw. Default all: `["mouse", "pen", "touch"]`. Anything left out moves the view
   * instead, so `["pen", "mouse"]` lets a hand rest on the screen.
   */
  pointers?: readonly ("mouse" | "pen" | "touch")[] | undefined;
}

export interface EdgeGeometry {
  /** Flattened polyline in flow units: [x0, y0, x1, y1, ...]. */
  points: Float32Array;
  length: number;
  labelX: number;
  labelY: number;
  /**
   * Direction each end points, out of the path, in radians (0 is right, positive is clockwise
   * on screen): where an arrowhead drawn at that end points.
   */
  startAngle: number;
  endAngle: number;
  pointAt(distance: number): XY;
}

export interface EdgeStyle {
  color: RGBA;
  width: number;
  /**
   * Draws the line itself dashed, like SVG `stroke-dasharray` on an XY Flow
   * edge: `[dash, gap]` in flow units, so the pattern scales with zoom. The
   * pattern is static (no continuous redraw) and appears in PNG and SVG export.
   * Markers stay solid, as in SVG.
   */
  strokeDasharray?: readonly [dash: number, gap: number];
  /**
   * Optional dashes drawn over the line and moved along it every frame, like
   * an SVG stroke with an animated `stroke-dashoffset`. Lengths in flow units,
   * `speed` in flow units per second (positive runs source to target).
   */
  dash?: { color: RGBA; width: number; length: number; gap: number; speed: number };
}

export interface EdgeDrawState {
  selected: boolean;
}

/** A draggable control point on an edge (flow coordinates). */
export interface EdgeControl {
  id: string;
  x: number;
  y: number;
  radius: number;
}

/** Length of the straight run out of the handles, for both ends or each. */
export type EdgeOffset = number | { source: number; target: number };

/** Attach points returned by an edge renderer's `ends`. */
export interface EdgeEnds {
  source: HandlePosition;
  target: HandlePosition;
}

/** What an edge renderer's `route` is given. */
export interface RouteEnds {
  source: XY;
  target: XY;
  sourceSide: Side;
  targetSide: Side;
}

/** Space between edges and around nodes, in flow units. Everything is off by default. */
export interface EdgeSpacing {
  /** Gap between edges that join the same two nodes. Default 0 (off). */
  parallel?: number | undefined;
  /** Spreads the edges that share a side of a node along that side. */
  distribute?:
    | boolean
    | {
        /** Gap between attach points, centred on the side. Default: spread over the whole side. */
        gap?: number | undefined;
        /** Space kept free at the corners. Default 8. */
        padding?: number | undefined;
      }
    | undefined;
  /** Smallest gap between a step or smooth-step edge and the nodes it passes. Default 0 (off). */
  nodeClearance?: number | undefined;
}

export interface EdgeRenderer<E extends FlowEdge = FlowEdge> {
  /** The eraser (`drawing: { tool: "eraser" }`) removes these edges. Default false. */
  erasable?: boolean;
  style(edge: E, state: EdgeDrawState): EdgeStyle;
  /** Shape of the path. Default "smoothstep". */
  path?: EdgePathType | ((edge: E) => EdgePathType);
  /** Corner radius of the smooth-step path. */
  borderRadius?: number;
  /** Bend of the bezier paths, as XY Flow's `curvature`. Default 0.25. */
  curvature?: number;
  /**
   * Length of the straight run out of each handle before a step or smooth-step path
   * turns, as XY Flow's `pathOptions.offset`. Default 20. Give `{ source, target }` for a
   * different run at each end. A function picks it per edge.
   */
  offset?: EdgeOffset | ((edge: E) => EdgeOffset);
  /** Optional user-set bend position, mirroring XY Flow's centerX / centerY. */
  center?(edge: E): { x?: number | undefined; y?: number | undefined };
  /**
   * Where the two ends attach, in flow units, instead of the nodes' handles. Also runs
   * during drags, for the edges of the moving nodes. Return null to use the handles.
   * "floating" attaches to the node's outline where it faces the other node.
   */
  ends?: "floating" | ((edge: E, source: NodeBox, target: NodeBox) => EdgeEnds | null);
  /**
   * The points between the two ends, in flow units: the edge is drawn straight through
   * them, with `borderRadius` rounding the corners (default 0 here). Any number of points;
   * return null to use `path`.
   */
  route?(edge: E, ends: RouteEnds): readonly XY[] | null;
  /** Decorations such as cardinality badges, drawn above nodes. */
  decorate?(edge: E, geometry: EdgeGeometry, painter: Painter, state: EdgeDrawState): void;
  /** Draggable control points; drags are reported through `onEdgeControlDrag`. */
  controls?(edge: E, geometry: EdgeGeometry, state: EdgeDrawState): readonly EdgeControl[];
}

export type NodeRenderers = Record<string, NodeRenderer<never>>;
export type EdgeRenderers = Record<string, EdgeRenderer<never>>;

export interface NodeHoverInfo {
  /** Pointer position relative to the node's top-left corner, in flow units. */
  x: number;
  y: number;
  /** Result of the node renderer's `hitRegion`, if it has one. */
  region: string | null;
}

export interface EdgeControlDrag {
  edge: FlowEdge;
  controlId: string;
  /** Position of the control in the list `controls` returned. */
  index: number;
  /** Where the control is now, in flow units. */
  x: number;
  y: number;
  phase: "start" | "move" | "end";
  /** Label (centre) point of the edge path when the drag started. */
  labelX: number;
  labelY: number;
  /** Pointer travel since the drag started, in flow units. */
  dx: number;
  dy: number;
}

export interface FitViewOptions {
  nodes?: readonly { id: string }[];
  padding?: number;
  maxZoom?: number;
  minZoom?: number;
  duration?: number;
}

/** The backend drawing a canvas: the GPU (default) or the Canvas 2D fallback. */
export type RendererKind = "webgl2" | "canvas2d";

export interface FrameStats {
  frameMs: number;
  instances: number;
  /**
   * Draw calls of the frame: 1 on WebGL2 (every primitive in one instanced draw; a frame
   * showing more than 8 different images takes a few), one per primitive on Canvas 2D.
   */
  drawCalls: number;
  visibleNodes: number;
  visibleEdges: number;
  totalNodes: number;
  totalEdges: number;
  /** "canvas2d" when WebGL2 was unavailable and the CPU fallback is drawing. */
  renderer: RendererKind;
}

export interface ImageExportOptions {
  /** Empty space around the diagram, in flow units. Default 40. */
  padding?: number;
  /** CSS colour painted behind the diagram. Default transparent. */
  backgroundColor?: string;
  /** Output pixels per flow unit. Default 1; reduced automatically for very large diagrams. */
  scale?: number;
}

/** Imperative handle; method names follow XY Flow's `ReactFlowInstance` where one exists. */
export interface FlowInstance {
  getNodes(): FlowNode[];
  getNode(id: string): FlowNode | undefined;
  getEdges(): FlowEdge[];
  getEdge(id: string): FlowEdge | undefined;
  getViewport(): Viewport;
  getZoom(): number;
  setViewport(viewport: Viewport, options?: { duration?: number }): void;
  fitView(options?: FitViewOptions): void;
  /** Centres the view on a flow point, keeping the zoom unless one is given. */
  setCenter(x: number, y: number, options?: { zoom?: number; duration?: number }): void;
  /** Fits a flow-space rectangle into the view. `padding` is a fraction of the view (default 0.1). */
  fitBounds(bounds: Rect, options?: { padding?: number; duration?: number }): void;
  /** Bounding box of the given nodes (all visible nodes when omitted), or null when there are none. */
  getNodesBounds(nodes?: readonly { id: string }[]): Rect | null;
  /**
   * Deletes nodes and edges through the same path as the Delete key: connected edges
   * go with their nodes, `deletable: false` is respected and `onBeforeDelete` runs.
   */
  deleteElements(elements: { nodes?: readonly { id: string }[]; edges?: readonly { id: string }[] }): Promise<{ deletedNodes: FlowNode[]; deletedEdges: FlowEdge[] }>;
  /** Nodes overlapping a node or a rectangle; with `partially` false they must lie fully inside it. */
  getIntersectingNodes(node: { id: string } | Rect, partially?: boolean): FlowNode[];
  isNodeIntersecting(node: { id: string } | Rect, area: Rect, partially?: boolean): boolean;
  zoomIn(options?: { duration?: number }): void;
  zoomOut(options?: { duration?: number }): void;
  zoomTo(zoom: number, options?: { duration?: number }): void;
  screenToFlowPosition(point: XY): XY;
  flowToScreenPosition(point: XY): XY;
  /** Replaces the current selection. */
  setSelection(selection: { nodes?: readonly string[]; edges?: readonly string[] }): void;
  getSelection(): { nodes: string[]; edges: string[] };
  /**
   * Shows nodes at other positions without changing the data, until the next
   * `nodes` update. Lets a host move related nodes along during a drag.
   */
  setNodePositionOverrides(positions: ReadonlyMap<string, XY> | null): void;
  /**
   * Loads every picture drawn with `painter.image()`, also those never on screen yet, and
   * resolves when all are ready (or have failed). Await it before exporting.
   */
  loadImages(): Promise<void>;
  /** Renders the whole diagram to a PNG data URL. */
  toPng(options?: ImageExportOptions): string;
  /** Renders the whole diagram to an SVG document string. */
  toSvg(options?: ImageExportOptions): string;
  /** Draws a frame; call after changing something a renderer's `version` reads. */
  redraw(): void;
  getStats(): FrameStats;
  /** Which backend is drawing, or null before the canvas has started. */
  getRenderer(): RendererKind | null;
  /**
   * Replaces the nodes. Like every data helper below, calls in one task are applied
   * together on the next microtask and reach `onNodesChange` as `add` / `replace` /
   * `remove` changes; without a `nodes` prop the flow applies them itself.
   */
  setNodes(payload: FlowNode[] | ((nodes: FlowNode[]) => FlowNode[])): void;
  setEdges(payload: FlowEdge[] | ((edges: FlowEdge[]) => FlowEdge[])): void;
  addNodes(payload: FlowNode | FlowNode[]): void;
  addEdges(payload: FlowEdge | FlowEdge[]): void;
  /** Merges `update` into the node, or replaces it with `{ replace: true }`. */
  updateNode(id: string, update: Partial<FlowNode> | ((node: FlowNode) => Partial<FlowNode>), options?: { replace?: boolean }): void;
  /** Merges `update` into the node's `data`, or replaces `data` with `{ replace: true }`. */
  updateNodeData(id: string, update: Record<string, unknown> | ((node: FlowNode) => Record<string, unknown>), options?: { replace?: boolean }): void;
  updateEdge(id: string, update: Partial<FlowEdge> | ((edge: FlowEdge) => Partial<FlowEdge>), options?: { replace?: boolean }): void;
  updateEdgeData(id: string, update: Record<string, unknown> | ((edge: FlowEdge) => Record<string, unknown>), options?: { replace?: boolean }): void;
  /** Nodes, edges and viewport, for saving. */
  toObject(): FlowObject;
  /** Undoes the last step; false when there was none or `history` is off. */
  undo(): boolean;
  redo(): boolean;
  canUndo(): boolean;
  canRedo(): boolean;
  clearHistory(): void;
  /** Everything `fn` changes (data helpers included) is one undo step. Runs `fn` right away. */
  batch(fn: () => void): void;
}

/** What `toObject()` returns. */
export interface FlowObject {
  nodes: FlowNode[];
  edges: FlowEdge[];
  viewport: Viewport;
}
