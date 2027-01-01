import { describe, expect, it } from "vitest";
import { StrokeBuilder, strokeRadius, strokeRenderer, strokeShape, strokeToNode } from "../src/core/drawing";
import { distanceToPolylineSq } from "../src/core/path";
import { flattenPath, parsePath } from "../src/core/svg-path";
import type { Stroke, StrokePoint } from "../src/core/types";

const stroke = (points: StrokePoint[], more: Partial<Stroke> = {}): Stroke => ({ points, color: "#000", width: 4, opacity: 1, pointerType: "mouse", ...more });

function winding(polygons: readonly { pts: ArrayLike<number> }[], x: number, y: number): number {
  let count = 0;
  for (const { pts: p } of polygons) {
    for (let i = 0; i < p.length; i += 2) {
      const j = (i + 2) % p.length;
      const [x0, y0, x1, y1] = [p[i]!, p[i + 1]!, p[j]!, p[j + 1]!];
      if (y0 <= y === y1 <= y) continue;
      if (x0 + ((y - y0) / (y1 - y0)) * (x1 - x0) < x) count += y1 > y0 ? 1 : -1;
    }
  }
  return count;
}

describe("StrokeBuilder", () => {
  it("starts and ends exactly where the pointer did", () => {
    const b = new StrokeBuilder(1, 1, false);
    for (let x = 0; x <= 100; x += 5) b.add(x, 0, 0.5);
    const points = b.current();
    expect(points[0]).toEqual([0, 0]);
    expect(points.at(-1)).toEqual([100, 0]);
  });

  it("evens out a shaking hand", () => {
    const rough = (smoothing: number) => {
      const b = new StrokeBuilder(smoothing, 1, false);
      for (let x = 0; x <= 300; x += 3) b.add(x, x % 2 === 0 ? 2 : -2, 0.5);
      return Math.max(...b.points.slice(5).map(([, y]) => Math.abs(y)));
    };
    expect(rough(0)).toBe(2);
    expect(rough(1)).toBeLessThan(0.8);
  });

  it("smooths the same for slow and fast reporting devices", () => {
    const end = (step: number) => {
      const b = new StrokeBuilder(1, 1, false);
      for (let x = 0; x <= 200; x += step) b.add(x, 0, 0.5);
      return b.points.at(-1)![0];
    };
    expect(Math.abs(end(1) - end(4))).toBeLessThan(5);
  });

  it("keeps a tap as one point, ignores bad positions, and keeps pressure only for pens", () => {
    const tap = new StrokeBuilder(0.5, 1, false);
    tap.add(NaN, 1, 0.5);
    tap.add(7, 8, 0.5);
    expect(tap.current()).toEqual([[7, 8]]);
    const pen = new StrokeBuilder(0, 1, true);
    pen.add(0, 0, 0.25);
    expect(pen.current()).toEqual([[0, 0, 0.25]]);
  });

  it("draws finer when zoomed in", () => {
    const count = (zoom: number) => {
      const b = new StrokeBuilder(0, zoom, false);
      for (let x = 0; x <= 100; x += 0.1) b.add(x, 0, 0.5);
      return b.points.length;
    };
    expect(count(4)).toBeGreaterThan(count(1) * 3);
  });
});

describe("strokeShape", () => {
  it("covers a line of changing width without holes, also in tight scribbles", () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let run = 0; run < 30; run++) {
      const points: StrokePoint[] = [];
      let [x, y, a, p] = [60, 60, 0, 0.5];
      for (let i = 0; i < 60; i++) {
        a += (random() - 0.5) * (run % 3 === 0 ? 6 : 0.8);
        p = Math.max(0, Math.min(1, p + (random() - 0.5) * 0.2));
        x += Math.cos(a) * 2;
        y += Math.sin(a) * 2;
        points.push([x, y, p]);
      }
      const { d, fill } = strokeShape(points, 14);
      expect(fill).toBe(true);
      const polygons = flattenPath(parsePath(d), 1, 1, 0.02);
      let holes = 0;
      for (let k = 0; k < 400; k++) {
        const [cx, cy, pressure] = points[Math.floor(random() * points.length)]!;
        // Well inside the line as drawn: the curve passes between the points.
        const r = Math.max(0, strokeRadius(14, pressure) * 0.8 - 1) * Math.sqrt(random());
        const t = random() * 2 * Math.PI;
        if (winding(polygons, cx + Math.cos(t) * r, cy + Math.sin(t) * r) === 0) holes++;
      }
      expect(holes).toBe(0);
    }
  });

  it("stays within the line's width", () => {
    const points: StrokePoint[] = Array.from({ length: 40 }, (_, i) => [i * 3, Math.sin(i / 4) * 20, 0.5]);
    const polygons = flattenPath(parsePath(strokeShape(points, 10).d), 1, 1, 0.02);
    for (const { pts } of polygons) {
      for (let i = 0; i < pts.length; i += 2) {
        const line = new Float32Array(points.flatMap(([x, y]) => [x, y]));
        expect(Math.sqrt(distanceToPolylineSq(line, pts[i]!, pts[i + 1]!))).toBeLessThan(5.2);
      }
    }
  });

  it("strokes the middle line when there is no pressure, and a tap is a dot", () => {
    expect(strokeShape([[0, 0], [10, 0], [20, 10]], 4)).toEqual({ d: "M0 0Q10 0 20 10", fill: false });
    expect(strokeShape([[0, 0], [10, 0]], 4).d).toBe("M0 0L10 0");
    expect(strokeShape([[5, 5]], 4).d).toBe("M5 5L5 5");
    expect(strokeShape([], 4).d).toBe("");
  });
});

describe("stroke nodes", () => {
  const node = strokeToNode(stroke([[100, 50], [200, 50], [200, 150]]), { id: "s", zIndex: 3 });

  it("fits the node around the line and survives JSON", () => {
    expect(node).toMatchObject({ id: "s", type: "stroke", zIndex: 3, position: { x: 94, y: 44 }, width: 112, height: 112 });
    expect(node.data.points[0]).toEqual([6, 6]);
    expect(JSON.parse(JSON.stringify(node))).toEqual(node);
    expect(strokeToNode(stroke([[0, 0]])).id).not.toBe(strokeToNode(stroke([[0, 0]])).id);
  });

  it("is hit on the line only, also when stretched", () => {
    const hit = (n: typeof node, x: number, y: number) => strokeRenderer.hitTest!(n, x, y, 2);
    expect(hit(node, 50, 7)).toBe(true);
    expect(hit(node, 30, 80)).toBe(false);
    const wide = { ...node, width: 224 };
    expect(hit(wide, 212, 60)).toBe(true);
    expect(hit(wide, 106, 60)).toBe(false);
  });
});
