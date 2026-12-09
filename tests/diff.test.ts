import { describe, expect, it } from "vitest";
import { applyNodeChanges, type FlowNode } from "thoth-flow";
import { diffById } from "../src/core/diff";

const node = (id: string, x = 0): FlowNode => ({ id, position: { x, y: 0 }, data: {} });

describe("diffById", () => {
  it("is empty for the same array or the same objects", () => {
    const a = [node("a"), node("b")];
    expect(diffById(a, a)).toEqual([]);
    expect(diffById(a, a.slice())).toEqual([]);
  });

  it("round-trips through applyNodeChanges", () => {
    const a = node("a");
    const b = node("b");
    const c = node("c");
    const before = [a, b, c];
    const b2 = { ...b, position: { x: 5, y: 5 } };
    const d = node("d");
    const e = node("e");
    const after = [d, a, b2, e];
    const changes = diffById(before, after);
    expect(changes.map((x) => x.type).sort()).toEqual(["add", "add", "remove", "replace"]);
    const applied = applyNodeChanges(changes, before);
    expect(applied).toEqual(after);
    expect(applied[1]).toBe(a);
    expect(applied[2]).toBe(b2);
  });
});
