import { describe, expect, it } from "vitest";
import { parseColor, withAlpha } from "thoth-flow";

describe("parseColor", () => {
  it("reads hex colours as 0..1 channels", () => {
    const [r, g, b, a] = parseColor("#ff0000");
    expect([r, g, b, a]).toEqual([1, 0, 0, 1]);
  });
  it("replaces alpha", () => {
    expect(withAlpha(parseColor("#000000"), 0.5)[3]).toBe(0.5);
  });
});
