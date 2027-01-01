import { describe, expect, it } from "vitest";
import { Recorder } from "../src/core/display-list";
import type { ReadyImage } from "../src/core/images";
import { commandsToSvg, polylineToSvg, SvgDefs } from "../src/core/svg";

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

describe("painter paths in SVG", () => {
  const draw = (run: (p: Recorder) => void) => {
    const p = new Recorder();
    run(p);
    return commandsToSvg(p.cmds, 10, 20);
  };

  it("stretches the path to its box but not the stroke", () => {
    const svg = draw((p) => p.path("M0 0H100V100Z", 0, 0, 200, 50, { viewBox: [100, 100], fill: [1, 0, 0, 1], stroke: [0, 0, 0, 1], strokeWidth: 3, fillRule: "evenodd" }));
    expect(svg).toContain("210 20");
    expect(svg).toContain("210 70");
    expect(svg).toContain('stroke-width="3"');
    expect(svg).toContain('fill-rule="evenodd"');
  });

  it("writes only parsed numbers, never the given string", () => {
    const svg = draw((p) => p.path('M0 0L10 10"/><script>', 0, 0, 0, 0, { stroke: [0, 0, 0, 1] }));
    expect(svg).not.toContain("script");
  });

  it("leaves out points that are not numbers", () => {
    const svg = draw((p) => p.polyline([{ x: 0, y: 0 }, { x: NaN, y: 5 }, { x: 10, y: 10 }], { stroke: [0, 0, 0, 1] }));
    expect(svg).toContain("<path");
    expect(svg).not.toContain("NaN");
  });

  it("does not stroke a path that has only a fill", () => {
    expect(draw((p) => p.ellipse(0, 0, 20, 10, { fill: [1, 0, 0, 1] }))).not.toContain("stroke=");
  });
});

describe("painter images in SVG", () => {
  const ready = { bitmap: null as never, width: 40, height: 20, mips: [] } as unknown as ReadyImage;
  const src = "data:image/png;base64,AAAA";

  it("embeds a shared picture once", () => {
    const defs = new SvgDefs({ get: () => ready, hasFailed: () => false });
    const p = new Recorder();
    p.image(src, 0, 0, 40, 40, { fit: "contain" });
    p.image(src, 50, 0, 40, 40, { fit: "cover", radius: 6 });
    expect(commandsToSvg(p.cmds, 0, 0, defs).match(/<use/g)).toHaveLength(2);
    expect(defs.markup().match(/<image/g)).toHaveLength(1);
    expect(defs.markup()).toContain(src);
  });

  it("escapes an address and shows the placeholder of a failed picture", () => {
    const loading = new SvgDefs({ get: () => null, hasFailed: () => false });
    const p = new Recorder();
    p.image('https://example.com/a.png?x="><script>', 0, 0, 10, 10, { placeholder: [1, 0, 0, 1] });
    expect(commandsToSvg(p.cmds, 0, 0, loading)).not.toContain("<script>");
    const failed = new SvgDefs({ get: () => null, hasFailed: () => true });
    const svg = commandsToSvg(p.cmds, 0, 0, failed);
    expect(svg).not.toContain("<image");
    expect(svg).toContain("<path");
  });
});
