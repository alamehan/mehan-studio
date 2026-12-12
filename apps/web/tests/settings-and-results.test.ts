/** Settings survive any stored shape, and the Result step's files are well formed. */
import type { EpisodeWordMap } from "@mehan-studio/schema";
import { describe, expect, it } from "vitest";
import { normalizeSettings, RECOMMENDED_SETTINGS } from "../src/settings/studioSettings.js";
import { buildSrt, buildVtt, qualityScore, subtitleCues } from "../src/tabs/resultFiles.js";

const word = (index: number, display: string, startSec: number, endSec: number) => ({ index, display, normalized: display.toLowerCase(), startSec, endSec });
const WORD_MAP = {
  episodeSlug: "t",
  totalDurationSec: 6,
  beats: [
    { beatId: "b01", startSec: 0, endSec: 2, words: [word(0, "Bread", 0, 0.4), word(1, "rises", 0.45, 0.9), word(2, "slowly.", 2.0, 2.5)] },
    { beatId: "b02", startSec: 3, endSec: 6, words: [word(3, "Warmth", 3.1, 3.6), word(4, "helps.", 3.65, 4.2)] },
  ],
} as unknown as EpisodeWordMap;

describe("settings", () => {
  it("restores the recommended settings from nothing or junk", () => {
    expect(normalizeSettings(undefined)).toEqual(RECOMMENDED_SETTINGS);
    expect(normalizeSettings("x")).toEqual(RECOMMENDED_SETTINGS);
    expect(RECOMMENDED_SETTINGS.defaults.fps).toBe(30);
  });

  it("keeps valid choices and clamps or drops the rest", () => {
    const s = normalizeSettings({
      defaults: { aspect: "16:9", length: "forever", fps: 60 },
      brand: { captionPresetId: "comic", watermark: { kind: "text", text: "@me", sizePct: 99, position: "zz" }, caption: { textCss: "red; x{}" } },
    });
    expect(s.defaults.aspect).toBe("16:9");
    expect(s.defaults.length).toBe(RECOMMENDED_SETTINGS.defaults.length);
    expect(s.defaults.fps).toBe(60);
    expect(s.brand.captionPresetId).toBe("comic");
    expect(s.brand.watermark.kind).toBe("text");
    expect(s.brand.watermark.sizePct).toBeLessThanOrEqual(30);
    expect(s.brand.watermark.position).toBe(RECOMMENDED_SETTINGS.brand.watermark.position);
    expect(s.brand.caption.textCss).not.toContain(";");
  });
});

describe("result files", () => {
  it("splits subtitles at pauses and beats", () => {
    expect(subtitleCues(WORD_MAP).map((c) => c.text)).toEqual(["Bread rises", "slowly.", "Warmth helps."]);
  });

  it("writes SRT and WebVTT timestamps", () => {
    expect(buildSrt(WORD_MAP)).toBe("1\n00:00:00,000 --> 00:00:00,900\nBread rises\n\n2\n00:00:02,000 --> 00:00:02,500\nslowly.\n\n3\n00:00:03,100 --> 00:00:04,200\nWarmth helps.\n");
    expect(buildVtt(WORD_MAP).startsWith("WEBVTT\n\n00:00:00.000 --> 00:00:00.900\nBread rises\n")).toBe(true);
  });

  it("scores from checks and stand-ins, within 0–100", () => {
    expect(qualityScore(0, 0, 0)).toBe(100);
    expect(qualityScore(1, 2, 1)).toBe(72);
    expect(qualityScore(9, 9, 9)).toBe(0);
  });
});
