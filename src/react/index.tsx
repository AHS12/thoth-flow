/**
 * thoth-flow/react: `<ThothFlow>`, `<ViewportPortal>`, `<Panel>` and `<NodeToolbar>` for React 18 and 19.
 * Props follow `<ReactFlow>` wherever the concept exists there.
 */
import {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  FLOW_CALLBACK_KEYS,
  FLOW_OPTION_KEYS,
  mount,
  panelStyle,
  type FlowHandle,
  type FlowInstance,
  type FlowOptions,
  type NodeToolbarHandle,
  type NodeToolbarOptions,
  type PanelPosition,
} from "thoth-flow";

export interface ThothFlowProps extends FlowOptions {
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Rendered above the canvas in screen space. Use `<ViewportPortal>` for flow-space content. */
  children?: ReactNode;
}

interface Layers {
  overlay: HTMLElement;
  viewport: HTMLElement;
}

// useLayoutEffect warns during server rendering; the canvas only exists in the browser anyway.
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const LayersContext = createContext<Layers | null>(null);
const InstanceContext = createContext<FlowInstance | null>(null);
const HandleContext = createContext<() => FlowHandle | null>(() => null);

/** "top:15px;left:15px" → { top: "15px", left: "15px" }. */
function styleObject(css: string): CSSProperties {
  const out: Record<string, string> = {};
  for (const rule of css.split(";")) {
    const at = rule.indexOf(":");
    if (at < 0) continue;
    const key = rule.slice(0, at).trim().replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
    out[key] = rule.slice(at + 1).trim();
  }
  return out as CSSProperties;
}

export interface PanelProps {
  /** Default "top-left". */
  position?: PanelPosition | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  children?: ReactNode;
}

/** Content pinned to a side or corner of the flow, like XY Flow's `<Panel>`. Use it as a child of `<ThothFlow>`. */
export function Panel({ position, className, style, children }: PanelProps) {
  const base = useMemo(() => styleObject(panelStyle(position)), [position]);
  return (
    <div className={className ? `thoth-flow__panel ${className}` : "thoth-flow__panel"} style={{ ...base, ...style }}>
      {children}
    </div>
  );
}

export interface NodeToolbarProps extends NodeToolbarOptions {
  className?: string | undefined;
  style?: CSSProperties | undefined;
  children?: ReactNode;
}

/**
 * Content that follows a node, like XY Flow's `<NodeToolbar>`: shown while that node
 * alone is selected unless `isVisible` says otherwise. Use it as a child of `<ThothFlow>`.
 */
export function NodeToolbar({ nodeId, isVisible, position, align, offset, className, style, children }: NodeToolbarProps) {
  const getHandle = useContext(HandleContext);
  const ref = useRef<HTMLDivElement | null>(null);
  const attached = useRef<NodeToolbarHandle | null>(null);
  const options: NodeToolbarOptions = { nodeId, isVisible, position, align, offset };
  const latestOptions = useRef(options);
  latestOptions.current = options;
  useIsomorphicLayoutEffect(() => {
    const handle = getHandle();
    if (!handle || !ref.current) return;
    const toolbar = handle.attachNodeToolbar(ref.current, latestOptions.current);
    attached.current = toolbar;
    return () => {
      toolbar.destroy();
      attached.current = null;
    };
  }, [getHandle]);
  useIsomorphicLayoutEffect(() => {
    attached.current?.update(latestOptions.current);
  });
  return (
    <div ref={ref} className={className ? `thoth-flow__node-toolbar ${className}` : "thoth-flow__node-toolbar"} style={style}>
      {children}
    </div>
  );
}

/**
 * Renders children in flow coordinates: they pan and zoom with the diagram,
 * like XY Flow's `<ViewportPortal>`. Must be a descendant of `<ThothFlow>`.
 */
export function ViewportPortal({ children }: { children: ReactNode }) {
  const layers = useContext(LayersContext);
  return layers ? createPortal(children, layers.viewport) : null;
}

/** The canvas's imperative API, for components rendered inside `<ThothFlow>`. */
export function useThothFlow(): FlowInstance {
  const instance = useContext(InstanceContext);
  if (!instance) throw new Error("thoth-flow: useThothFlow() must be used inside <ThothFlow>");
  return instance;
}


