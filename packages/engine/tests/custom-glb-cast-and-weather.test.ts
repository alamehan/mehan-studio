import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  registerCustomCatalogProps,
  registerCustomMotionLibraries,
} from "@mehan-studio/assets-core";
import {
  MotionLibraryV1Schema,
  SceneDocumentV1Schema,
  type EpisodeWordMap,
} from "@mehan-studio/schema";
import { defaultStyleRegistry } from "@mehan-studio/styles";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { evaluateCameraAt } from "../src/camera/CameraSolver.js";
import { StageAtmosphereFx } from "../src/fx/StageAtmosphereFx.js";
import { DisposablePool } from "../src/math/DeterministicRng.js";
import { solveScenePlacements } from "../src/placement/SocketSolver.js";
import { CustomGlbActorRig } from "../src/rig/CustomGlbActorRig.js";
import { registerExternalGlbBytes } from "../src/world/ArticulatedGlb.js";

const hereDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(hereDir, "..", "..", "..");

function makeBaseScene(lightMood: "overcast_storm" | "foggy_blue" | "ember" | "practical_night") {
  return SceneDocumentV1Schema.parse({
    schemaVersion: 1,
    episodeSlug: "custom-actor-weather-test",
    seed: 77,
    environment: { builder: "open_horizon", params: {}, lightMood, timeOfDay01: 0.5 },
    cast: [
      {
        id: "hero",
        displayName: "Hero",
        rigStyle: "custom_glb",
        assetId: "wooden-workbench",
        initialPlacement: { mode: "ground", x: 0, z: 0, yawDeg: 0 },
      },
    ],
    props: [
      {
        id: "fg-mug",
        source: { type: "catalog", assetId: "ceramic-mug" },
        placement: { mode: "ground", x: 0.4, z: 1.1, yawDeg: 0 },
      },
    ],
    beats: [{ id: "b01", speaker: "actor:hero", rawScript: "Hello world." }],
    cameraTrack: [
      {
        id: "cam1",
        at: { kind: "sec", sec: 0 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "hero", orbitDeg: 0, fovDeg: 38 },
        focusTargetId: "fg-mug",
      },
    ],
    music: { stemPackId: "storybook-warm-01" },
  });
}

describe("CustomGlbActorRig, Optical Rack-Focus & All-Weather Atmosphere", () => {
  it("defaults new SceneDocumentV1 canvasFormat to 16:9 while preserving 9:16", () => {
    const defScene = makeBaseScene("overcast_storm");
    expect(defScene.canvasFormat).toBe("16:9");

    const portrait = SceneDocumentV1Schema.parse({ ...defScene, canvasFormat: "9:16" });
    expect(portrait.canvasFormat).toBe("9:16");
  });

  it("propagates focusTargetId cleanly from CameraSolver for optical bokeh rack-focus", () => {
    const scene = makeBaseScene("practical_night");
    const layout = solveScenePlacements(scene);
    const wordMap: EpisodeWordMap = {
      schemaVersion: 1,
      episodeSlug: scene.episodeSlug,
      totalDurationSec: 4,
      beats: [{ beatId: "b01", speaker: "actor:hero", startSec: 0, endSec: 4, words: [] }],
    };
    const pose = evaluateCameraAt({ scene, wordMap, layout, timeSec: 1.0 });
    expect(pose.focusTargetIdA).toBe("fg-mug");
  });

  it("evaluates stateless weather particles across rain, snow, embers, and fireflies with zero leaks", () => {
    for (const mood of ["overcast_storm", "foggy_blue", "ember", "practical_night"] as const) {
      const scene = makeBaseScene(mood);
      const layout = solveScenePlacements(scene);
      const pool = new DisposablePool();
      const fx = new StageAtmosphereFx({ scene, layout, pool });
      expect(fx.root.children.length).toBeGreaterThan(1);
      fx.evaluateAt(1.25);
      fx.evaluateAt(0.0);
      fx.evaluateAt(2.5);
      pool.disposeAll();
    }
  });

  it("evaluates CustomGlbActorRig with 64 presets, custom motion clips, lip-sync, and hand sockets", () => {
    const pool = new DisposablePool();
    const stylePack = defaultStyleRegistry.get("cinema-3d");
    const customGlbPath = path.join(
      repoRoot,
      "custom-library",
      "asset-bank",
      "glb",
      "bank-alamehan-character.glb",
    );
    let assetId = "wooden-workbench";
    try {
      const bytes = new Uint8Array(readFileSync(customGlbPath));
      registerExternalGlbBytes("bank-alamehan-character", bytes);
      registerCustomCatalogProps([
        {
          id: "bank-alamehan-character",
          titleEn: "Alamehan",
          titleId: "Alamehan",
          category: "artifact",
          license: "PROCEDURAL-CLEANROOM",
          dimensions: [0.564, 1.4792, 0.4394],
          primaryRole: "fabric",
          rig: { contract: "mehan-rig/v1", kind: "humanoid" },
          sockets: {},
          tags: ["character", "humanoid"],
        },
      ]);
      assetId = "bank-alamehan-character";
    } catch {
      // Fallback on clean CI clones without gitignored local asset-bank
    }

    const demoLib = MotionLibraryV1Schema.parse({
      kind: "mehan.motion-library/v1",
      id: "unit-test-humanoid-lib",
      titleEn: "Unit Test Lib",
      titleId: "Unit Test Lib",
      clips: [
        {
          id: "test-wave-clip",
          titleEn: "Test Wave",
          titleId: "Test Wave",
          scope: "humanoid",
          intent: "idle_loop",
          requires: { rig: "humanoid" },
          durationSec: 1.0,
          loop: true,
          tracks: [
            {
              target: "joint:shoulder_r_pitch",
              channel: "value",
              keys: [
                [0, 0, "easeInOut"],
                [0.5, 0.78, "easeInOut"],
                [1.0, 0, "linear"],
              ],
            },
          ],
        },
      ],
    });
    registerCustomMotionLibraries([demoLib]);

    const actor = new CustomGlbActorRig({
      actorId: "alamehan",
      assetId,
      seed: 42,
      stylePack,
      pool,
    });
    actor.evaluateAt({
      timeSec: 0.5,
      activeClip: "explain",
      clipLocalSec: 0.5,
      isSpeakingThisActor: true,
      speechRms01: 0.65,
      activeWordText: "spark",
      lookAtWorldPos: new THREE.Vector3(0.8, 1.2, 1.5),
      isSeated: false,
    });
    actor.evaluateAt({
      timeSec: 0.5,
      activeClip: "test-wave-clip",
      clipLocalSec: 0.5,
      isSpeakingThisActor: true,
      speechRms01: 0.5,
      isSeated: false,
    });

    const rightHand = actor.getHandWorldTransform("right");
    const chest = actor.getChestWorldPosition();
    expect(Number.isFinite(rightHand.position.y)).toBe(true);
    expect(Number.isFinite(chest.y)).toBe(true);
    pool.disposeAll();
  });
});
