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
