<!--
  Content that follows a node, like XY Flow's <NodeToolbar>: shown while that node
  alone is selected unless isVisible says otherwise. Use it inside <ThothFlow>.
-->
<script lang="ts">
  import { getContext, type Snippet } from "svelte";
  import type { NodeToolbarHandle, NodeToolbarOptions } from "thoth-flow";
  import { CONTEXT_KEY, type FlowContext } from "./context.js";

  interface Props extends NodeToolbarOptions {
    class?: string;
    children?: Snippet;
  }

  let { nodeId, isVisible, position, align, offset, class: className = "", children }: Props = $props();
  const context = getContext<FlowContext | undefined>(CONTEXT_KEY);
  let element: HTMLDivElement;
  let toolbar: NodeToolbarHandle | null = null;

  $effect(() => {
    const handle = context?.handle;
    if (!handle || !element) return;
    const attached = handle.attachNodeToolbar(element, { nodeId, isVisible, position, align, offset });
    toolbar = attached;
    return () => {
      attached.destroy();
      toolbar = null;
    };
  });

  $effect(() => {
    toolbar?.update({ nodeId, isVisible, position, align, offset });
  });
</script>

<div bind:this={element} class="thoth-flow__node-toolbar {className}">
  {@render children?.()}
</div>
