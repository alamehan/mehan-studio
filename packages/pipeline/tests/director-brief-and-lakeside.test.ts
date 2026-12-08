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

  it("ships lakeside-to-horizon as the sole ~60s 6-scene Gold Master starter film with sovereign Sand3D entries, articulated joints, and 0 lint errors", () => {
    const templates = buildFlagshipShowcaseTemplates({ includeRecordedWavPaths: true });
    expect(templates).toHaveLength(1);
    const lakeside = templates[0]!;
    expect(lakeside.slug).toBe("lakeside-to-horizon");

    const scene = lakeside.scene;
    expect(scene.scenes).toHaveLength(6);
    expect(scene.beats).toHaveLength(12);
    expect(scene.canvasFormat).toBe("16:9");
    expect(scene.captionStyle).toBe("cinema_clean");
    expect(scene.styleId).toBe("cinema-3d");
    expect(scene.environment.builder).toBe("coastal_water");
    expect(scene.environment.lightMood).toBe("golden_hour");
    expect(scene.beats[0]?.recordedAudioPath).toBe("audio/b01.wav");
    expect(scene.beats[11]?.recordedAudioPath).toBe("audio/b12.wav");

    const s01Props = scene.scenes[0]!.props;
    const washer = s01Props.find((p) => p.id === "s01-washer");
    expect(washer?.source.type).toBe("sand3d");
    if (washer?.source.type === "sand3d") {
      expect(washer.source.entryId).toBe(
        "articraft-rec_frontload_washing_machine_52b94a9988454debb281bd4533b853e3",
      );
      expect(washer.source.fallbackAssetId).toBe("washing-machine");
    }

    expect(
      scene.beats[0]?.propActions.some((pa) => pa.joint === "body_to_door"),
    ).toBe(true);

    const spatial = runMathSafeZoneLinter(scene);
    const retention = runRetentionGate(scene);
    expect(spatial.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(spatial.ok).toBe(true);
    expect(retention.ok).toBe(true);
  });
});
