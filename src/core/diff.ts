/**
 * Turns "the array before" and "the array after" into `add` / `replace` / `remove`
 * changes, so that `applyNodeChanges(changes, before)` gives `after` back. Used by the
 * instance's data helpers and by undo / redo; both then go through `onNodesChange`
 * and `onEdgesChange` like every other change.
 */
import type { AddChange, RemoveChange, ReplaceChange } from "./types";

export type StructuralChange<T> = AddChange<T> | ReplaceChange<T> | RemoveChange;

/**
 * Changes from `before` to `after`, compared by identity: an element whose object
 * changed is replaced, one that kept its object is left alone. Elements are matched
 * by id. A reordered array is not reproduced exactly; new elements keep their index.
 */
export function diffById<T extends { id: string }>(before: readonly T[], after: readonly T[]): StructuralChange<T>[] {
  if (before === after) return [];
  const old = new Map<string, T>();
  for (const item of before) old.set(item.id, item);
  const changes: StructuralChange<T>[] = [];
  const kept = new Set<string>();
  const added: AddChange<T>[] = [];
  after.forEach((item, index) => {
    const previous = old.get(item.id);
    if (previous === undefined) {
      added.push({ type: "add", item, index });
      return;
    }
    kept.add(item.id);
    if (previous !== item) changes.push({ id: item.id, type: "replace", item });
  });
  for (const item of before) if (!kept.has(item.id)) changes.push({ id: item.id, type: "remove" });
  // Inserted last and in index order, which `applyChanges` turns back into `after`.
  return changes.concat(added);
}
