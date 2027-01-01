/**
 * thoth-flow/vue: `<ThothFlow>`, `<ViewportPortal>` and `useThothFlow()` for Vue 3.
 *
 * Data goes in as props, events come out as Vue events with XY Flow's names in
 * kebab case (`@nodes-change`, `@node-click`, `@connect`, ...). Replace the
 * `nodes` / `edges` arrays to update them; pushing into an array in place is
 * not seen. `shallowRef` is the cheapest way to hold large arrays.
 */
import {
  Teleport,
  defineComponent,
  h,
  inject,
  onBeforeUnmount,
  onMounted,
  provide,
  shallowRef,
  toRaw,
  watch,
  type InjectionKey,
  type PropType,
  type ShallowRef,
} from "vue";
import {
  mount,
  panelStyle,
  type NodeToolbarHandle,
  type NodeToolbarOptions,
  type PanelPosition,
  type Side,
  type BackgroundOptions,
  type Connection,
  type ConnectionLineStyle,
  type CoordinateExtent,
  type EdgePathType,
  type FinalConnectionState,
  type OnConnectStartParams,
  type ControlsOptions,
  type DeleteElements,
  type DrawingOptions,
  type EdgeChange,
  type EdgeControlDrag,
  type EdgeRenderers,
  type EdgeSpacing,
  type FlowEdge,
  type FlowHandle,
  type FlowInstance,
  type FlowNode,
  type FlowOptions,
  type FrameStats,
  type HistoryOptions,
  type HistoryState,
  type KeyCode,
  type MiniMapOptions,
  type NodeChange,
  type NodeHoverInfo,
  type NodeRenderers,
  type OnBeforeDelete,
  type RendererKind,
  type SelectionParams,
  type Stroke,
  type Viewport,
} from "thoth-flow";

const HandleKey: InjectionKey<ShallowRef<FlowHandle | null>> = Symbol("thoth-flow");

/** Boolean props must default to `undefined`, or Vue turns "absent" into `false`. */
const flag = { type: Boolean, default: undefined } as const;

