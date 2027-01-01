<script lang="ts">
  // One board of drawing features (`?feature=shapes`), as in the vanilla example's features page.
  import { untrack } from "svelte";
  import { applyEdgeChanges, applyNodeChanges, strokeToNode, type FlowInstance, type RendererKind } from "thoth-flow";
  import { ThothFlow } from "thoth-flow/svelte";
  import type { FeatureBoard } from "@examples/shared/features";

  let { board, renderer }: { board: FeatureBoard; renderer: RendererKind } = $props();
  const graph = untrack(() => board.build());
  let nodes = $state.raw(graph.nodes);
  let edges = $state.raw(graph.edges);
  let message = $state("");
  let tool = $state.raw(untrack(() => board.tools?.[0]?.value));
</script>

<div class="layout">
  <div class="toolbar">
    <strong>Thoth Flow · Svelte · {board.label}</strong>
    {#each board.tools ?? [] as t (t.label)}
      <button aria-pressed={tool === t.value} onclick={() => (tool = t.value)}>{t.label}</button>
    {/each}
    <span class="stats">{message}</span>
  </div>
  <div class="canvas">
    <ThothFlow
      {nodes}
      {edges}
      nodeTypes={board.nodeTypes}
      edgeTypes={board.edgeTypes}
      edgeSpacing={board.spacings?.[0]?.value}
      drawing={tool}
      history={board.tools !== undefined}
      {renderer}
      onDraw={(stroke) => (nodes = [...nodes, strokeToNode(stroke)])}
      onNodesChange={(changes) => (nodes = applyNodeChanges(changes, nodes))}
      onEdgesChange={(changes) => (edges = applyEdgeChanges(changes, edges))}
      onEdgeControlDrag={(drag) => (edges = board.onEdgeControlDrag?.(drag, edges) ?? edges)}
      onInit={(instance) => ((window as unknown as { thothFlow: FlowInstance }).thothFlow = instance)}
      onError={(e) => (message = e.message)}
    >
      <div class="hint">{board.hint}</div>
    </ThothFlow>
  </div>
</div>
