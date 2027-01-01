/**
 * Undo and redo for a flow (opt-in through the `history` option).
 *
 * History watches the node and edge arrays the flow receives, whatever changed
 * them: a drag, the Delete key, a data helper, or the host's own code. Changes
 * that arrive within `mergeMs` of each other are one step, so a burst of typing
 * undoes in one go. Selection and other canvas-only fields (`selected`,
 * `dragging`, `measured`, `resizing`) are never steps, and the viewport is not
 * recorded at all.
 *
 * A step keeps only the elements that changed, with their objects before and
 * after, so memory grows with the size of the edits, not of the graph. Undo and
 * redo go out as ordinary `add` / `replace` / `remove` changes; when those come
 * back as the flow's next arrays they are recognised and not recorded again.
 */
import type { EdgeChange, FlowEdge, FlowNode, NodeChange } from "./types";

export interface HistoryOptions {
  /** Most steps kept. Default 100. */
  limit?: number | undefined;
  /** Changes closer together than this (ms) are one step. Default 500. */
  mergeMs?: number | undefined;
}

export interface HistoryState {
  canUndo: boolean;
  canRedo: boolean;
}

interface Entry<T> {
  before: T | undefined;
  after: T | undefined;
  beforeIndex: number;
  afterIndex: number;
}

interface Step {
  nodes: Map<string, Entry<FlowNode>>;
  edges: Map<string, Entry<FlowEdge>>;
}

type Item = { id: string } & Record<string, unknown>;

/** Fields the canvas changes without the diagram's content changing. */
const VOLATILE = new Set(["selected", "dragging", "measured", "resizing"]);

/** Same content, ignoring canvas-only fields. `data` and other objects compare by identity. */
export function sameContent(a: object, b: object): boolean {
  if (a === b) return true;
  const x = a as Item;
  const y = b as Item;
  for (const key of new Set([...Object.keys(x), ...Object.keys(y)])) {
    if (VOLATILE.has(key)) continue;
    const u = x[key];
    const v = y[key];
    if (u === v) continue;
    if (key === "position" && u && v) {
      const p = u as { x: number; y: number };
      const q = v as { x: number; y: number };
      if (p.x === q.x && p.y === q.y) continue;
    }
    return false;
  }
  return true;
}

/** Elements whose content differs between two arrays, by id. */
function contentDiff<T extends { id: string }>(prev: readonly T[], next: readonly T[]): Map<string, Entry<T>> {
  const out = new Map<string, Entry<T>>();
  const old = new Map<string, number>();
  prev.forEach((item, i) => old.set(item.id, i));
  const seen = new Set<string>();
  next.forEach((item, j) => {
    seen.add(item.id);
    const i = old.get(item.id);
    if (i === undefined) {
      out.set(item.id, { before: undefined, after: item, beforeIndex: -1, afterIndex: j });
      return;
    }
    const before = prev[i] as T;
    if (before !== item && !sameContent(before, item)) out.set(item.id, { before, after: item, beforeIndex: i, afterIndex: j });
  });
  prev.forEach((item, i) => {
    if (!seen.has(item.id)) out.set(item.id, { before: item, after: undefined, beforeIndex: i, afterIndex: -1 });
  });
  return out;
}

export class History {
  private past: Step[] = [];
  private future: Step[] = [];
  private open: Step | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** While > 0 the open step stays open whatever the time (see `batch`). */
  private holds = 0;
  private last: { nodes: readonly FlowNode[]; edges: readonly FlowEdge[] };
  /** Objects an undo or redo sent out, by id (null: removed), so their echo is not recorded. */
  private expected = { nodes: new Map<string, FlowNode | null>(), edges: new Map<string, FlowEdge | null>() };
  private state: HistoryState = { canUndo: false, canRedo: false };

  constructor(
    nodes: readonly FlowNode[],
    edges: readonly FlowEdge[],
    private options: HistoryOptions,
    private readonly apply: (nodes: NodeChange[], edges: EdgeChange[]) => void,
    private readonly onChange: (state: HistoryState) => void,
  ) {
    this.last = { nodes, edges };
  }

  setOptions(options: HistoryOptions): void {
    this.options = options;
    this.trim();
  }

  /** The flow is about to show these nodes. */
  observeNodes(next: readonly FlowNode[]): void {
    const prev = this.last.nodes;
    this.last.nodes = next;
    if (prev !== next) this.record("nodes", contentDiff<FlowNode>(prev, next));
  }

  observeEdges(next: readonly FlowEdge[]): void {
    const prev = this.last.edges;
    this.last.edges = next;
    if (prev !== next) this.record("edges", contentDiff<FlowEdge>(prev, next));
  }

  undo(): boolean {
    return this.move(this.past, this.future, "before");
  }

  redo(): boolean {
    return this.move(this.future, this.past, "after");
  }

  canUndo(): boolean {
    return this.past.length > 0 || (this.open !== null && this.isEmpty(this.open) === false);
  }

  canRedo(): boolean {
    return this.future.length > 0;
  }