export const ThothFlow = defineComponent({
  name: "ThothFlow",
  props: {
    /** Controlled nodes; leave out to let the flow keep its own, starting from `defaultNodes`. */
    nodes: { type: Array as PropType<readonly FlowNode[]>, default: undefined },
    edges: { type: Array as PropType<readonly FlowEdge[]>, default: undefined },
    defaultNodes: { type: Array as PropType<readonly FlowNode[]>, default: undefined },
    defaultEdges: { type: Array as PropType<readonly FlowEdge[]>, default: undefined },
    nodeTypes: { type: Object as PropType<NodeRenderers>, required: true },
    edgeTypes: { type: Object as PropType<EdgeRenderers>, required: true },
    defaultViewport: { type: Object as PropType<Viewport>, default: undefined },
    /** Controlled viewport; works with `v-model:viewport`. */
    viewport: { type: Object as PropType<Viewport>, default: undefined },
    /** `[[left, top], [right, bottom]]` in flow units, or "viewport". */
    nodeExtent: { type: [Array, String] as PropType<CoordinateExtent | "viewport">, default: undefined },
    translateExtent: { type: Array as unknown as PropType<CoordinateExtent>, default: undefined },
    connectionMode: { type: String as PropType<"strict" | "loose">, default: undefined },
    connectOnClick: flag,
    connectionLineType: { type: String as PropType<EdgePathType>, default: undefined },
    connectionLineStyle: { type: Object as PropType<ConnectionLineStyle>, default: undefined },
    /** Edge ends can be dragged to other handles. Default false. */
    edgesReconnectable: flag,
    reconnectRadius: { type: Number, default: undefined },
    elevateEdgesOnSelect: flag,
    elevateNodesOnSelect: flag,
    /** Undo and redo: `true` or `{ limit, mergeMs }`. Off by default. */
    history: { type: [Boolean, Object] as PropType<boolean | HistoryOptions>, default: undefined },
    undoKeyCode: { type: [String, Array] as PropType<KeyCode | null>, default: undefined },
    redoKeyCode: { type: [String, Array] as PropType<KeyCode | null>, default: undefined },
    /** A function, not an event, because it answers: whether two handles may be connected. */
    isValidConnection: { type: Function as PropType<(connection: Connection) => boolean>, default: undefined },
    fitView: flag,
    minZoom: { type: Number, default: undefined },
    maxZoom: { type: Number, default: undefined },
    panOnDrag: flag,
    selectionOnDrag: flag,
    nodesDraggable: flag,
    nodesConnectable: flag,
    elementsSelectable: flag,
    zoomOnDoubleClick: flag,
    zoomOnScroll: flag,
    snapToGrid: flag,
    snapGrid: { type: Array as unknown as PropType<readonly [number, number]>, default: undefined },
    connectionRadius: { type: Number, default: undefined },
    selectionMode: { type: String as PropType<"props" | "internal">, default: undefined },
    background: { type: [Object, Array] as PropType<BackgroundOptions | readonly BackgroundOptions[] | null>, default: undefined },
    /** "webgl2" (default, falls back to Canvas 2D on its own) or "canvas2d" to force the fallback. Read once. */
    renderer: { type: String as PropType<RendererKind>, default: undefined },
    /** `true` or minimap options to show a minimap; off by default. */
    minimap: { type: [Boolean, Object] as PropType<boolean | MiniMapOptions>, default: undefined },
    /** `true` or controls options to show zoom, fit view and lock buttons; off by default. */
    controls: { type: [Boolean, Object] as PropType<boolean | ControlsOptions>, default: undefined },
    boxSelectionMode: { type: String as PropType<"full" | "partial">, default: undefined },
    nodeDragThreshold: { type: Number, default: undefined },
    autoPanOnNodeDrag: flag,
    autoPanOnConnect: flag,
    autoPanOnSelect: flag,
    autoPanSpeed: { type: Number, default: undefined },
    panOnScroll: flag,
    panOnScrollMode: { type: String as PropType<"free" | "vertical" | "horizontal">, default: undefined },
    panOnScrollSpeed: { type: Number, default: undefined },
    zoomOnPinch: flag,
    selectionKeyCode: { type: [String, Array] as PropType<KeyCode | null>, default: undefined },
    multiSelectionKeyCode: { type: [String, Array] as PropType<KeyCode | null>, default: undefined },
    panActivationKeyCode: { type: [String, Array] as PropType<KeyCode | null>, default: undefined },
    zoomActivationKeyCode: { type: [String, Array] as PropType<KeyCode | null>, default: undefined },
    /** Default ["Backspace", "Delete"]; pass `null` to turn the Delete key off. */
    deleteKeyCode: { type: [String, Array] as PropType<KeyCode | null>, default: undefined },
    edgeLabelMinZoom: { type: Number, default: undefined },
    /** `{ parallel, distribute, nodeClearance }`: keeps edges apart. Off by default. */
    edgeSpacing: { type: Object as PropType<EdgeSpacing>, default: undefined },
    /** Draw by hand, or erase: `{ tool, color, width, ... }`. Off by default; see `@draw`. */
    drawing: { type: Object as PropType<DrawingOptions | null>, default: undefined },
    /**
     * A function, not an event, because it answers: return `false` to cancel a delete,
     * `true` to go ahead, or the subset to delete. May return a promise.
     */
    onBeforeDelete: { type: Function as PropType<OnBeforeDelete>, default: undefined },
  },
  emits: {
    nodesChange: (_changes: NodeChange[]) => true,
    edgesChange: (_changes: EdgeChange[]) => true,
    selectionChange: (_selection: SelectionParams) => true,
    connect: (_connection: Connection) => true,
    connectStart: (_event: MouseEvent, _params: OnConnectStartParams) => true,
    connectEnd: (_event: MouseEvent | KeyboardEvent, _state: FinalConnectionState) => true,
    "update:viewport": (_viewport: Viewport) => true,
    reconnectStart: (_event: MouseEvent, _edge: FlowEdge, _handleType: "source" | "target") => true,
    reconnect: (_oldEdge: FlowEdge, _newConnection: Connection) => true,
    reconnectEnd: (_event: MouseEvent, _edge: FlowEdge, _handleType: "source" | "target", _state: FinalConnectionState) => true,
    nodeClick: (_event: MouseEvent, _node: FlowNode, _info: NodeHoverInfo) => true,
    nodeDoubleClick: (_event: MouseEvent, _node: FlowNode, _info: NodeHoverInfo) => true,
    nodeDragStart: (_event: MouseEvent, _node: FlowNode, _nodes: FlowNode[]) => true,
    nodeDrag: (_event: MouseEvent, _node: FlowNode, _nodes: FlowNode[]) => true,
    nodeDragStop: (_event: MouseEvent, _node: FlowNode, _nodes: FlowNode[]) => true,
    nodeMouseEnter: (_event: MouseEvent, _node: FlowNode, _info: NodeHoverInfo) => true,
    nodeMouseMove: (_event: MouseEvent, _node: FlowNode, _info: NodeHoverInfo) => true,
    nodeMouseLeave: (_event: MouseEvent, _node: FlowNode) => true,
    nodeContextMenu: (_event: MouseEvent, _node: FlowNode, _info: NodeHoverInfo) => true,
    edgeClick: (_event: MouseEvent, _edge: FlowEdge) => true,
    edgeMouseEnter: (_event: MouseEvent, _edge: FlowEdge) => true,
    edgeMouseLeave: (_event: MouseEvent, _edge: FlowEdge) => true,
    edgeContextMenu: (_event: MouseEvent, _edge: FlowEdge) => true,
    edgeControlDrag: (_drag: EdgeControlDrag) => true,
    draw: (_stroke: Stroke) => true,
    paneClick: (_event: MouseEvent) => true,
    paneContextMenu: (_event: MouseEvent) => true,
    paneMouseMove: (_event: MouseEvent) => true,
    viewportChange: (_viewport: Viewport) => true,
    frame: (_stats: FrameStats) => true,
    init: (_instance: FlowInstance) => true,
    fallback: (_error: Error) => true,
    error: (_error: Error) => true,
    nodesDelete: (_nodes: FlowNode[]) => true,
    edgesDelete: (_edges: FlowEdge[]) => true,
    delete: (_elements: DeleteElements) => true,
    interactiveChange: (_interactive: boolean) => true,
    historyChange: (_state: HistoryState) => true,
  },
  setup(props, { emit, slots, expose }) {
    const container = shallowRef<HTMLDivElement | null>(null);
    const handle = shallowRef<FlowHandle | null>(null);
    provide(HandleKey, handle);

    // Vue proxies would slow the engine down on every read; it only needs the plain data.
    const plain = (): FlowOptions => {
      const out: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(props)) {
        if (value !== undefined) out[key] = toRaw(value);
      }
      return out as unknown as FlowOptions;
    };

    onMounted(() => {
      if (!container.value) return;
      handle.value = mount(container.value, {
        ...plain(),
        onNodesChange: (changes) => emit("nodesChange", changes),
        onEdgesChange: (changes) => emit("edgesChange", changes),
        onSelectionChange: (selection) => emit("selectionChange", selection),
        onConnect: (connection) => emit("connect", connection),
        onConnectStart: (event, params) => emit("connectStart", event, params),
        onConnectEnd: (event, state) => emit("connectEnd", event, state),
        isValidConnection: (connection) => props.isValidConnection?.(connection) ?? true,
        onReconnectStart: (event, edge, handleType) => emit("reconnectStart", event, edge, handleType),
        onReconnect: (oldEdge, connection) => emit("reconnect", oldEdge, connection),
        onReconnectEnd: (event, edge, handleType, state) => emit("reconnectEnd", event, edge, handleType, state),
        onNodeClick: (event, node, info) => emit("nodeClick", event, node, info),
        onNodeDoubleClick: (event, node, info) => emit("nodeDoubleClick", event, node, info),
        onNodeDragStart: (event, node, nodes) => emit("nodeDragStart", event, node, nodes),
        onNodeDrag: (event, node, nodes) => emit("nodeDrag", event, node, nodes),
        onNodeDragStop: (event, node, nodes) => emit("nodeDragStop", event, node, nodes),
        onNodeMouseEnter: (event, node, info) => emit("nodeMouseEnter", event, node, info),
        onNodeMouseMove: (event, node, info) => emit("nodeMouseMove", event, node, info),
        onNodeMouseLeave: (event, node) => emit("nodeMouseLeave", event, node),
        onNodeContextMenu: (event, node, info) => emit("nodeContextMenu", event, node, info),
        onEdgeClick: (event, edge) => emit("edgeClick", event, edge),
        onEdgeMouseEnter: (event, edge) => emit("edgeMouseEnter", event, edge),
        onEdgeMouseLeave: (event, edge) => emit("edgeMouseLeave", event, edge),
        onEdgeContextMenu: (event, edge) => emit("edgeContextMenu", event, edge),
        onEdgeControlDrag: (drag) => emit("edgeControlDrag", drag),
        onDraw: (stroke) => emit("draw", stroke),
        onPaneClick: (event) => emit("paneClick", event),
        onPaneContextMenu: (event) => emit("paneContextMenu", event),
        onPaneMouseMove: (event) => emit("paneMouseMove", event),
        onViewportChange: (viewport) => {
          emit("viewportChange", viewport);
          emit("update:viewport", viewport);
        },
        onFrame: (stats) => emit("frame", stats),
        onFallback: (error) => emit("fallback", error),
        onError: (error) => emit("error", error),
        onInit: (instance) => emit("init", instance),
        onBeforeDelete: (elements) => props.onBeforeDelete?.(elements) ?? true,
        onNodesDelete: (nodes) => emit("nodesDelete", nodes),
        onEdgesDelete: (edges) => emit("edgesDelete", edges),
        onDelete: (elements) => emit("delete", elements),
        onInteractiveChange: (interactive) => emit("interactiveChange", interactive),
        onHistoryChange: (state) => emit("historyChange", state),
      });
    });

    watch(
      () => ({ ...props }),
      () => handle.value?.update(plain()),
    );

    onBeforeUnmount(() => {
      handle.value?.destroy();
      handle.value = null;
    });

    const call = <T>(fn: (h: FlowHandle) => T, fallback: T): T => (handle.value ? fn(handle.value) : fallback);
    const instance: FlowInstance = {
      getNodes: () => call((x) => x.getNodes(), []),
      getNode: (id) => call((x) => x.getNode(id), undefined),
      getEdges: () => call((x) => x.getEdges(), []),
      getEdge: (id) => call((x) => x.getEdge(id), undefined),
      getViewport: () => call((x) => x.getViewport(), { x: 0, y: 0, zoom: 1 }),
      getZoom: () => call((x) => x.getZoom(), 1),
      setViewport: (viewport, opts) => call((x) => x.setViewport(viewport, opts), undefined),
      fitView: (opts) => call((x) => x.fitView(opts), undefined),
      setCenter: (cx, cy, opts) => call((x) => x.setCenter(cx, cy, opts), undefined),
      fitBounds: (bounds, opts) => call((x) => x.fitBounds(bounds, opts), undefined),
      getNodesBounds: (nodes) => call((x) => x.getNodesBounds(nodes), null),
      deleteElements: (elements) => call((x) => x.deleteElements(elements), Promise.resolve({ deletedNodes: [], deletedEdges: [] })),
      getIntersectingNodes: (node, partially) => call((x) => x.getIntersectingNodes(node, partially), []),
      isNodeIntersecting: (node, area, partially) => call((x) => x.isNodeIntersecting(node, area, partially), false),
      zoomIn: (opts) => call((x) => x.zoomIn(opts), undefined),
      zoomOut: (opts) => call((x) => x.zoomOut(opts), undefined),
      zoomTo: (zoom, opts) => call((x) => x.zoomTo(zoom, opts), undefined),
      screenToFlowPosition: (point) => call((x) => x.screenToFlowPosition(point), point),
      flowToScreenPosition: (point) => call((x) => x.flowToScreenPosition(point), point),
      setSelection: (selection) => call((x) => x.setSelection(selection), undefined),
      getSelection: () => call((x) => x.getSelection(), { nodes: [], edges: [] }),
      setNodePositionOverrides: (positions) => call((x) => x.setNodePositionOverrides(positions), undefined),
      loadImages: () => call((x) => x.loadImages(), Promise.resolve()),
      toPng: (opts) => {
        if (!handle.value) throw new Error("thoth-flow: the canvas is not mounted");
        return handle.value.toPng(opts);
      },
      toSvg: (opts) => {
        if (!handle.value) throw new Error("thoth-flow: the canvas is not mounted");
        return handle.value.toSvg(opts);
      },
      redraw: () => call((x) => x.redraw(), undefined),
      getStats: () =>
        call((x) => x.getStats(), { frameMs: 0, instances: 0, drawCalls: 0, visibleNodes: 0, visibleEdges: 0, totalNodes: 0, totalEdges: 0, renderer: "webgl2" }),
      getRenderer: () => call((x) => x.getRenderer(), null),
      setNodes: (payload) => call((x) => x.setNodes(payload), undefined),
      setEdges: (payload) => call((x) => x.setEdges(payload), undefined),
      addNodes: (payload) => call((x) => x.addNodes(payload), undefined),
      addEdges: (payload) => call((x) => x.addEdges(payload), undefined),
      updateNode: (id, update, opts) => call((x) => x.updateNode(id, update, opts), undefined),
      updateNodeData: (id, update, opts) => call((x) => x.updateNodeData(id, update, opts), undefined),
      updateEdge: (id, update, opts) => call((x) => x.updateEdge(id, update, opts), undefined),
      updateEdgeData: (id, update, opts) => call((x) => x.updateEdgeData(id, update, opts), undefined),
      undo: () => call((x) => x.undo(), false),
      redo: () => call((x) => x.redo(), false),
      canUndo: () => call((x) => x.canUndo(), false),
      canRedo: () => call((x) => x.canRedo(), false),
      clearHistory: () => call((x) => x.clearHistory(), undefined),
      batch: (fn) => (handle.value ? handle.value.batch(fn) : fn()),
      toObject: () => call((x) => x.toObject(), { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } }),
    };
    expose(instance);

    return () =>
      h("div", { ref: container, style: { position: "relative", width: "100%", height: "100%" } }, [
        handle.value && slots.default ? h(Teleport, { to: handle.value.overlay }, slots.default()) : null,
      ]);
  },
});

