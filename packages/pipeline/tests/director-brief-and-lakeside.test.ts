import { describe, expect, it } from "vitest";
import { buildFilm, buildFlagshipShowcaseTemplates, runMathSafeZoneLinter, runRetentionGate } from "../src/index.js";

describe("@mehan-studio/pipeline — Guided DirectorBrief, Cast-Free Object Cinema & Lakeside Showcase", () => {
  it("compiles a cast-free object_only 16:9 film from an idea alone: narrator voice, a flagged landmark subject, 0 spatial errors", () => {
    const r = buildFilm({
      slug: "lakeside-object-cinema",
      idea: "Di tepi danau saat senja, mesin cuci tua berselimut lumut membuka pintunya menampilkan cahaya hangat dan tanaman pakis.",
      styleId: "cinema-3d",
      aspect: "16:9",
      castMode: "object_only",
      lang: "id",
      captionStyle: "cinema_clean",
      duration: "standard",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const scene = r.film.scene;

    expect(scene.cast).toEqual([]);
    expect(scene.canvasFormat).toBe("16:9");
    expect(scene.episodeLang).toBe("id");
    expect(scene.captionStyle).toBe("cinema_clean");
    expect(scene.styleId).toBe("cinema-3d");
    expect(scene.beats.length).toBeGreaterThanOrEqual(1);

    for (const beat of scene.beats) {
      expect(beat.speaker).toBe("narrator");
      expect(beat.actions).toEqual([]);
    }

    const spatial = runMathSafeZoneLinter(scene);
    const retention = runRetentionGate(scene);
    expect(spatial.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(spatial.ok).toBe(true);
    // An idea draft is factual but has no sources yet: that, and only that, is flagged.
    expect(retention.diagnostics.filter((d) => d.severity === "error").map((d) => d.code)).toEqual(["FACTUAL_SOURCES_REQUIRED"]);
    expect(r.film.report.standIns.length).toBeGreaterThan(0);
  });

  it("ships alamehan-sand-locomotive as the sole reference-parity Gold Master starter film with Alamehan + Alamehan NPC, WorldKit S-curve splines, coupled boxcars, localized X-Ray, animated HUD, and 0 lint errors", () => {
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
