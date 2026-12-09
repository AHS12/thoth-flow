<script lang="ts">
  import {
    addEdge,
    applyEdgeChanges,
    applyNodeChanges,
    reconnectEdge,
    type FlowEdge,
    type FlowInstance,
    type FrameStats,
    type HistoryState,
    type Viewport,
  } from "thoth-flow";
  import { NodeToolbar, Panel, ThothFlow, ViewportPortal } from "thoth-flow/svelte";
  import { createGraph, edgeTypes, nodeTypes, SIZES, type CardNode } from "@examples/shared";

  const background = [
    { variant: "lines" as const, gap: 20, color: "#eef2f7" },
    { variant: "lines" as const, gap: 100, color: "#dbe3ee" },
  ];
  const connectionLineStyle = { stroke: "#6366f1", strokeWidth: 1.5, strokeDasharray: [4, 3] as [number, number] };

  // 0.4.0 features.
  // Empty at first, so the canvas fits the diagram; then it follows the canvas.
  let viewport = $state<Viewport | undefined>(undefined);
  let keepInView = $state(false);
  let history = $state<HistoryState>({ canUndo: false, canRedo: false });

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
    <button aria-pressed={keepInView} onclick={() => (keepInView = !keepInView)}>Keep nodes in view</button>
    <button disabled={!history.canUndo} onclick={() => flow?.undo()}>Undo</button>
    <button disabled={!history.canRedo} onclick={() => flow?.redo()}>Redo</button>
    {#if viewport}<span class="stats zoom">{Math.round(viewport.zoom * 100)}%</span>{/if}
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
        bind:viewport
        nodeExtent={keepInView ? "viewport" : undefined}
        history
        edgesReconnectable
        isValidConnection={(c) => c.source !== c.target}
        {connectionLineStyle}
        onHistoryChange={(s) => (history = s)}
        onReconnect={(oldEdge, connection) => (edges = reconnectEdge(oldEdge, connection, edges))}
        onInit={(instance) => ((window as unknown as { thothFlow: FlowInstance }).thothFlow = instance)}
        onNodesChange={(changes) => (nodes = applyNodeChanges(changes, nodes))}
        onEdgesChange={(changes) => (edges = applyEdgeChanges(changes, edges))}
        onConnect={(connection) => (edges = addEdge(connection, edges))}
        {onFrame}
        onError={(e) => (error = e.message)}
      >
        <div class="hint">Drag nodes · Shift-drag to select · drag from a handle to connect</div>
        <Panel position="top-right"><div class="badge">Panel · top-right</div></Panel>
        {#if first}
          <NodeToolbar nodeId={first.id}><div class="badge">Toolbar for {first.id}</div></NodeToolbar>
        {/if}
        {#if first}
          <ViewportPortal>
            <div class="badge" style="transform: translate({first.position.x}px, {first.position.y - 24}px)">start here</div>
          </ViewportPortal>
        {/if}
      </ThothFlow>
    {/if}
  </div>
</div>
