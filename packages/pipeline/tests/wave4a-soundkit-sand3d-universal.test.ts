import { parseGlbToTemplateSync } from "@mehan-studio/engine";
import { describe, expect, it } from "vitest";
import {
  alignEpisodeBeats,
  buildInstantSceneFromPrompt,
  convertSand3dUsdaToGlb,
  deriveEffectiveSoundPlan,
  renderOfflineMix,
  runMathSafeZoneLinter,
  searchSand3dHub,
  synthesizeAmbientToneStereo,
  synthesizeDeterministicDraftSpeech,
  synthesizeSoundKitHit,
} from "../src/index.js";

function rmsSlice(samples: Float32Array, start: number, end: number): number {
  const s = Math.max(0, start);
  const e = Math.min(samples.length, end);
  if (e <= s) return 0;
  let sum = 0;
  for (let i = s; i < e; i += 1) {
    sum += samples[i]! * samples[i]!;
  }
  return Math.sqrt(sum / (e - s));
}

const SAMPLE_SAND3D_LAMP_USDA = `#usda 1.0
(
    defaultPrim = "articulated_desk_lamp"
    doc = "written by sand3d: articulated_desk_lamp at rest, metres and degrees"
    metersPerUnit = 1
    upAxis = "Z"
)

def Xform "articulated_desk_lamp" (
    prepend apiSchemas = ["PhysicsArticulationRootAPI"]
)
{
    def Scope "Geometry"
    {
        def Xform "base_link" (
            prepend apiSchemas = ["PhysicsRigidBodyAPI"]
        )
        {
            double3 xformOp:translate = (0, 0, 0.02)
            quatd xformOp:orient = (1, 0, 0, 0)
            uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:orient"]

            def Mesh "base_disc" (
                prepend apiSchemas = ["MaterialBindingAPI"]
            )
            {
                uniform bool doubleSided = 1
                int[] faceVertexCounts = [3, 3, 3, 3]
                int[] faceVertexIndices = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]
                rel material:binding = </articulated_desk_lamp/Looks/wood__6b4423>
                normal3f[] normals = [(0, 0, -1), (0, 0, -1), (0, 0, -1), (0, 0, -1), (0, 0, 1), (0, 0, 1), (0, 0, 1), (0, 0, 1), (0, 0, 1), (0, 0, 1), (0, 0, 1), (0, 0, 1)] (
                    interpolation = "faceVarying"
                )
                point3f[] points = [(-0.1, -0.1, -0.02), (0.1, -0.1, -0.02), (0.1, 0.1, -0.02), (-0.1, 0.1, -0.02), (-0.1, -0.1, 0.02), (0.1, -0.1, 0.02), (0.1, 0.1, 0.02), (-0.1, 0.1, 0.02)]
                uniform token subdivisionScheme = "none"
            }
        }

        def Xform "arm_link" (
            prepend apiSchemas = ["PhysicsRigidBodyAPI"]
        )
        {
            double3 xformOp:translate = (0, 0, 0.04)
            quatd xformOp:orient = (1, 0, 0, 0)
            uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:orient"]

            def Mesh "brass_arm" (
                prepend apiSchemas = ["MaterialBindingAPI"]
            )
            {
                uniform bool doubleSided = 1
                int[] faceVertexCounts = [3, 3]
                int[] faceVertexIndices = [0, 1, 2, 0, 2, 3]
                rel material:binding = </articulated_desk_lamp/Looks/brass__d97706>
                normal3f[] normals = [(0, -1, 0), (0, -1, 0), (0, -1, 0), (0, -1, 0), (0, -1, 0), (0, -1, 0)] (
                    interpolation = "faceVarying"
                )
                point3f[] points = [(-0.02, 0, 0), (0.02, 0, 0), (0.02, 0, 0.36), (-0.02, 0, 0.36)]
                uniform token subdivisionScheme = "none"
            }
        }
    }

    def Scope "Joints"
    {
        def PhysicsRevoluteJoint "arm_tilt"
        {
            uniform token physics:axis = "X"
            rel physics:body0 = </articulated_desk_lamp/Geometry/base_link>
            rel physics:body1 = </articulated_desk_lamp/Geometry/arm_link>
            point3f physics:localPos0 = (0, 0, 0.02)
            quatf physics:localRot0 = (1, 0, 0, 0)
            point3f physics:localPos1 = (0, 0, 0)
            quatf physics:localRot1 = (1, 0, 0, 0)
            float physics:lowerLimit = -45
            float physics:upperLimit = 90
        }
    }

    def Scope "Looks"
    {
        def Material "wood__6b4423"
        {
            token outputs:surface.connect = </articulated_desk_lamp/Looks/wood__6b4423/PreviewSurface.outputs:surface>
            def Shader "PreviewSurface"
            {
                uniform token info:id = "UsdPreviewSurface"
                color3f inputs:diffuseColor = (0.15, 0.06, 0.02)
                float inputs:roughness = 0.72
                float inputs:metallic = 0
                float inputs:opacity = 1
                token outputs:surface
            }
        }
        def Material "brass__d97706"
        {
            token outputs:surface.connect = </articulated_desk_lamp/Looks/brass__d97706/PreviewSurface.outputs:surface>
            def Shader "PreviewSurface"
            {
                uniform token info:id = "UsdPreviewSurface"
                color3f inputs:diffuseColor = (0.68, 0.32, 0.02)
                float inputs:roughness = 0.25
                float inputs:metallic = 0.88
                float inputs:opacity = 1
                token outputs:surface
            }
        }
    }
}
`;

