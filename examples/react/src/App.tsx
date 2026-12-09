import { useCallback, useMemo, useRef, useState } from "react";
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  reconnectEdge,
  type Connection,
  type DeleteElements,
  type EdgeChange,
  type EdgeMarkerType,
  type EdgePathType,
  type EdgeRenderers,
  type FlowEdge,
  type FrameStats,
  type NodeChange,
} from "thoth-flow";
import { NodeToolbar, Panel, ThothFlow, ViewportPortal, type FlowInstance } from "thoth-flow/react";
import { createGraph, edgeTypes, nodeTypes, runBench, SIZES, type BenchResult, type CardNode } from "@examples/shared";

declare global {
  interface Window {
    /** Frame-time benchmark of the mounted canvas (see examples/shared/src/bench.ts). */
    thothBench?: (zoom?: number) => Promise<BenchResult>;
    /** The mounted canvas, for console experiments. */
    thothFlow?: FlowInstance;
  }
}

// `?size=10000&renderer=canvas2d` opens a given size and backend directly (used by the benchmark).
const params = new URLSearchParams(location.search);
const initialSize = Number(params.get("size")) || SIZES[0];
const rendererParam = params.get("renderer") === "canvas2d" ? "canvas2d" : "webgl2";

const BACKGROUNDS = {
  dots: { gap: 20, size: 1.5, color: "#cbd5e1" },
  lines: [
    { variant: "lines", gap: 20, color: "#eef2f7" },
    { variant: "lines", gap: 100, color: "#dbe3ee" },
  ],
  cross: { variant: "cross", gap: 40, size: 8, color: "#cbd5e1" },
} as const;
type BackgroundKind = keyof typeof BACKGROUNDS;
const PATHS: readonly EdgePathType[] = ["smoothstep", "step", "straight", "bezier", "simplebezier"];
const MARKERS = ["none", "arrow", "arrowclosed"] as const;
/** A fixed area for the "Fence" toggle: nodes and the view stay inside it. */
const FENCE = [[0, 0], [3000, 3000]] as const;

/** Applies the feature toggles to edges once per toggle, so edge objects stay stable between changes. */
function decorateEdges(edges: FlowEdge[], labels: boolean, marker: (typeof MARKERS)[number]): FlowEdge[] {
  return edges.map((edge) => ({
    ...edge,
    label: labels ? `${edge.source} → ${edge.target}` : undefined,
    markerEnd: marker === "none" ? undefined : (marker as EdgeMarkerType),
  }));
}

