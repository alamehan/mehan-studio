import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { FilmIntentV3Schema, SceneDocumentV1Schema } from "@mehan-studio/schema";
import { describe, expect, it } from "vitest";
import { directFilm, fitNarrationToDuration } from "../src/director/DirectorBrain.js";
import { intakeFilmIntent } from "../src/intent/FilmIntentIntake.js";
import { migrateFilmIntentV2ToV3 } from "../src/intent/FilmIntentVersions.js";

const corpus = JSON.parse(readFileSync(resolve(__dirname, "../../../benchmarks/film-intents-v1.json"), "utf8")).intents as Record<string, unknown>;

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

describe("Film Intent v3", () => {
  it("migrates a v2 intent: its world and each beat location become locations", () => {
    const v2 = intakeFilmIntent(corpus["kitchen-day"]).intent!;
    expect(v2.schema).toBe("mehan.film_intent/v3");
    const again = migrateFilmIntentV2ToV3({
      schema: "mehan.film_intent/v2",
      title: "T",
      hook: "H",
      logline: "L",
      lang: "en",
      genre: "factual",
      aspect: "16:9",
      duration: "standard",
      world: { place: "a kitchen", setting: "indoor", scale: "room", timeOfDay: "morning", weather: "clear", mood: "warm" },
      cast: [],
      props: [],
      beats: [
        { id: "b01", narration: "One.", speaker: "narrator", visual: "v", function: "explain", focus: "place", energy: "medium" },
        { id: "b02", narration: "Two.", speaker: "narrator", visual: "v", function: "explain", focus: "place", energy: "medium", location: "The Oven" },
        { id: "b03", narration: "Three.", speaker: "narrator", visual: "v", function: "explain", focus: "place", energy: "medium", location: "the oven" },
      ],
      sources: [],
    });
    expect(again.locations.map((l) => l.place)).toEqual(["a kitchen", "The Oven"]);
    expect(again.beats.map((b) => b.location)).toEqual([undefined, "the-oven", "the-oven"]);
  });

  it("reads a v3 reply with three locations and rejects an unknown location id", () => {
    const r = intakeFilmIntent(JSON.stringify(THREE_PLACES));
    expect(r.ok).toBe(true);
    expect(r.source).toBe("film_intent_v3");
    expect(r.intent!.locations.map((l) => l.id)).toEqual(["study", "harbour", "village"]);
    expect(r.intent!.cast[0]!.look).toBe("main");
    const bad = FilmIntentV3Schema.safeParse({ ...THREE_PLACES, beats: [{ ...THREE_PLACES.beats[0], location: "moon" }] });
    expect(bad.success).toBe(false);
  });

  it("stands each act in its own location: set, weather and light", () => {
    const intent = intakeFilmIntent(THREE_PLACES).intent!;
    const { scene } = directFilm(intent, { slug: "letter" });
    expect(SceneDocumentV1Schema.safeParse(scene).success).toBe(true);
    expect(scene.scenes).toHaveLength(3);
    const [study, harbour, village] = scene.scenes;
    expect(study!.environment.builder).toBe("interior_room");
    expect(harbour!.environment.builder).toBe("coastal_water");
    expect(harbour!.environment.lightMood).toBe("overcast_storm");
    expect(village!.environment.weather).toBe("snow");
    expect(new Set(scene.scenes.map((a) => a.environment.worldKit?.worldId)).size).toBe(3);
    // b03 has no location: it stays in the harbour.
    expect(scene.beats.find((b) => b.id === "b03")!.sceneId).toBe(harbour!.id);
  });

  it("takes the score from musicMood when given", () => {
    const intent = intakeFilmIntent({ ...THREE_PLACES, musicMood: "epic" }).intent!;
    expect(directFilm(intent, { slug: "letter" }).scene.music.stemPackId).toBe("kinetic-pulse-01");
  });

  it("fits the narration to the chosen duration, and says what to cut when it cannot", () => {
    const long = intakeFilmIntent({ ...(corpus["kitchen-day"] as object), duration: "test8s" }).intent!;
    const fit = fitNarrationToDuration({ ...long, beats: long.beats });
    expect(fit.targetSec).toBe(8);
    expect(fit.speechSpeed).toBe(1.25);
    expect(fit.warning).toMatch(/cut about \d+ words/);
    const film = directFilm(long, { slug: "kitchen" });
    expect(film.scene.speechSpeed).toBe(1.25);
    expect(film.warnings.some((w) => w.includes("cut about"))).toBe(true);
    const ok = intakeFilmIntent(corpus["kitchen-day"]).intent!;
    expect(fitNarrationToDuration(ok).speechSpeed).toBeUndefined();
    expect(directFilm(ok, { slug: "kitchen" }).scene.speechSpeed).toBeUndefined();
  });
});
