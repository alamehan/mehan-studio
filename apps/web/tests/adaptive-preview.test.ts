import { describe, expect, it } from "vitest";
import { PreviewResolutionGovernor, previewSize } from "../src/viewport/adaptivePreview.js";

const feed = (g: PreviewResolutionGovernor, ms: number, n: number) => {
  let changed = 0;
  for (let i = 0; i < n; i += 1) if (g.record(ms)) changed += 1;
  return changed;
};

describe("adaptive preview", () => {
  it("keeps the aspect and even pixel sizes at any scale", () => {
    expect(previewSize("16:9", 1)).toEqual([960, 540]);
    expect(previewSize("9:16", 0.6)).toEqual([324, 576]);
    for (const s of [0.5, 0.63, 0.8, 1]) {
      const [w, h] = previewSize("16:9", s);
      expect(w % 2).toBe(0);
      expect(h % 2).toBe(0);
      expect(w / h).toBeCloseTo(16 / 9, 1);
    }
  });

  it("steps down on a slow device and never below the floor", () => {
    const g = new PreviewResolutionGovernor({ maxScale: 1, window: 10 });
    feed(g, 80, 100);
    expect(g.scale).toBe(0.5);
  });

  it("steps back up with headroom, but never above the device profile", () => {
    const g = new PreviewResolutionGovernor({ maxScale: 0.8, window: 10 });
    feed(g, 80, 30);
    expect(g.scale).toBeLessThan(0.8);
    feed(g, 8, 200);
    expect(g.scale).toBe(0.8);
  });

  it("holds steady in the comfortable band (no oscillation)", () => {
    const g = new PreviewResolutionGovernor({ maxScale: 1, window: 10 });
    expect(feed(g, 30, 200)).toBe(0);
    expect(g.scale).toBe(1);
  });
});
