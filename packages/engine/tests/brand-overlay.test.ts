import type { EpisodeWordMap } from "@mehan-studio/schema";
import { describe, expect, it } from "vitest";
import {
  CAPTION_PRESET_IDS,
  CAPTION_PRESETS,
  isWatermarkVisible,
  presetAnchorY,
  type WatermarkSpec,
  watermarkRect,
} from "../src/hud/BrandOverlay.js";
import { computeCaptionChunks, getCanvasSafeZoneSpec } from "../src/hud/CaptionHudLayer.js";

const words = ["Why", "is", "the", "sea", "so", "salty", "today"].map((display, index) => ({
  index,
  display,
  normalized: display.toLowerCase(),
  startSec: index * 0.3,
  endSec: index * 0.3 + 0.25,
}));
const wordMap = {
  episodeSlug: "t",
  totalDurationSec: 30,
  beats: [{ beatId: "b1", startSec: 0, endSec: 2.1, words }],
} as unknown as EpisodeWordMap;

const mark = (over: Partial<WatermarkSpec>): WatermarkSpec => ({
  kind: "text",
  text: "@mehan",
  position: "br",
  sizePct: 4,
  opacityPct: 70,
  display: "always",
  captionAware: true,
  ...over,
});
const measure = (t: string, px: number) => t.length * px * 0.55;

describe("Brand Kit overlays", () => {
  it("ships six caption presets with 1–4 words per caption", () => {
    expect(CAPTION_PRESET_IDS).toHaveLength(6);
    for (const id of CAPTION_PRESET_IDS) {
      const p = CAPTION_PRESETS[id];
      expect(p.id).toBe(id);
      expect(p.maxWords).toBeGreaterThanOrEqual(1);
      expect(p.maxWords).toBeLessThanOrEqual(4);
    }
  });

  it("lays captions out at the preset's position and word count", () => {
    const spec = getCanvasSafeZoneSpec("9:16");
    const comic = CAPTION_PRESETS.comic;
    const chunks = computeCaptionChunks(wordMap, {
      canvasFormat: "9:16",
      maxWordsPerPill: comic.maxWords,
      anchorY: presetAnchorY(comic, spec),
      transformText: (t) => t.toUpperCase(),
    });
    expect(chunks.every((c) => c.words.length <= 2)).toBe(true);
    const mid = chunks[0]!.boundingBoxPx;
    expect(Math.abs(mid.y + mid.height / 2 - spec.heightPx / 2)).toBeLessThanOrEqual(1);
  });

  it("places the watermark in nine positions inside the safe zone", () => {
    const spec = getCanvasSafeZoneSpec("9:16");
    const br = watermarkRect(mark({ position: "br" }), spec, measure);
    const tl = watermarkRect(mark({ position: "tl" }), spec, measure);
    const mc = watermarkRect(mark({ position: "mc" }), spec, measure);
    expect(br.x + br.width).toBeLessThanOrEqual(spec.safeContentRightPx);
    expect(tl.x).toBe(spec.safeContentLeftPx);
    expect(tl.y).toBeGreaterThanOrEqual(140);
    expect(br.y + br.height).toBeLessThanOrEqual(1620);
    expect(Math.abs(mc.x + mc.width / 2 - spec.widthPx / 2)).toBeLessThanOrEqual(1);
  });

  it("shows the mark always, only at the end, or at the start and end", () => {
    expect(isWatermarkVisible(mark({ display: "always" }), 10, 30)).toBe(true);
    expect(isWatermarkVisible(mark({ display: "end" }), 10, 30)).toBe(false);
    expect(isWatermarkVisible(mark({ display: "end" }), 28, 30)).toBe(true);
    expect(isWatermarkVisible(mark({ display: "start-end" }), 1, 30)).toBe(true);
    expect(isWatermarkVisible(mark({ text: "  " }), 10, 30)).toBe(false);
    expect(isWatermarkVisible(mark({ kind: "image" }), 10, 30)).toBe(false);
  });
});
