<script setup lang="ts">
import { computed, shallowRef } from "vue";
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  reconnectEdge,
  type Connection,
  type EdgeChange,
  type FlowEdge,
  type FrameStats,
  type HistoryState,
  type NodeChange,
  type Viewport,
} from "thoth-flow";
import { NodeToolbar, Panel, ThothFlow, ViewportPortal, type FlowInstance } from "thoth-flow/vue";
import { createGraph, edgeTypes, nodeTypes, SIZES, type CardNode } from "@examples/shared";

const background = [
  { variant: "lines" as const, gap: 20, color: "#eef2f7" },
  { variant: "lines" as const, gap: 100, color: "#dbe3ee" },
];
const connectionLineStyle = { stroke: "#6366f1", strokeWidth: 1.5, strokeDasharray: [4, 3] as [number, number] };

// shallowRef: the canvas only needs to see new arrays, not deep reactivity on every node.
const size = shallowRef<number>(SIZES[0]);
const graph = createGraph(size.value);
const nodes = shallowRef<CardNode[]>(graph.nodes);
const edges = shallowRef<FlowEdge[]>(graph.edges);
const stats = shallowRef<FrameStats | null>(null);
const error = shallowRef<string | null>(null);
const flow = shallowRef<FlowInstance | null>(null);
const first = computed(() => nodes.value[0]);

// 0.4.0 features.
// Empty at first, so the canvas fits the diagram; then it follows the canvas.
const viewport = shallowRef<Viewport | undefined>(undefined);
const keepInView = shallowRef(false);
const history = shallowRef<HistoryState>({ canUndo: false, canRedo: false });
const isValidConnection = (c: Connection) => c.source !== c.target;
const onReconnect = (oldEdge: FlowEdge, connection: Connection) => (edges.value = reconnectEdge(oldEdge, connection, edges.value));
const onInit = (instance: FlowInstance) => ((window as unknown as { thothFlow: FlowInstance }).thothFlow = instance);

function load(count: number) {
  const next = createGraph(count);
  size.value = count;
  nodes.value = next.nodes;
  edges.value = next.edges;
  requestAnimationFrame(() => flow.value?.fitView());
}

const onNodesChange = (changes: NodeChange[]) => (nodes.value = applyNodeChanges(changes, nodes.value));
const onEdgesChange = (changes: EdgeChange[]) => (edges.value = applyEdgeChanges(changes, edges.value));
const onConnect = (connection: Connection) => (edges.value = addEdge(connection, edges.value));
let lastStats = 0;
const onFrame = (s: FrameStats) => {
  const now = performance.now();
  if (now - lastStats > 250) {
    lastStats = now;
    stats.value = s;
  }
};
</script>

<template>
  <div class="layout">
    <div class="toolbar">
      <strong>Thoth Flow · Vue</strong>
      <button v-for="n in SIZES" :key="n" :aria-pressed="n === size" @click="load(n)">{{ n.toLocaleString() }} nodes</button>
      <button @click="flow?.fitView({ duration: 300 })">Fit view</button>
      <button :aria-pressed="keepInView" @click="keepInView = !keepInView">Keep nodes in view</button>
      <button :disabled="!history.canUndo" @click="flow?.undo()">Undo</button>
      <button :disabled="!history.canRedo" @click="flow?.redo()">Redo</button>
      <span v-if="viewport" class="stats zoom">{{ Math.round(viewport.zoom * 100) }}%</span>
      <span class="spacer" />
      <span v-if="stats" class="stats">
        {{ stats.visibleNodes.toLocaleString() }} / {{ stats.totalNodes.toLocaleString() }} nodes · {{ stats.frameMs.toFixed(1) }} ms
      </span>
    </div>
    <div class="canvas">
      <p v-if="error" class="fallback">The GPU canvas could not start: {{ error }}</p>
      <ThothFlow
        v-else
        ref="flow"
        :nodes="nodes"
        :edges="edges"
        :node-types="nodeTypes"
        :edge-types="edgeTypes"
        :background="background"
        minimap
        v-model:viewport="viewport"
        :node-extent="keepInView ? 'viewport' : undefined"
        history
        edges-reconnectable
        :is-valid-connection="isValidConnection"
        :connection-line-style="connectionLineStyle"
        @history-change="(s: HistoryState) => (history = s)"
        @reconnect="onReconnect"
        @init="onInit"
        @nodes-change="onNodesChange"
        @edges-change="onEdgesChange"
        @connect="onConnect"
        @frame="onFrame"
        @error="(e: Error) => (error = e.message)"
      >
        <div class="hint">Drag nodes · Shift-drag to select · drag from a handle to connect</div>
        <Panel position="top-right"><div class="badge">Panel · top-right</div></Panel>
        <NodeToolbar v-if="first" :node-id="first.id"><div class="badge">Toolbar for {{ first.id }}</div></NodeToolbar>
        <ViewportPortal v-if="first">
          <div class="badge" :style="{ transform: `translate(${first.position.x}px, ${first.position.y - 24}px)` }">start here</div>
        </ViewportPortal>
      </ThothFlow>
    </div>
  </div>
</template>
