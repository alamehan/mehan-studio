import { describe, expect, it } from "vitest";
import {
  type EpisodeWordMap,
  formatWordDigest,
  mapSpokenToDisplaySegments,
  resolveTimeAnchor,
  TimeAnchorSchema,
} from "../src/index.js";

describe("@mehan-studio/schema — [[Display|Spoken]] Stitching & Dual TimeAnchor (<2ms)", () => {
  it("collapses [[HCl : HNO3|hydrochloric and nitric acid]] into 1 WordTimingUnit with 0 index drift", () => {
    const rawScript =
      "In [[1940|nineteen forty]], de Hevesy mixed [[HCl : HNO3|hydrochloric and nitric acid]] inside a jar.";

    const alignedSpoken = [
      { word: "In", startSec: 0.0, endSec: 0.14 },
      { word: "nineteen", startSec: 0.15, endSec: 0.42 },
      { word: "forty", startSec: 0.43, endSec: 0.78 },
      { word: "de", startSec: 0.85, endSec: 0.96 },
      { word: "Hevesy", startSec: 0.97, endSec: 1.38 },
      { word: "mixed", startSec: 1.4, endSec: 1.72 },
      { word: "hydrochloric", startSec: 1.75, endSec: 2.25 },
      { word: "and", startSec: 2.26, endSec: 2.38 },
      { word: "nitric", startSec: 2.39, endSec: 2.74 },
      { word: "acid", startSec: 2.75, endSec: 3.12 },
      { word: "inside", startSec: 3.15, endSec: 3.45 },
      { word: "a", startSec: 3.46, endSec: 3.52 },
      { word: "jar", startSec: 3.53, endSec: 3.9 },
    ];

    const units = mapSpokenToDisplaySegments(rawScript, alignedSpoken);
    // Logical units: 0:"In", 1:"1940", 2:"de", 3:"Hevesy", 4:"mixed", 5:"HCl : HNO3", 6:"inside", 7:"a", 8:"jar."
    expect(units).toHaveLength(9);

    const yearUnit = units[1]!;
    expect(yearUnit.display).toBe("1940");
    expect(yearUnit.spokenWordCount).toBe(2);
    expect(yearUnit.startSec).toBeCloseTo(0.15, 4);
    expect(yearUnit.endSec).toBeCloseTo(0.78, 4);

    const acidUnit = units[5]!;
    expect(acidUnit.display).toBe("HCl : HNO3");
    expect(acidUnit.spokenWordCount).toBe(4);
    expect(acidUnit.startSec).toBeCloseTo(1.75, 4);
    expect(acidUnit.endSec).toBeCloseTo(3.12, 4);

    // Downstream index 6 ("inside") stays aligned at 3.15s instead of drifting into "and" (2.26s)!
    expect(units[6]!.display).toBe("inside");
    expect(units[6]!.startSec).toBeCloseTo(3.15, 4);
  });

  it("handles 0-word silent beats, kind:'sec' (0..180s), ±2 token self-healing, and resolves in <2ms", () => {
    const wordMap: EpisodeWordMap = {
      schemaVersion: 1,
      episodeSlug: "nobel-jar",
      totalDurationSec: 45,
      beats: [
        {
          beatId: "b01",
          speaker: "narrator",
          startSec: 0,
          endSec: 2.5,
          words: [], // 0-word dramatic silent beat
        },
        {
          beatId: "b02",
          speaker: "actor:hevesy",
          startSec: 2.5,
          endSec: 6.0,
          words: [
            { index: 0, display: "Hide", spoken: "Hide", spokenWordCount: 1, startSec: 2.5, endSec: 2.8 },
            { index: 1, display: "both", spoken: "both", spokenWordCount: 1, startSec: 2.81, endSec: 3.05 },
            { index: 2, display: "golden", spoken: "golden", spokenWordCount: 1, startSec: 3.06, endSec: 3.4 },
            { index: 3, display: "medals!", spoken: "medals", spokenWordCount: 1, startSec: 3.41, endSec: 3.95 },
          ],
        },
      ],
    };

    // 1. Silent 0-word beat fallback
    const silentRes = resolveTimeAnchor(
      TimeAnchorSchema.parse({ kind: "word", beatId: "b01", wordIndex: 0, offsetSec: 0.5 }),
      wordMap,
    );
    expect(Number.isNaN(silentRes.sec)).toBe(false);
    expect(silentRes.sec).toBeCloseTo(0.5, 4);
    expect(silentRes.warning).toBe("EMPTY_BEAT_ANCHOR");

    // 2. Exact sec anchor (up to 180s)
    const secRes = resolveTimeAnchor(TimeAnchorSchema.parse({ kind: "sec", sec: 142.75 }), wordMap);
    expect(secRes.sec).toBeCloseTo(142.75, 4);
    expect(secRes.warning).toBeUndefined();

    // 3. Self-healing ±2 shift when "both" was inserted before "medals" (old index 2 -> healed index 3)
    const healedRes = resolveTimeAnchor(
      TimeAnchorSchema.parse({
        kind: "word",
        beatId: "b02",
        wordIndex: 2,
        wordToken: "medals",
        offsetSec: 0.1,
      }),
      wordMap,
    );
    expect(healedRes.warning).toBe("TOKEN_SHIFT_HEALED");
    expect(healedRes.healedWordIndex).toBe(3);
    expect(healedRes.sec).toBeCloseTo(3.51, 4);

    // 4. Compact word-digest check (<400 tokens)
    const digest = formatWordDigest(wordMap);
    expect(digest).toContain("[b01 | narrator | 0.00s..2.50s] (silent beat)");
    expect(Math.ceil(Buffer.byteLength(digest, "utf8") / 4)).toBeLessThan(400);

    // 5. Micro-benchmark with mandatory warm-up + median of 5 samples to filter OS context-switch spikes
    const sampleAnchor = TimeAnchorSchema.parse({
      kind: "word",
      beatId: "b02",
      wordIndex: 2,
      wordToken: "medals",
      offsetSec: 0,
    });
    for (let w = 0; w < 200; w += 1) {
      resolveTimeAnchor(sampleAnchor, wordMap);
    }
    const samplesMs: number[] = [];
    for (let s = 0; s < 5; s += 1) {
      const t0 = performance.now();
      for (let i = 0; i < 200; i += 1) {
        resolveTimeAnchor(sampleAnchor, wordMap);
      }
      samplesMs.push(performance.now() - t0);
    }
    samplesMs.sort((a, b) => a - b);
    expect(samplesMs[2]!).toBeLessThan(2.0);
  });
});
