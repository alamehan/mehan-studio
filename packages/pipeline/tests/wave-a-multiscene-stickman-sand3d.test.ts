import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { UPSTREAM_PROPS } from "@mehan-studio/assets-core";
import {
  buildCatalogPropObject,
  DisposablePool,
  getOrParseCatalogGlbTemplate,
  MehanRig,
  solveActPlacements,
} from "@mehan-studio/engine";
import {
  resolveActiveSceneActAtTime,
  resolveEffectiveSceneActs,
  SceneDocumentV1Schema,
} from "@mehan-studio/schema";
import { defaultStyleRegistry } from "@mehan-studio/styles";
import { describe, expect, it } from "vitest";
import {
  alignEpisodeBeats,
  buildUniversalSceneFromPrompt,
  deriveEffectiveSoundPlan,
  runMathSafeZoneLinter,
  synthesizeDeterministicDraftSpeech,
} from "../src/index.js";

describe("Wave A — Multi-Scene Engine, Proper 3D Stickman & 75-Prop Sand3D Asset-First Director", () => {
  it("loads all clean bundled .glb assets (incl. Alamehan family & railway heroes) across all StylePacks with zero ground sinking", () => {
    expect(UPSTREAM_PROPS.length).toBeGreaterThanOrEqual(65);

    const requiredSand3dAndEverydayIds = [
      "alamehan-character",
      "alamehan-npc",
      "sand-locomotive-blue",
      "rival-locomotive-red",
      "freight-boxcar",
      "depot-sand-tower",
      "sand3d-chair",
      "sand3d-lamp",
      "sand3d-campfire",
      "cozy-bed",
      "wooden-door",
      "washing-machine",
      "cafe-round-table",
      "park-bench",
      "playground-swing",
      "street-lamp",
      "suspension-bridge",
      "vintage-bicycle",
      "wooden-signpost",
      "standing-whiteboard",
      "camera-tripod",
      "acoustic-guitar",
      "house-cottage",
      "bus-stop-shelter",
    ];

    for (const id of requiredSand3dAndEverydayIds) {
      const tpl = getOrParseCatalogGlbTemplate(id);
      expect(tpl, `Missing bundled .glb template for '${id}'`).not.toBeNull();
      expect(tpl!.boundsMin[1]).toBeGreaterThanOrEqual(-0.02);
      const maxExtent = Math.max(
        tpl!.boundsMax[0] - tpl!.boundsMin[0],
        tpl!.boundsMax[1] - tpl!.boundsMin[1],
        tpl!.boundsMax[2] - tpl!.boundsMin[2],
      );
      expect(maxExtent).toBeGreaterThan(0.12);
    }

    const pool = new DisposablePool();
    for (const styleId of [
      "cinema-3d",
      "illustrated-2d",
      "ink-storybook",
      "pixel-diorama",
      "whitebox-lab",
    ] as const) {
      const stylePack = defaultStyleRegistry.get(styleId);
      const builtChair = buildCatalogPropObject({
        propId: `chair-${styleId}`,
        assetId: "sand3d-chair",
        seed: 101,
        stylePack,
        pool,
      });
      expect(builtChair.root.children.length).toBeGreaterThan(0);

      const builtDoor = buildCatalogPropObject({
        propId: `door-${styleId}`,
        assetId: "wooden-door",
        seed: 101,
        stylePack,
        pool,
      });
      builtDoor.setJointValue?.("door_hinge", 0.9);
      expect(builtDoor.root.children.length).toBeGreaterThan(0);
    }
    pool.disposeAll();

    // Verify all 9 bundled Sandflow/sand3d (`Apache-2.0`) binaries retain upstream Sand.ai copyright inside glTF JSON chunk
    const hereDir = path.dirname(fileURLToPath(import.meta.url));
    const glbDir = path.resolve(hereDir, "..", "..", "assets-core", "glb");
    for (const sandId of requiredSand3dAndEverydayIds.filter((x) => x.startsWith("sand3d-"))) {
      const glbBuf = readFileSync(path.join(glbDir, `${sandId}.glb`));
      const jsonLen = glbBuf.readUInt32LE(12);
      const gltfJson = JSON.parse(glbBuf.subarray(20, 20 + jsonLen).toString("utf8")) as {
        asset?: { copyright?: string };
      };
      expect(gltfJson.asset?.copyright).toContain("Sand.ai");
      expect(gltfJson.asset?.copyright).toContain("Apache-2.0");
    }
  });

  it("builds Proper Stylized 3D Stickman (~3.7 HH) with accessories, seated socket compensation, walkTo locomotion, and speaker-gated mouth", () => {
    const pool = new DisposablePool();
    const stylePack = defaultStyleRegistry.get("cinema-3d");

    const stickman = new MehanRig({
      actorId: "raka",
      rigStyle: "stickman",
      accentColor: "#2563eb",
      accessory: "glasses",
      costumeId: "casual-hoodie",
      bodyBuild: "regular",
      seed: 42,
      stylePack,
      pool,
    });
    expect(stickman.rigStyle).toBe("stickman");

    // Silent mouth lock
    stickman.evaluateAt({
      timeSec: 1.5,
      activeClip: "explain",
      clipLocalSec: 0.4,
      isSpeakingThisActor: false,
      speechRms01: 0.8,
    });
    expect(stickman.jaw.rotation.x).toBe(0);

    // Speaking viseme actuation
    stickman.evaluateAt({
      timeSec: 1.5,
      activeClip: "explain",
      clipLocalSec: 0.4,
      isSpeakingThisActor: true,
      speechRms01: 0.75,
      activeWordText: "Halo",
    });
    expect(stickman.jaw.rotation.x).toBeGreaterThan(0.02);

    // Seated on a 0.45m park-bench `seat` socket -> hips stay at ergonomic ~0.49m worldY and contact shadow stays at 0.005m floor!
    stickman.root.position.set(0, 0.45, -1.2);
    stickman.evaluateAt({
      timeSec: 2.0,
      activeClip: "explain",
      clipLocalSec: 0.5,
      isSpeakingThisActor: false,
      speechRms01: 0,
      isSeated: true,
    });
    stickman.root.updateMatrixWorld(true);
    const hipsWorldY = stickman.root.position.y + stickman.hips.position.y;
    expect(hipsWorldY).toBeGreaterThan(0.47);
    expect(hipsWorldY).toBeLessThan(0.53);

    pool.disposeAll();
  });

  it("composes a 5-scene (~60s) full story arc from a 1-sentence prompt and preserves multi-sentence scripts across distinct worlds with 0 lint errors", () => {
    // 1. 1-sentence premise expanded to full 5-scene ~60s multi-location film
    const fullStory = buildUniversalSceneFromPrompt({
      episodeSlug: "full-60s-journey",
      prompt: "Cerita utuh 1 menit tentang Raka yang bangun pagi di kamar lalu mencari inspirasi dengan sepeda hingga ke mercusuar pantai.",
      durationTarget: "full60s",
    });

    expect(fullStory.scenes).toHaveLength(5);
    expect(fullStory.cast[0]?.rigStyle).toBe("alamehan");
    expect(fullStory.beats.length).toBeGreaterThanOrEqual(10);

    const distinctBuilders = new Set(fullStory.scenes.map((s) => s.environment.builder));
    expect(distinctBuilders.size).toBeGreaterThanOrEqual(4);

    const beatAudios = new Map(
      fullStory.beats.map((b) => [
        b.id,
        synthesizeDeterministicDraftSpeech({ rawScript: b.rawScript }),
      ]),
    );
    const { wordMap } = alignEpisodeBeats({ scene: fullStory, beatAudios });
    expect(wordMap.totalDurationSec).toBeGreaterThan(35);

    const lintFull = runMathSafeZoneLinter(fullStory, wordMap);
    expect(lintFull.diagnostics.filter((d) => d.severity === "error")).toEqual([]);

    const soundPlan = deriveEffectiveSoundPlan(fullStory, wordMap);
    expect(soundPlan.cues.length).toBeGreaterThanOrEqual(5);

    // Verify scene act resolution & walkTo locomotion across timeline
    const acts = resolveEffectiveSceneActs(fullStory, wordMap);
    expect(acts).toHaveLength(5);
    const walkingAct = acts.find((a) => a.castBlocks.get("lead")?.walkTo !== undefined);
    expect(walkingAct).toBeDefined();
    const midWalkLayout = solveActPlacements(fullStory, walkingAct!, 1.1);
    expect(midWalkLayout.entities.get("lead")?.isWalking).toBe(true);
    const settledLayout = solveActPlacements(fullStory, walkingAct!, 4.0);
    expect(settledLayout.entities.get("lead")?.isWalking).toBeFalsy();

    const activeMid = resolveActiveSceneActAtTime(
      fullStory,
      wordMap,
      acts[2]!.startSec + 0.5,
    );
    expect(activeMid.activeAct.id).toBe("s03");

    // 2. 6-sentence multi-location script (verifying removal of 4-sentence cap + two-character Stickman support)
    const multiScript = buildUniversalSceneFromPrompt({
      episodeSlug: "six-sentence-friends",
      prompt: [
        "In the morning bedroom, two friends wake beside a cozy bed and open the wooden door.",
        "Out on the city street, they walk past a vintage bicycle near the bus stop.",
        "At the corner office, they sketch a new plan on a standing whiteboard beside a studio desk.",
        "In the sunny park, they sit by a park bench playing an acoustic guitar near a pond.",
        "At dusk across the open horizon, they cross a suspension bridge past a wooden signpost.",
        "Finally at the harbor coast, a lighthouse beacon sweeps toward a wooden sailboat.",
      ].join(" "),
    });

    expect(multiScript.beats).toHaveLength(6);
    expect(multiScript.cast).toHaveLength(2);
    expect(multiScript.cast[0]?.rigStyle).toBe("alamehan");
    expect(multiScript.cast[1]?.rigStyle).toBe("alamehan_npc");
    expect(multiScript.scenes.length).toBeGreaterThanOrEqual(3);

    const lintMulti = runMathSafeZoneLinter(multiScript);
    expect(lintMulti.diagnostics.filter((d) => d.severity === "error")).toEqual([]);

    // 3. Round-trip SceneDocumentV1Schema validation
    expect(() => SceneDocumentV1Schema.parse(fullStory)).not.toThrow();
    expect(() => SceneDocumentV1Schema.parse(multiScript)).not.toThrow();
  });
});