export const ThothFlow = forwardRef<FlowInstance, ThothFlowProps>(function ThothFlow(props, ref) {
  const { className, style, children, ...options } = props;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<FlowHandle | null>(null);
  const [layers, setLayers] = useState<Layers | null>(null);
  const latest = useRef(options);
  latest.current = options;

  // A stable object whose methods forward to whichever handle is mounted, so
  // refs and onInit stay valid across React's development double-mount.
  const instance = useMemo<FlowInstance>(() => {
    const h = () => {
      const handle = handleRef.current;
      if (!handle) throw new Error("thoth-flow: the canvas is not mounted");
      return handle;
    };
    return {
      getNodes: () => handleRef.current?.getNodes() ?? [],
      getNode: (id) => handleRef.current?.getNode(id),
      getEdges: () => handleRef.current?.getEdges() ?? [],
      getEdge: (id) => handleRef.current?.getEdge(id),
      getViewport: () => handleRef.current?.getViewport() ?? { x: 0, y: 0, zoom: 1 },
      getZoom: () => handleRef.current?.getZoom() ?? 1,
      setViewport: (viewport, opts) => handleRef.current?.setViewport(viewport, opts),
      fitView: (opts) => handleRef.current?.fitView(opts),
      setCenter: (x, y, opts) => handleRef.current?.setCenter(x, y, opts),
      fitBounds: (bounds, opts) => handleRef.current?.fitBounds(bounds, opts),
      getNodesBounds: (nodes) => handleRef.current?.getNodesBounds(nodes) ?? null,
      deleteElements: (elements) => handleRef.current?.deleteElements(elements) ?? Promise.resolve({ deletedNodes: [], deletedEdges: [] }),
      getIntersectingNodes: (node, partially) => handleRef.current?.getIntersectingNodes(node, partially) ?? [],
      isNodeIntersecting: (node, area, partially) => handleRef.current?.isNodeIntersecting(node, area, partially) ?? false,
      zoomIn: (opts) => handleRef.current?.zoomIn(opts),
      zoomOut: (opts) => handleRef.current?.zoomOut(opts),
      zoomTo: (zoom, opts) => handleRef.current?.zoomTo(zoom, opts),
      screenToFlowPosition: (point) => handleRef.current?.screenToFlowPosition(point) ?? point,
      flowToScreenPosition: (point) => handleRef.current?.flowToScreenPosition(point) ?? point,
      setSelection: (selection) => handleRef.current?.setSelection(selection),
      getSelection: () => handleRef.current?.getSelection() ?? { nodes: [], edges: [] },
      setNodePositionOverrides: (positions) => handleRef.current?.setNodePositionOverrides(positions),
      loadImages: () => handleRef.current?.loadImages() ?? Promise.resolve(),
      toPng: (opts) => h().toPng(opts),
      toSvg: (opts) => h().toSvg(opts),
      redraw: () => handleRef.current?.redraw(),
      getStats: () =>
        handleRef.current?.getStats() ?? { frameMs: 0, instances: 0, drawCalls: 0, visibleNodes: 0, visibleEdges: 0, totalNodes: 0, totalEdges: 0, renderer: "webgl2" },
      getRenderer: () => handleRef.current?.getRenderer() ?? null,
      setNodes: (payload) => handleRef.current?.setNodes(payload),
      setEdges: (payload) => handleRef.current?.setEdges(payload),
      addNodes: (payload) => handleRef.current?.addNodes(payload),
      addEdges: (payload) => handleRef.current?.addEdges(payload),
      updateNode: (id, update, opts) => handleRef.current?.updateNode(id, update, opts),
      updateNodeData: (id, update, opts) => handleRef.current?.updateNodeData(id, update, opts),
      updateEdge: (id, update, opts) => handleRef.current?.updateEdge(id, update, opts),
      updateEdgeData: (id, update, opts) => handleRef.current?.updateEdgeData(id, update, opts),
      undo: () => handleRef.current?.undo() ?? false,
      redo: () => handleRef.current?.redo() ?? false,
      canUndo: () => handleRef.current?.canUndo() ?? false,
      canRedo: () => handleRef.current?.canRedo() ?? false,
      clearHistory: () => handleRef.current?.clearHistory(),
      batch: (fn) => (handleRef.current ? handleRef.current.batch(fn) : fn()),
      toObject: () => handleRef.current?.toObject() ?? { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
    };
  }, []);
  useImperativeHandle(ref, () => instance, [instance]);
  const getHandle = useMemo(() => () => handleRef.current, []);

  useIsomorphicLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    // Callbacks go through `latest` so changing a handler never re-mounts the canvas.
    const callbacks: Partial<FlowOptions> = {};
    for (const key of FLOW_CALLBACK_KEYS) {
      (callbacks as Record<string, unknown>)[key] = (...args: unknown[]) =>
        (latest.current[key] as ((...a: unknown[]) => unknown) | undefined)?.(...args);
    }
    const handle = mount(container, {
      ...latest.current,
      ...callbacks,
      // Only consulted when the host passed one: without it a delete never waits.
      onBeforeDelete: (elements) => latest.current.onBeforeDelete?.(elements) ?? true,
      // mount() calls onInit before it returns, so publish the handle first.
      onInit: (mounted) => {
        handleRef.current = mounted as FlowHandle;
        latest.current.onInit?.(instance);
      },
    });
    handleRef.current = handle;
    setLayers({ overlay: handle.overlay, viewport: handle.viewportLayer });
    return () => {
      handle.destroy();
      if (handleRef.current === handle) handleRef.current = null;
      setLayers(null);
    };
  }, [instance]);

  // Forward every option on each render; update() only acts on values that changed.
  useEffect(() => {
    const next: Partial<FlowOptions> = {};
    for (const key of FLOW_OPTION_KEYS) (next as Record<string, unknown>)[key] = options[key];
    handleRef.current?.update(next);
  });

  return (
    <div ref={containerRef} className={className} style={{ position: "relative", width: "100%", height: "100%", ...style }}>
      {layers && (
        <InstanceContext.Provider value={instance}>
          <HandleContext.Provider value={getHandle}>
            <LayersContext.Provider value={layers}>{createPortal(children, layers.overlay)}</LayersContext.Provider>
          </HandleContext.Provider>
        </InstanceContext.Provider>
      )}
    </div>
  );
});

export type { FlowInstance, FlowOptions, NodeToolbarOptions, PanelPosition } from "thoth-flow";
