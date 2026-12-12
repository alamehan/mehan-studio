import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { type FilmIntentV2, FilmIntentV2Schema, type IntentWorld } from "@mehan-studio/schema";
import { describe, expect, it } from "vitest";
import {
  intentToStoryBrief,
  intentToWorldKit,
  resolveIntentLook,
  storyBriefToIntent,
} from "../src/intent/FilmIntentCompat.js";

const corpus = JSON.parse(readFileSync(resolve(__dirname, "../../../benchmarks/film-corpus-v1.json"), "utf8")) as {
  briefs: Array<{ id: string; expect: { builder: string; lightMood: string; weather: string } }>;
};

/** How an AI would naturally describe each corpus world in intent vocabulary. */
const CORPUS_WORLDS: Record<string, Partial<IntentWorld> & Pick<IntentWorld, "place" | "setting">> = {
  "lab-night": { place: "a small chemistry lab", setting: "indoor", scale: "room", timeOfDay: "night", weather: "clear", mood: "tense" },
  "kitchen-day": { place: "a warm home kitchen", setting: "indoor", scale: "room", timeOfDay: "morning", weather: "clear", mood: "warm" },
  "snow-storm": { place: "a snowy mountain slope", setting: "outdoor", scale: "landscape", timeOfDay: "afternoon", weather: "snow", mood: "epic" },
  "rainy-street": { place: "a city street", setting: "outdoor", scale: "street", timeOfDay: "night", weather: "rain", mood: "mysterious" },
  "macro-abstract": { place: "inside a lithium battery", setting: "abstract", scale: "macro", timeOfDay: "noon", weather: "clear", mood: "wonder" },
  "autumn-field": { place: "an autumn forest edge", setting: "outdoor", scale: "landscape", timeOfDay: "golden_hour", weather: "autumn_leaves", mood: "calm" },
  "coast-dusk": { place: "a rocky coast with a lighthouse", setting: "outdoor", scale: "landscape", timeOfDay: "dusk", weather: "clear", mood: "wonder" },
  "candle-interior": { place: "a 1700s study", setting: "indoor", scale: "room", timeOfDay: "night", weather: "clear", mood: "warm" },
};

const sample = (): FilmIntentV2 =>
  FilmIntentV2Schema.parse({
    title: "Why does bread rise?",
    hook: "Your bread is breathing.",
    logline: "Yeast turns sugar into gas that inflates the dough.",
    world: { place: "a warm home kitchen", setting: "indoor", timeOfDay: "morning", mood: "warm" },
    cast: [{ id: "baker", name: "Baker", role: "Explains", look: "alamehan" }],
    props: [{ id: "dough-bowl", name: "Bowl of dough", importance: "hero" }],
    beats: [
      { id: "b01", narration: "Your bread is breathing.", visual: "Dough slowly swells in a bowl", function: "establish", focus: "dough-bowl" },
      { id: "b02", narration: "Yeast eats sugar and exhales gas.", visual: "X-ray of bubbles forming", function: "xray", hud: { kind: "counter", label: "CO2", value: "2x" } },
      { id: "b03", narration: "Heat sets the bubbles.", visual: "Loaf rises in the oven", function: "reveal", location: "the oven" },
    ],
  });

describe("Film Intent compat", () => {
  it("maps every corpus world to the expected set, light and weather", () => {
    for (const b of corpus.briefs) {
      const world = { scale: "room", timeOfDay: "afternoon", weather: "clear", mood: "warm", ...CORPUS_WORLDS[b.id] } as IntentWorld;
      const look = resolveIntentLook(world);
      expect({ id: b.id, builder: look.builder, lightMood: look.lightMood, weather: look.weather }).toEqual({
        id: b.id,
        builder: b.expect.builder,
        lightMood: b.expect.lightMood,
        weather: b.expect.weather,
      });
    }
  });

  it("never puts a frozen lake or a wide village on the wrong set", () => {
    const base = { setting: "outdoor", scale: "landscape", timeOfDay: "morning", weather: "snow", mood: "wonder" } as const;
    expect(resolveIntentLook({ ...base, place: "danau beku di pegunungan" }).builder).toBe("open_horizon");
    expect(resolveIntentLook({ ...base, place: "a frozen lake" }).builder).toBe("open_horizon");
    expect(resolveIntentLook({ ...base, weather: "clear", place: "a calm lake at dawn" }).builder).toBe("coastal_water");
    expect(resolveIntentLook({ ...base, place: "a mountain village" }).builder).toBe("open_horizon");
    // A village is its own set (cottages around a green), at any scale; a town street stays a street.
    expect(resolveIntentLook({ ...base, scale: "street", place: "a mountain village" }).builder).toBe("open_horizon");
    expect(resolveIntentLook({ ...base, scale: "street", place: "a busy town street" }).builder).toBe("exterior_road");
  });

  it("produces a valid v1 Story Brief with scene changes on new locations", () => {
    const brief = intentToStoryBrief(sample(), "Bread Rise!");
    expect(brief.episodeSlug).toBe("bread-rise");
    expect(brief.beats.map((b) => b.sceneId)).toEqual(["s01", "s01", "s02"]);
    expect(brief.beats[1]!.hudIdea).toBe("counter: CO2 2x");
    expect(brief.castPlan[0]!.rigStyle).toBe("alamehan");
  });

  it("derives an indoor World Kit from the world, never from AI numbers", () => {
    const kit = intentToWorldKit(sample(), "bread");
    expect(kit.baseBuilder).toBe("interior_room");
    expect(kit.lightMood).toBe("daylight");
    expect(kit.interiorFinish?.enabled).toBe(true);
  });

  it("round-trips a v1 brief into an intent without losing narration", () => {
    const brief = intentToStoryBrief(sample(), "bread");
    const kit = intentToWorldKit(sample(), "bread");
    const back = storyBriefToIntent(brief, kit);
    expect(back.beats.map((b) => b.narration)).toEqual(sample().beats.map((b) => b.narration));
    expect(back.world.setting).toBe("indoor");
    expect(back.aspect).toBe("16:9");
  });
});
