import { describe, expect, it } from "vitest";
import { bezierGeometry, edgePathGeometry, simpleBezierGeometry, stepGeometry, straightGeometry, type RouteInput } from "thoth-flow";

const input: RouteInput = { source: { x: 0, y: 0 }, sourceSide: "right", target: { x: 200, y: 100 }, targetSide: "left" };

const first = (pts: Float32Array) => [pts[0], pts[1]];
const last = (pts: Float32Array) => [pts[pts.length - 2], pts[pts.length - 1]];

describe("edge path geometry", () => {
  it("starts and ends on the handles for every path type", () => {
    for (const type of ["smoothstep", "step", "straight", "bezier", "simplebezier"] as const) {
      const g = edgePathGeometry(type, input);
      expect(first(g.points)).toEqual([0, 0]);
      expect(last(g.points)).toEqual([200, 100]);
      expect(g.length).toBeGreaterThan(0);
    }
  });

  it("draws a straight edge as one segment with the label in the middle", () => {
    const g = straightGeometry(input);
    expect(g.points.length).toBe(4);
    expect([g.labelX, g.labelY]).toEqual([100, 50]);
    expect(g.length).toBeCloseTo(Math.hypot(200, 100));
  });

  it("puts bezier labels where XY Flow does (the curve at t = 0.5)", () => {
    // XY Flow: source control (100, 0), target control (100, 100) for these handles.
    const g = bezierGeometry(input);
    expect(g.labelX).toBeCloseTo(100);
    expect(g.labelY).toBeCloseTo(50);
    expect(simpleBezierGeometry(input).labelX).toBeCloseTo(100);
  });

  it("flattens curves finely enough to look smooth, but within a bound", () => {
    const segments = bezierGeometry(input).points.length / 2 - 1;
    expect(segments).toBeGreaterThanOrEqual(12);
    expect(segments).toBeLessThanOrEqual(64);
  });

  it("makes step edges from right angles only", () => {
    const pts = stepGeometry(input).points;
    for (let i = 2; i < pts.length; i += 2) {
      const dx = (pts[i] as number) - (pts[i - 2] as number);
      const dy = (pts[i + 1] as number) - (pts[i - 1] as number);
      expect(dx === 0 || dy === 0).toBe(true);
    }
  });

  it("runs straight out of each handle for `offset` before a step path turns", () => {
    const back: RouteInput = { source: { x: 0, y: 0 }, sourceSide: "right", target: { x: -100, y: 200 }, targetSide: "left" };
    const stubEnd = (offset?: number) => {
      const g = stepGeometry(offset === undefined ? back : { ...back, offset });
      return [g.points[2], g.points[3]];
    };
    expect(stubEnd()).toEqual([20, 0]);
    expect(stubEnd(48)).toEqual([48, 0]);
  });
});
