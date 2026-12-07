import { type EpisodeWordMap, mapSpokenToDisplaySegments, SceneDocumentV1Schema } from "@mehan-studio/schema";
import { describe, expect, it } from "vitest";
import { runMathSafeZoneLinter } from "../src/index.js";

describe("@mehan-studio/pipeline — MathSafeZoneLinter (<25ms Spatial, Occlusion & Safe-Zone Gate)", () => {
  it("passes a clean 9:16 scene with long agglutinative Indonesian words in <25ms", () => {
    const idScript =
      "Pertanggungjawaban penyelamatan medali emas laboratorium berhasil diselesaikan secara rahasia.";
    const words = mapSpokenToDisplaySegments(idScript, []);

    const wordMap: EpisodeWordMap = {
      schemaVersion: 1,
      episodeSlug: "id-safezone-ok",
      totalDurationSec: 8,
      beats: [
        {
          beatId: "b01",
          speaker: "actor:hevesy",
          startSec: 0,
          endSec: 8,
          words,
        },
      ],
    };

    const cleanScene = SceneDocumentV1Schema.parse({
      schemaVersion: 1,
      episodeSlug: "id-safezone-ok",
      episodeLang: "id",
      storyGenre: "fiction",
      canvasFormat: "9:16",
      seed: 101,
      environment: { builder: "interior_room", lightMood: "tense_lab" },
      cast: [
        {
          id: "hevesy",
          costumeId: "lab-coat-1940",
          initialPlacement: { mode: "ground", x: -0.9, z: 0.4, yawDeg: 10 },
        },
      ],
      props: [
        {
          id: "bench",
          source: { type: "catalog", assetId: "wooden-workbench" },
          placement: { mode: "ground", x: 0.9, z: -1.4 },
        },
        {
          id: "jar",
          source: { type: "catalog", assetId: "aqua-regia-jar" },
          placement: { mode: "surface", targetId: "bench", align: "center" },
        },
      ],
      beats: [{ id: "b01", speaker: "actor:hevesy", rawScript: idScript }],
      cameraTrack: [
        {
          id: "cam-main",
          at: { kind: "sec", sec: 0 },
          framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "hevesy" },
        },
      ],
      music: { stemPackId: "acoustic-tension-01" },
    });

    // Warm-up (>= 5x) + median of 5 samples to isolate OS thread-preemption spikes
    for (let w = 0; w < 5; w += 1) {
      runMathSafeZoneLinter(cleanScene, wordMap);
    }
    const samples = Array.from({ length: 5 }, () => runMathSafeZoneLinter(cleanScene, wordMap)).sort(
      (a, b) => a.elapsedMs - b.elapsedMs,
    );
    const res = samples[2]!;
    expect(res.diagnostics).toEqual([]);
    expect(res.ok).toBe(true);
    expect(res.elapsedMs).toBeLessThan(25);
  });

  it("flags floating props, intersecting props, wall-occluded faces, and 9:16 right-rail caption overflows", () => {
    const longIdScript =
      "Ketidakbertanggungjawaban pengawasan memperlihatkan kebocoran eksperimen laboratorium.";
    const words = mapSpokenToDisplaySegments(longIdScript, []);
    const wordMap: EpisodeWordMap = {
      schemaVersion: 1,
      episodeSlug: "broken-spatial",
      totalDurationSec: 6,
      beats: [{ beatId: "b01", speaker: "actor:hevesy", startSec: 0, endSec: 6, words }],
    };

    const brokenScene = SceneDocumentV1Schema.parse({
      schemaVersion: 1,
      episodeSlug: "broken-spatial",
      episodeLang: "id",
      storyGenre: "fiction",
      canvasFormat: "9:16",
      seed: 55,
      environment: { builder: "interior_room", lightMood: "tense_lab" },
      cast: [
        {
          id: "hevesy",
          costumeId: "lab-coat-1940",
          initialPlacement: { mode: "ground", x: 0, z: 0 },
        },
      ],
      props: [
        {
          // Floating unsupported at y = 1.1m!
          id: "floating-jar",
          source: { type: "catalog", assetId: "aqua-regia-jar" },
          placement: { mode: "manual", position: [1.8, 1.1, 0], rotationDeg: [0, 0, 0], scale: 1 },
        },
        {
          // Intersects directly with actor `hevesy` at (0, 0, 0)!
          id: "colliding-barrel",
          source: { type: "catalog", assetId: "explosive-barrel" },
          placement: { mode: "ground", x: 0.05, z: 0.05 },
        },
      ],
      beats: [{ id: "b01", speaker: "actor:hevesy", rawScript: longIdScript }],
      cameraTrack: [
        {
          // Manual camera placed outside back wall (z = -5.5, wall is at z = -3.7)!
          id: "cam-behind-wall",
          at: { kind: "sec", sec: 0 },
          framing: { kind: "manual", position: [0, 1.6, -5.5], target: [0, 1.6, 0], fovDeg: 40 },
        },
      ],
      music: { stemPackId: "acoustic-tension-01" },
    });

    const res = runMathSafeZoneLinter(brokenScene, wordMap, {
      // Simulate un-clamped wide pill colliding with 9:16 right_action_rail (x=932..1080)
      overrideMaxCaptionInnerWidthPx: 1060,
    });

    expect(res.ok).toBe(false);
    const codes = new Set(res.diagnostics.map((d) => d.code));
    expect(codes.has("FLOATING_OR_SINKING_PROP")).toBe(true);
    expect(codes.has("PROP_INTERSECTION")).toBe(true);
    expect(codes.has("CAMERA_FACE_OCCLUDED")).toBe(true);
    expect(codes.has("CAPTION_SAFE_ZONE_OVERFLOW")).toBe(true);
  });
});
