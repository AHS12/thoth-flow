<script setup lang="ts">
// One board of drawing features (`?feature=shapes`), as in the vanilla example's features page.
import { shallowRef } from "vue";
import { applyEdgeChanges, applyNodeChanges, type EdgeChange, type EdgeControlDrag, type FlowInstance, type NodeChange, type RendererKind } from "thoth-flow";
import { ThothFlow } from "thoth-flow/vue";
import type { FeatureBoard } from "@examples/shared/features";

const props = defineProps<{ board: FeatureBoard; renderer: RendererKind }>();
const graph = props.board.build();
const nodes = shallowRef(graph.nodes);
const edges = shallowRef(graph.edges);
const message = shallowRef("");
const onInit = (instance: FlowInstance) => ((window as unknown as { thothFlow: FlowInstance }).thothFlow = instance);
const onNodesChange = (changes: NodeChange[]) => (nodes.value = applyNodeChanges(changes, nodes.value));
const onEdgesChange = (changes: EdgeChange[]) => (edges.value = applyEdgeChanges(changes, edges.value));
const onEdgeControlDrag = (drag: EdgeControlDrag) => (edges.value = props.board.onEdgeControlDrag?.(drag, edges.value) ?? edges.value);
</script>

<template>
  <div class="layout">
    <div class="toolbar">
      <strong>Thoth Flow · Vue · {{ board.label }}</strong>
      <span class="stats">{{ message }}</span>
    </div>
    <div class="canvas">
      <ThothFlow
        :nodes="nodes"
        :edges="edges"
        :node-types="board.nodeTypes"
        :edge-types="board.edgeTypes"
        :edge-spacing="board.spacings?.[0]?.value"
        :renderer="renderer"
        @nodes-change="onNodesChange"
        @edges-change="onEdgesChange"
        @edge-control-drag="onEdgeControlDrag"
        @init="onInit"
        @error="(e: Error) => (message = e.message)"
      >
        <div class="hint">{{ board.hint }}</div>
      </ThothFlow>
    </div>
  </div>
</template>