export function App() {
  const [size, setSize] = useState<number>(initialSize);
  const initial = useMemo(() => createGraph(size), [size]);
  const [nodes, setNodes] = useState<CardNode[]>(initial.nodes);
  const [edges, setEdges] = useState<FlowEdge[]>(initial.edges);
  const [stats, setStats] = useState<FrameStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [log, setLog] = useState<string>("");
  const flow = useRef<FlowInstance>(null);

  // 0.3.0 feature toggles.
  const [path, setPath] = useState<EdgePathType>("smoothstep");
  const [labels, setLabels] = useState(false);
  const [marker, setMarker] = useState<(typeof MARKERS)[number]>("none");
  const [controls, setControls] = useState(true);
  const [panOnScroll, setPanOnScroll] = useState(false);
  const [partial, setPartial] = useState(false);
  const [hideSome, setHideSome] = useState(false);
  const [headerDrag, setHeaderDrag] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [autoPan, setAutoPan] = useState(true);

  // 0.4.0 feature toggles.
  const [keepInView, setKeepInView] = useState(false);
  const [fence, setFence] = useState(false);
  const [loose, setLoose] = useState(false);
  const [noSelfLinks, setNoSelfLinks] = useState(true);
  const [reconnectable, setReconnectable] = useState(true);
  const [raiseEdges, setRaiseEdges] = useState(false);
  const [undoable, setUndoable] = useState({ canUndo: false, canRedo: false });
  const [backgroundKind, setBackgroundKind] = useState<BackgroundKind>("dots");

  const load = (count: number) => {
    const graph = createGraph(count);
    setSize(count);
    setNodes(graph.nodes);
    setEdges(decorateEdges(graph.edges, labels, marker));
    setHideSome(false);
    setHeaderDrag(false);
    requestAnimationFrame(() => flow.current?.fitView());
  };

  const flowEdgeTypes = useMemo<EdgeRenderers>(() => ({ default: { ...edgeTypes.default, path } }) as EdgeRenderers, [path]);

  const toggleLabels = () => {
    setLabels(!labels);
    setEdges((es) => decorateEdges(es, !labels, marker));
  };
  const cycleMarker = () => {
    const next = MARKERS[(MARKERS.indexOf(marker) + 1) % MARKERS.length] ?? "none";
    setMarker(next);
    setEdges((es) => decorateEdges(es, labels, next));
  };
  const toggleHidden = () => {
    const next = !hideSome;
    setHideSome(next);
    // Every 7th table disappears, and with it its edges.
    setNodes((ns) => ns.map((n, i) => (i % 7 === 3 ? { ...n, hidden: next } : n)));
  };
  const toggleHeaderDrag = () => {
    const next = !headerDrag;
    setHeaderDrag(next);
    setNodes((ns) => ns.map((n) => ({ ...n, dragHandle: next ? "header" : undefined })));
  };

  const onNodesChange = useCallback((changes: NodeChange[]) => setNodes((ns) => applyNodeChanges(changes, ns)), []);
  const onEdgesChange = useCallback((changes: EdgeChange[]) => setEdges((es) => applyEdgeChanges(changes, es)), []);
  const onConnect = useCallback((connection: Connection) => setEdges((es) => addEdge(connection, es)), []);
  const onBeforeDelete = useCallback(
    async ({ nodes: n, edges: e }: DeleteElements) => (confirmDelete ? window.confirm(`Delete ${n.length} tables and ${e.length} edges?`) : true),
    [confirmDelete],
  );
  const onDelete = useCallback(({ nodes: n, edges: e }: DeleteElements) => setLog(`Deleted ${n.length} tables, ${e.length} edges`), []);
  // Updating React state every frame would re-render the app 60 times a second; sample it instead.
  const lastStats = useRef(0);
  const onFrame = useCallback((s: FrameStats) => {
    const now = performance.now();
    if (now - lastStats.current > 250) {
      lastStats.current = now;
      setStats(s);
    }
  }, []);

  const showOverlaps = () => {
    const selected = flow.current?.getSelection().nodes[0];
    if (!selected) return setLog("Select a table first");
    const hits = flow.current?.getIntersectingNodes({ id: selected }) ?? [];
    setLog(`${selected} overlaps ${hits.length ? hits.map((n) => n.id).join(", ") : "nothing"}`);
  };
  const centerFirst = () => {
    const first = nodes[0];
    if (first) flow.current?.setCenter(first.position.x + 110, first.position.y + 60, { zoom: 1.5, duration: 400 });
  };

  const first = nodes[0];

  return (
    <div className="layout">
      <div className="toolbar">
        <strong>Thoth Flow · React</strong>
        {SIZES.map((n) => (
          <button key={n} aria-pressed={n === size} onClick={() => load(n)}>
            {n.toLocaleString()} nodes
          </button>
        ))}
        <button onClick={() => flow.current?.fitView({ duration: 300 })}>Fit view</button>
        <span className="spacer" />
        {stats && (
          <span className="stats">
            {stats.visibleNodes.toLocaleString()} / {stats.totalNodes.toLocaleString()} nodes · {stats.instances.toLocaleString()} prims · {stats.frameMs.toFixed(1)} ms
          </span>
        )}
      </div>
      <div className="toolbar">
        <select aria-label="Edge path" value={path} onChange={(e) => setPath(e.target.value as EdgePathType)}>
          {PATHS.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        <button aria-pressed={labels} onClick={toggleLabels}>Labels</button>
        <button aria-pressed={marker !== "none"} onClick={cycleMarker}>Marker: {marker}</button>
        <button aria-pressed={controls} onClick={() => setControls(!controls)}>Controls</button>
        <button aria-pressed={autoPan} onClick={() => setAutoPan(!autoPan)}>Auto-pan</button>
        <button aria-pressed={panOnScroll} onClick={() => setPanOnScroll(!panOnScroll)}>Pan on scroll</button>
        <button aria-pressed={partial} onClick={() => setPartial(!partial)}>Partial box select</button>
        <button aria-pressed={hideSome} onClick={toggleHidden}>Hide every 7th</button>
        <button aria-pressed={headerDrag} onClick={toggleHeaderDrag}>Drag by header</button>
        <button aria-pressed={confirmDelete} onClick={() => setConfirmDelete(!confirmDelete)}>Confirm delete</button>
        <button onClick={showOverlaps}>Overlaps</button>
        <button onClick={centerFirst}>Center first</button>
        <span className="stats">{log}</span>
      </div>
      <div className="toolbar">
        <button aria-pressed={keepInView} onClick={() => setKeepInView(!keepInView)}>Keep nodes in view</button>
        <button aria-pressed={fence} onClick={() => setFence(!fence)}>Fence 0..3000</button>
        <button aria-pressed={loose} onClick={() => setLoose(!loose)}>Loose connections</button>
        <button aria-pressed={noSelfLinks} onClick={() => setNoSelfLinks(!noSelfLinks)}>Reject self-links</button>
        <button aria-pressed={reconnectable} onClick={() => setReconnectable(!reconnectable)}>Reconnect edges</button>
        <button aria-pressed={raiseEdges} onClick={() => setRaiseEdges(!raiseEdges)}>Raise selected edges</button>
        <select aria-label="Background" value={backgroundKind} onChange={(e) => setBackgroundKind(e.target.value as BackgroundKind)}>
          {Object.keys(BACKGROUNDS).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <button disabled={!undoable.canUndo} onClick={() => flow.current?.undo()}>Undo</button>
        <button disabled={!undoable.canRedo} onClick={() => flow.current?.redo()}>Redo</button>
      </div>
      <div className="canvas">
        {error ? (
          <p className="fallback">The GPU canvas could not start: {error}</p>
        ) : (
          <ThothFlow
            ref={flow}
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={flowEdgeTypes}
            background={BACKGROUNDS[backgroundKind]}
            minimap
            controls={controls}
            panOnScroll={panOnScroll}
            boxSelectionMode={partial ? "partial" : "full"}
            autoPanOnNodeDrag={autoPan}
            autoPanOnConnect={autoPan}
            autoPanOnSelect={autoPan}
            nodeExtent={keepInView ? "viewport" : fence ? FENCE : undefined}
            translateExtent={fence ? FENCE : undefined}
            connectionMode={loose ? "loose" : "strict"}
            edgesReconnectable={reconnectable}
            elevateEdgesOnSelect={raiseEdges}
            history
            onHistoryChange={setUndoable}
            onReconnect={(oldEdge, connection) => setEdges((es) => reconnectEdge(oldEdge, connection, es))}
            onReconnectEnd={(_event, edge, _end, state) => {
              // Dropping an edge end on empty canvas deletes the edge, as in XY Flow's example.
              if (!state.isValid && !state.toNode) setEdges((es) => es.filter((e) => e.id !== edge.id));
            }}
            isValidConnection={noSelfLinks ? (c) => c.source !== c.target : undefined}
            connectionLineStyle={{ stroke: "#6366f1", strokeWidth: 1.5, strokeDasharray: [4, 3] }}
            onConnectEnd={(_event, state) =>
              setLog(state.isValid ? `Connected ${state.fromNode.id} → ${state.toNode?.id}` : `No connection from ${state.fromNode.id}`)
            }
            renderer={rendererParam}
            onInit={(instance) => {
              window.thothFlow = instance;
              window.thothBench = (zoom) => runBench(instance, zoom);
            }}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onBeforeDelete={onBeforeDelete}
            onDelete={onDelete}
            onInteractiveChange={(interactive) => setLog(interactive ? "Unlocked" : "Locked")}
            onFrame={onFrame}
            onError={(e) => setError(e.message)}
          >
            <Panel position="top-right">
              <div className="hint" style={{ position: "static" }}>Panel · top-right</div>
            </Panel>
            {first && (
              <NodeToolbar nodeId={first.id}>
                <div className="badge">Toolbar for {first.id}</div>
              </NodeToolbar>
            )}
            <div className="hint">Drag nodes · Shift-drag to select · Space-drag to pan · Delete removes the selection</div>
            {first && !first.hidden && (
              <ViewportPortal>
                <div className="badge" style={{ transform: `translate(${first.position.x}px, ${first.position.y - 24}px)` }}>
                  start here
                </div>
              </ViewportPortal>
            )}
          </ThothFlow>
        )}
      </div>
    </div>
  );
}
