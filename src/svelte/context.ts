import { getContext } from "svelte";
import type { FlowHandle, FlowInstance } from "thoth-flow";

export const CONTEXT_KEY = Symbol("thoth-flow");

/** What `<ThothFlow>` shares with components inside it. */
export interface FlowContext {
  readonly handle: FlowHandle | null;
}

/**
 * The canvas's imperative API, for components rendered inside `<ThothFlow>`.
 * Returns a getter because the canvas mounts after its children are created.
 */
export function useThothFlow(): () => FlowInstance | null {
  const context = getContext<FlowContext | undefined>(CONTEXT_KEY);
  if (!context) throw new Error("thoth-flow: useThothFlow() must be used inside <ThothFlow>");
  return () => context.handle;
}

/** Svelte action that moves an element into another parent (a portal). */
export function portal(node: HTMLElement, target: HTMLElement) {
  target.append(node);
  return {
    update(next: HTMLElement) {
      next.append(node);
    },
    destroy() {
      node.remove();
    },
  };
}
