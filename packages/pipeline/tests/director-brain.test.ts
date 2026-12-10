import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { evaluateCameraAt, solveActPlacements } from "@mehan-studio/engine";
import { resolveActiveSceneActAtTime } from "@mehan-studio/schema";
import { describe, expect, it } from "vitest";
import { directFilm } from "../src/director/DirectorBrain.js";
import { resolveIntentProp } from "../src/director/PropResolver.js";
import { intakeFilmIntent } from "../src/intent/FilmIntentIntake.js";
import { buildPacedWordMap, evaluateFraming } from "../src/qa/FramingGate.js";
import { headNoun, isRelevantSand3dTitle } from "../src/sand3d/Sand3dRelevance.js";

const corpus = JSON.parse(readFileSync(resolve(__dirname, "../../../benchmarks/film-intents-v1.json"), "utf8")).intents as Record<string, unknown>;

describe("Director Brain", () => {
  for (const [id, raw] of Object.entries(corpus)) {
    for (const aspect of ["16:9", "9:16", "1:1"] as const) {
      it(`directs ${id} at ${aspect} with every shot framed`, () => {
        const intent = intakeFilmIntent({ ...(raw as object), aspect }).intent!;
        const film = directFilm(intent, { slug: id });
        const required = [
          ...intent.cast.map((c) => c.id),
          ...intent.props.filter((p) => p.importance !== "dressing").map((p) => p.id),
        ];
        const report = evaluateFraming(film.scene, { focusByBeat: film.focusByBeat, requiredEntityIds: required });
        expect(report.issues.filter((i) => i.severity === "fail")).toEqual([]);
        expect(film.scene.cameraSolver).toBe("fit");
        // One shot per beat, and never the same shot twice in a row.
        expect(report.metrics.beatsWithOwnShot01).toBe(1);
        expect(report.metrics.maxSameShotRun).toBe(1);
        // Every spoken line keeps its speaker on screen.
        for (const b of intent.beats) {
          if (b.speaker.startsWith("actor:")) {
            expect(film.scene.beats.find((x) => x.id === b.id)!.speaker).toBe(b.speaker);
          }
        }
      });
    }
  }

  it("is deterministic", () => {
    const intent = intakeFilmIntent(corpus["coast-dusk"]).intent!;
    expect(JSON.stringify(directFilm(intent, { slug: "a" }).scene)).toBe(JSON.stringify(directFilm(intent, { slug: "a" }).scene));
  });

  it("stages small story props on a surface and keeps props apart", () => {
    const intent = intakeFilmIntent(corpus["candle-interior"]).intent!;
    const act = directFilm(intent, { slug: "c" }).scene.scenes[0]!;
    const candle = act.props.find((p) => p.id === "candle")!;
    expect(candle.placement.mode).toBe("surface");
    const ground = act.props.filter((p) => p.placement.mode === "ground").map((p) => p.placement as { x: number; z: number });
    for (let i = 0; i < ground.length; i += 1) {
      for (let j = i + 1; j < ground.length; j += 1) {
        expect(Math.hypot(ground[i]!.x - ground[j]!.x, ground[i]!.z - ground[j]!.z)).toBeGreaterThan(0.4);
      }
    }
  });

  it("maps HUD intents to widgets laid out for the frame", () => {
    const intent = intakeFilmIntent({ ...(corpus["snow-storm"] as object), aspect: "9:16" }).intent!;
    const hud = directFilm(intent, { slug: "s" }).scene.hudTrack;
    expect(hud.map((h) => h.kind).sort()).toEqual(["gauge_meter", "versus_bar"]);
    expect(hud.every((h) => h.position === "top_center")).toBe(true);
  });

  it("starts a new act when the place changes", () => {
    const intent = intakeFilmIntent(corpus["kitchen-day"]).intent!;
    const scene = directFilm(intent, { slug: "k" }).scene;
    expect(scene.scenes.length).toBe(2);
    expect(scene.scenes[1]!.props[0]!.id).toBe("oven");
  });
});

describe("prop resolution", () => {
  it("matches by meaning, not by a shared word", () => {
    expect(resolveIntentProp("Wooden bench").source).toEqual({ type: "catalog", assetId: "park-bench" });
    expect(resolveIntentProp("Kitchen oven").source).toEqual({ type: "catalog", assetId: "kitchen-stove" });
    const flour = resolveIntentProp("Bag of flour");
    const flourAsset = flour.source.type === "catalog" ? flour.source.assetId : flour.source.type === "sand3d" ? flour.source.fallbackAssetId : undefined;
    expect(flourAsset).not.toBe("travel-backpack");
    const battery = resolveIntentProp("Battery cell cutaway", undefined, { context: { setting: "abstract" } });
    expect(battery.exact).toBe(false);
    expect(battery.sizeClass).toBe("small");
  });

  it("asks the asset library with the head noun last", () => {
    const r = resolveIntentProp("Bowl of dough");
    expect(r.source.type === "sand3d" ? r.source.query : "").toBe("dough bowl");
  });
});

describe("Sand3D relevance", () => {
  it("needs the same head noun", () => {
    expect(headNoun("Bowl of soup")).toBe("bowl");
    expect(isRelevantSand3dTitle("rescue dog", "Golden retriever dog")).toBe(true);
    expect(isRelevantSand3dTitle("rescue dog", "Dog door flap")).toBe(false);
    expect(isRelevantSand3dTitle("lithium ion", "Pavilion")).toBe(false);
    expect(isRelevantSand3dTitle("dough bowl", "Bagel dough")).toBe(false);
    expect(isRelevantSand3dTitle("candles", "Candle")).toBe(true);
  });
});

describe("camera solver compatibility", () => {
  it("leaves films without a solver choice on the legacy rig", () => {
    const intent = intakeFilmIntent(corpus["kitchen-day"]).intent!;
    const fitted = directFilm(intent, { slug: "k" }).scene;
    const legacy = { ...fitted, cameraSolver: undefined };
    const explicit = { ...fitted, cameraSolver: "legacy" as const };
    const wm = buildPacedWordMap(fitted);
    const t = wm.beats[2]!.startSec + 0.5;
    const pose = (scene: typeof fitted) => {
      const { activeAct, actLocalSec } = resolveActiveSceneActAtTime(scene, wm, t);
      const p = evaluateCameraAt({ scene, wordMap: wm, layout: solveActPlacements(scene, activeAct, actLocalSec), timeSec: t });
      return p.position.toArray().map((v) => +v.toFixed(5));
    };
    expect(pose(legacy)).toEqual(pose(explicit));
    expect(pose(legacy)).not.toEqual(pose(fitted));
  });
});
