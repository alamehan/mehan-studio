import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  computeSceneSha256,
  LockedPathError,
  patchSceneDocument,
  SceneConflictError,
  type SceneDocumentV1,
  SceneDocumentV1Schema,
  sha256Utf8Hex,
} from "../src/index.js";

function createValidBaseScene(): SceneDocumentV1 {
  return SceneDocumentV1Schema.parse({
    schemaVersion: 1,
    episodeSlug: "nobel-jar",
    episodeLang: "en",
    storyGenre: "factual",
    canvasFormat: "9:16",
    durationMode: "standard",
    styleId: "cinema-3d",
    seed: 42,
    sources: [
      {
        claim: "George de Hevesy dissolved Max von Laue and James Franck's Nobel medals in aqua regia in 1940.",
        title: "Nobel Prize Official Archive",
        urlOrCitation: "https://www.nobelprize.org/prizes/uncategorized/the-nobel-medals-and-the-nazi-occupation/",
      },
      {
        claim: "Gold precipitated back out after WWII and the medals were recast by the Nobel Foundation in 1952.",
        title: "Royal Society of Chemistry — Aqua Regia",
        urlOrCitation: "https://www.rsc.org/",
      },
    ],
    environment: {
      builder: "interior_room",
      lightMood: "tense_lab",
    },
    cast: [
      {
        id: "hevesy",
        costumeId: "lab-coat-1940",
        initialPlacement: { mode: "ground", x: 0, z: 0, yawDeg: 15 },
      },
    ],
    props: [
      {
        id: "acid-jar",
        source: { type: "parametric", modulePath: "props/aqua-regia-jar.ts" },
        placement: { mode: "hold", actorId: "hevesy", hand: "right" },
      },
    ],
    beats: [
      {
        id: "b01",
        speaker: "actor:hevesy",
        rawScript: "When Nazi troops marched into Copenhagen, hiding gold was a death sentence.",
        actions: [
          {
            at: { kind: "word", beatId: "b01", wordIndex: 0, offsetSec: 0 },
            actorId: "hevesy",
            clip: "anxious_glance",
          },
        ],
      },
    ],
    cameraTrack: [
      {
        id: "cam-01",
        at: { kind: "word", beatId: "b01", wordIndex: 0, offsetSec: 0 },
        framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "hevesy" },
      },
    ],
    music: {
      stemPackId: "acoustic-tension-01",
    },
  });
}

describe("@mehan-studio/schema — SceneDocumentV1 SuperRefine & Optimistic Patcher", () => {
  it("rejects unknown speaker actors, unknown camera beatIds, and empty narrative beats while allowing simulation_take", () => {
    const base = createValidBaseScene();

    // Unknown actor speaker
    expect(() =>
      SceneDocumentV1Schema.parse({
        ...base,
        beats: [{ ...base.beats[0]!, speaker: "actor:ghost" }],
      }),
    ).toThrow(/Unknown speaker actor:ghost/);

    // Unknown beatId in cameraTrack
    expect(() =>
      SceneDocumentV1Schema.parse({
        ...base,
        cameraTrack: [
          {
            id: "cam-bad",
            at: { kind: "word", beatId: "b99", wordIndex: 0, offsetSec: 0 },
            framing: { kind: "preset", shot: "top_down", subjectId: "hevesy" },
          },
        ],
      }),
    ).toThrow(/Unknown beatId 'b99'/);

    // 0-beat simulation_take episode with kind:"sec" camera anchors and bakedTracks passes cleanly!
    const simTake = SceneDocumentV1Schema.parse({
      schemaVersion: 1,
      episodeSlug: "rage-bridge-jump",
      storyGenre: "simulation_take",
      styleId: "whitebox-lab",
      seed: 7,
      environment: { builder: "whitebox_arena", lightMood: "studio_bright" },
      bakedTracks: [
        {
          id: "stunt-01",
          binPath: "takes/stunt-01.f32.bin",
          startAt: { kind: "sec", sec: 0 },
        },
      ],
      beats: [],
      cameraTrack: [
        {
          id: "cam-chase",
          at: { kind: "sec", sec: 0 },
          framing: { kind: "manual", position: [4, 2.2, 8], target: [0, 1, 0], fovDeg: 45 },
        },
      ],
      music: { stemPackId: "kinetic-pulse-01" },
    });
    expect(simTake.storyGenre).toBe("simulation_take");
    expect(simTake.beats).toHaveLength(0);
  });

  it("enforces baseSha256 optimistic locking (SceneConflictError), matches node:crypto SHA-256 bit-for-bit, and protects userLockedPaths", () => {
    const sampleVector = "Mehan Studio — Isomorphic SHA-256 Vector 1234567890 🚀";
    expect(sha256Utf8Hex(sampleVector)).toBe(
      createHash("sha256").update(sampleVector, "utf8").digest("hex"),
    );

    const initial = createValidBaseScene();
    const initialSha = computeSceneSha256(initial);

    // 1. User drags camera gizmo in Studio -> locks `cameraTrack.0.framing`
    const gizmoDragged = patchSceneDocument(
      initial,
      [
        {
          path: "cameraTrack[0].framing",
          value: { kind: "manual", position: [1.2, 1.65, 2.4], target: [0, 1.5, 0], fovDeg: 35 },
          lockPath: true,
        },
      ],
      { baseSha256: initialSha },
    );

    expect(gizmoDragged.document.userLockedPaths).toContain("cameraTrack.0.framing");
    expect(gizmoDragged.nextSha256).not.toBe(initialSha);

    // 2. Concurrent CLI patch using stale `initialSha` fails with SceneConflictError (HTTP 409)
    expect(() =>
      patchSceneDocument(
        gizmoDragged.document,
        [{ path: "environment.lightMood", value: "dusk" }],
        { baseSha256: initialSha },
      ),
    ).toThrow(SceneConflictError);

    // 3. AI patch attempting to overwrite locked `cameraTrack.0.framing` fails with LockedPathError
    expect(() =>
      patchSceneDocument(
        gizmoDragged.document,
        [
          {
            path: "cameraTrack.0.framing.fovDeg",
            value: 60,
          },
        ],
        { baseSha256: gizmoDragged.nextSha256 },
      ),
    ).toThrow(LockedPathError);

    // 4. Explicit `--unlock` succeeds cleanly and clears the lock
    const unlocked = patchSceneDocument(
      gizmoDragged.document,
      [{ path: "cameraTrack.0.framing.fovDeg", value: 50 }],
      { baseSha256: gizmoDragged.nextSha256, unlock: true },
    );
    expect(unlocked.document.userLockedPaths).toEqual([]);
  });
});
