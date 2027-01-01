import { useCallback, useMemo, useState } from "react";
import { applyEdgeChanges, applyNodeChanges, strokeToNode, type EdgeChange, type EdgeControlDrag, type FlowInstance, type NodeChange, type RendererKind, type Stroke } from "thoth-flow";
import { ThothFlow } from "thoth-flow/react";
import type { FeatureBoard } from "@examples/shared/features";

/** One board of drawing features (`?feature=shapes`), as in the vanilla example's features page. */
export function Features({ board, renderer }: { board: FeatureBoard; renderer: RendererKind }) {
  const initial = useMemo(() => board.build(), [board]);
  const [nodes, setNodes] = useState(initial.nodes);
  const [edges, setEdges] = useState(initial.edges);
  const [message, setMessage] = useState("");
  const [tool, setTool] = useState(board.tools?.[0]?.value);
  const onDraw = useCallback((stroke: Stroke) => setNodes((ns) => [...ns, strokeToNode(stroke)]), []);
  const onNodesChange = useCallback((changes: NodeChange[]) => setNodes((ns) => applyNodeChanges(changes, ns)), []);
  const onEdgesChange = useCallback((changes: EdgeChange[]) => setEdges((es) => applyEdgeChanges(changes, es)), []);
  const onEdgeControlDrag = useCallback((drag: EdgeControlDrag) => setEdges((es) => board.onEdgeControlDrag?.(drag, es) ?? es), [board]);
  return (
    <div className="layout">
      <div className="toolbar">
        <strong>Thoth Flow · React · {board.label}</strong>
        {board.tools?.map(({ label, value }) => (
          <button key={label} aria-pressed={tool === value} onClick={() => setTool(value)}>
            {label}
          </button>
        ))}
        <span className="stats">{message}</span>
      </div>
      <div className="canvas">
        <ThothFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={board.nodeTypes}
          edgeTypes={board.edgeTypes}
          edgeSpacing={board.spacings?.[0]?.value}
          drawing={tool}
          history={board.tools !== undefined}
          renderer={renderer}
          onDraw={onDraw}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onEdgeControlDrag={onEdgeControlDrag}
          onInit={(instance) => ((window as unknown as { thothFlow: FlowInstance }).thothFlow = instance)}
          onError={(error) => setMessage(error.message)}
        >
          <div className="hint">{board.hint}</div>
        </ThothFlow>
      </div>
    </div>
  );
}
