import { useCallback, useMemo, useRef, useState } from "react";
import { addEdge, applyEdgeChanges, applyNodeChanges, type Connection, type EdgeChange, type FlowEdge, type FrameStats, type NodeChange } from "thoth-flow";
import { ThothFlow, ViewportPortal, type FlowInstance } from "thoth-flow/react";
import { createGraph, edgeTypes, nodeTypes, SIZES, type CardNode } from "@examples/shared";

const background = { gap: 20, size: 1.5, color: "#cbd5e1" };

export function App() {
  const [size, setSize] = useState<number>(SIZES[0]);
  const initial = useMemo(() => createGraph(size), [size]);
  const [nodes, setNodes] = useState<CardNode[]>(initial.nodes);
  const [edges, setEdges] = useState<FlowEdge[]>(initial.edges);
  const [stats, setStats] = useState<FrameStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const flow = useRef<FlowInstance>(null);

  const load = (count: number) => {
    const graph = createGraph(count);
    setSize(count);
    setNodes(graph.nodes);
    setEdges(graph.edges);
    requestAnimationFrame(() => flow.current?.fitView());
  };

  const onNodesChange = useCallback((changes: NodeChange[]) => setNodes((ns) => applyNodeChanges(changes, ns)), []);
  const onEdgesChange = useCallback((changes: EdgeChange[]) => setEdges((es) => applyEdgeChanges(changes, es)), []);
  const onConnect = useCallback((connection: Connection) => setEdges((es) => addEdge(connection, es)), []);
  // Updating React state every frame would re-render the app 60 times a second; sample it instead.
  const lastStats = useRef(0);
  const onFrame = useCallback((s: FrameStats) => {
    const now = performance.now();
    if (now - lastStats.current > 250) {
      lastStats.current = now;
      setStats(s);
    }
  }, []);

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
            {stats.visibleNodes.toLocaleString()} / {stats.totalNodes.toLocaleString()} nodes · {stats.frameMs.toFixed(1)} ms
          </span>
        )}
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
            edgeTypes={edgeTypes}
            background={background}
            minimap
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onFrame={onFrame}
            onError={(e) => setError(e.message)}
          >
            <div className="hint">Drag nodes · Shift-drag to select · drag from a handle to connect</div>
            {first && (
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
