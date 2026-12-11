import { readFileSync } from "node:fs";
import path from "node:path";
import { findCatalogProp, PRUNED_LEGACY_PROP_IDS, UPSTREAM_PROPS } from "@mehan-studio/assets-core";
import {
  compileWorldKitToGroup,
  DisposablePool,
  evaluateCameraAt,
  evaluateWorldSplineAt,
  solveActPlacements,
} from "@mehan-studio/engine";
import {
  buildContextualStagePrompt,
  buildFlagshipShowcaseTemplates,
  classifyUniversalAiReply,
  runMathSafeZoneLinter,
  runRetentionGate,
} from "@mehan-studio/pipeline";
import {
  EpisodeWordMapSchema,
  resolveEffectiveSceneActs,
  SceneDocumentV1Schema,
  StoryBriefV1Schema,
  WorldKitV1Schema,
} from "@mehan-studio/schema";
import { defaultStyleRegistry } from "@mehan-studio/styles";
import { describe, expect, it } from "vitest";

describe("reference-short True Parity & 6-Stage Unified Pipeline Foundation", () => {
  it("validates StoryBriefV1 & WorldKitV1, compiles WorldKit to Three.js meshes with radial-normal foliage, and verifies promoted built-in assets & legacy aliases", () => {
    const tpl = buildFlagshipShowcaseTemplates()[0]!;
    const brief = StoryBriefV1Schema.parse(tpl.storyBrief);
    expect(brief.schema).toBe("mehan.story_brief/v1");
    expect(brief.beats.length).toBeGreaterThanOrEqual(8);
    expect(brief.sources.length).toBeGreaterThanOrEqual(2);

    const kit = WorldKitV1Schema.parse(tpl.worldKit);
    expect(kit.schema).toBe("mehan.world_kit/v1");
    expect(kit.gradeSplines.length).toBe(2);
    expect(kit.signboards.length).toBeGreaterThanOrEqual(2);

    const pool = new DisposablePool();
    const compiled = compileWorldKitToGroup({
      worldKit: kit,
      stylePack: defaultStyleRegistry.get("cinema-3d"),
      quality: "draft",
      pool,
    });
    expect(compiled.group.children.length).toBeGreaterThanOrEqual(15);
    pool.disposeAll();
    expect(pool.size).toBe(0);

    // Promoted hero assets exist directly in UPSTREAM_PROPS, while 12 rough prototypes are pruned yet aliased
    for (const id of [
      "alamehan-character",
      "alamehan-npc",
      "sand-locomotive-blue",
      "rival-locomotive-red",
      "freight-boxcar",
      "depot-sand-tower",
    ]) {
      expect(UPSTREAM_PROPS.some((p) => p.id === id)).toBe(true);
    }
    expect(PRUNED_LEGACY_PROP_IDS.has("rage-sedan")).toBe(true);
    expect(UPSTREAM_PROPS.some((p) => p.id === "rage-sedan")).toBe(false);
    expect(findCatalogProp("rage-sedan")?.id).toBe("sand-locomotive-blue");
  });

  it("extrapolates coupled spline followOffsetM cleanly without stacking and pulls back manual 9:16 cameras", () => {
    const spline = {
      id: "climb",
      kind: "rail" as const,
      points: [
        [0, 0, 30] as [number, number, number],
        [0, 3, 0] as [number, number, number],
        [0, 6, -30] as [number, number, number],
      ],
      closed: false,
    };
    const car1 = evaluateWorldSplineAt(spline, 0.05, "linear", -7.5);
    const car2 = evaluateWorldSplineAt(spline, 0.05, "linear", -13.1);
    const gap = Math.hypot(
      car1.position[0] - car2.position[0],
      car1.position[1] - car2.position[1],
      car1.position[2] - car2.position[2],
    );
    expect(gap).toBeGreaterThan(5.0);

    const tpl = buildFlagshipShowcaseTemplates()[0]!;
    const manual16x9 = SceneDocumentV1Schema.parse({
      ...tpl.scene,
      canvasFormat: "16:9",
      cameraTrack: [
        {
          id: "man-1",
          at: { kind: "sec", sec: 0 },
          framing: { kind: "manual", position: [-6, 3, 18], target: [-2, 1.5, 10], fovDeg: 32 },
        },
      ],
    });
    const manual9x16 = SceneDocumentV1Schema.parse({
      ...manual16x9,
      canvasFormat: "9:16",
    });
    const act16 = resolveEffectiveSceneActs(manual16x9)[0]!;
    const act9 = resolveEffectiveSceneActs(manual9x16)[0]!;
    const pose16 = evaluateCameraAt({
      scene: manual16x9,
      wordMap: { schemaVersion: 1, episodeSlug: tpl.slug, totalDurationSec: 20, beats: [] },
      layout: solveActPlacements(manual16x9, act16, 0),
      timeSec: 0,
    });
    const pose9 = evaluateCameraAt({
      scene: manual9x16,
      wordMap: { schemaVersion: 1, episodeSlug: tpl.slug, totalDurationSec: 20, beats: [] },
      layout: solveActPlacements(manual9x16, act9, 0),
      timeSec: 0,
    });
    expect(pose9.position.distanceTo(pose9.target)).toBeGreaterThan(
      pose16.position.distanceTo(pose16.target) * 1.2,
    );
  });

  it("generates stage-aware BYOAI prompts and classifies StoryBrief, WorldKit, Foundry JSON, Sculta-Pipe, and Scene replies", () => {
    const tpl = buildFlagshipShowcaseTemplates()[0]!;
    const promptWorld = buildContextualStagePrompt("world", {
      episodeSlug: tpl.slug,
      locale: "en",
      storyBrief: tpl.storyBrief,
      worldKit: tpl.worldKit,
      scene: tpl.scene,
    });
    expect(promptWorld).toContain("mehan.world_kit/v1");
    expect(promptWorld).toContain("Alamehan");

    expect(classifyUniversalAiReply(JSON.stringify(tpl.storyBrief)).kind).toBe("story_brief");
    expect(classifyUniversalAiReply(JSON.stringify(tpl.worldKit)).kind).toBe("world_kit");
    expect(classifyUniversalAiReply(JSON.stringify(tpl.scene)).kind).toBe("scene_document");
    expect(
      classifyUniversalAiReply(`
// SCULTA_ID: vintage-signal-lamp
_body = box(0.3, 0.6, 0.3) | bevel(all, 0.02)
lamp = _body | unwrap(angle=45) | mat("blue", color=(0.15, 0.36, 0.55))
`).kind,
    ).toBe("sculta_script");

    const wordMap = EpisodeWordMapSchema.parse(
      JSON.parse(
        readFileSync(
          path.join(
            process.cwd(),
            "templates",
            "starter-workspace",
            "episodes",
            "alamehan-sand-locomotive",
            "word-map.json",
          ),
          "utf8",
        ),
      ),
    );
    const lint = runMathSafeZoneLinter(tpl.scene, wordMap);
    const ret = runRetentionGate(tpl.scene, wordMap);
    expect(lint.ok).toBe(true);
    expect(ret.ok).toBe(true);
  });
});
