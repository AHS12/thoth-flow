import { describe, expect, it } from "vitest";
import { floatingEnds, routeGeometry, smoothStepGeometry, stepRoute } from "../src/core/path";
import { clearRoute, type Box } from "../src/core/orthogonal";
import { sameSpacing, shiftInterior, simplifyOrthogonal, slideDirection, spacingOptions, spreadAlong } from "../src/core/spacing";
import type { NodeBox } from "../src/core/types";

const box = (x: number, y: number, width = 100, height = 50, rotation = 0): NodeBox => ({ x, y, width, height, rotation });

describe("routeGeometry", () => {
  const points = [[0, 0], [50, 0], [50, 40], [90, 80], [20, 80], [20, 120], [200, 120]].map(([x, y]) => ({ x: x!, y: y! }));

  it("goes through every point, and rounds corners only when asked", () => {
    expect([...routeGeometry(points).points]).toEqual(points.flatMap((p) => [p.x, p.y]));
    const round = routeGeometry(points, 10);
    expect(round.points.length).toBeGreaterThan(points.length * 2);
    for (let i = 0; i < round.points.length; i += 2) expect([round.points[i], round.points[i + 1]]).not.toEqual([50, 0]);
  });

  it("puts the label halfway and points both ends outwards", () => {
    const g = routeGeometry(points);
    const middle = g.pointAt(g.length / 2);
    expect([g.labelX, g.labelY]).toEqual([middle.x, middle.y]);
    expect(g.startAngle).toBeCloseTo(Math.PI);
    expect(g.endAngle).toBeCloseTo(0);
  });

  it("survives ends in one spot", () => {
    const g = routeGeometry([{ x: 5, y: 5 }, { x: 5, y: 5 }]);
    expect([...g.points]).toEqual([5, 5, 5, 5]);
    expect(g.length).toBe(0);
  });
});

describe("floatingEnds", () => {
  it("meets the facing sides", () => {
    const right = floatingEnds(box(0, 0), box(300, 0))!;
    expect([right.source.x, right.source.y, right.source.side]).toEqual([100, 25, "right"]);
    expect([right.target.x, right.target.side]).toEqual([300, "left"]);
    const below = floatingEnds(box(0, 0), box(0, 300))!;
    expect([below.source.y, below.source.side, below.target.side]).toEqual([50, "bottom", "top"]);
    expect(floatingEnds(box(0, 0), box(0, 0))).toBeNull();
  });

  it("follows a rotated node", () => {
    const turned = floatingEnds(box(0, 0, 100, 50, 90), box(300, 0))!;
    // Standing upright, the node reaches only 25 to the right of its centre.
    expect(turned.source.x).toBeCloseTo(75);
    expect(turned.source.side).toBe("right");
  });

  it("moves sideways but stays on the outline", () => {
    const moved = floatingEnds(box(0, 0), box(300, 200), 10)!;
    expect(moved.source.x === 100 || moved.source.y === 50).toBe(true);
  });
});

describe("offset per end", () => {
  it("matches a single number when both are equal, and differs per end otherwise", () => {
    const input = { source: { x: 0, y: 0 }, sourceSide: "right", target: { x: -50, y: 100 }, targetSide: "left" } as const;
    expect(stepRoute({ ...input, offset: { source: 30, target: 30 } })).toEqual(stepRoute({ ...input, offset: 30 }));
    const points = stepRoute({ ...input, offset: { source: 10, target: 60 } }).points;
    expect(points[1]).toEqual({ x: 10, y: 0 });
    expect(points.at(-2)).toEqual({ x: -110, y: 100 });
    expect(smoothStepGeometry({ ...input, offset: { source: 10, target: 60 } }).length).toBeGreaterThan(0);
  });
});