/**
 * Renders its slot in flow coordinates: it pans and zooms with the diagram,
 * like XY Flow's `<ViewportPortal>`. Must be used inside `<ThothFlow>`.
 */
export const ViewportPortal = defineComponent({
  name: "ViewportPortal",
  setup(_props, { slots }) {
    const handle = inject(HandleKey, null);
    return () => (handle?.value && slots.default ? h(Teleport, { to: handle.value.viewportLayer }, slots.default()) : null);
  },
});

/** Content pinned to a side or corner of the flow, like XY Flow's `<Panel>`. Use it inside `<ThothFlow>`. */
export const Panel = defineComponent({
  name: "Panel",
  props: {
    /** Default "top-left". */
    position: { type: String as PropType<PanelPosition>, default: undefined },
  },
  setup(props, { slots }) {
    return () => h("div", { class: "thoth-flow__panel", style: panelStyle(props.position) }, slots.default?.());
  },
});

/**
 * Content that follows a node, like XY Flow's `<NodeToolbar>`: shown while that node
 * alone is selected unless `isVisible` says otherwise. Use it inside `<ThothFlow>`.
 */
export const NodeToolbar = defineComponent({
  name: "NodeToolbar",
  props: {
    nodeId: { type: [String, Array] as PropType<string | readonly string[]>, required: true },
    isVisible: { type: Boolean, default: undefined },
    position: { type: String as PropType<Side>, default: undefined },
    align: { type: String as PropType<"start" | "center" | "end">, default: undefined },
    offset: { type: Number, default: undefined },
  },
  setup(props, { slots }) {
    const handle = inject(HandleKey, null);
    const element = shallowRef<HTMLDivElement | null>(null);
    let toolbar: NodeToolbarHandle | null = null;
    const options = (): NodeToolbarOptions => ({ nodeId: props.nodeId, isVisible: props.isVisible, position: props.position, align: props.align, offset: props.offset });
    onMounted(() => {
      if (handle?.value && element.value) toolbar = handle.value.attachNodeToolbar(element.value, options());
    });
    watch(
      () => ({ ...props }),
      () => toolbar?.update(options()),
    );
    onBeforeUnmount(() => {
      toolbar?.destroy();
      toolbar = null;
    });
    return () => h("div", { ref: element, class: "thoth-flow__node-toolbar" }, slots.default?.());
  },
});

/** The canvas's imperative API, for components rendered inside `<ThothFlow>`. Null until it mounts. */
export function useThothFlow(): ShallowRef<FlowInstance | null> {
  const handle = inject(HandleKey, null);
  if (!handle) throw new Error("thoth-flow: useThothFlow() must be used inside <ThothFlow>");
  return handle;
}

export type { FlowInstance, FlowOptions, NodeToolbarOptions, PanelPosition } from "thoth-flow";