describe("Wave 4A — SoundKit DSP, AutoSoundDirector, Sand3D USDA->GLB & De-Biased Prompt Director", () => {
  it("synthesizes all 6 sound_kit cues with exact peak/end frame alignment and stereo ambient tones", () => {
    const sr = 48000;
    const impact = synthesizeSoundKitHit({ kindOrName: "impact", seed: 7, sampleRate: sr });
    expect(impact.leadSec).toBe(0);
    const impactAttack = rmsSlice(impact.audio.left, 0, Math.round(0.09 * sr));
    const impactTail = rmsSlice(impact.audio.left, Math.round(0.35 * sr), impact.audio.left.length);
    expect(impactAttack).toBeGreaterThan(impactTail * 3);

    const whoosh = synthesizeSoundKitHit({ kindOrName: "camera cut (whoosh)", seed: 11, sampleRate: sr });
    expect(whoosh.kind).toBe("whoosh");
    expect(whoosh.leadSec).toBeCloseTo(0.62 * 0.58, 2);
    const peakCenter = Math.round(whoosh.leadSec * sr);
    const whooshAtPeak = rmsSlice(whoosh.audio.left, peakCenter - 2400, peakCenter + 2400);
    const whooshAtStart = rmsSlice(whoosh.audio.left, 0, 2400);
    expect(whooshAtPeak).toBeGreaterThan(whooshAtStart * 4);

    const riser = synthesizeSoundKitHit({ kindOrName: "riser", seed: 19, sampleRate: sr });
    expect(riser.leadSec).toBeCloseTo(1.3, 2);
    const riserQ1 = rmsSlice(riser.audio.left, 0, Math.round(0.3 * sr));
    const riserQ4 = rmsSlice(riser.audio.left, Math.round(0.95 * sr), Math.round(1.25 * sr));
    expect(riserQ4).toBeGreaterThan(riserQ1 * 4);

    for (const kind of ["tick", "shimmer", "splash"] as const) {
      const hit = synthesizeSoundKitHit({ kindOrName: kind, seed: 23, sampleRate: sr });
      expect(hit.kind).toBe(kind);
      expect(rmsSlice(hit.audio.left, 0, hit.audio.left.length)).toBeGreaterThan(0.01);
    }
    expect(synthesizeSoundKitHit({ kindOrName: "water-drop", seed: 5, sampleRate: sr }).kind).toBe("splash");

    const breeze = synthesizeAmbientToneStereo({ kind: "wind", durationSec: 2.5, seed: 42, sampleRate: sr });
    expect(rmsSlice(breeze.left, 4000, 60000)).toBeGreaterThan(0.002);
    expect(rmsSlice(breeze.left, 4000, 60000)).toBeLessThan(0.06);
  });

  it("derives automatic hit-point SFX & room tone when sfxCues is empty while honoring manual overrides", () => {
    const scene = buildInstantSceneFromPrompt({
      episodeSlug: "harbor-sail-test",
      prompt:
        "At dawn, a stone lighthouse guides a wooden sailboat across the sea. Watch the beacon sweep as the sail catches wind.",
    });
    expect(scene.beats.every((b) => b.sfxCues.length === 0)).toBe(true);

    const beatAudios = new Map(
      scene.beats.map((b) => [b.id, synthesizeDeterministicDraftSpeech({ rawScript: b.rawScript })]),
    );
    const { wordMap } = alignEpisodeBeats({ scene, beatAudios });

    const autoPlan = deriveEffectiveSoundPlan(scene, wordMap);
    expect(autoPlan.ambientTone).toBe("wind");
    expect(autoPlan.cues.length).toBeGreaterThanOrEqual(3);
    expect(autoPlan.cues.some((c) => c.source === "auto")).toBe(true);

    // Turning off autoSfx drops auto cues while preserving manual cues
    const manualOnlyScene = {
      ...scene,
      music: { ...scene.music, autoSfx: false },
      beats: scene.beats.map((b, i) =>
        i === 0
          ? {
              ...b,
              sfxCues: [{ at: { kind: "sec" as const, sec: 0.25 }, sfxId: "splash", gainDb: -3 }],
            }
          : b,
      ),
    };
    const manualPlan = deriveEffectiveSoundPlan(manualOnlyScene, wordMap);
    expect(manualPlan.cues).toHaveLength(1);
    expect(manualPlan.cues[0]!.sfxId).toBe("splash");

    const mix = renderOfflineMix({
      scene,
      wordMap,
      voiceClips: wordMap.beats.map((bm) => ({
        beatId: bm.beatId,
        startSec: bm.startSec,
        audio: beatAudios.get(bm.beatId)!,
      })),
    });
    expect(mix.loudness.integratedLufs).toBeGreaterThanOrEqual(-14.6);
    expect(mix.loudness.integratedLufs).toBeLessThanOrEqual(-13.4);
    expect(mix.loudness.truePeakDbtp).toBeLessThanOrEqual(-0.95);
  });

  it("compiles Z-up articulated Sand3D #usda 1.0 into ground-snapped Y-up glTF 2.0 .glb in <15ms", () => {
    // >= 3x V8 JIT warm-up per AGENTS.md benchmark protocol
    for (let w = 0; w < 3; w += 1) {
      convertSand3dUsdaToGlb(SAMPLE_SAND3D_LAMP_USDA, { assetId: "warmup-lamp" });
    }

    const timings: number[] = [];
    let compiled = convertSand3dUsdaToGlb(SAMPLE_SAND3D_LAMP_USDA, { assetId: "sand3d-desk-lamp" });
    for (let s = 0; s < 5; s += 1) {
      const t0 = performance.now();
      compiled = convertSand3dUsdaToGlb(SAMPLE_SAND3D_LAMP_USDA, { assetId: "sand3d-desk-lamp" });
      timings.push(performance.now() - t0);
    }
    timings.sort((a, b) => a - b);
    expect(timings[2]!).toBeLessThan(15);

    expect(compiled.boundsMin[1]).toBeCloseTo(0, 4);
    expect(compiled.dimensions[1]).toBeCloseTo(0.4, 2);
    expect(compiled.joints).toHaveLength(1);
    expect(compiled.joints[0]!.id).toBe("arm_tilt");
    expect(compiled.joints[0]!.min).toBeCloseTo(-Math.PI / 4, 3);
    expect(compiled.joints[0]!.max).toBeCloseTo(Math.PI / 2, 3);

    const engineTemplate = parseGlbToTemplateSync(compiled.glbBytes, "sand3d-desk-lamp");
    expect(engineTemplate.joints.has("arm_tilt")).toBe(true);
    expect(engineTemplate.boundsMin[1]).toBeGreaterThanOrEqual(-0.002);

    // Quad mesh (`faceVertexCounts = [4]`), inline `customData = { ... }` braces, and `mimicJoint` round-trip
    const quadMimicUsda = SAMPLE_SAND3D_LAMP_USDA
      .replace(
        'def Scope "Geometry"\n    {',
        'def Scope "Geometry"\n    {\n        customData = { string cadSource = "quad_fixture" }',
      )
      .replace("int[] faceVertexCounts = [3, 3]\n                int[] faceVertexIndices = [0, 1, 2, 0, 2, 3]", "int[] faceVertexCounts = [4]\n                int[] faceVertexIndices = [0, 1, 2, 3]")
      .replace(
        "normal3f[] normals = [(0, -1, 0), (0, -1, 0), (0, -1, 0), (0, -1, 0), (0, -1, 0), (0, -1, 0)]",
        "normal3f[] normals = [(0, -1, 0), (0, -1, 0), (0, -1, 0), (0, -1, 0)]",
      )
      .replace(
        "float physics:upperLimit = 90",
        "float physics:upperLimit = 90\n            rel newton:mimicJoint = </articulated_desk_lamp/Joints/base_gear>\n            float newton:mimicCoef1 = -0.5",
      );
    const quadCompiled = convertSand3dUsdaToGlb(quadMimicUsda, { assetId: "sand3d-quad-lamp" });
    expect(quadCompiled.triangleCount).toBe(6); // 4 base triangles + 2 fan-triangulated quad triangles
    const quadTpl = parseGlbToTemplateSync(quadCompiled.glbBytes, "sand3d-quad-lamp");
    const parsedJoint = quadTpl.joints.get("arm_tilt");
    expect(parsedJoint?.mimicJoint).toBe("base_gear");
    expect(parsedJoint?.mimicRatio).toBeCloseTo(-0.5, 4);
  });

  it("re-ranks Sand3D search hits by entry/family over incidental program code matches and filters megascenes", async () => {
    const mockFetch: typeof fetch = (async () =>
      new Response(
        JSON.stringify({
          rows: [
            {
              row: {
                id: "001-armored",
                entry: "armored_car",
                family: "vehicle",
                program: "def build(): add_part('headlamp')",
                usda: "usda/001.usda",
                usda_bytes: 180_000,
                n_joints: 4,
                n_parts: 12,
                f_score: 0.9,
              },
            },
            {
              row: {
                id: "002-megawoods",
                entry: "lamp_forest_cluster",
                family: "nature",
                program: "def build(): pass",
                usda: "usda/002.usda",
                usda_bytes: 47_800_000, // > 2.2 MB guard!
                n_joints: 0,
                n_parts: 90,
                f_score: 0.95,
              },
            },
            {
              row: {
                id: "003-desklamp",
                entry: "brass_desk_lamp",
                family: "lamp",
                program: "def build(): pass",
                usda: "usda/003.usda",
                usda_bytes: 64_000,
                n_joints: 2,
                n_parts: 6,
                f_score: 0.88,
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      )) as unknown as typeof fetch;

    const hits = await searchSand3dHub({
      query: "lamp",
      datasets: ["sand3d-articraft"],
      fetchImpl: mockFetch,
    });

    expect(hits.some((h) => h.entryId === "002-megawoods")).toBe(false);
    expect(hits[0]?.entryId).toBe("003-desklamp");
  });

  it("stages diverse story prompts without Nobel-lab or sedan bias and resolves 100K Sand3D nouns cleanly", () => {
    const prompts = [
      {
        slug: "p-coastal",
        prompt: "A stone lighthouse guides a wooden sailboat across the misty sea.",
        expectedBuilder: "coastal_water",
      },
      {
        slug: "p-space",
        prompt: "An astronaut lands a rocket on Mars beside a giant crater boulder.",
        expectedBuilder: "planet_surface",
      },
      {
        slug: "p-forest",
        prompt: "How photosynthesis inside green plant leaves turns sunlight into energy in the forest.",
        expectedBuilder: "forest_clearing",
      },
      {
        slug: "p-sand3d-nouns",
        prompt: "A musician rides a vintage bicycle to play a grand piano under golden skies.",
        expectedBuilder: "open_horizon",
      },
    ] as const;

    for (const item of prompts) {
      const scene = buildInstantSceneFromPrompt({
        episodeSlug: item.slug,
        prompt: item.prompt,
      });
      expect(scene.environment.builder).toBe(item.expectedBuilder);
      expect(scene.environment.lightMood).not.toBe("tense_lab");
      expect(
        scene.props.some(
          (p) =>
            p.source.type === "catalog" &&
            (p.source.assetId === "wooden-workbench" || p.source.assetId === "aqua-regia-jar"),
        ),
      ).toBe(false);

      const lint = runMathSafeZoneLinter(scene);
      expect(lint.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    }

    const musicScene = buildInstantSceneFromPrompt({
      episodeSlug: "p-sand3d-nouns",
      prompt: "A musician rides a vintage bicycle to play a grand piano under golden skies.",
    });
    expect(
      musicScene.props.some(
        (p) => p.source.type === "sand3d" && (p.source.query === "bicycle" || p.source.query === "piano"),
      ),
    ).toBe(true);
  });
});
