import { describe, expect, it } from "vitest";
import {
  buildFlagshipShowcaseTemplates,
  buildInstantSceneFromPrompt,
  runMathSafeZoneLinter,
  runRetentionGate,
} from "../src/index.js";

describe("@mehan-studio/pipeline — Guided DirectorBrief, Cast-Free Object Cinema & Lakeside Showcase", () => {
  it("stages cast-free object_only 16:9 cinema scenes with narrator voice, 3-depth biome set-dressing, and 0 lint errors", () => {
    const scene = buildInstantSceneFromPrompt({
      episodeSlug: "lakeside-object-cinema",
      prompt:
        "Di tepi danau saat senja, mesin cuci tua berselimut lumut membuka pintunya menampilkan cahaya hangat dan tanaman pakis.",
      preferredStyleId: "cinema-3d",
      canvasFormat: "16:9",
      castMode: "object_only",
      episodeLang: "id",
      lightMood: "golden_hour",
      captionStyle: "cinema_clean",
      durationTarget: "standard",
    });

    expect(scene.cast).toEqual([]);
    expect(scene.canvasFormat).toBe("16:9");
    expect(scene.episodeLang).toBe("id");
    expect(scene.captionStyle).toBe("cinema_clean");
    expect(scene.styleId).toBe("cinema-3d");
    expect(scene.beats.length).toBeGreaterThanOrEqual(2);

    for (const beat of scene.beats) {
      expect(beat.speaker).toBe("narrator");
      expect(beat.actions).toEqual([]);
    }

    const activeProps =
      scene.scenes.length > 0 ? scene.scenes.flatMap((s) => s.props) : scene.props;
    expect(activeProps.length).toBeGreaterThanOrEqual(3);

    const spatial = runMathSafeZoneLinter(scene);
    const retention = runRetentionGate(scene);
    expect(spatial.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(spatial.ok).toBe(true);
    expect(retention.ok).toBe(true);
  });

  it("ships alamehan-sand-locomotive as the sole SegmentZero-parity Gold Master starter film with Alamehan + Alamehan NPC, WorldKit S-curve splines, coupled boxcars, localized X-Ray, animated HUD, and 0 lint errors", () => {
    const templates = buildFlagshipShowcaseTemplates({ includeRecordedWavPaths: true });
    expect(templates).toHaveLength(1);
    const flagship = templates[0]!;
    expect(flagship.slug).toBe("alamehan-sand-locomotive");
    expect(flagship.storyBrief.schema).toBe("mehan.story_brief/v1");
    expect(flagship.worldKit.schema).toBe("mehan.world_kit/v1");

    const scene = flagship.scene;
    expect(scene.scenes).toHaveLength(3);
    expect(scene.beats).toHaveLength(8);
    expect(scene.canvasFormat).toBe("16:9");
    expect(scene.captionStyle).toBe("cinema_clean");
    expect(scene.styleId).toBe("cinema-3d");
    expect(scene.speechSpeed).toBe(1.18);
    expect(scene.cast.some((c) => c.rigStyle === "alamehan")).toBe(true);
    expect(scene.cast.some((c) => c.rigStyle === "alamehan_npc")).toBe(true);
    expect(scene.hudTrack.length).toBeGreaterThanOrEqual(4);
    expect(scene.beats[0]?.recordedAudioPath).toBe("audio/b01.wav");
    expect(scene.beats[7]?.recordedAudioPath).toBe("audio/b08.wav");

    const spatial = runMathSafeZoneLinter(scene);
    const retention = runRetentionGate(scene);
    expect(spatial.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(spatial.ok).toBe(true);
    expect(retention.ok).toBe(true);
  });
});
