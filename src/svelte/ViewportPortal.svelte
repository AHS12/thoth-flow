<!--
  Renders its children in flow coordinates: they pan and zoom with the diagram,
  like XY Flow's <ViewportPortal>. Must be used inside <ThothFlow>.
-->
<script lang="ts">
  import { getContext, type Snippet } from "svelte";
  import { CONTEXT_KEY, portal, type FlowContext } from "./context.js";

  let { children }: { children: Snippet } = $props();
  const context = getContext<FlowContext | undefined>(CONTEXT_KEY);
</script>

{#if context?.handle}
  <div use:portal={context.handle.viewportLayer} style="display:contents">
    {@render children()}
  </div>
{/if}
