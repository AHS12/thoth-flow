<!--
  Content pinned to a side or corner of the flow, like XY Flow's <Panel>.
  Use it inside <ThothFlow>.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { panelStyle, type PanelPosition } from "thoth-flow";

  let { position = "top-left", class: className = "", children }: { position?: PanelPosition; class?: string; children?: Snippet } = $props();
</script>

<div class="thoth-flow__panel {className}" style={panelStyle(position)}>
  {@render children?.()}
</div>
