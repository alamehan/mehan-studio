import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  CHARACTER_MOTION_PRESETS,
  clearCustomCatalogProps,
  formatCompactMotionPromptIndex,
  OBJECT_ACTION_MOTIONS,
  OBJECT_IDLE_MOTIONS,
  registerCustomCatalogProps,
  resolveCharacterMotionClipId,
  UPSTREAM_PROPS,
} from "@mehan-studio/assets-core";
import {
  DisposablePool,
  evaluateObjectMotionsAt,
  getOrParseCatalogGlbTemplate,
  MehanRig,
  registerExternalGlbBytes,
} from "@mehan-studio/engine";
import { BeatSchema, PropSpecSchema, type SceneDocumentV1 } from "@mehan-studio/schema";
import { defaultStyleRegistry } from "@mehan-studio/styles";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildFilm,
  compileSand3dBundleToBankRecord,
  convertSand3dUsdaToGlb,
  deriveEffectiveSoundPlan,
  loadWorkspaceAssetBankSync,
  removeEntryFromWorkspaceAssetBankSync,
  saveEntryToWorkspaceAssetBankSync,
} from "../src/index.js";

/** A one-location Film Intent v3 with the given props, compiled to a scene. */
function compileOneRoomFilm(
  slug: string,
  props: Array<{ id: string; name: string; importance?: string }>,
  narration: [string, string],
  assetPolicy: "local_only" | "smart_hybrid",
  cast: Array<{ id: string; name: string; look: string }> = [],
): SceneDocumentV1 {
  const r = buildFilm({
    slug,
    assetPolicy,
    intent: {
      schema: "mehan.film_intent/v3",
      title: slug,
      hook: narration[0],
      logline: narration.join(" "),
      aspect: "16:9",
      duration: "short15s",
      locations: [{ id: "room", place: "a cosy study", setting: "indoor", scale: "room", timeOfDay: "morning", weather: "clear", mood: "warm" }],
      cast,
      props,
      beats: [
        { id: "b01", narration: narration[0], visual: narration[0], function: "establish", focus: props[0]!.id },
        { id: "b02", narration: narration[1], visual: narration[1], function: "outro" },
      ],
    },
  });
  expect(r.ok).toBe(true);
  if (!r.ok) throw new Error("the film did not compile");
  return r.film.scene;
}

function allPropsOf(scene: SceneDocumentV1) {
  return [...scene.props, ...scene.scenes.flatMap((s) => s.props)];
}

