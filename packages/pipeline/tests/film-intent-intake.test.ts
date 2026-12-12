import { describe, expect, it } from "vitest";
import { intentToStoryBrief } from "../src/intent/FilmIntentCompat.js";
import { intakeFilmIntent, matchIntentEnum } from "../src/intent/FilmIntentIntake.js";
import { directorViewOfIntent } from "../src/intent/FilmIntentVersions.js";
import {
  buildExpressIntentPrompt,
  buildStepIntentPrompt,
  estimatePromptTokens,
  INTENT_STEPS,
  mergeIntentParts,
} from "../src/intent/FilmIntentPrompts.js";

const CLEAN = {
  title: "Why does bread rise?",
  hook: "Your bread is breathing.",
  logline: "Yeast makes gas that inflates the dough.",
  world: { place: "a warm home kitchen", setting: "indoor", scale: "room", timeOfDay: "morning", weather: "clear", mood: "warm" },
  cast: [{ id: "baker", name: "Baker", role: "Explains", look: "alamehan" }],
  props: [{ id: "dough-bowl", name: "Bowl of dough", importance: "hero" }],
  beats: [
    { id: "b01", narration: "Your bread is breathing.", speaker: "narrator", visual: "Dough swells", function: "establish", focus: "dough-bowl" },
    { id: "b02", narration: "Yeast exhales gas.", speaker: "actor:baker", visual: "Bubbles bloom", function: "xray", focus: "baker" },
  ],
  sources: [
    { claim: "Yeast fermentation releases carbon dioxide", citation: "Encyclopaedia Britannica, 'Yeast'" },
    { claim: "Warmth speeds up proofing", citation: "Wikipedia, 'Proofing (baking technique)'" },
  ],
};

describe("matchIntentEnum", () => {
  it("accepts exact, synonym, Indonesian, multi-word and typo values", () => {
    expect(matchIntentEnum("weather", "rain")).toBe("rain");
    expect(matchIntentEnum("weather", "Hujan")).toBe("rain");
    expect(matchIntentEnum("weather", "light drizzle at night")).toBe("rain");
    expect(matchIntentEnum("timeOfDay", "Golden Hour")).toBe("golden_hour");
    expect(matchIntentEnum("timeOfDay", "senja")).toBe("dusk");
    expect(matchIntentEnum("mood", "mysterous")).toBe("mysterious");
    expect(matchIntentEnum("aspect", "vertical")).toBe("9:16");
    expect(matchIntentEnum("duration", 60)).toBe("full60s");
    expect(matchIntentEnum("duration", "about 30 seconds")).toBe("standard");
    expect(matchIntentEnum("setting", "banana")).toBeNull();
  });
});

