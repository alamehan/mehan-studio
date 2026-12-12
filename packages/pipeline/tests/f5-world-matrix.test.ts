/**
 * F5 world matrix: every location, scale, weather and time of the coverage matrix
 * (benchmarks/coverage-briefs-v2.json) compiles, through the film service, to a world the engine
 * renders differently: its own set, weather particles, light and sky.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { SceneDocumentV1 } from "@mehan-studio/schema";
import { describe, expect, it } from "vitest";
import { buildFilm } from "../src/compiler/FilmService.js";
import { buildExpressIntentPrompt } from "../src/intent/FilmIntentPrompts.js";

const root = resolve(__dirname, "../../..");
const corpus = JSON.parse(readFileSync(resolve(root, "benchmarks/film-intents-v1.json"), "utf8")).intents as Record<string, Record<string, unknown>>;
const briefs = JSON.parse(readFileSync(resolve(root, "benchmarks/coverage-briefs-v2.json"), "utf8")) as { briefs: Array<{ axes: Record<string, string | string[]> }> };

type World = Record<string, unknown>;
const OUT: World = { place: "a quiet hilltop", setting: "outdoor", scale: "landscape", timeOfDay: "morning", weather: "clear", mood: "wonder" };

/** One world per matrix value (what an AI intent would say for a brief on that axis). */
const MATRIX: Record<"location" | "scale" | "weather" | "time", Record<string, World>> = {
  location: {
    interior: { ...OUT, place: "a bakery kitchen", setting: "indoor", scale: "room" },
    exterior: OUT,
    micro: { ...OUT, place: "the grass under a garden bench", setting: "micro", scale: "macro" },
    underwater: { ...OUT, place: "a coral reef", setting: "underwater" },
    space: { ...OUT, place: "high above the Earth", setting: "space", scale: "planet" },
    "cross-section": { ...OUT, place: "a farm field", cutaway: true },
  },
  scale: {
    macro: { ...OUT, place: "a tiny moss garden", scale: "macro" },
    room: { ...OUT, place: "a study", setting: "indoor", scale: "room" },
    street: { ...OUT, place: "a town street", scale: "street" },
    village: { ...OUT, place: "a hillside village", scale: "village" },
    valley: { ...OUT, place: "a green river land", scale: "valley" },
    planet: { ...OUT, place: "the whole planet", scale: "planet" },
  },
  weather: {
    clear: OUT,
    overcast: { ...OUT, weather: "overcast" },
    rain: { ...OUT, weather: "rain" },
    storm: { ...OUT, weather: "storm" },
    snow: { ...OUT, weather: "snow" },
    blizzard: { ...OUT, weather: "blizzard" },
    fog: { ...OUT, weather: "fog" },
    "wind-leaves": { ...OUT, weather: "autumn_leaves" },
    heat: { ...OUT, place: "a desert road", weather: "heat" },
  },
  time: {
    dawn: { ...OUT, timeOfDay: "dawn" },
    morning: OUT,
    noon: { ...OUT, timeOfDay: "noon" },
    "golden-hour": { ...OUT, timeOfDay: "golden_hour" },
    dusk: { ...OUT, timeOfDay: "dusk" },
    night: { ...OUT, timeOfDay: "night" },
    "interior-practicals": { ...OUT, place: "a candle-lit study", setting: "indoor", scale: "room", timeOfDay: "night" },
  },
};

function compile(world: World): SceneDocumentV1["environment"] {
  const res = buildFilm({ slug: "world-matrix", intent: { ...corpus["kitchen-day"]!, world } });
  if (!res.ok) throw new Error(`refused: ${JSON.stringify(res.intake).slice(0, 300)}`);
  return res.film.scene.environment;
}

const env = (axis: keyof typeof MATRIX, value: string) => compile(MATRIX[axis][value]!);