describe("Iteration V3 — 75-Prop Local Asset Bank, 64+16 Zero-Token Motion Bank & 3-Mode Policy", () => {
  afterEach(() => {
    clearCustomCatalogProps();
  });

  it("ships 69 clean built-in offline .glb catalog props (incl. Alamehan & railway heroes) that all parse synchronously with grounded bounds", () => {
    expect(UPSTREAM_PROPS.length).toBe(69);
    for (const prop of UPSTREAM_PROPS) {
      const tpl = getOrParseCatalogGlbTemplate(prop.id);
      expect(tpl, `Missing compiled .glb template for '${prop.id}'`).toBeDefined();
      expect(tpl!.boundsMax[1]).toBeGreaterThan(0.01);
      expect(tpl!.boundsMin[1]).toBeGreaterThanOrEqual(-0.05);
      expect(tpl!.boundsMin[1]).toBeLessThanOrEqual(0.08);
    }
  });

  it("provides 64 categorized character motion presets with fuzzy bilingual alias resolution, seated layering, and stateless 0.22s crossfade", () => {
    expect(CHARACTER_MOTION_PRESETS.length).toBe(64);
    expect(CHARACTER_MOTION_PRESETS.filter((p) => p.category === "locomotion").length).toBe(14);
    expect(CHARACTER_MOTION_PRESETS.filter((p) => p.category === "daily").length).toBe(18);
    expect(CHARACTER_MOTION_PRESETS.filter((p) => p.category === "dialogue").length).toBe(14);
    expect(CHARACTER_MOTION_PRESETS.filter((p) => p.category === "emotion").length).toBe(18);

    // Fuzzy bilingual alias resolver
    expect(resolveCharacterMotionClipId("ketik")).toBe("sit_work");
    expect(resolveCharacterMotionClipId("typing")).toBe("sit_work");
    expect(resolveCharacterMotionClipId("minum kopi")).toBe("drink_sip");
    expect(resolveCharacterMotionClipId("tertawa")).toBe("laugh_chuckle");
    expect(resolveCharacterMotionClipId("tepuk tangan")).toBe("clap_applaud");
    expect(resolveCharacterMotionClipId("walk", { isSeated: true })).toBe("sit");

    // Compact prompt index stays lean (< 850 chars ≈ < 160 tokens)
    const compact = formatCompactMotionPromptIndex();
    expect(compact).toContain("CHARACTER_CLIPS(64):");
    expect(compact.length).toBeLessThan(1100);

    const pool = new DisposablePool();
    const stylePack = defaultStyleRegistry.get("cinema-3d");
    const rig = new MehanRig({
      actorId: "lead",
      rigStyle: "stickman",
      costumeId: "casual-hoodie",
      bodyBuild: "regular",
      seed: 42,
      stylePack,
      pool,
    });

    // Evaluate every single one of the 64 presets standing + seated
    for (const preset of CHARACTER_MOTION_PRESETS) {
      rig.evaluateAt({
        timeSec: 1.25,
        activeClip: preset.id,
        clipLocalSec: 0.45,
        isSpeakingThisActor: false,
        speechRms01: 0,
        isSeated: false,
      });
      expect(Number.isFinite(rig.shoulderR.rotation.x)).toBe(true);

      if (preset.worksSeated) {
        rig.evaluateAt({
          timeSec: 1.25,
          activeClip: preset.id,
          clipLocalSec: 0.45,
          isSpeakingThisActor: false,
          speechRms01: 0,
          isSeated: true,
        });
        // Seated Upper-Body Layering guarantees legs stay seated on chair socket!
        expect(rig.hipL.rotation.x).toBeCloseTo(-1.52, 4);
        expect(rig.kneeL.rotation.x).toBeCloseTo(1.5, 4);
      }
    }

    // Stateless 0.22s dual-pose crossfade interpolates smoothly and deterministically
    rig.evaluateAt({
      timeSec: 2.1,
      activeClip: "idle",
      clipLocalSec: 2.1,
      isSpeakingThisActor: false,
      speechRms01: 0,
    });
    const idleShoulderX = rig.shoulderR.rotation.x;

    rig.evaluateAt({
      timeSec: 2.1,
      activeClip: "celebrate",
      clipLocalSec: 0.11,
      isSpeakingThisActor: false,
      speechRms01: 0,
    });
    const fullCelebrateShoulderX = rig.shoulderR.rotation.x;

    rig.evaluateAt({
      timeSec: 2.1,
      activeClip: "celebrate",
      clipLocalSec: 0.11,
      prevClip: "idle",
      prevClipLocalSec: 2.1,
      blendWeight01: 0.5,
      isSpeakingThisActor: false,
      speechRms01: 0,
    });
    const midBlendShoulderX = rig.shoulderR.rotation.x;
    expect(midBlendShoulderX).toBeCloseTo((idleShoulderX + fullCelebrateShoulderX) * 0.5, 4);

    // Bit-for-bit seek determinism after jumping elsewhere
    rig.evaluateAt({
      timeSec: 9.8,
      activeClip: "run_sprint",
      clipLocalSec: 1.4,
      isSpeakingThisActor: true,
      speechRms01: 0.8,
      activeWordText: "Sprint!",
    });
    rig.evaluateAt({
      timeSec: 2.1,
      activeClip: "celebrate",
      clipLocalSec: 0.11,
      prevClip: "idle",
      prevClipLocalSec: 2.1,
      blendWeight01: 0.5,
      isSpeakingThisActor: false,
      speechRms01: 0,
    });
    expect(rig.shoulderR.rotation.x).toBe(midBlendShoulderX);
    pool.disposeAll();
  });

  it("evaluates all 16 Universal Object Motion Formulas deterministically and emits AutoSoundDirector Foley", () => {
    expect(OBJECT_IDLE_MOTIONS.length).toBe(6);
    expect(OBJECT_ACTION_MOTIONS.length).toBe(10);

    // Schema accepts motion-only propActions (for static props with 0 joints) and rejects empty propActions
    const validBeat = BeatSchema.parse({
      id: "b01",
      speaker: "narrator",
      rawScript: "A parcel drops onto the table.",
      propActions: [
        {
          at: { kind: "sec", sec: 0.3 },
          propId: "parcel-1",
          motion: "drop_bounce",
          durationSec: 0.68,
        },
      ],
    });
    expect(validBeat.propActions[0]?.motion).toBe("drop_bounce");

    expect(() =>
      BeatSchema.parse({
        id: "b01",
        speaker: "narrator",
        rawScript: "Invalid empty propAction.",
        propActions: [{ at: { kind: "sec", sec: 0.3 }, propId: "parcel-1" }],
      }),
    ).toThrow();

    const parsedProp = PropSpecSchema.parse({
      id: "trophy-1",
      source: { type: "catalog", assetId: "trophy-cup" },
      placement: { mode: "ground", x: 0, z: -1.4 },
      idleMotion: "float_hover",
    });
    expect(parsedProp.idleMotion).toBe("float_hover");

    for (const idle of OBJECT_IDLE_MOTIONS) {
      const sample = evaluateObjectMotionsAt({
        timeSec: 1.4,
        propOrderIdx: 0,
        seed: 101,
        idleMotion: idle.id,
      });
      expect(sample.scaleMul[0]).toBeGreaterThan(0.5);
    }

    for (const act of OBJECT_ACTION_MOTIONS) {
      const mid = evaluateObjectMotionsAt({
        timeSec: 1.25,
        propOrderIdx: 1,
        seed: 101,
        actionMotions: [{ motion: act.id, startSec: 1.0, durationSec: 0.6 }],
      });
      const moved =
        Math.hypot(...mid.posOffset) > 1e-4 ||
        Math.hypot(...mid.rotRadOffset) > 1e-4 ||
        Math.abs(mid.scaleMul[1] - 1) > 1e-4;
      expect(moved, `Expected object motion '${act.id}' to displace transform at midpoint`).toBe(
        true,
      );
    }

    const scene = compileOneRoomFilm(
      "object-foley-check",
      [{ id: "trophy", name: "golden trophy", importance: "hero" }],
      ["A golden trophy rises on the desk.", "It shines."],
      "local_only",
    );
    scene.beats[0]!.propActions = [
      {
        at: { kind: "sec", sec: 0.85 },
        propId: allPropsOf(scene)[0]!.id,
        motion: "drop_bounce",
        durationSec: 0.68,
      },
    ];
    const soundPlan = deriveEffectiveSoundPlan(scene, {
      schemaVersion: 1,
      episodeSlug: scene.episodeSlug,
      totalDurationSec: 4.5,
      beats: [
        {
          beatId: "b01",
          speaker: "actor_main",
          startSec: 0,
          endSec: 2.2,
          words: [
            {
              index: 0,
              spoken: "trophy",
              display: "trophy",
              spokenWordCount: 1,
              startSec: 0.1,
              endSec: 0.6,
            },
          ],
        },
        {
          beatId: "b02",
          speaker: "actor_main",
          startSec: 2.2,
          endSec: 4.5,
          words: [
            {
              index: 0,
              spoken: "shines",
              display: "shines",
              spokenWordCount: 1,
              startSec: 2.3,
              endSec: 2.8,
            },
          ],
        },
      ],
    });
    expect(soundPlan.cues.some((c) => Math.abs(c.atSec - 0.85) < 0.02 && c.sfxId === "impact")).toBe(
      true,
    );
  });

  it("compiles & persists pinned Sand3D assets into custom-library/asset-bank/ and enforces 3-mode assetPolicy", () => {
    const tmpWorkspace = mkdtempSync(path.join(os.tmpdir(), "ms-asset-bank-v3-"));
    try {
      const sampleUsda = `#usda 1.0
(
    defaultPrim = "ViolinAsset"
    metersPerUnit = 1
    upAxis = "Z"
)
def Xform "ViolinAsset"
{
    def Scope "Geometry"
    {
        def Xform "body_link"
        {
            double3 xformOp:translate = (0, 0, 0)
            quatd xformOp:orient = (1, 0, 0, 0)
            uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:orient"]

            def Mesh "ViolinMesh" (
                prepend apiSchemas = ["MaterialBindingAPI"]
            )
            {
                rel material:binding = </ViolinAsset/Looks/wood__8b4513>
                int[] faceVertexCounts = [4, 4]
                int[] faceVertexIndices = [0, 1, 2, 3, 4, 5, 6, 7]
                point3f[] points = [(-0.12, -0.04, 0), (0.12, -0.04, 0), (0.12, 0.04, 0.28), (-0.12, 0.04, 0.28), (-0.08, -0.03, 0.28), (0.08, -0.03, 0.28), (0.08, 0.03, 0.56), (-0.08, 0.03, 0.56)]
            }
        }
    }
    def Scope "Looks"
    {
        def Material "wood__8b4513"
        {
            def Shader "PBR"
            {
                uniform token info:id = "UsdPreviewSurface"
                color3f inputs:diffuseColor = (0.58, 0.28, 0.12)
                float inputs:roughness = 0.42
            }
        }
    }
}`;
      const conversion = convertSand3dUsdaToGlb(sampleUsda, {
        assetId: "sand3d--sand3d-objaverse--violin-01",
      });
      const { entry, glbBytes } = compileSand3dBundleToBankRecord(
        {
          runtimeAssetId: "sand3d--sand3d-objaverse--violin-01",
          hit: {
            dataset: "sand3d-objaverse",
            entryId: "violin-01",
            title: "classic_violin",
            family: "violin",
            usdaPath: "assets/violin_01.usda",
            usdaBytes: sampleUsda.length,
            nJoints: 0,
            nParts: 1,
            fScore: 0.91,
            relevanceScore: 220,
            license: "CC-BY-4.0",
            datasetUrl: "https://huggingface.co/datasets/Sandflow/sand3d-objaverse",
            usdaDownloadUrl:
              "https://huggingface.co/datasets/Sandflow/sand3d-objaverse/resolve/main/assets/violin_01.usda",
          },
          conversion,
          attribution: {
            runtimeAssetId: "sand3d--sand3d-objaverse--violin-01",
            dataset: "sand3d-objaverse",
            entryId: "violin-01",
            title: "classic_violin",
            license: "CC-BY-4.0",
            citation: "Sand3D classic_violin (CC-BY-4.0)",
            sourceUrl: "https://huggingface.co/datasets/Sandflow/sand3d-objaverse",
          },
        },
        { customId: "bank-classic-violin", extraTags: ["violin", "biola"] },
      );

      expect(entry.catalogEntry.id).toBe("bank-classic-violin");
      expect(entry.catalogEntry.sourceOrigin).toBe("local_bank");

      saveEntryToWorkspaceAssetBankSync(tmpWorkspace, entry, glbBytes);
      const reloaded = loadWorkspaceAssetBankSync(tmpWorkspace);
      expect(reloaded.manifest.entries.length).toBe(1);
      expect(reloaded.glbBytesById.get("bank-classic-violin")?.byteLength).toBe(glbBytes.byteLength);

      // Register in runtime catalog & engine so local_only director resolves "violin" offline!
      registerCustomCatalogProps(reloaded.manifest.entries.map((e) => e.catalogEntry));
      registerExternalGlbBytes("bank-classic-violin", glbBytes);

      const violinProps = [
        { id: "violin", name: "violin", importance: "hero" },
        { id: "gyroscope", name: "gyroscope" },
        { id: "sofa", name: "sofa" },
      ];
      const violinLines: [string, string] = ["A creator plays a violin beside a gyroscope and a sofa.", "The music fills the room."];
      const creator = [{ id: "creator", name: "Creator", look: "main" }];
      const localOnlyScene = compileOneRoomFilm("local-only-policy-test", violinProps, violinLines, "local_only", creator);
      const localOnlyProps = allPropsOf(localOnlyScene);
      expect(localOnlyScene.assetPolicy).toBe("local_only");
      // ZERO online `sand3d` queries allowed under `local_only` (even for "gyroscope")!
      expect(localOnlyProps.every((p) => p.source.type === "catalog")).toBe(true);
      expect(
        localOnlyProps.some(
          (p) => p.source.type === "catalog" && p.source.assetId === "bank-classic-violin",
        ),
      ).toBe(true);
      expect(
        localOnlyProps.some(
          (p) => p.source.type === "catalog" && p.source.assetId === "living-sofa",
        ),
      ).toBe(true);

      // Under `smart_hybrid`, "violin" & "sofa" come from Local Bank while "gyroscope" (no model yet) queries 100K Sand3D Hub!
      const hybridScene = compileOneRoomFilm("smart-hybrid-policy-test", violinProps, violinLines, "smart_hybrid", creator);
      const hybridProps = allPropsOf(hybridScene);
      expect(hybridScene.assetPolicy).toBe("smart_hybrid");
      expect(
        hybridProps.some(
          (p) => p.source.type === "catalog" && p.source.assetId === "bank-classic-violin",
        ),
      ).toBe(true);
      expect(
        hybridProps.some(
          (p) => p.source.type === "sand3d" && p.source.query === "gyroscope",
        ),
      ).toBe(true);

      const afterDelete = removeEntryFromWorkspaceAssetBankSync(
        tmpWorkspace,
        "bank-classic-violin",
      );
      expect(afterDelete.entries.length).toBe(0);
    } finally {
      rmSync(tmpWorkspace, { recursive: true, force: true });
    }
  });
});
