/**
 * thoth-flow/react: `<ThothFlow>` and `<ViewportPortal>` for React 18 and 19.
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
import { FLOW_CALLBACK_KEYS, FLOW_OPTION_KEYS, mount, type FlowHandle, type FlowInstance, type FlowOptions } from "thoth-flow";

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

const LayersContext = createContext<Layers | null>(null);
const InstanceContext = createContext<FlowInstance | null>(null);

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

// useLayoutEffect warns during server rendering; the canvas only exists in the browser anyway.
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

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
      toPng: (opts) => h().toPng(opts),
      toSvg: (opts) => h().toSvg(opts),
      redraw: () => handleRef.current?.redraw(),
      getStats: () =>
        handleRef.current?.getStats() ?? { frameMs: 0, instances: 0, visibleNodes: 0, visibleEdges: 0, totalNodes: 0, totalEdges: 0, renderer: "webgl2" },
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
          <LayersContext.Provider value={layers}>{createPortal(children, layers.overlay)}</LayersContext.Provider>
        </InstanceContext.Provider>
      )}
    </div>
  );
});

export type { FlowInstance, FlowOptions } from "thoth-flow";
