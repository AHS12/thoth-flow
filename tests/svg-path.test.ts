import { describe, expect, it } from "vitest";
import { dashPath, flattenPath, parsePath, pathData, strokeOutline } from "../src/core/svg-path";
import { encodeShape } from "../src/core/path-store";

/** Winding number of closed polygons around a point, by definition. */
function winding(polygons: readonly (readonly number[])[], x: number, y: number): number {
  let count = 0;
  for (const p of polygons) {
    for (let i = 0; i < p.length; i += 2) {
      const j = (i + 2) % p.length;
      const [x0, y0, x1, y1] = [p[i]!, p[i + 1]!, p[j]!, p[j + 1]!];
      if (y0 <= y === y1 <= y) continue;
      if (x0 + ((y - y0) / (y1 - y0)) * (x1 - x0) < x) count += y1 > y0 ? 1 : -1;
    }
  }
  return count;
}

const ramp = (u: number) => (u <= 0 ? 0 : u < 1 ? 0.5 * u * u : u - 0.5);

/** The fragment shader's `pathArea`, on the encoded data. */
function area(encoded: NonNullable<ReturnType<typeof encodeShape>>, lox: number, loy: number, size: number): number {
  const { data, shape } = encoded;
  const [y0, x1, y1] = [loy - shape.y0, lox - shape.x0 + size, loy - shape.y0 + size];
  const clampBand = (v: number) => Math.max(0, Math.min(shape.bands - 1, Math.floor(v / shape.bandHeight)));
  let sum = 0;
  for (let b = clampBand(y0); b <= clampBand(y1); b++) {
    const first = data[b * 4]!;
    for (let i = 0; i < data[b * 4 + 1]!; i++) {
      const [ex0, ey0, ex1, ey1] = data.subarray((first + i) * 4, (first + i) * 4 + 4) as unknown as [number, number, number, number];
      if (Math.min(ex0, ex1) >= x1) break;
      const top = Math.max(Math.min(ey0, ey1), y0);
      const bottom = Math.min(Math.max(ey0, ey1), y1);
      if (bottom <= top) continue;
      const slope = (ex1 - ex0) / (ey1 - ey0);
      const ua = (x1 - (ex0 + (top - ey0) * slope)) / size;
      const ub = (x1 - (ex0 + (bottom - ey0) * slope)) / size;
      const part = Math.min(ua, ub) >= 1 ? 1 : Math.max(ua, ub) <= 0 ? 0 : Math.abs(ub - ua) < 1e-3 ? Math.max(0, Math.min(1, (ua + ub) / 2)) : (ramp(ub) - ramp(ua)) / (ub - ua);
      sum += (ey1 > ey0 ? 1 : -1) * (bottom - top) * part;
    }
  }
  return sum / size;
}

const polygons = (d: string, sx = 1, sy = 1) => flattenPath(parsePath(d), sx, sy, 0.02).map((s) => s.pts);

describe("parsePath", () => {
  it("reads every command, relative and absolute, with compact numbers", () => {
    expect(pathData(parsePath("M10-5l5.5.5H20V3h-2v-1z"), 1, 1, 0, 0)).toBe("M10 -5L15.5 -4.5L20 -4.5L20 3L18 3L18 2Z");
    expect(pathData(parsePath("m1 1 2 0 0 2"), 1, 1, 0, 0)).toBe("M1 1L3 1L3 3");
    expect(pathData(parsePath("M0 0C0 1 1 1 1 0S2-1 2 0"), 1, 1, 0, 0)).toBe("M0 0C0 1 1 1 1 0C1 -1 2 -1 2 0");
    expect(pathData(parsePath("M0 0Q1 1 2 0T4 0"), 1, 1, 0, 0)).toBe("M0 0Q1 1 2 0Q3 -1 4 0");
  });

  it("turns arcs into curves that stay on the circle, also with packed flags", () => {
    for (const d of ["M0 5A5 5 0 1 1 10 5", "M0 5a5 5 0 1110 0"]) {
      const pts = polygons(d)[0]!;
      for (let i = 0; i < pts.length; i += 2) expect(Math.hypot(pts[i]! - 5, pts[i + 1]! - 5)).toBeCloseTo(5, 1);
      expect(Math.min(...pts.filter((_, i) => i % 2 === 1))).toBeCloseTo(0, 1);
    }
  });

  it("keeps what comes before a mistake, and never fails", () => {
    expect(pathData(parsePath("M0 0L5 5 x L9 9"), 1, 1, 0, 0)).toBe("M0 0L5 5");
    expect(parsePath("").ops).toEqual([]);
    expect(parsePath("L5 5").ops).toEqual([]);
  });

  it("starts again from the first point after Z", () => {
    expect(pathData(parsePath("M1 1h2v2zL9 9"), 1, 1, 0, 0)).toBe("M1 1L3 1L3 3ZM1 1L9 9");
  });
});