  clear(): void {
    this.cancelTimer();
    this.open = null;
    this.past = [];
    this.future = [];
    this.publish();
  }

  /**
   * Everything changed inside `fn`, and the flow's arrays coming back with it, is one
   * step. `flush` runs the data helpers' queued work while the step is held open.
   */
  batch(fn: () => void, flush: () => void): void {
    this.close();
    this.holds++;
    try {
      fn();
      flush();
    } finally {
      // Controlled hosts hand the new arrays back a render later; keep the step open until then.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          this.holds--;
          if (this.holds === 0) this.close();
        }),
      );
    }
  }

  /** What comes next is a step of its own, however soon it follows. */
  step(): void {
    if (this.holds === 0) this.close();
  }

  destroy(): void {
    this.cancelTimer();
  }

  private record(kind: "nodes" | "edges", changed: Map<string, Entry<object>>): void {
    if (changed.size === 0) return;
    const expected = this.expected[kind] as Map<string, unknown>;
    if (expected.size > 0) {
      // An echo of what undo or redo just sent: every change is one it expected.
      let echo = true;
      for (const [id, entry] of changed) {
        if (!expected.has(id) || expected.get(id) !== (entry.after ?? null)) {
          echo = false;
          break;
        }
      }
      if (echo) {
        for (const id of changed.keys()) expected.delete(id);
        return;
      }
      expected.clear();
    }
    const step = (this.open ??= { nodes: new Map(), edges: new Map() });
    const target = step[kind] as Map<string, Entry<unknown>>;
    for (const [id, entry] of changed) {
      const existing = target.get(id);
      if (existing) {
        existing.after = entry.after;
        existing.afterIndex = entry.afterIndex;
      } else {
        target.set(id, entry);
      }
    }
    this.future = [];
    if (this.holds === 0) {
      this.cancelTimer();
      this.timer = setTimeout(() => this.close(), this.options.mergeMs ?? 500);
    }
    this.publish();
  }

  /** Ends the open step: it becomes one undo step unless its changes cancelled out. */
  private close(): void {
    this.cancelTimer();
    const step = this.open;
    this.open = null;
    if (!step) return;
    for (const map of [step.nodes, step.edges] as Map<string, Entry<object>>[]) {
      for (const [id, e] of map) {
        if (e.before === undefined ? e.after === undefined : e.after !== undefined && sameContent(e.before, e.after)) map.delete(id);
      }
    }
    if (!this.isEmpty(step)) {
      this.past.push(step);
      this.trim();
    }
    this.publish();
  }

  private isEmpty(step: Step): boolean {
    return step.nodes.size === 0 && step.edges.size === 0;
  }

  private trim(): void {
    const limit = Math.max(1, this.options.limit ?? 100);
    if (this.past.length > limit) this.past.splice(0, this.past.length - limit);
  }

  private move(from: Step[], to: Step[], side: "before" | "after"): boolean {
    if (this.holds > 0) return false;
    this.close();
    const step = from.pop();
    if (!step) {
      this.publish();
      return false;
    }
    to.push(step);
    const nodeChanges = this.changesFor(step.nodes, this.last.nodes, side, this.expected.nodes);
    const edgeChanges = this.changesFor(step.edges, this.last.edges, side, this.expected.edges);
    this.publish();
    this.apply(nodeChanges as NodeChange[], edgeChanges as EdgeChange[]);
    return true;
  }

  /** Changes that bring the elements of a step to one side of it, keeping today's selection. */
  private changesFor<T extends { id: string }>(
    entries: Map<string, Entry<T>>,
    current: readonly T[],
    side: "before" | "after",
    expected: Map<string, T | null>,
  ): (NodeChange | EdgeChange)[] {
    const now = new Map<string, T>();
    for (const item of current) now.set(item.id, item);
    const out: (NodeChange | EdgeChange)[] = [];
    const adds: { item: T; index: number }[] = [];
    for (const [id, entry] of entries) {
      const want = entry[side];
      const index = side === "before" ? entry.beforeIndex : entry.afterIndex;
      const present = now.get(id);
      if (want === undefined) {
        if (present) {
          out.push({ id, type: "remove" });
          expected.set(id, null);
        }
        continue;
      }
      // Selection is not history: an element keeps the selection state it has now.
      const selected = (present as { selected?: boolean } | undefined)?.selected;
      const item = { ...want, selected: selected ?? false } as T;
      expected.set(id, item);
      if (present) out.push({ id, type: "replace", item } as unknown as NodeChange);
      else adds.push({ item, index });
    }
    adds.sort((a, b) => a.index - b.index);
    for (const { item, index } of adds) out.push({ type: "add", item, index } as unknown as NodeChange);
    return out;
  }

  private cancelTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private publish(): void {
    const next = { canUndo: this.canUndo(), canRedo: this.canRedo() };
    if (next.canUndo === this.state.canUndo && next.canRedo === this.state.canRedo) return;
    this.state = next;
    this.onChange(next);
  }
}