describe("spacing helpers", () => {
  it("spreads evenly and never past the padding", () => {
    expect(spreadAlong(4, 100, { gap: null, padding: 10 })).toEqual([20, 40, 60, 80]);
    expect(spreadAlong(3, 100, { gap: 12, padding: 8 })).toEqual([38, 50, 62]);
    const tight = spreadAlong(10, 40, { gap: 20, padding: 8 });
    expect(tight[0]).toBeCloseTo(8);
    expect(tight[9]).toBeCloseTo(32);
  });

  it("moves inner segments only, to the left of travel", () => {
    const z = [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 80 }, { x: 100, y: 80 }];
    expect(shiftInterior(z, 10)).toEqual([{ x: 0, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 80 }, { x: 100, y: 80 }]);
    expect(slideDirection("right", "source")).toBe(-1);
    expect(slideDirection("left", "target")).toBe(-1);
    expect(slideDirection("bottom", "source")).toBe(1);
  });

  it("is off unless something is set, and compares by value", () => {
    expect(spacingOptions({})).toBeNull();
    expect(spacingOptions({ parallel: 0, distribute: false })).toBeNull();
    expect(sameSpacing(spacingOptions({ distribute: true }), spacingOptions({ distribute: {} }))).toBe(true);
    expect(sameSpacing(spacingOptions({ parallel: 10 }), spacingOptions({ parallel: 12 }))).toBe(false);
  });
});

describe("clearRoute", () => {
  const source = { x: 100, y: 25, side: "right" as const };
  const target = { x: 500, y: 25, side: "left" as const };
  const base = simplifyOrthogonal(stepRoute({ source, sourceSide: "right", target, targetSide: "left" }).points);
  const own: Box[] = [{ x0: 0, y0: 0, x1: 100, y1: 50 }, { x0: 500, y0: 0, x1: 600, y1: 50 }];
  const run = (nodes: Box[], clearance = 15) =>
    clearRoute({ source, target, sourceOffset: 20, targetOffset: 20, clearance, base, own, nodesIn: (a) => nodes.filter((b) => b.x0 <= a.x1 && b.x1 >= a.x0 && b.y0 <= a.y1 && b.y1 >= a.y0) });
  const distance = (points: readonly { x: number; y: number }[], b: Box) => {
    let best = Infinity;
    for (let i = 1; i < points.length; i++) {
      const p = points[i - 1]!;
      const q = points[i]!;
      const dx = Math.max(b.x0 - Math.max(p.x, q.x), Math.min(p.x, q.x) - b.x1, 0);
      const dy = Math.max(b.y0 - Math.max(p.y, q.y), Math.min(p.y, q.y) - b.y1, 0);
      best = Math.min(best, Math.max(dx, dy));
    }
    return best;
  };

  it("keeps the ordinary route while it is clear", () => {
    expect(run([]).points).toBeNull();
    expect(run([{ x0: 200, y0: 60, x1: 300, y1: 100 }]).points).toBeNull();
  });

  it("goes around one node, and around several", () => {
    const one: Box = { x0: 250, y0: 0, x1: 350, y1: 50 };
    const points = run([one]).points!;
    expect(points[0]).toMatchObject({ x: 100, y: 25 });
    expect(points.at(-1)).toMatchObject({ x: 500, y: 25 });
    expect(distance(points, one)).toBeGreaterThanOrEqual(15);
    for (let i = 1; i < points.length; i++) expect(points[i]!.x === points[i - 1]!.x || points[i]!.y === points[i - 1]!.y).toBe(true);

    const wall: Box[] = [one, { x0: 200, y0: -120, x1: 300, y1: -30 }, { x0: 260, y0: 70, x1: 420, y1: 160 }];
    const around = run(wall, 8).points!;
    for (const b of wall) expect(distance(around, b)).toBeGreaterThanOrEqual(7.99);
  });

  it("squeezes through a gap smaller than the clearance instead of giving up", () => {
    const close: Box = { x0: 112, y0: -40, x1: 180, y1: 90 };
    const points = run([close], 20).points!;
    expect(distance(points, close)).toBeGreaterThan(0);
  });
});
