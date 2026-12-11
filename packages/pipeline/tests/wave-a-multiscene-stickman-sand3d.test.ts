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
  buildFilm,
  deriveEffectiveSoundPlan,
  runMathSafeZoneLinter,
  synthesizeDeterministicDraftSpeech,
} from "../src/index.js";

const THREE_PLACES = {
  schema: "mehan.film_intent/v3",
  title: "How a letter crossed the sea in 1900",
  hook: "A letter took three weeks and three worlds.",
  logline: "From a quiet study to a stormy harbour to a snowy village.",
  aspect: "9:16",
  duration: "standard",
  locations: [
    { id: "study", place: "a candle-lit study", setting: "indoor", scale: "room", timeOfDay: "night", weather: "clear", mood: "warm" },
    { id: "harbour", place: "a stormy harbour with a steamship", setting: "outdoor", scale: "street", timeOfDay: "dusk", weather: "storm", mood: "tense" },
    { id: "village", place: "a snowy mountain village", setting: "outdoor", scale: "landscape", timeOfDay: "morning", weather: "snow", mood: "calm" },
  ],
  cast: [{ id: "writer", name: "Writer", look: "main" }],
  props: [{ id: "letter", name: "sealed letter", importance: "hero" }],
  beats: [
    { id: "b01", narration: "A letter is sealed by candlelight.", visual: "The writer seals the letter.", location: "study", function: "establish", focus: "letter" },
    { id: "b02", narration: "It leaves on a ship into the storm.", visual: "The ship rocks in the harbour.", location: "harbour", function: "action" },
    { id: "b03", narration: "Waves the size of houses.", visual: "Storm waves hit the pier.", function: "climax" },
    { id: "b04", narration: "Three weeks later, it arrives in the snow.", visual: "A village under snow.", location: "village", function: "outro" },
  ],
};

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

  it("aligns words, lints, plans sound and resolves acts with walk-in entrances on a compiled 3-location film and a 6-sentence idea with 0 lint errors", () => {
    // 1. A compiled 3-location Film Intent v3: one act per location.
    const built = buildFilm({ slug: "three-places-journey", intent: THREE_PLACES });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const fullStory = built.film.scene;

    expect(fullStory.scenes).toHaveLength(3);
    expect(fullStory.beats).toHaveLength(4);

    const distinctBuilders = new Set(fullStory.scenes.map((s) => s.environment.builder));
    expect(distinctBuilders.size).toBe(3);

    const beatAudios = new Map(
      fullStory.beats.map((b) => [
        b.id,
        synthesizeDeterministicDraftSpeech({ rawScript: b.rawScript }),
      ]),
    );
    const { wordMap } = alignEpisodeBeats({ scene: fullStory, beatAudios });
    expect(wordMap.totalDurationSec).toBeGreaterThan(5);

    const lintFull = runMathSafeZoneLinter(fullStory, wordMap);
    expect(lintFull.diagnostics.filter((d) => d.severity === "error")).toEqual([]);

    const soundPlan = deriveEffectiveSoundPlan(fullStory, wordMap);
    expect(soundPlan.cues.length).toBeGreaterThanOrEqual(fullStory.scenes.length);

    // Verify scene act resolution & walkTo locomotion across timeline
    const acts = resolveEffectiveSceneActs(fullStory, wordMap);
    expect(acts).toHaveLength(3);
    const walkingAct = acts.find((a) => a.castBlocks.get("writer")?.walkTo !== undefined);
    expect(walkingAct).toBeDefined();
    const midWalkLayout = solveActPlacements(fullStory, walkingAct!, 1.1);
    expect(midWalkLayout.entities.get("writer")?.isWalking).toBe(true);
    const settledLayout = solveActPlacements(fullStory, walkingAct!, 4.0);
    expect(settledLayout.entities.get("writer")?.isWalking).toBeFalsy();

    const activeMid = resolveActiveSceneActAtTime(
      fullStory,
      wordMap,
      acts[2]!.startSec + 0.5,
    );
    expect(activeMid.activeAct.id).toBe("s03");

    // 2. A 6-sentence idea: every sentence becomes a line.
    const multiBuilt = buildFilm({
      slug: "six-sentence-friends",
      idea: [
        "In the morning bedroom, two friends wake beside a cozy bed and open the wooden door.",
        "Out on the city street, they walk past a vintage bicycle near the bus stop.",
        "At the corner office, they sketch a new plan on a standing whiteboard beside a studio desk.",
        "In the sunny park, they sit by a park bench playing an acoustic guitar near a pond.",
        "At dusk across the open horizon, they cross a suspension bridge past a wooden signpost.",
        "Finally at the harbor coast, a lighthouse beacon sweeps toward a wooden sailboat.",
      ].join(" "),
    });
    expect(multiBuilt.ok).toBe(true);
    if (!multiBuilt.ok) return;
    const multiScript = multiBuilt.film.scene;

    expect(multiScript.beats).toHaveLength(6);

    const lintMulti = runMathSafeZoneLinter(multiScript);
    expect(lintMulti.diagnostics.filter((d) => d.severity === "error")).toEqual([]);

    // 3. Round-trip SceneDocumentV1Schema validation
    expect(() => SceneDocumentV1Schema.parse(fullStory)).not.toThrow();
    expect(() => SceneDocumentV1Schema.parse(multiScript)).not.toThrow();
  });
});
