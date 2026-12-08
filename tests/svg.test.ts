import { describe, expect, it } from "vitest";
import { polylineToSvg } from "../src/core/svg";

const points = new Float32Array([0, 0, 100, 0, 100, 50]);

describe("edge SVG export", () => {
  it("writes stroke-dasharray with butt caps for dashed edges", () => {
    const svg = polylineToSvg(points, [0, 0, 0, 1], 1.5, [6, 4]);
    expect(svg).toContain('stroke-dasharray="6 4"');
    expect(svg).not.toContain("stroke-linecap");
  });

  it("keeps round caps for solid edges", () => {
    const svg = polylineToSvg(points, [0, 0, 0, 1], 1.5);
    expect(svg).not.toContain("stroke-dasharray");
    expect(svg).toContain('stroke-linecap="round"');
  });
});
