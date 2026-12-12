import { type FilmIntentV2, FilmIntentV2Schema, SceneDocumentV1Schema } from "@mehan-studio/schema";
import { describe, expect, it } from "vitest";
import { directFilm } from "../src/director/DirectorBrain.js";

const make = (over: Partial<FilmIntentV2> & { beatCount?: number } = {}): FilmIntentV2 => {
  const n = over.beatCount ?? 6;
  return FilmIntentV2Schema.parse({
    title: "Why does it snow?",
    hook: "Every snowflake starts as dust.",
    logline: "Water vapour freezes onto dust and grows into crystals.",
    aspect: "9:16",
    duration: "standard",
    world: { place: "a snowy mountain village", setting: "outdoor", scale: "landscape", timeOfDay: "afternoon", weather: "snow", mood: "epic" },
    cast: [
      { id: "guide", name: "Guide", role: "Explains", look: "alamehan" },
      { id: "kid", name: "Kid", role: "Asks", look: "alamehan_npc" },
    ],
    beats: Array.from({ length: n }, (_, i) => ({
      id: `b${String(i + 1).padStart(2, "0")}`,
      narration: i === 1 ? "Dust floats high up. Vapour freezes onto it!" : `Line number ${i + 1} about snow`,
      speaker: i === 2 ? "actor:kid" : i === 3 ? "actor:guide" : "narrator",
      visual: `Visual ${i + 1}`,
    })),
    ...over,
  });
};

describe("directFilm (skeleton + Director, no legacy builder)", () => {
  it("keeps one scene beat per intent beat with the exact spoken lines", () => {
    const intent = make();
    const { scene } = directFilm(intent, { slug: "Snow Film" });
    expect(SceneDocumentV1Schema.safeParse(scene).success).toBe(true);
    expect(scene.beats.map((b) => b.rawScript)).toEqual(intent.beats.map((b) => b.narration));
    expect(scene.episodeSlug).toBe("snow-film");
    expect(scene.canvasFormat).toBe("9:16");
    // Every intent character is staged.
    expect(scene.cast.map((c) => c.displayName)).toEqual(["Guide", "Kid"]);
  });

  it("takes the world look from the intent, not from the narration", () => {
    const { scene, worldKit } = directFilm(make(), { slug: "snow" });
    expect(scene.environment.builder).toBe("open_horizon");
    expect(scene.environment.lightMood).toBe("overcast_storm");
    expect(scene.environment.weather).toBe("snow");
    expect(scene.environment.worldKit?.worldId).toBe(worldKit.worldId);
    for (const act of scene.scenes) expect(act.environment.lightMood).toBe("overcast_storm");
  });

  it("maps character speakers onto the scene cast", () => {
    const { scene } = directFilm(make(), { slug: "snow" });
    const castIds = new Set(scene.cast.map((c) => c.id));
    for (const b of scene.beats) {
      if (b.speaker !== "narrator") expect(castIds.has(b.speaker.slice(6))).toBe(true);
    }
    expect(scene.beats[3]!.speaker).toMatch(/^actor:/);
  });

  it("keeps every beat of a long film (no 16-line cap)", () => {
    const intent = make({ beatCount: 20, duration: "full60s" });
    const { scene } = directFilm(intent, { slug: "snow" });
    expect(scene.beats.length).toBe(20);
    // Every beat has its shot; a long beat may be cut into two (editing tempo).
    const shotBeats = new Set(scene.cameraTrack.map((k) => (k.at as { beatId?: string }).beatId));
    expect(scene.beats.every((b) => shotBeats.has(b.id))).toBe(true);
    expect(scene.cameraTrack.length).toBeLessThanOrEqual(40);
    expect(scene.beats.map((b) => b.rawScript)).toEqual(intent.beats.map((b) => b.narration));
  });

  it("scores the film from its mood", () => {
    expect(directFilm(make(), { slug: "snow" }).scene.music.stemPackId).toBe("kinetic-pulse-01");
    const calm = make({
      world: { place: "a quiet garden", setting: "outdoor", scale: "room", timeOfDay: "morning", weather: "clear", mood: "calm" },
    });
    expect(directFilm(calm, { slug: "garden" }).scene.music.stemPackId).toBe("storybook-warm-01");
  });

  it("builds an indoor night film for an indoor intent", () => {
    const intent = make({
      world: { place: "a 1700s study lit by candles", setting: "indoor", scale: "room", timeOfDay: "night", weather: "clear", mood: "warm" },
    });
    const { scene } = directFilm(intent, { slug: "candle" });
    expect(scene.environment.builder).toBe("interior_room");
    expect(scene.environment.lightMood).toBe("ember");
    expect(scene.environment.weather).toBeUndefined();
  });
});
