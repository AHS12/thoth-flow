<script lang="ts">
  import { addEdge, applyEdgeChanges, applyNodeChanges, type FlowEdge, type FlowInstance, type FrameStats } from "thoth-flow";
  import { ThothFlow, ViewportPortal } from "thoth-flow/svelte";
  import { createGraph, edgeTypes, nodeTypes, SIZES, type CardNode } from "@examples/shared";

  const background = { gap: 20, size: 1.5, color: "#cbd5e1" };

  // $state.raw: the canvas only needs to see new arrays, not deep reactivity on every node.
  let size = $state<number>(SIZES[0]);
  const graph = createGraph(SIZES[0]);
  let nodes = $state.raw<CardNode[]>(graph.nodes);
  let edges = $state.raw<FlowEdge[]>(graph.edges);
  let stats = $state.raw<FrameStats | null>(null);
  let error = $state<string | null>(null);
  let flow = $state.raw<FlowInstance | null>(null);
  const first = $derived(nodes[0]);

  function load(count: number) {
    const next = createGraph(count);
    size = count;
    nodes = next.nodes;
    edges = next.edges;
    requestAnimationFrame(() => flow?.fitView());
  }

  let lastStats = 0;
  function onFrame(s: FrameStats) {
    const now = performance.now();
    if (now - lastStats > 250) {
      lastStats = now;
      stats = s;
    }
  }
</script>

<div class="layout">
  <div class="toolbar">
    <strong>Thoth Flow · Svelte</strong>
    {#each SIZES as n (n)}
      <button aria-pressed={n === size} onclick={() => load(n)}>{n.toLocaleString()} nodes</button>
    {/each}
    <button onclick={() => flow?.fitView({ duration: 300 })}>Fit view</button>
    <span class="spacer"></span>
    {#if stats}
      <span class="stats">
        {stats.visibleNodes.toLocaleString()} / {stats.totalNodes.toLocaleString()} nodes · {stats.frameMs.toFixed(1)} ms
      </span>
    {/if}
  </div>
  <div class="canvas">
    {#if error}
      <p class="fallback">The GPU canvas could not start: {error}</p>
    {:else}
      <ThothFlow
        bind:instance={flow}
        {nodes}
        {edges}
        {nodeTypes}
        {edgeTypes}
        {background}
        minimap
        onNodesChange={(changes) => (nodes = applyNodeChanges(changes, nodes))}
        onEdgesChange={(changes) => (edges = applyEdgeChanges(changes, edges))}
        onConnect={(connection) => (edges = addEdge(connection, edges))}
        {onFrame}
        onError={(e) => (error = e.message)}
      >
        <div class="hint">Drag nodes · Shift-drag to select · drag from a handle to connect</div>
        {#if first}
          <ViewportPortal>
            <div class="badge" style="transform: translate({first.position.x}px, {first.position.y - 24}px)">start here</div>
          </ViewportPortal>
        {/if}
      </ThothFlow>
    {/if}
  </div>
</div>
