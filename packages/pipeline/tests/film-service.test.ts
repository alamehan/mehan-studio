import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { FilmIrV2Schema, SceneDocumentV1Schema } from "@mehan-studio/schema";
import { describe, expect, it } from "vitest";
import { buildFilm, draftIntentFromIdea, filmOptionsFromBody, inferWorldFromIdea } from "../src/compiler/FilmService.js";
import { intakeFilmIntent } from "../src/intent/FilmIntentIntake.js";

const corpus = JSON.parse(readFileSync(resolve(__dirname, "../../../benchmarks/film-intents-v1.json"), "utf8")).intents as Record<string, unknown>;

describe("Film service: every path goes through the compiler", () => {
  it("reads a world from an idea in English and Indonesian", () => {
    expect(inferWorldFromIdea("How a steam train climbs a snowy mountain pass at night")).toMatchObject({
      setting: "outdoor",
      scale: "landscape",
      weather: "snow",
      timeOfDay: "night",
    });
    expect(inferWorldFromIdea("Kenapa roti mengembang di dapur pagi hari?")).toMatchObject({
      setting: "indoor",
      scale: "room",
      timeOfDay: "morning",
      mood: "wonder",
    });
    expect(inferWorldFromIdea("Inside a cell, a virus finds its way in")).toMatchObject({ setting: "abstract", scale: "macro" });
    expect(inferWorldFromIdea("Badai petir di atas kota pelabuhan")).toMatchObject({ weather: "storm", scale: "street", mood: "tense" });
    // Short words match whole words only: "relativity" is not a railway, "rainbow" is not rain.
    expect(inferWorldFromIdea("Relativity explained with a rainbow")).toMatchObject({ weather: "clear" });
  });

  it("drafts a full intent from a plain idea: its sentences are the lines", () => {
    const r = draftIntentFromIdea("Why is the sea salty? Rivers carry salt from rocks. The sun takes the water and leaves the salt.");
    expect(r.ok).toBe(true);
    expect(r.intent!.lang).toBe("en");
    expect(r.intent!.beats.map((b) => b.narration)).toEqual([
      "Why is the sea salty?",
      "Rivers carry salt from rocks.",
      "The sun takes the water and leaves the salt.",
    ]);
    expect(r.intent!.beats.at(-1)!.function).toBe("outro");
    expect(r.intent!.cast[0]!.look).toBe("main");
    expect(draftIntentFromIdea("Kenapa langit berwarna biru dan bukan ungu?").intent!.lang).toBe("id");
  });

  it("builds a film from an idea alone, and says it is a draft", () => {
    const r = buildFilm({ slug: "sea", idea: "Why is the sea salty? Rivers carry salt.", aspect: "9:16", duration: "short15s" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.source).toBe("idea");
    expect(SceneDocumentV1Schema.safeParse(r.film.scene).success).toBe(true);
    expect(FilmIrV2Schema.safeParse(r.film.ir).success).toBe(true);
    expect(r.film.scene.canvasFormat).toBe("9:16");
    expect(r.film.ir.duration.mode).toBe("short15s");
    expect(r.film.report.warnings[0]).toMatch(/draft from the idea/);
  });

  it("re-builds from the stored intent (v3 or an older v2) with new options", () => {
    const intent = intakeFilmIntent(corpus["kitchen-day"]).intent!;
    const r = buildFilm({ slug: "k", storedIntent: intent, idea: "ignored", duration: "short15s", aspect: "9:16" });
    expect(r.ok && r.source).toBe("stored_intent");
    if (!r.ok) return;
    expect(r.film.intent.beats.map((b) => b.narration)).toEqual(intent.beats.map((b) => b.narration));
    expect(r.film.ir.duration.mode).toBe("short15s");
    expect(r.film.scene.canvasFormat).toBe("9:16");

    const v2 = { ...intent, schema: "mehan.film_intent/v2", world: intent.locations[0], cast: intent.cast.map((c) => ({ ...c, look: "alamehan" })) };
    delete (v2 as { locations?: unknown }).locations;
    const old = buildFilm({ slug: "k", storedIntent: v2 });
    expect(old.ok && old.source).toBe("stored_intent");
  });

  it("keeps an AI intent's own aspect and duration over the request's defaults", () => {
    const intent = { ...(corpus["kitchen-day"] as object), aspect: "9:16", duration: "test8s" };
    const r = buildFilm({ slug: "k", intent, aspect: "16:9", duration: "standard" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.film.scene.canvasFormat).toBe("9:16");
    expect(r.film.ir.duration.mode).toBe("test8s");
    const bare = { ...(corpus["kitchen-day"] as Record<string, unknown>) };
    delete bare.aspect;
    const filled = buildFilm({ slug: "k", intent: bare, aspect: "9:16" });
    expect(filled.ok && filled.film.scene.canvasFormat).toBe("9:16");
  });

  it("stages no characters in object-only mode", () => {
    const intent = intakeFilmIntent(corpus["kitchen-day"]).intent!;
    const r = buildFilm({ slug: "k", intent, castMode: "object_only" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.film.scene.cast).toHaveLength(0);
    expect(r.film.scene.beats.every((b) => b.speaker === "narrator")).toBe(true);
  });

  it("refuses an unusable AI reply with the intake report", () => {
    const r = buildFilm({ slug: "x", intent: "sorry, I cannot help with that" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.intake.ok).toBe(false);
  });

  it("reads request options under both the intent and the older Studio names", () => {
    expect(filmOptionsFromBody({ episodeLang: "id", canvasFormat: "9:16", durationTarget: "test8s", castMode: "object_only" })).toEqual({
      lang: "id",
      aspect: "9:16",
      duration: "test8s",
      castMode: "object_only",
    });
    expect(filmOptionsFromBody({ lang: "xx", styleId: "../evil", assetPolicy: "local_only" })).toEqual({ assetPolicy: "local_only" });
  });
});

describe("Idea drafts: places, clauses and named models", () => {
  it("turns a one-sentence journey through four places into four locations with their objects", () => {
    const r = buildFilm({
      slug: "musisi",
      idea: "Seorang musisi muda bangun di kamar pagi, bersepeda melewati halte jalan kota, singgah memetik gitar di bangku taman dekat kolam, lalu tiba di mercusuar pantai saat senja.",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.film.intent.genre).toBe("fiction");
    expect(r.film.intent.lang).toBe("id");
    expect(r.film.scene.scenes.map((a) => a.environment.builder)).toEqual(["interior_room", "exterior_road", "forest_clearing", "coastal_water"]);
    expect(r.film.ir.assets.map((a) => a.assetId)).toEqual(expect.arrayContaining(["acoustic-guitar", "park-bench", "coastal-lighthouse"]));
    expect(r.film.ir.locations.at(-1)!.timeOfDay).toBe("dusk");
  });

  it("stages the models an English idea names, the Owner's library first", () => {
    const r = buildFilm({ slug: "harbor", idea: "At golden dawn, a stone lighthouse guides a wooden sailboat across the harbor." });
    expect(r.ok && r.film.scene.scenes[0]!.environment.builder).toBe("coastal_water");
    if (!r.ok) return;
    expect(r.film.scene.scenes.flatMap((a) => a.props).map((p) => (p.source.type === "catalog" ? p.source.assetId : ""))).toEqual(
      expect.arrayContaining(["coastal-lighthouse", "wooden-sailboat"]),
    );
  });

  it("never stages an indoor-only object outdoors", () => {
    const r = buildFilm({ slug: "bed", idea: "He wakes in his bedroom next to the bed. Then he walks to the beach by the sea." });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const beach = r.film.scene.scenes.at(-1)!;
    expect(beach.environment.builder).toBe("coastal_water");
    expect(beach.props.some((p) => p.source.type === "catalog" && p.source.assetId === "cozy-bed")).toBe(false);
  });
});

describe("Main character from the character library", () => {
  const idea = "Why is the sea salty? Rivers carry salt from rocks. The sun takes the water and leaves the salt.";

  it("plays every main cast member with the chosen library model and records the pin in the IR", () => {
    const built = buildFilm({
      slug: "salty-sea",
      idea,
      mainCharacter: { characterId: "my-hero", version: "3", assetId: "bank-my-hero" },
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const main = built.film.scene.cast[0]!;
    expect(main.rigStyle).toBe("custom_glb");
    expect(main.assetId).toBe("bank-my-hero");
    expect(built.film.ir.cast[0]!.character).toEqual({ kind: "main", characterId: "my-hero", version: "3" });
  });

  it("defaults to Alamehan following the latest version", () => {
    const built = buildFilm({ slug: "salty-sea", idea });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.film.scene.cast[0]!.rigStyle).toBe("alamehan");
    expect(built.film.ir.cast[0]!.character).toEqual({ kind: "main", characterId: "alamehan", version: "latest" });
  });

  it("takes only a well-formed choice from a request body", () => {
    expect(filmOptionsFromBody({ mainCharacter: { characterId: "alamehan", version: "latest" } }).mainCharacter).toEqual({
      characterId: "alamehan",
      version: "latest",
    });
    expect(filmOptionsFromBody({ mainCharacter: { characterId: "../x", version: "latest" } }).mainCharacter).toBeUndefined();
    expect(filmOptionsFromBody({ mainCharacter: "alamehan" }).mainCharacter).toBeUndefined();
  });
});
