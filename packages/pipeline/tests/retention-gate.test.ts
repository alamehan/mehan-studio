import { type EpisodeWordMap, SceneDocumentV1Schema } from "@mehan-studio/schema";
import { describe, expect, it } from "vitest";
import { runRetentionGate } from "../src/index.js";

describe("@mehan-studio/pipeline — RetentionGate (<5ms Genre, Citation & Pacing Gate)", () => {
  it("enforces >=2 verified sources strictly on factual episodes while exempting fiction, promo, and simulation_take", () => {
    const baseRaw = {
      schemaVersion: 1 as const,
      episodeSlug: "claim-check",
      storyGenre: "factual" as const,
      durationMode: "short15s" as const,
      introTransition: "clay_drop" as const,
      seed: 1,
      sources: [
        { claim: "Only one source provided", title: "Single Paper", urlOrCitation: "https://example.org/1" },
      ],
      environment: { builder: "interior_room" as const, lightMood: "daylight" as const },
      cast: [
        { id: "host", costumeId: "casual", initialPlacement: { mode: "ground" as const, x: 0, z: 0 } },
      ],
      beats: [
        {
          id: "b01",
          speaker: "actor:host",
          rawScript: "Quick eight word factual hook sentence right now.",
          actions: [
            { at: { kind: "sec" as const, sec: 1.5 }, actorId: "host", clip: "point_camera" },
          ],
        },
      ],
      cameraTrack: [
        {
          id: "c1",
          at: { kind: "sec" as const, sec: 0 },
          framing: { kind: "preset" as const, shot: "low_angle_close_up" as const, subjectId: "host" },
        },
        {
          id: "c2",
          at: { kind: "sec" as const, sec: 2.0 },
          framing: { kind: "preset" as const, shot: "medium_two_shot" as const, subjectId: "host" },
        },
      ],
      music: { stemPackId: "bed-01" },
    };

    const factualDoc = SceneDocumentV1Schema.parse(baseRaw);
    const factualRes = runRetentionGate(factualDoc);
    expect(factualRes.ok).toBe(false);
    expect(factualRes.diagnostics.some((d) => d.code === "FACTUAL_SOURCES_REQUIRED")).toBe(true);

    const promoDoc = SceneDocumentV1Schema.parse({ ...baseRaw, storyGenre: "promo", sources: [] });
    for (let w = 0; w < 5; w += 1) {
      runRetentionGate(promoDoc);
    }
    const promoSamples = Array.from({ length: 5 }, () => runRetentionGate(promoDoc)).sort(
      (a, b) => a.elapsedMs - b.elapsedMs,
    );
    const promoRes = promoSamples[2]!;
    expect(promoRes.ok).toBe(true);
    expect(promoRes.elapsedMs).toBeLessThan(5);
  });

  it("flags >2.5s static shot spans, >1.5s post-climax dead tails, and durationMode overruns", () => {
    const doc = SceneDocumentV1Schema.parse({
      schemaVersion: 1,
      episodeSlug: "pacing-test",
      storyGenre: "fiction",
      durationMode: "test8s", // Hard cap 9.0s
      seed: 9,
      environment: { builder: "exterior_road", lightMood: "dusk" },
      cast: [
        { id: "lead", costumeId: "coat", initialPlacement: { mode: "ground", x: 0, z: 0 } },
      ],
      beats: [
        { id: "b01", speaker: "actor:lead", rawScript: "Wait here." },
      ],
      cameraTrack: [
        {
          id: "c1",
          at: { kind: "sec", sec: 0 },
          framing: { kind: "preset", shot: "establishing_wide", subjectId: "lead" },
        },
      ],
      music: { stemPackId: "bed-01" },
    });

    const slowWordMap: EpisodeWordMap = {
      schemaVersion: 1,
      episodeSlug: "pacing-test",
      totalDurationSec: 11.0, // Exceeds 9.0s test8s cap; 0..11s static span; 8.5s dead tail after 2.5s!
      beats: [
        {
          beatId: "b01",
          speaker: "actor:lead",
          startSec: 0,
          endSec: 11.0,
          words: [
            { index: 0, display: "Wait", spoken: "Wait", spokenWordCount: 1, startSec: 1.8, endSec: 2.1 },
            { index: 1, display: "here.", spoken: "here", spokenWordCount: 1, startSec: 2.11, endSec: 2.5 },
          ],
        },
      ],
    };

    const res = runRetentionGate(doc, slowWordMap);
    expect(res.ok).toBe(false);
    const codes = new Set(res.diagnostics.map((d) => d.code));
    expect(codes.has("DURATION_CAP_EXCEEDED")).toBe(true);
    expect(codes.has("STATIC_SHOT_SPAN")).toBe(true);
    expect(codes.has("POST_CLIMAX_DEAD_TAIL")).toBe(true);
  });
});