describe("intakeFilmIntent", () => {
  it("accepts a clean intent without fixes", () => {
    const r = intakeFilmIntent(JSON.stringify(CLEAN));
    expect(r.ok).toBe(true);
    expect(r.needsRepair).toBe(false);
    expect(r.fixes).toEqual([]);
    expect(r.intent!.beats[1]!.speaker).toBe("actor:baker");
  });

  it("asks the AI for sources when a factual film has fewer than two (the lint gate needs two)", () => {
    const r = intakeFilmIntent(JSON.stringify({ ...CLEAN, sources: [CLEAN.sources[0]] }));
    expect(r.ok).toBe(true);
    expect(r.needsRepair).toBe(true);
    expect(r.ambiguities.join(" ")).toMatch(/at least 2 sources .*found 1/);
    expect(r.repairPrompt).toMatch(/at least 2 sources/);
    const fiction = intakeFilmIntent(JSON.stringify({ ...CLEAN, genre: "fiction", sources: [] }));
    expect(fiction.needsRepair).toBe(false);
  });

  it("repairs a messy chat reply: prose, fence, smart quotes, aliases, trailing commas", () => {
    const reply = `Sure! Here is your film plan:

\`\`\`json
{
  “Title”: “Kenapa roti mengembang?”,
  "language": "Indonesian",
  "aspect_ratio": "portrait",
  "location": { "tempat": "dapur rumah yang hangat", "type": "interior", "time": "pagi", "cuaca": "cerah", "tone": "cozy" },
  "characters": [ { "name": "Tukang Roti", "rigStyle": "hero" } ],
  "scenes": [
    { "voiceover": "Rotimu sedang bernapas.", "action": "Adonan mengembang pelan", "type": "intro" },
    { "line": "Ragi memakan gula dan mengeluarkan gas.", "visualDescription": "Gelembung muncul", "voice": "Tukang Roti", "overlay": "CO2 x1000" },
  ],
}
\`\`\`
Let me know if you want changes!`;
    const r = intakeFilmIntent(reply);
    expect(r.ok).toBe(true);
    const it = r.intent!;
    expect(it.lang).toBe("id");
    expect(it.aspect).toBe("9:16");
    expect(it.locations[0]!.setting).toBe("indoor");
    expect(it.locations[0]!.timeOfDay).toBe("morning");
    expect(it.locations[0]!.mood).toBe("warm");
    expect(it.beats).toHaveLength(2);
    expect(it.beats[0]!.function).toBe("establish");
    expect(it.beats[1]!.speaker).toBe("actor:tukang-roti");
    expect(it.beats[1]!.hud?.kind).toBe("label");
    expect(it.cast[0]!.look).toBe("main");
    expect(r.fixes.length).toBeGreaterThan(5);
    expect(r.fixes.some((f) => f.message.includes('renamed "scenes"'))).toBe(true);
  });

  it("closes a reply cut off by an output limit", () => {
    const full = JSON.stringify(CLEAN, null, 2);
    const cut = full.slice(0, full.indexOf('"Bubbles bloom"') + 8);
    const r = intakeFilmIntent(cut);
    expect(r.ok).toBe(true);
    expect(r.intent!.beats).toHaveLength(2);
    expect(r.fixes.some((f) => f.message.includes("cut off"))).toBe(true);
  });

  it("reads a bare list of lines as beats and fills the world from the idea", () => {
    const r = intakeFilmIntent('["Lightning is hotter than the sun.", "It heats the air in a flash."]', {
      idea: "Why thunder booms after lightning over a stormy city",
      lang: "en",
    });
    expect(r.ok).toBe(true);
    expect(r.intent!.beats.map((b) => b.narration)).toEqual(["Lightning is hotter than the sun.", "It heats the air in a flash."]);
    expect(r.intent!.locations[0]!.place).toContain("thunder");
    expect(r.needsRepair).toBe(true);
    expect(r.repairPrompt).toContain("place is not described");
  });

  it("upgrades a v1 Story Brief", () => {
    const r1 = intakeFilmIntent(JSON.stringify(CLEAN));
    const brief = intentToStoryBrief(directorViewOfIntent(r1.intent!).intent, "bread");
    const r = intakeFilmIntent(JSON.stringify(brief));
    expect(r.ok).toBe(true);
    expect(r.source).toBe("story_brief_v1");
    expect(r.intent!.beats.map((b) => b.narration)).toEqual(CLEAN.beats.map((b) => b.narration));
  });

  it("asks for a repair when there is no JSON or no beats", () => {
    const none = intakeFilmIntent("I cannot help with that.");
    expect(none.ok).toBe(false);
    expect(none.repairPrompt).toContain("please fix your Film Intent");
    const empty = intakeFilmIntent('{"title":"x","beats":[]}');
    expect(empty.ok).toBe(false);
    expect(empty.errors[0]).toContain("no beats");
  });
});

describe("Film Intent prompts", () => {
  const opts = { idea: "Why does ice float on water?", lang: "en" as const, aspect: "16:9" as const, duration: "standard" as const };

  // Quality over size: the prompt carries the whole catalog and the Sculta guide. The cap only
  // catches a runaway (any current model reads far more).
  it("keeps the Express prompt complete, within a sane size", () => {
    const p = buildExpressIntentPrompt(opts);
    expect(estimatePromptTokens(p)).toBeLessThan(40000);
    expect(p).toContain("Why does ice float on water?");
    expect(p).toContain('"golden_hour"');
    expect(p).toContain("Do not default to trains");
    expect(p).toContain("5-9 beats");
  });

  it("the Express example passes intake untouched", () => {
    const p = buildExpressIntentPrompt(opts);
    const example = p.slice(p.lastIndexOf("```json"));
    const r = intakeFilmIntent(example);
    expect(r.ok).toBe(true);
    expect(r.fixes.filter((f) => f.path !== "$")).toEqual([]);
  });

  it("merges step-by-step answers into a valid intent", () => {
    for (const step of INTENT_STEPS) expect(estimatePromptTokens(buildStepIntentPrompt(step, opts))).toBeLessThan(step === "cast_props" ? 40000 : 3000);
    const merged = mergeIntentParts([
      { title: "Ice floats", hook: "Ice should sink.", logline: "Hydrogen bonds open up ice.", beats: [{ id: "b01", narration: "Ice should sink.", visual: "A cube bobs" }] },
      { world: { place: "a frozen lake", setting: "outdoor", scale: "landscape", timeOfDay: "noon", weather: "snow", mood: "wonder" } },
      { cast: [{ id: "guide", name: "Guide", look: "alamehan" }], props: [{ id: "ice-cube", name: "Ice cube" }], beatDetails: [{ id: "b01", speaker: "actor:guide", focus: "ice-cube" }] },
    ]);
    const r = intakeFilmIntent(merged);
    expect(r.ok).toBe(true);
    expect(r.intent!.beats[0]!.speaker).toBe("actor:guide");
    expect(r.intent!.beats[0]!.focus).toBe("ice-cube");
    expect(r.intent!.locations[0]!.weather).toBe("snow");
  });
});
