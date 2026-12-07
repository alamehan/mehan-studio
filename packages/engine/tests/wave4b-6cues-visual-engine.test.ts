import { MaterialRoleSchema, SceneDocumentV1Schema } from "@mehan-studio/schema";
import {
  BUILTIN_STYLE_PACKS,
  getHandDrawnHatchTexture,
  getProceduralSurfaceMaps,
  getSkyBackdropTexture,
} from "@mehan-studio/styles";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  computeCaptionChunks,
  DisposablePool,
  easeDirector,
  evaluateAction3Phase,
  evaluateBlink01,
  evaluateCameraAt,
  evaluateClayDropAt,
  evaluateVisemeShape,
  getOrParseCatalogGlbTemplate,
  MehanRig,
  type ParsedGlbTemplate,
  solveScenePlacements,
  squashStretchScale,
} from "../src/index.js";

describe("Wave 4B — 6-Cues Visual Craft Engine (`animation_director` 3D & 2D Parity)", () => {
  it("synthesizes seamless Triplanar/Box UVs on every cleanroom `.glb` template primitive", () => {
    for (const assetId of [
      "wooden-workbench",
      "aqua-regia-jar",
      "coastal-lighthouse",
      "wooden-sailboat",
    ]) {
      const tpl = getOrParseCatalogGlbTemplate(assetId);
      expect(tpl).toBeDefined();
      let primCount = 0;
      const walk = (nodes: ParsedGlbTemplate["rootNodes"]) => {
        for (const n of nodes) {
          for (const p of n.primitives) {
            primCount += 1;
            expect(p.uvs).not.toBeNull();
            expect(p.uvs!.length).toBe((p.positions.length / 3) * 2);
          }
          walk(n.children);
        }
      };
      walk(tpl!.rootNodes);
      expect(primCount).toBeGreaterThan(0);
    }
  });

  it("generates cached non-flat 3-octave procedural surface maps, pen hatching, and 4-stop sky gradients", () => {
    for (const role of MaterialRoleSchema.options) {
      const a = getProceduralSurfaceMaps(role, "realistic");
      const b = getProceduralSurfaceMaps(role, "realistic");
      expect(a).toBe(b); // Module singleton cache: 0 duplicate GPU texture allocations

      const raw = a.albedoMap.image.data as Uint8Array;
      let minR = 255;
      let maxR = 0;
      for (let i = 0; i < raw.length; i += 4) {
        const r = raw[i]!;
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
      }
      expect(maxR - minR).toBeGreaterThan(8);
    }

    const hatch = getHandDrawnHatchTexture();
    const hatchBytes = hatch.image.data as Uint8Array;
    let inkedPx = 0;
    for (let i = 0; i < hatchBytes.length; i += 4) {
      if (hatchBytes[i]! < 240) inkedPx += 1;
    }
    expect(inkedPx).toBeGreaterThan(2000);

    const sky = getSkyBackdropTexture("golden_hour", 0.3, "illustrated");
    expect(sky.texture.image.height).toBe(192);
    expect(sky.horizonColor.r).toBeGreaterThan(sky.zenithColor.r);
  });

  it("enforces 12-Principles kinematics: anticipation wind-up, overshoot settle, volume-preserving squash-stretch & visemes", () => {
    // 14% reverse anticipation wind-up at t = 0.08s, >1.0 overshoot around t = 0.34s, ~1.0 settled at t = 1.2s
    expect(evaluateAction3Phase(0.09, 0)).toBeLessThan(-0.05);
    expect(evaluateAction3Phase(0.34, 0)).toBeGreaterThan(1.03);
    expect(Math.abs(evaluateAction3Phase(1.2, 0) - 1.0)).toBeLessThan(0.01);

    const ss = squashStretchScale(0.76);
    expect(ss.scaleY * ss.scaleXZ * ss.scaleXZ).toBeCloseTo(1.0, 5);

    const dropAir = evaluateClayDropAt(0.15, 0, true);
    expect(dropAir.scaleY).toBeGreaterThan(dropAir.scaleXZ); // Stretched vertically while falling
    const dropSquash = evaluateClayDropAt(0.31, 0, true);
    expect(dropSquash.scaleY).toBeLessThan(0.88);
    expect(dropSquash.scaleXZ).toBeGreaterThan(1.06); // Squashed horizontally on landing

    // Distinct mouth viseme shapes for rounded "O", wide "E", and bilabial "M"
    const visO = evaluateVisemeShape(0.8, 0.0, "ooo");
    const visE = evaluateVisemeShape(0.8, 0.0, "eee");
    const visM = evaluateVisemeShape(0.8, 0.0, "mmm");
    expect(visE.widthScale).toBeGreaterThan(visO.widthScale);
    expect(visO.jawRad).toBeGreaterThan(visM.jawRad);

    // Deterministic irregular blink closes (`> 0.7`) at least once within a 4.5s window and stays open (`0`) most frames
    let openFrames = 0;
    let blinkPeak = 0;
    for (let f = 0; f < 270; f += 1) {
      const b = evaluateBlink01(f / 60, 1940);
      if (b === 0) openFrames += 1;
      if (b > blinkPeak) blinkPeak = b;
    }
    expect(openFrames).toBeGreaterThan(240);
    expect(blinkPeak).toBeGreaterThan(0.75);
    expect(easeDirector(0.5, "outBack")).toBeGreaterThan(1.0);
  });

  it("evaluates MehanRig v2 across all 5 StylePacks with pupil tracking, contact shadow & speaker-gated visemes", () => {
    expect(BUILTIN_STYLE_PACKS).toHaveLength(5);
    for (const stylePack of BUILTIN_STYLE_PACKS) {
      const pool = new DisposablePool();
      const rig = new MehanRig({
        actorId: "lead",
        costumeId: "maritime-parka",
        bodyBuild: "regular",
        seed: 1822,
        stylePack,
        pool,
      });

      rig.evaluateAt({
        timeSec: 1.4,
        activeClip: "point_camera",
        clipLocalSec: 0.35,
        isSpeakingThisActor: false,
        speechRms01: 0.9,
        lookAtWorldPos: new THREE.Vector3(1.5, 1.5, 2.0),
      });
      expect(rig.jaw.rotation.x).toBe(0);

      rig.evaluateAt({
        timeSec: 1.4,
        activeClip: "point_camera",
        clipLocalSec: 0.35,
        isSpeakingThisActor: true,
        speechRms01: 0.85,
        activeWordText: "horizon",
        lookAtWorldPos: new THREE.Vector3(1.5, 1.5, 2.0),
      });
      expect(rig.jaw.rotation.x).toBeGreaterThan(0.05);
      pool.disposeAll();
    }
  });

  it("narrows default preset FOV to 34 deg and applies continuous one-way shot push-in without reversal", () => {
    const scene = SceneDocumentV1Schema.parse({
      schemaVersion: 1,
      episodeSlug: "cam-test",
      episodeLang: "en",
      storyGenre: "fiction",
      canvasFormat: "9:16",
      styleId: "illustrated-2d",
      seed: 42,
      environment: { builder: "coastal_water", lightMood: "golden_hour", timeOfDay01: 0.3 },
      cast: [
        {
          id: "keeper",
          costumeId: "maritime-parka",
          initialPlacement: { mode: "ground", x: 0, z: 0, yawDeg: 0 },
        },
      ],
      props: [],
      beats: [{ id: "b01", speaker: "actor:keeper", rawScript: "Hello harbor dawn." }],
      cameraTrack: [
        {
          id: "c1",
          at: { kind: "sec", sec: 0 },
          framing: { kind: "preset", shot: "medium_two_shot", subjectId: "keeper" },
          shakePreset: "none",
        },
      ],
      music: { stemPackId: "storybook-warm-01" },
    });
    const wordMap = {
      schemaVersion: 1 as const,
      episodeSlug: "cam-test",
      totalDurationSec: 6,
      beats: [{ beatId: "b01", speaker: "actor:keeper", startSec: 0, endSec: 6, words: [] }],
    };
    const layout = solveScenePlacements(scene);

    const p0 = evaluateCameraAt({ scene, wordMap, layout, timeSec: 0.2 });
    const pMid = evaluateCameraAt({ scene, wordMap, layout, timeSec: 2.5 });
    const pLate = evaluateCameraAt({ scene, wordMap, layout, timeSec: 4.8 });

    expect(p0.fovDeg).toBe(34);
    const d0 = p0.position.distanceTo(p0.target);
    const dMid = pMid.position.distanceTo(pMid.target);
    const dLate = pLate.position.distanceTo(pLate.target);
    expect(dMid).toBeLessThan(d0);
    expect(dLate).toBeLessThan(dMid);
  });

  it("preserves multi-space [[Display|Spoken]] tokens in CaptionPillChunk.lineWords and wraps ±180 deg MehanRig gaze without backward snap", () => {
    const chunks = computeCaptionChunks(
      {
        schemaVersion: 1,
        episodeSlug: "caption-multiword-test",
        totalDurationSec: 2.0,
        beats: [
          {
            beatId: "b01",
            speaker: "narrator",
            startSec: 0,
            endSec: 2.0,
            words: [
              {
                index: 0,
                display: "Mix",
                spoken: "mix",
                spokenWordCount: 1,
                startSec: 0.0,
                endSec: 0.4,
              },
              {
                index: 1,
                display: "HCl : HNO3",
                spoken: "hydrochloric and nitric acid",
                spokenWordCount: 4,
                startSec: 0.4,
                endSec: 1.4,
              },
              {
                index: 2,
                display: "carefully.",
                spoken: "carefully",
                spokenWordCount: 1,
                startSec: 1.4,
                endSec: 1.9,
              },
            ],
          },
        ],
      },
      { canvasFormat: "9:16" },
    );
    expect(chunks.length).toBeGreaterThanOrEqual(1);
    const flatLineWords = chunks.flatMap((c) => (c.lineWords ?? []).flat());
    expect(flatLineWords.map((w) => w.display)).toEqual(["Mix", "HCl : HNO3", "carefully."]);

    const pool = new DisposablePool();
    const rig = new MehanRig({
      actorId: "turned-actor",
      costumeId: "lab-coat",
      bodyBuild: "regular",
      seed: 99,
      stylePack: BUILTIN_STYLE_PACKS[0]!,
      pool,
    });
    // Actor rotated 180 deg facing -Z looking at a target along -Z -> neck yaw should stay ~0 (never snap backward)
    rig.root.rotation.y = Math.PI;
    rig.evaluateAt({
      timeSec: 1.0,
      activeClip: "idle_breathe",
      clipLocalSec: 1.0,
      isSpeakingThisActor: false,
      speechRms01: 0,
      lookAtWorldPos: new THREE.Vector3(0, 1.55, -2.5),
    });
    expect(Math.abs(rig.neck.rotation.y)).toBeLessThan(0.12);
    pool.disposeAll();
  });
});
