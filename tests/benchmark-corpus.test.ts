import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { WorldKitV1Schema } from "@mehan-studio/schema";
import { describe, expect, it } from "vitest";
import { GOLD_REFERENCE_BAND } from "../packages/pipeline/src/qa/FilmPixelMetrics.js";

interface CorpusBrief {
  id: string;
  ideaEn: string;
  ideaId: string;
  aspect: "16:9" | "9:16" | "1:1";
  expect: {
    setting: "indoor" | "outdoor" | "abstract";
    scale: "macro" | "room" | "street" | "landscape";
    builder: string;
    lightMood: string;
    weather: string;
    keyChallenge: string;
  };
}

const corpus = JSON.parse(readFileSync(resolve(__dirname, "../benchmarks/film-corpus-v1.json"), "utf8")) as {
  version: number;
  briefs: CorpusBrief[];
};

describe("benchmark film corpus v1", () => {
  it("has 8 uniquely named briefs in both languages", () => {
    expect(corpus.briefs).toHaveLength(8);
    expect(new Set(corpus.briefs.map((b) => b.id)).size).toBe(8);
    for (const b of corpus.briefs) {
      expect(b.ideaEn.length).toBeGreaterThan(10);
      expect(b.ideaId.length).toBeGreaterThan(10);
    }
  });

  it("uses only world vocabulary the schema accepts", () => {
    for (const b of corpus.briefs) {
      const parsed = WorldKitV1Schema.safeParse({
        baseBuilder: b.expect.builder,
        lightMood: b.expect.lightMood,
        weather: b.expect.weather,
      });
      expect(parsed.success, `${b.id}: ${parsed.success ? "" : parsed.error.message}`).toBe(true);
    }
  });

  it("stays diverse so improvements cannot overfit one film", () => {
    const distinct = (pick: (b: CorpusBrief) => string) => new Set(corpus.briefs.map(pick)).size;
    expect(distinct((b) => b.aspect)).toBe(3);
    expect(distinct((b) => b.expect.setting)).toBe(3);
    expect(distinct((b) => b.expect.scale)).toBeGreaterThanOrEqual(4);
    expect(distinct((b) => b.expect.lightMood)).toBeGreaterThanOrEqual(6);
    expect(distinct((b) => b.expect.weather)).toBeGreaterThanOrEqual(4);
    expect(corpus.briefs.filter((b) => b.aspect === "16:9").length).toBeGreaterThanOrEqual(4);
  });

  it("keeps every reference film inside the gold band and every pre-P0 render outside it", () => {
    const band = GOLD_REFERENCE_BAND!;
    const metrics = JSON.parse(readFileSync(resolve(__dirname, "../benchmarks/gold-reference-metrics.json"), "utf8")) as {
      reference: Array<Record<string, number | string>>;
      ours_before_p0: Array<Record<string, number | string | string[]>>;
    };
    const inside = (r: Record<string, unknown>) => {
      const within = (v: unknown, [lo, hi]: [number, number]) => typeof v === "number" && v >= lo && v <= hi;
      return (
        within(r.medianMotion, band.medianMotion) &&
        within(r.medianFlatFraction, band.medianFlatFraction) &&
        within(r.medianShotSec, band.medianShotSec) &&
        within(r.crushP95Pct, band.crushP95Pct)
      );
    };
    expect(metrics.reference).toHaveLength(6);
    for (const r of metrics.reference) expect(inside(r), String(r.id)).toBe(true);
    for (const r of metrics.ours_before_p0) expect(inside(r), String(r.id)).toBe(false);
  });

  it("contains no train or railway brief (the showcase film already covers it)", () => {
    for (const b of corpus.briefs) {
      expect(`${b.ideaEn} ${b.ideaId} ${b.expect.builder}`).not.toMatch(/train|locomotive|railway|kereta|rel\b/i);
    }
  });
});
