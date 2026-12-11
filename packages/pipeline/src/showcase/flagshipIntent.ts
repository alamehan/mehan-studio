import { FILM_INTENT_V3_SCHEMA_ID, type FilmIntentV3, FilmIntentV3Schema } from "@mehan-studio/schema";
import { buildSandLocomotiveStoryBrief } from "./flagshipEpisodes.js";

/**
 * The flagship reference film ("Why Every Train Carries Sand") as a Film Intent v3: the same
 * story, lines, cast and three locations, so the Film Compiler can make it like any other film.
 * The hand-staged showcase scene stays as the reference it is measured against.
 */
export function buildFlagshipFilmIntent(): FilmIntentV3 {
  const brief = buildSandLocomotiveStoryBrief();
  const line = (id: string) => brief.beats.find((b) => b.id === id)!.rawScript;
  return FilmIntentV3Schema.parse({
    schema: FILM_INTENT_V3_SCHEMA_ID,
    title: brief.title,
    hook: brief.hook,
    logline: brief.logline,
    lang: "en",
    genre: "factual",
    aspect: "16:9",
    duration: "standard",
    musicMood: "epic",
    locations: [
      {
        id: "dry-hill",
        place: "Sand Creek depot and the first dry mountain railway hill",
        setting: "outdoor",
        scale: "landscape",
        era: "steam age",
        timeOfDay: "golden_hour",
        weather: "clear",
        mood: "epic",
      },
      {
        id: "wet-hill",
        place: "the second hill's steep rails under cold drizzle and fallen leaves",
        setting: "outdoor",
        scale: "landscape",
        era: "steam age",
        timeOfDay: "afternoon",
        weather: "rain",
        mood: "tense",
      },
      {
        id: "summit",
        place: "the summit of the mountain railway pass",
        setting: "outdoor",
        scale: "landscape",
        era: "steam age",
        timeOfDay: "golden_hour",
        weather: "clear",
        mood: "epic",
      },
    ],
    cast: [
      { id: "alamehan", name: "Alamehan", role: "Hero engineer piloting Sand Express #1", look: "main", accessory: "none" },
      { id: "vance", name: "Vance", role: "Rival conductor on Hilltop Express #7 without sand", look: "alamehan_npc", accessory: "cap" },
    ],
    props: [
      { id: "blue-loco", name: "Prussian blue steam locomotive", importance: "hero" },
      { id: "red-loco", name: "crimson rival steam locomotive", importance: "hero" },
      { id: "boxcar", name: "weathered timber freight boxcar", importance: "support" },
      { id: "sand-tower", name: "timber sand supply tower", importance: "support" },
    ],
    beats: [
      { id: "b01", narration: line("b01"), speaker: "narrator", visual: "Two freight trains leave the depot side by side", function: "establish", focus: "blue-loco", energy: "medium", location: "dry-hill", hud: { kind: "progress_map", label: "Hill 1 · 2 · 3" }, sfx: "steam chug" },
      { id: "b02", narration: line("b02"), speaker: "actor:vance", visual: "Vance leans out of the red cab as his train surges ahead", function: "action", focus: "vance", energy: "high", hud: { kind: "versus", label: "Speed", value: "#7 ahead" } },
      { id: "b03", narration: line("b03"), speaker: "narrator", visual: "Drizzle falls; leaves stick to the shining rails", function: "explain", focus: "place", energy: "medium", location: "wet-hill", sfx: "rain" },
      { id: "b04", narration: line("b04"), speaker: "actor:vance", visual: "The red train's wheels spin and it slides backward", function: "action", focus: "red-loco", energy: "high" },
      { id: "b05", narration: line("b05"), speaker: "actor:alamehan", visual: "Alamehan pulls the sand lever in the blue cab", function: "reveal", focus: "alamehan", energy: "high" },
      { id: "b06", narration: line("b06"), speaker: "narrator", visual: "X-ray of the boiler: sand pours from a hidden hopper under the wheels", function: "xray", focus: "blue-loco", energy: "medium", hud: { kind: "counter", label: "Grip", value: "x3" } },
      { id: "b07", narration: line("b07"), speaker: "narrator", visual: "Macro of quartz grains crushed between wheel and rail", function: "climax", focus: "blue-loco", energy: "high", location: "summit" },
      { id: "b08", narration: line("b08"), speaker: "actor:alamehan", visual: "The blue train crests the summit at golden hour", function: "outro", focus: "blue-loco", energy: "medium", hud: { kind: "counter", label: "Tons", value: "10,000" } },
    ],
    sources: brief.sources.map((s) => ({ claim: s.claim.slice(0, 300), citation: `${s.title} — ${s.urlOrCitation}`.slice(0, 300) })),
  });
}
