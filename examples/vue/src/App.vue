<script setup lang="ts">
import { computed, shallowRef } from "vue";
import { addEdge, applyEdgeChanges, applyNodeChanges, type Connection, type EdgeChange, type FlowEdge, type FrameStats, type NodeChange } from "thoth-flow";
import { ThothFlow, ViewportPortal, type FlowInstance } from "thoth-flow/vue";
import { createGraph, edgeTypes, nodeTypes, SIZES, type CardNode } from "@examples/shared";

const background = { gap: 20, size: 1.5, color: "#cbd5e1" };

// shallowRef: the canvas only needs to see new arrays, not deep reactivity on every node.
const size = shallowRef<number>(SIZES[0]);
const graph = createGraph(size.value);
const nodes = shallowRef<CardNode[]>(graph.nodes);
const edges = shallowRef<FlowEdge[]>(graph.edges);
const stats = shallowRef<FrameStats | null>(null);
const error = shallowRef<string | null>(null);
const flow = shallowRef<FlowInstance | null>(null);
const first = computed(() => nodes.value[0]);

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
        @nodes-change="onNodesChange"
        @edges-change="onEdgesChange"
        @connect="onConnect"
        @frame="onFrame"
        @error="(e: Error) => (error = e.message)"
      >
        <div class="hint">Drag nodes · Shift-drag to select · drag from a handle to connect</div>
        <ViewportPortal v-if="first">
          <div class="badge" :style="{ transform: `translate(${first.position.x}px, ${first.position.y - 24}px)` }">start here</div>
        </ViewportPortal>
      </ThothFlow>
    </div>
  </div>
</template>
