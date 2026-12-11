import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { addMotivatedPracticals, applyGroundTint, applyLightPlanToRig } from "@mehan-studio/engine";
import { type FilmIntentV2, LightPlanSchema, SceneDocumentV1Schema } from "@mehan-studio/schema";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { directFilm } from "../src/director/DirectorBrain.js";
import { isLightSourceName, mixHex, resolveLightPlan } from "../src/director/LookResolver.js";
import { intentToWorldKit } from "../src/intent/FilmIntentCompat.js";
import { intakeFilmIntent } from "../src/intent/FilmIntentIntake.js";
import { directorViewOfIntent } from "../src/intent/FilmIntentVersions.js";
import { type FrameLightStats, evaluateLighting, lightingBandForIntent, measureFrameLight } from "../src/qa/LightingGate.js";

const corpus = JSON.parse(readFileSync(resolve(__dirname, "../../../benchmarks/film-intents-v1.json"), "utf8")).intents as Record<string, unknown>;
const intentOf = (id: string): FilmIntentV2 => directorViewOfIntent(intakeFilmIntent(corpus[id]).intent!).intent;
type World = FilmIntentV2["world"];
const world = (over: Partial<World>): World => ({ ...intentOf("kitchen-day").world, setting: "outdoor", weather: "clear", ...over });

const luma = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16);
  return 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
};
const warmth = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16);
  return (n >> 16) - (n & 255);
};

describe("Look Resolver", () => {
  it("lights by time of day: night is dimmer than noon, the sun low at dusk", () => {
    const noon = resolveLightPlan(world({ timeOfDay: "noon" }), "open_horizon");
    const night = resolveLightPlan(world({ timeOfDay: "night" }), "open_horizon");
    const dusk = resolveLightPlan(world({ timeOfDay: "dusk" }), "open_horizon");
    expect(night.key).toBeLessThan(noon.key * 0.4);
    expect(night.hemi).toBeLessThan(noon.hemi);
    expect(dusk.sunElevationDeg).toBeLessThan(10);
    expect(noon.sunElevationDeg).toBeGreaterThan(45);
    for (const p of [noon, night, dusk]) expect(LightPlanSchema.safeParse(p).success).toBe(true);
  });

  it("paints a warm dusk horizon and a dark night sky", () => {
    const dusk = resolveLightPlan(world({ timeOfDay: "dusk" }), "coastal_water").sky!;
    const night = resolveLightPlan(world({ timeOfDay: "night" }), "coastal_water").sky!;
    expect(warmth(dusk.horizonHex)).toBeGreaterThan(40);
    expect(luma(night.zenithHex)).toBeLessThan(luma(dusk.horizonHex) * 0.4);
  });

  it("weather greys the sky, dims the sun, thickens the air and covers ground in snow", () => {
    const clear = resolveLightPlan(world({ timeOfDay: "afternoon" }), "open_horizon");
    const storm = resolveLightPlan(world({ timeOfDay: "afternoon", weather: "storm" }), "open_horizon");
    const snow = resolveLightPlan(world({ timeOfDay: "afternoon", weather: "snow" }), "open_horizon");
    expect(storm.key).toBeLessThan(clear.key * 0.5);
    expect(storm.fogDensity!).toBeGreaterThan(clear.fogDensity!);
    expect(snow.groundTintHex).toBeDefined();
    expect(luma(snow.sky!.groundHex)).toBeGreaterThan(200);
    expect(clear.groundTintHex).toBeUndefined();
    // Fog matches the horizon so the ground dissolves into the sky.
    expect(snow.fogColorHex).toBe(snow.sky!.horizonHex);
  });

  it("lights rooms from windows by day and practicals by night, with no sky dome", () => {
    const day = resolveLightPlan(intentOf("kitchen-day").world, "interior_room");
    const night = resolveLightPlan(intentOf("candle-interior").world, "interior_room");
    expect(day.indoor && night.indoor).toBe(true);
    expect(day.sky).toBeUndefined();
    expect(night.practical).toBeGreaterThan(day.practical * 3);
    expect(night.key).toBeLessThan(day.key);
  });

  it("gives abstract sets an even studio light", () => {
    const plan = resolveLightPlan(intentOf("macro-abstract").world, "editorial_cyclorama");
    expect(plan.indoor).toBe(true);
    expect(plan.practical).toBe(0);
  });

  it("recognises light-source props", () => {
    for (const n of ["a single candle", "desk lamp", "glow-stick", "Oil lantern", "streetlight", "the lighthouse"]) {
      expect(isLightSourceName(n)).toBe(true);
    }
    for (const n of ["bookshelf", "wooden crate", "dough bowl", "lampshade maker's bench"].slice(0, 3)) {
      expect(isLightSourceName(n)).toBe(false);
    }
    expect(mixHex("#000000", "#ffffff", 0.5)).toBe("#808080");
  });

  it("puts a sunbeam only where there is a sun", () => {
    expect(intentToWorldKit(intentOf("kitchen-day"), "k").interiorFinish?.windowSunbeam).toBe(true);
    expect(intentToWorldKit(intentOf("candle-interior"), "c").interiorFinish?.windowSunbeam).toBe(false);
    expect(intentToWorldKit(intentOf("lab-night"), "l").interiorFinish?.windowSunbeam).toBe(false);
  });

  it("the Director writes the plan on every act and makes the candle a practical", () => {
    const film = directFilm(intentOf("candle-interior"), { slug: "candle" });
    expect(SceneDocumentV1Schema.safeParse(film.scene).success).toBe(true);
    for (const act of film.scene.scenes) expect(act.environment.lightPlan).toBeDefined();
    const ids = film.scene.environment.lightPlan!.practicalEntityIds ?? [];
    expect(ids.length).toBeGreaterThan(0);
    const actProps = film.scene.scenes.flatMap((a) => a.props ?? []);
    expect([...film.scene.props, ...actProps].some((p) => ids.includes(p.id))).toBe(true);
  });
});

