import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { FilmIrV2Schema, SceneDocumentV1Schema } from "@mehan-studio/schema";
import { describe, expect, it } from "vitest";
import { compileFilm, hashFilmIr } from "../src/compiler/FilmCompiler.js";
import { intakeFilmIntent } from "../src/intent/FilmIntentIntake.js";
import { buildFlagshipShowcaseTemplates } from "../src/showcase/flagshipEpisodes.js";
import { buildFlagshipFilmIntent } from "../src/showcase/flagshipIntent.js";

const corpus = JSON.parse(readFileSync(resolve(__dirname, "../../../benchmarks/film-intents-v1.json"), "utf8")).intents as Record<string, unknown>;

describe("Film Compiler (F1 gate: the v1 briefs compile)", () => {
  for (const id of Object.keys(corpus)) {
    for (const aspect of ["9:16", "16:9"] as const) {
      it(`${id} ${aspect}: a valid scene and Film IR v2`, () => {
        const intake = intakeFilmIntent({ ...(corpus[id] as object), aspect });
        expect(intake.ok).toBe(true);
        const film = compileFilm(intake.intent!, { slug: id });
        expect(SceneDocumentV1Schema.safeParse(film.scene).success).toBe(true);
        expect(FilmIrV2Schema.safeParse(film.ir).success).toBe(true);
        // One shot per beat, each in a known location and act, with its camera event.
        expect(film.ir.shots.map((s) => s.id)).toEqual(intake.intent!.beats.map((b) => b.id));
        const locationIds = new Set(film.ir.locations.map((l) => l.id));
        const actIds = new Set(film.scene.scenes.map((a) => a.id));
        for (const s of film.ir.shots) {
          expect(locationIds.has(s.locationId)).toBe(true);
          expect(actIds.has(s.actId)).toBe(true);
          expect(s.events.some((e) => e.kind === "camera")).toBe(true);
        }
        // Every intent prop and character is accounted for; stand-ins are reported by name.
        for (const p of intake.intent!.props) expect(film.ir.assets.some((a) => a.intentId === p.id)).toBe(true);
        expect(film.ir.cast.map((c) => c.intentId)).toEqual(intake.intent!.cast.map((c) => c.id));
        expect(film.report.standIns).toEqual(film.ir.assets.filter((a) => a.standIn).map((a) => a.name));
        expect(film.ir.audio.musicPack).toBe(film.scene.music.stemPackId);
      });
    }
  }

  it("flagship (9th brief): the reference film compiles from its intent with its lines, cast and three locations", () => {
    const intent = buildFlagshipFilmIntent();
    const reference = buildFlagshipShowcaseTemplates()[0]!.scene;
    expect(intent.beats.map((b) => b.narration)).toEqual(reference.beats.map((b) => b.rawScript));
    const film = compileFilm(intent, { slug: "flagship" });
    expect(SceneDocumentV1Schema.safeParse(film.scene).success).toBe(true);
    expect(film.ir.locations.map((l) => l.id)).toEqual(["dry-hill", "wet-hill", "summit"]);
    expect(film.ir.locations.every((l) => l.actIds.length === 1)).toBe(true);
    expect(film.ir.locations[1]!.weather).toBe("rain");
    expect(film.ir.cast.map((c) => c.character.kind)).toEqual(["main", "npc"]);
    expect(film.ir.audio.musicPack).toBe("kinetic-pulse-01");
    expect(film.scene.beats.find((b) => b.id === "b02")!.speaker).toBe(`actor:${film.ir.cast[1]!.id}`);
  });

  it("is deterministic: the same intent gives the same IR hash; a changed line changes it", () => {
    const intent = intakeFilmIntent(corpus["kitchen-day"]).intent!;
    const a = compileFilm(intent, { slug: "k" });
    const b = compileFilm(intent, { slug: "k" });
    expect(a.ir.hash).toBe(b.ir.hash);
    expect(hashFilmIr(a.ir)).toBe(a.ir.hash);
    const edited = { ...intent, beats: intent.beats.map((x, i) => (i === 0 ? { ...x, narration: `${x.narration} Really.` } : x)) };
    expect(compileFilm(edited, { slug: "k" }).ir.hash).not.toBe(a.ir.hash);
  });

  it("names the main character and flags imported characters as stand-ins until they load", () => {
    const intent = intakeFilmIntent(corpus["kitchen-day"]).intent!;
    const withCustom = {
      ...intent,
      cast: [...intent.cast, { id: "robot", name: "Robot", role: "helper", look: "custom_glb" as const, accessory: "none" as const }],
    };
    const film = compileFilm(withCustom, { slug: "k" });
    expect(film.ir.cast[0]!.character).toEqual({ kind: "main", characterId: "alamehan", version: "latest" });
    expect(film.ir.cast.at(-1)!.character).toEqual({ kind: "custom_glb", assetId: "robot", standIn: true });
    expect(film.report.standIns).toContain("Robot");
  });

  it("records the length decision: target, natural estimate and speech speed", () => {
    const intent = intakeFilmIntent({ ...(corpus["kitchen-day"] as object), duration: "test8s" }).intent!;
    const film = compileFilm(intent, { slug: "k" });
    expect(film.ir.duration).toMatchObject({ mode: "test8s", targetSec: 8, speechSpeed: 1.25, fits: false });
    expect(film.ir.duration.naturalSec).toBeGreaterThan(8);
  });
});