describe("encoded shapes", () => {
  const shapes: [string, number[][]][] = [
    ["ellipse", polygons("M0 20A30 20 0 1 1 60 20A30 20 0 1 1 0 20Z")],
    ["self-crossing star", polygons("M30 0L48 57 0 22 60 22 12 57Z")],
    ["rings", polygons("M0 0H60V60H0ZM15 15H45V45H15Z")],
    ["stroke with round joins", strokeOutline(flattenPath(parsePath("M5 5L55 10 10 40 50 55"), 1, 1, 0.02), 7, "round", "round", 0.02)],
    ["closed stroke", strokeOutline(flattenPath(parsePath("M10 10H50V50Z"), 1, 1, 0.02), 6, "miter", "butt", 0.02)],
  ];
  it.each(shapes)("cover the same area as the outline: %s", (_, polys) => {
    const encoded = encodeShape(polys)!;
    const samples = 16;
    for (let py = -3; py < 66; py += 2.5) {
      for (let px = -3; px < 66; px += 2.5) {
        let inside = 0;
        for (let i = 0; i < samples; i++) for (let j = 0; j < samples; j++) inside += winding(polys, px + (i + 0.5) / samples, py + (j + 0.5) / samples);
        expect(Math.abs(area(encoded, px, py, 1) - inside / samples ** 2)).toBeLessThan(0.06);
      }
    }
  });
});

describe("strokeOutline", () => {
  const stroke = (d: string, join: "miter" | "round" | "bevel" = "miter", cap: "butt" | "round" | "square" = "butt") => strokeOutline(flattenPath(parsePath(d), 1, 1, 0.01), 10, join, cap, 0.01);

  it("applies caps and joins", () => {
    expect(winding(stroke("M0 0H50"), -3, 0)).toBe(0);
    expect(winding(stroke("M0 0H50", "miter", "square"), -4, 4)).not.toBe(0);
    expect(winding(stroke("M0 0H50", "miter", "round"), -4, 4)).toBe(0);
    expect(winding(stroke("M0 0H50", "miter", "round"), -4, 0)).not.toBe(0);
    expect(winding(stroke("M0 0H50V50", "miter"), 54, -4)).not.toBe(0);
    expect(winding(stroke("M0 0H50V50", "bevel"), 54, -4)).toBe(0);
    expect(winding(stroke("M0 0H50V50", "round"), 53, -3)).not.toBe(0);
  });

  it("never cancels itself out where it overlaps", () => {
    const polys = stroke("M0 0L40 0 0 3 40 6 0 9Z", "round", "round");
    for (let x = 1; x < 39; x += 3) expect(Math.abs(winding(polys, x, 4))).toBeGreaterThan(0);
  });

  it("cuts dashes around corners", () => {
    const dashes = dashPath(flattenPath(parsePath("M0 0H10V10"), 1, 1, 0.1), [6, 2]);
    expect(dashes.map((d) => d.pts)).toEqual([[0, 0, 6, 0], [8, 0, 10, 0, 10, 4], [10, 6, 10, 10]]);
  });
});