describe("Light plan applier (engine)", () => {
  const plan = resolveLightPlan(intentOf("candle-interior").world, "interior_room");

  it("sets rig lights by role", () => {
    const root = new THREE.Group();
    const key = new THREE.DirectionalLight(0xffffff, 5);
    key.castShadow = true;
    const rim = new THREE.DirectionalLight(0xffffff, 5);
    rim.position.set(0, 3, -5);
    const fill = new THREE.DirectionalLight(0xffffff, 5);
    fill.position.set(0, 3, 5);
    const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 5);
    const practical = new THREE.PointLight(0xffffff, 5);
    root.add(key, rim, fill, hemi, practical);
    applyLightPlanToRig(root, plan);
    expect(key.intensity).toBe(plan.key);
    expect(rim.intensity).toBe(plan.rim);
    expect(fill.intensity).toBe(plan.fill);
    expect(hemi.intensity).toBe(plan.hemi);
    expect(practical.intensity).toBe(plan.practical);
    expect(key.position.y).toBeGreaterThan(0);
  });

  it("puts a practical inside each light-source prop and dims the pack's stray one", () => {
    const act = new THREE.Group();
    const rig = new THREE.Group();
    const stray = new THREE.PointLight(0xffffff, 2);
    rig.add(stray);
    const box = new THREE.Box3(new THREE.Vector3(1, 0.8, -1), new THREE.Vector3(1.2, 1.1, -0.8));
    const layout = { entities: new Map([["candle", { worldBox: box }]]) } as unknown as Parameters<typeof addMotivatedPracticals>[3];
    addMotivatedPracticals(act, rig, { ...plan, practicalEntityIds: ["candle", "missing"] }, layout);
    const lights = act.children.filter((c) => (c as THREE.PointLight).isPointLight) as THREE.PointLight[];
    expect(lights).toHaveLength(1);
    expect(lights[0]!.position.x).toBeCloseTo(1.1);
    expect(lights[0]!.position.y).toBeGreaterThan(box.max.y);
    expect(stray.intensity).toBeLessThan(2);
  });

  it("tints ground surfaces (also per-vertex terrain) but not hills", () => {
    const env = new THREE.Group();
    const groundMat = new THREE.MeshStandardMaterial({ color: 0x3f6212 });
    env.add(new THREE.Mesh(new THREE.BoxGeometry(20, 0.2, 20), groundMat));
    const terrainGeo = new THREE.PlaneGeometry(20, 20, 2, 2).rotateX(-Math.PI / 2);
    terrainGeo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(terrainGeo.attributes.position!.count * 3).fill(0.2), 3));
    env.add(new THREE.Mesh(terrainGeo, new THREE.MeshStandardMaterial({ vertexColors: true })));
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x334155 });
    const hill = new THREE.Mesh(new THREE.SphereGeometry(12, 8, 6), hillMat);
    hill.scale.set(1.3, 0.26, 0.55);
    env.add(hill);
    applyGroundTint(env, "#eef3f8");
    expect(groundMat.color.r).toBeGreaterThan(0.6);
    expect((terrainGeo.getAttribute("color") as THREE.BufferAttribute).getX(0)).toBeGreaterThan(0.6);
    expect(hillMat.color.getHex()).toBe(0x334155);
  });
});

describe("Lighting gate", () => {
  const frame = (fn: (x: number, y: number) => [number, number, number], w = 32, h = 32): FrameLightStats => {
    const px = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const [r, g, b] = fn(x / w, y / h);
        px.set([r, g, b, 255], (y * w + x) * 4);
      }
    }
    return measureFrameLight(px, w, h, 1);
  };
  const graded = frame((x) => [40 + x * 180, 40 + x * 170, 40 + x * 160]);

  it("passes a well-exposed frame with a full tonal range", () => {
    const report = evaluateLighting([graded], world({ timeOfDay: "afternoon" }));
    expect(report.issues.filter((i) => i.severity === "fail")).toHaveLength(0);
  });

  it("flags a night film lit like day", () => {
    const report = evaluateLighting([frame((x) => [150 + x * 100, 150 + x * 100, 150 + x * 100])], world({ timeOfDay: "night" }));
    expect(report.issues.some((i) => i.code === "OVEREXPOSED" && i.severity === "fail")).toBe(true);
  });

  it("flags green ground in a snow film", () => {
    const greenGround = frame((x, y) => (y > 0.66 ? [70, 150, 60] : [60 + x * 180, 70 + x * 180, 90 + x * 160]));
    const report = evaluateLighting([greenGround, greenGround, greenGround], world({ timeOfDay: "afternoon", weather: "snow" }));
    expect(report.issues.some((i) => i.code === "WEATHER_NOT_VISIBLE")).toBe(true);
  });

  it("flags crushed and flat frames, and widens the band at night", () => {
    const black = frame(() => [2, 2, 2]);
    const report = evaluateLighting([black], world({ timeOfDay: "afternoon" }));
    expect(report.issues.some((i) => i.code === "CRUSHED_SHADOWS")).toBe(true);
    expect(report.issues.some((i) => i.code === "FLAT_LIGHT")).toBe(true);
    expect(lightingBandForIntent(world({ timeOfDay: "night" })).maxMean).toBeLessThan(lightingBandForIntent(world({ timeOfDay: "noon" })).maxMean);
  });
});