describe("world matrix", () => {
  it("maps every value the coverage briefs use", () => {
    for (const axis of ["location", "scale", "weather", "time"] as const) {
      const used = new Set(briefs.briefs.flatMap((b) => [b.axes[axis] ?? []].flat()));
      for (const v of used) expect(MATRIX[axis][v], `${axis}: ${v}`).toBeDefined();
    }
  });

  it("locations: each is its own set", () => {
    expect(env("location", "interior").builder).toBe("interior_room");
    expect(env("location", "exterior").builder).toBe("open_horizon");
    const micro = env("location", "micro");
    expect(micro.builder).toBe("micro_world");
    expect(micro.lightPlan?.sky?.ridges).toBe(false);
    const sea = env("location", "underwater");
    expect(sea.builder).toBe("underwater_reef");
    expect(sea.lightPlan?.fogColorHex).toMatch(/^#0/);
    expect(sea.lightPlan?.sky?.clouds).toBe(false);
    const space = env("location", "space");
    expect(space.builder).toBe("space_void");
    expect(space.lightPlan?.sky).toMatchObject({ void: true, stars: 1, ridges: false });
    expect(space.lightPlan?.sky?.planet).toBeDefined();
    expect(space.lightPlan?.fogDensity).toBe(0);
    expect(env("location", "cross-section").builder).toBe("cross_section");
  });

  it("scales: macro to planet", () => {
    expect(env("scale", "macro").builder).toBe("diorama_island");
    expect(env("scale", "room").builder).toBe("interior_room");
    expect(env("scale", "street").builder).toBe("exterior_road");
    const village = env("scale", "village");
    expect(village.builder).toBe("open_horizon");
    expect(village.worldKit?.structures.filter((s) => s.kind === "stone_cottage").length).toBeGreaterThanOrEqual(6);
    expect(env("scale", "valley").builder).toBe("valley_corridor");
    const planet = env("scale", "planet");
    expect(planet.builder).toBe("space_void");
    expect(planet.lightPlan?.sky?.planet?.sizeDeg).toBeGreaterThanOrEqual(25);
  });

  it("weather: every kind reaches the set, each with its own particles and light", () => {
    const kinds = Object.fromEntries(Object.keys(MATRIX.weather).map((w) => [w, env("weather", w)]));
    expect(kinds.clear!.weather ?? "none").toBe("none");
    expect(kinds.overcast!.weather).toBe("overcast");
    expect(kinds.rain!.weather).toBe("drizzle_rain");
    expect(kinds.storm!.weather).toBe("storm");
    expect(kinds.snow!.weather).toBe("snow");
    expect(kinds.blizzard!.weather).toBe("blizzard");
    expect(kinds.fog!.weather).toBe("fog");
    expect(kinds["wind-leaves"]!.weather).toBe("autumn_leaves");
    expect(kinds.heat!.weather).toBe("heat");
    // Light: storms are darker than rain, a blizzard is the thickest air, heat the hardest sun.
    const key = (w: string) => kinds[w]!.lightPlan!.key;
    const fog = (w: string) => kinds[w]!.lightPlan!.fogDensity ?? 0;
    expect(key("storm")).toBeLessThan(key("rain"));
    expect(key("heat")).toBeGreaterThan(key("clear"));
    expect(fog("blizzard")).toBeGreaterThan(fog("fog") - 0.001);
    expect(fog("fog")).toBeGreaterThan(fog("clear") * 4);
    expect(kinds.blizzard!.lightPlan?.groundTintHex).toBeDefined();
    // No two weathers look the same.
    const looks = new Set(Object.values(kinds).map((e) => `${e.weather}|${e.lightPlan?.key}|${e.lightPlan?.sky?.horizonHex}`));
    expect(looks.size).toBe(Object.keys(kinds).length);
  });

  it("time: seven distinct lights; stars at night; practicals carry the night indoors", () => {
    const plans = Object.fromEntries(Object.keys(MATRIX.time).map((t) => [t, env("time", t).lightPlan!]));
    const outdoor = ["dawn", "morning", "noon", "golden-hour", "dusk", "night"];
    expect(new Set(outdoor.map((t) => `${plans[t]!.sunElevationDeg}|${plans[t]!.keyColorHex}`)).size).toBe(6);
    expect(plans.night!.sky?.stars).toBeGreaterThan(0.5);
    expect(plans.noon!.sky?.stars ?? 0).toBe(0);
    expect(plans["interior-practicals"]!.indoor).toBe(true);
    expect(plans["interior-practicals"]!.practical).toBeGreaterThanOrEqual(3);
  });

  it("several locations in one film keep their own worlds", () => {
    const res = buildFilm({
      slug: "matrix-tour",
      intent: {
        ...corpus["kitchen-day"]!,
        schema: "mehan.film_intent/v3",
        world: undefined,
        locations: [
          { id: "reef", ...MATRIX.location.underwater },
          { id: "orbit", ...MATRIX.location.space },
          { id: "village", ...MATRIX.scale.village, weather: "blizzard" },
        ],
        beats: [
          { id: "b01", speaker: "narrator", narration: "Under the sea, the reef is busy.", location: "reef" },
          { id: "b02", speaker: "narrator", narration: "High above, the planet turns.", location: "orbit" },
          { id: "b03", speaker: "narrator", narration: "Down in the village, the snow piles up.", location: "village" },
        ],
      },
    });
    if (!res.ok) throw new Error("refused");
    const acts = res.film.scene.scenes;
    expect(acts.map((a) => a.environment.builder)).toEqual(["underwater_reef", "space_void", "open_horizon"]);
    expect(acts[2]?.environment.weather).toBe("blizzard");
  });

  it("the AI's prompt names the new places", () => {
    const p = buildExpressIntentPrompt({ idea: "Why is the sea salty?", lang: "en" });
    for (const w of ["underwater", "space", "micro", "cutaway", "blizzard", "heat", "village", "planet"]) expect(p).toContain(w);
  });
});
