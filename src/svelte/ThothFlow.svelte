<!--
  thoth-flow/svelte: <ThothFlow> for Svelte 5.
  Props, including the event callbacks, are FlowOptions from the core entry,
  so they keep XY Flow's names: onNodesChange, onNodeClick, onConnect, ...
  Replace the nodes / edges arrays to update them; $state.raw is the cheapest
  way to hold large arrays.
-->
<script lang="ts">
  import { onMount, setContext, type Snippet } from "svelte";
  import { mount, type FlowHandle, type FlowInstance, type FlowOptions } from "thoth-flow";
  import { CONTEXT_KEY, portal, type FlowContext } from "./context.js";

  interface Props extends FlowOptions {
    class?: string;
    style?: string;
    /** Rendered above the canvas in screen space. Use <ViewportPortal> for flow-space content. */
    children?: Snippet;
    /** Bindable: the canvas's imperative API once it has mounted. */
    instance?: FlowInstance | null;
  }

  let { class: className = "", style = "", children, instance = $bindable(null), ...options }: Props = $props();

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
    const forward =
      <K extends keyof FlowOptions>(key: K) =>
      (...args: unknown[]) =>
        (options[key] as ((...a: unknown[]) => unknown) | undefined)?.(...args);
    const created = mount(container, {
      ...options,
      onNodesChange: forward("onNodesChange"),
      onEdgesChange: forward("onEdgesChange"),
      onSelectionChange: forward("onSelectionChange"),
      onConnect: forward("onConnect"),
      onNodeClick: forward("onNodeClick"),
      onNodeDoubleClick: forward("onNodeDoubleClick"),
      onNodeDragStart: forward("onNodeDragStart"),
      onNodeDrag: forward("onNodeDrag"),
      onNodeDragStop: forward("onNodeDragStop"),
      onNodeMouseEnter: forward("onNodeMouseEnter"),
      onNodeMouseMove: forward("onNodeMouseMove"),
      onNodeMouseLeave: forward("onNodeMouseLeave"),
      onNodeContextMenu: forward("onNodeContextMenu"),
      onEdgeClick: forward("onEdgeClick"),
      onEdgeMouseEnter: forward("onEdgeMouseEnter"),
      onEdgeMouseLeave: forward("onEdgeMouseLeave"),
      onEdgeContextMenu: forward("onEdgeContextMenu"),
      onEdgeControlDrag: forward("onEdgeControlDrag"),
      onPaneClick: forward("onPaneClick"),
      onPaneContextMenu: forward("onPaneContextMenu"),
      onPaneMouseMove: forward("onPaneMouseMove"),
      onViewportChange: forward("onViewportChange"),
      onFrame: forward("onFrame"),
      onFallback: forward("onFallback"),
      onError: forward("onError"),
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
    const next: Partial<FlowOptions> = {
      nodes: options.nodes,
      edges: options.edges,
      nodeTypes: options.nodeTypes,
      edgeTypes: options.edgeTypes,
      minZoom: options.minZoom,
      maxZoom: options.maxZoom,
      panOnDrag: options.panOnDrag,
      selectionOnDrag: options.selectionOnDrag,
      nodesDraggable: options.nodesDraggable,
      nodesConnectable: options.nodesConnectable,
      elementsSelectable: options.elementsSelectable,
      zoomOnDoubleClick: options.zoomOnDoubleClick,
      zoomOnScroll: options.zoomOnScroll,
      snapToGrid: options.snapToGrid,
      snapGrid: options.snapGrid,
      connectionRadius: options.connectionRadius,
      selectionMode: options.selectionMode,
      background: options.background,
      minimap: options.minimap,
    };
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
