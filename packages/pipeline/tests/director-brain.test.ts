import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { evaluateCameraAt, getActWallBoxes, solveActPlacements } from "@mehan-studio/engine";
import { resolveActiveSceneActAtTime } from "@mehan-studio/schema";
import { describe, expect, it } from "vitest";
import { directFilm } from "../src/director/DirectorBrain.js";
import { resolveIntentProp } from "../src/director/PropResolver.js";
import { intakeFilmIntent } from "../src/intent/FilmIntentIntake.js";
import { buildPacedWordMap, evaluateFraming } from "../src/qa/FramingGate.js";
import { runMathSafeZoneLinter } from "../src/lint/MathSafeZoneLinter.js";
import { runRetentionGate } from "../src/lint/RetentionGate.js";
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

  // Every corpus film and the flagship's brief, as the Pipeline builds them, pass the layout and
  // retention lint: nothing stands inside anything else (an 8.7 m train is a long box, not a
  // circle), and factual films carry their sources.
  const flagshipBrief = JSON.parse(
    readFileSync(resolve(__dirname, "../../../templates/starter-workspace/episodes/alamehan-sand-locomotive/01-story-brief.json"), "utf8"),
  ) as unknown;
  for (const [id, raw] of [...Object.entries(corpus), ["flagship", flagshipBrief] as const]) {
    for (const aspect of ["16:9", "9:16", "1:1"] as const) {
      it(`stages ${id} at ${aspect} with no lint error or framing fail`, () => {
        const intake = intakeFilmIntent(id === "flagship" ? JSON.stringify(raw) : { ...(raw as object), aspect }, { aspect });
        const film = directFilm(intake.intent!, { slug: id });
        const errors = [
          ...runMathSafeZoneLinter(film.scene).diagnostics,
          ...runRetentionGate(film.scene).diagnostics,
        ].filter((d) => d.severity === "error");
        expect(errors.map((d) => `${d.code}: ${d.message}`)).toEqual([]);
        // No shot stands in or looks through the set's buildings and trees, or hides behind them.
        const framing = evaluateFraming(film.scene, { focusByBeat: film.focusByBeat });
        expect(framing.issues.filter((i) => i.severity === "fail").map((i) => `${i.beatId} ${i.code}: ${i.message}`)).toEqual([]);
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
    // A Noun Kit recipe is a real model of the thing (layer ai_recipe), not a stand-in.
    const battery = resolveIntentProp("Battery cell cutaway", undefined, { context: { setting: "abstract" } });
    expect(battery.source).toEqual({ type: "catalog", assetId: "kit-battery" });
    expect(battery.layer).toBe("ai_recipe");
    expect(battery.exact).toBe(true);
    expect(battery.sizeClass).toBe("small");
    // A thing nobody has modelled yet is never passed off as exact.
    const unknown = resolveIntentProp("Brass gyroscope", undefined, { context: { setting: "abstract" } });
    expect(unknown.exact).toBe(false);
    expect(unknown.layer).toBe("sand3d");
  });

  it("asks the asset library with the head noun last", () => {
    const r = resolveIntentProp("Gyroscope of brass");
    expect(r.source.type === "sand3d" ? r.source.query : "").toBe("brass gyroscope");
    // A singular that ends in s is not a plural.
    const a = resolveIntentProp("Abacus of jade");
    expect(a.source.type === "sand3d" ? a.source.query : "").toBe("jade abacus");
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

describe("camera paths (P4)", () => {
  // Within a shot the camera glides: no frame-to-frame jump (a pop reads as a broken cut), and
  // every shot with a move travels, wide shots in small rooms included.
  for (const id of ["coast-dusk", "candle-interior", "lab-night", "snow-storm"]) {
    for (const aspect of ["16:9", "9:16"] as const) {
      it(`${id} at ${aspect} moves smoothly in every shot`, () => {
        const intent = intakeFilmIntent({ ...(corpus[id] as object), aspect }).intent!;
        const scene = directFilm(intent, { slug: id }).scene;
        const wm = buildPacedWordMap(scene);
        const shots = new Map<string, { travel: number; maxStep: number; maxTurn: number; moving: boolean }>();
        let prev: { kf: string; p: number[]; d: number[] } | null = null;
        // The loop bridge whips back to the first shot over the last 0.25 s on purpose.
        const end = wm.totalDurationSec - (scene.loopBridge === "whip_pan" ? 0.3 : 0);
        for (let t = 0; t <= end; t += 1 / 15) {
          const { activeAct, actLocalSec } = resolveActiveSceneActAtTime(scene, wm, t);
          const pose = evaluateCameraAt({
            scene,
            wordMap: wm,
            layout: solveActPlacements(scene, activeAct, actLocalSec),
            timeSec: t,
            wallBoxes: getActWallBoxes(activeAct.environment),
          });
          // A whip pan swings hard through its cut on purpose (motion blur hides it).
          if (pose.cutTransition?.kind === "whip") {
            prev = null;
            continue;
          }
          const kf = pose.activeKeyframeId;
          const p = pose.position.toArray();
          const d = pose.target.clone().sub(pose.position).normalize().toArray();
          if (!shots.has(kf)) {
            const frame = scene.cameraTrack.find((k) => k.id === kf)?.framing as { move?: string } | undefined;
            shots.set(kf, { travel: 0, maxStep: 0, maxTurn: 0, moving: Boolean(frame?.move) });
          }
          if (prev && prev.kf === kf) {
            const s = shots.get(kf)!;
            const step = Math.hypot(p[0]! - prev.p[0]!, p[1]! - prev.p[1]!, p[2]! - prev.p[2]!);
            const dot = d[0]! * prev.d[0]! + d[1]! * prev.d[1]! + d[2]! * prev.d[2]!;
            s.travel += step;
            s.maxStep = Math.max(s.maxStep, step);
            s.maxTurn = Math.max(s.maxTurn, (Math.acos(Math.min(1, dot)) * 180) / Math.PI);
          }
          prev = { kf, p, d };
        }
        for (const [kf, s] of shots) {
          expect(s.maxStep, `${kf} jumps`).toBeLessThan(1.5);
          expect(s.maxTurn, `${kf} swings`).toBeLessThan(12);
          if (s.moving) expect(s.travel, `${kf} holds still`).toBeGreaterThan(0.12);
        }
      });
    }
  }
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
