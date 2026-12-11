import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { SceneDocumentV1 } from "@mehan-studio/schema";
import { describe, expect, it } from "vitest";
import { intakeFilmIntent } from "../src/intent/FilmIntentIntake.js";
import { directFilm } from "../src/director/DirectorBrain.js";
import { buildPacedWordMap, evaluateFraming } from "../src/qa/FramingGate.js";

const intents = JSON.parse(readFileSync(resolve(__dirname, "../../../benchmarks/film-intents-v1.json"), "utf8")).intents as Record<string, unknown>;

function baseScene(): SceneDocumentV1 {
  const intent = intakeFilmIntent(intents["kitchen-day"]).intent!;
  return directFilm(intent, { slug: "gate" }).scene;
}

function withManualCamera(scene: SceneDocumentV1, position: [number, number, number], target: [number, number, number]): SceneDocumentV1 {
  return {
    ...scene,
    cameraTrack: [{ id: "k1", at: { kind: "sec", sec: 0 }, framing: { kind: "manual", position, target, fovDeg: 34 }, shakePreset: "none" }],
  };
}

describe("framing gate", () => {
  it("paces beats like speech and keeps beat order", () => {
    const wm = buildPacedWordMap(baseScene());
    expect(wm.beats.length).toBe(6);
    for (let i = 1; i < wm.beats.length; i += 1) expect(wm.beats[i]!.startSec).toBeGreaterThan(wm.beats[i - 1]!.endSec);
  });

  it("fails a camera buried inside an object", () => {
    const scene = baseScene();
    const prop = [...scene.props, ...scene.scenes.flatMap((a) => a.props)].find((p) => p.placement.mode === "ground");
    expect(prop).toBeDefined();
    const pl = prop!.placement as { x: number; z: number };
    const r = evaluateFraming(withManualCamera(scene, [pl.x, 0.15, pl.z], [0, 1, 0]));
    expect(r.issues.some((i) => i.code === "CAMERA_INSIDE_GEOMETRY")).toBe(true);
    expect(r.ok).toBe(false);
  });

  it("fails a camera looking away from everything", () => {
    const r = evaluateFraming(withManualCamera(baseScene(), [0, 1.6, 3], [0, 1.6, 30]));
    expect(r.ok).toBe(false);
  });

  it("fails when the film drops what the intent asked for", () => {
    const scene = baseScene();
    expect(evaluateFraming(scene, { requiredEntityIds: ["dough-bowl"] }).issues.some((i) => i.code === "INTENT_PROP_MISSING")).toBe(false);
    const dropped = {
      ...scene,
      props: scene.props.filter((p) => p.id !== "dough-bowl"),
      scenes: scene.scenes.map((a) => ({ ...a, props: a.props.filter((p) => p.id !== "dough-bowl") })),
    };
    const r = evaluateFraming(dropped, { requiredEntityIds: ["dough-bowl"] });
    expect(r.issues.some((i) => i.code === "INTENT_PROP_MISSING")).toBe(true);
  });

  it("flags a static, monotonous camera", () => {
    const scene = withManualCamera(baseScene(), [0, 1.6, 4], [0, 1, 0]);
    const r = evaluateFraming(scene);
    expect(r.metrics.maxSameShotRun).toBe(6);
    expect(r.issues.some((i) => i.code === "MONOTONOUS_SHOTS")).toBe(true);
    expect(r.issues.some((i) => i.code === "STATIC_CAMERA")).toBe(true);
  });
});
