<!--
  thoth-flow/svelte: <ThothFlow> for Svelte 5.
  Props, including the event callbacks, are FlowOptions from the core entry,
  so they keep XY Flow's names: onNodesChange, onNodeClick, onConnect, ...
  Replace the nodes / edges arrays to update them; $state.raw is the cheapest
  way to hold large arrays.
-->
<script lang="ts">
  import { onMount, setContext, type Snippet } from "svelte";
  import { FLOW_CALLBACK_KEYS, FLOW_OPTION_KEYS, mount, type FlowHandle, type FlowInstance, type FlowOptions } from "thoth-flow";
  import { CONTEXT_KEY, portal, type FlowContext } from "./context.js";

  interface Props extends FlowOptions {
    class?: string;
    style?: string;
    /** Rendered above the canvas in screen space. Use <ViewportPortal> for flow-space content. */
    children?: Snippet;
    /** Bindable: the canvas's imperative API once it has mounted. */
    instance?: FlowInstance | null;
  }

  let { class: className = "", style = "", children, instance = $bindable(null), viewport = $bindable(), ...options }: Props = $props();

  let container: HTMLDivElement;
  let handle = $state.raw<FlowHandle | null>(null);

  const context: FlowContext = {
    get handle() {
      return handle;
    },
  };
  setContext(CONTEXT_KEY, context);

  onMount(() => {
    // Callbacks read the current props, so changing one never re-mounts the canvas.
    const callbacks: Partial<FlowOptions> = {};
    for (const key of FLOW_CALLBACK_KEYS) {
      (callbacks as Record<string, unknown>)[key] = (...args: unknown[]) =>
        (options[key] as ((...a: unknown[]) => unknown) | undefined)?.(...args);
    }
    const created = mount(container, {
      ...options,
      ...callbacks,
      viewport,
      // Keeps `bind:viewport` current, also when it started out empty; the value coming back is a no-op for the canvas.
      onViewportChange: (next) => {
        viewport = next;
        options.onViewportChange?.(next);
      },
      // Only consulted when the host passed one: without it a delete never waits.
      onBeforeDelete: (elements) => options.onBeforeDelete?.(elements) ?? true,
      onInit: (mounted) => {
        instance = mounted;
        options.onInit?.(mounted);
      },
    });
    handle = created;
    return () => {
      created.destroy();
      handle = null;
      instance = null;
    };
  });

  $effect(() => {
    // Read every option so the effect re-runs when any of them changes;
    // update() itself skips the ones whose value is the same.
    const next: Partial<FlowOptions> = {};
    for (const key of FLOW_OPTION_KEYS) (next as Record<string, unknown>)[key] = options[key as keyof typeof options];
    next.viewport = viewport;
    handle?.update(next);
  });
</script>

<div bind:this={container} class={className} style="position:relative;width:100%;height:100%;{style}">
  {#if handle && children}
    <div use:portal={handle.overlay} style="display:contents">
      {@render children()}
    </div>
  {/if}
</div>
