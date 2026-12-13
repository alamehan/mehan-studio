import { getAllAvailableCatalogProps } from "@mehan-studio/assets-core";
import { NOUN_KIT_RECIPES } from "../registries/nounKit/index.js";
import { scultaGuideLines } from "./ScultaGuide.js";
import {
  FILM_INTENT_V3_SCHEMA_ID,
  type FilmIntentV3,
  INTENT_DURATION_SEC,
  IntentAccessorySchema,
  IntentAspectSchema,
  IntentBeatFunctionSchema,
  IntentCastLookV3Schema,
  IntentCrowdSchema,
  IntentCrowdSpeciesSchema,
  IntentDurationSchema,
  IntentEnergySchema,
  IntentGenreSchema,
  IntentHudKindSchema,
  IntentMoodSchema,
  IntentPropImportanceSchema,
  IntentScaleSchema,
  IntentSettingSchema,
  IntentTimeOfDaySchema,
  IntentWeatherSchema,
} from "@mehan-studio/schema";
import { SHOT_RECIPES } from "../director/Cinematography.js";
import { MUSIC_BY_MOOD } from "../registries/music.js";

/**
 * Universal Film Intent prompts. One contract for every AI path: a web chat (BYOAI copy/paste),
 * a free API key called from the browser, or a local agent. Each prompt is self-contained
 * (schema, enums, one example, rules), stays well under 8k tokens, and asks for exactly one
 * fenced JSON block so any model, large or small, can answer it.
 */

export interface IntentPromptOptions {
  idea: string;
  lang: "en" | "id";
  aspect?: FilmIntentV3["aspect"];
  duration?: FilmIntentV3["duration"];
  /** Optional short catalog list so the AI can reuse existing props by id. */
  catalog?: ReadonlyArray<{ id: string; name: string }>;
}

export type IntentStepId = "story" | "world" | "cast_props";
export const INTENT_STEPS: readonly IntentStepId[] = ["story", "world", "cast_props"];

const BEAT_RANGE: Record<FilmIntentV3["duration"], string> = {
  test8s: "1-2",
  short15s: "2-4",
  standard: "5-9",
  full60s: "9-14",
};

const e = (values: readonly string[]) => values.map((v) => `"${v}"`).join(" | ");

/** Spoken words that fit a duration (about 2.5 words a second with the pauses between beats). */
export function narrationWordBudget(duration: FilmIntentV3["duration"]): number {
  return Math.round(INTENT_DURATION_SEC[duration] * 2.5);
}

/** What the studio can stage, from its registries: kept short so every model can read it. */
export function buildCapabilityDigest(): string {
  const moods = Object.entries(MUSIC_BY_MOOD)
    .map(([mood, pack]) => `${mood}→${pack.replace(/-\d+$/, "")}`)
    .join(", ");
  return [
    `- Places: any concrete place; several locations per film: interiors, streets, villages, valleys, coasts, mountains, under water (setting "underwater"), space and planets seen from orbit (setting "space", scale "planet"), an insect's-eye world (setting "micro"), and the ground cut open to show its layers ("cutaway": true).`,
    `- Weather: ${IntentWeatherSchema.options.join(", ")}. Time: ${IntentTimeOfDaySchema.options.join(", ")}.`,
    `- Score follows the mood (${moods}); set "musicMood" only when the music should differ from the first location's mood.`,
    `- Cast: "main" is the owner's main character; others are "alamehan_npc" extras; up to 12 characters. The role dresses them (a king gets a crown, a chef a chef's hat, a soldier a helmet); "accessory" overrides it.`,
    `- Talking objects: a character can BE a prop ("prop": "<prop id>"): the object gets cartoon eyes and a mouth and speaks that character's lines. A prop with "face": true gets a face without speaking.`,
    `- Crowds and animals: "crowds" adds many figures at once (up to 200): people (soldiers, workers, fans, villagers...) or animals (${IntentCrowdSpeciesSchema.options.filter((x) => x !== "person").join(", ")}). They stand behind the action, graze, march, work, cheer, fly or swim.`,
    `- Props: a "hero" or "support" prop is either a listed item ("catalogId", only when it IS that thing) or the AI's own model ("sculpt"); see "Props and their models".`,
    `- Physics: a beat's "event" makes its focus prop fall, topple, bounce or shatter.`,
    `- Overlays: ${IntentHudKindSchema.options.filter((k) => k !== "none").join(", ")}.`,
  ].join("\n");
}

/** Rough token estimate (≈4 characters per token for mixed English/Indonesian text). */
export function estimatePromptTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/** Compact field guide shared by every prompt. */
export function buildIntentSchemaGuide(): string {
  return [
    `{`,
    `  "schema": "${FILM_INTENT_V3_SCHEMA_ID}",`,
    `  "title": string (≤140), "hook": string (≤240, the first line the viewer hears), "logline": string (≤500),`,
    `  "lang": "en" | "id", "genre": ${e(IntentGenreSchema.options)},`,
    `  "aspect": ${e(IntentAspectSchema.options)}, "duration": ${e(IntentDurationSchema.options)}, "musicMood": ${e(IntentMoodSchema.options)} (optional),`,
    `  "locations": [ {`,
    `    "id": kebab-case,`,
    `    "place": string (concrete, e.g. "a cramped 1920s bakery kitchen"),`,
    `    "setting": ${e(IntentSettingSchema.options)},`,
    `    "scale": ${e(IntentScaleSchema.options)},`,
    `    "era": string (optional), "palette": string (optional, words only, never hex), "cutaway": true (optional, the place cut open),`,
    `    "timeOfDay": ${e(IntentTimeOfDaySchema.options)},`,
    `    "weather": ${e(IntentWeatherSchema.options)},`,
    `    "mood": ${e(IntentMoodSchema.options)}`,
    `  } ] (1-12; one per place the story visits),`,
    `  "cast": [ { "id": kebab-case, "name": string, "role": string, "look": ${e(IntentCastLookV3Schema.options)}, "accessory": ${e(IntentAccessorySchema.options)}, "voice": "male" | "female" (optional), "prop": "<prop id>" (optional: this character IS that object) } ] (0-12; the main character is "main"),`,
    `  "props": [ { "id": kebab-case, "name": string, "importance": ${e(IntentPropImportanceSchema.options)}, "catalogId": string (optional, only from the catalog list), "face": true (optional), "sculpt": string (optional, Sculta-Pipe), "location": location id (optional: the area it dresses; otherwise it stands where the beats name it) } ] (0-40),`,
    `  "crowds": [ { "id": kebab-case, "what": string (e.g. "Roman soldiers", "a herd of mammoths"), "species": ${e(IntentCrowdSpeciesSchema.options)} (optional), "count": 1-200, "formation": ${e(IntentCrowdSchema.shape.formation.unwrap().options)} (optional), "activity": ${e(IntentCrowdSchema.shape.activity.unwrap().options)} (optional), "location": "<location id>" (optional) } ] (0-8),`,
    `  "beats": [ {`,
    `    "id": "b01", "b02", ...,`,
    `    "narration": string (spoken line, ≤ 2 short sentences),`,
    `    "speaker": "narrator" | "actor:<cast id>",`,
    `    "visual": string (what the viewer SEES change on screen),`,
    `    "function": ${e(IntentBeatFunctionSchema.options)},`,
    `    "focus": "<cast id>" | "<prop id>" | "place",`,
    `    "energy": ${e(IntentEnergySchema.options)},`,
    `    "location": "<location id>" (when the story moves; omitted = same place as the previous beat),`,
    `    "hud": { "kind": ${e(IntentHudKindSchema.options)}, "label": string, "value": string, "items": [ { "label": string, "value": number } ] (chart bars), "from": string, "to": string (map route ends; calendar or clock start and end) } (optional: a number, a comparison, a date, an hour, a route, a myth or a fact),`,
    `    "shot": ${e(SHOT_RECIPES.map((r) => r.id))} (optional: a shot recipe; pov-* and first-person-* look through the speaking character's eyes),`,
    `    "transition": "cut" | "whip" | "flash" | "match" | "time" (optional: how this beat's first shot arrives; "time" for a jump in time),`,
    `    "sfx": string (optional, short sound idea),`,
    `    "event": "fall" | "topple" | "bounce" | "shatter" (optional, happens to the focus prop)`,
    `  } ],`,
    `  "sources": [ { "claim": string, "citation": string } ] (factual films: at least 2, one per non-obvious fact)`,
    `}`,
  ].join("\n");
}

const EXAMPLE: FilmIntentV3 = {
  schema: FILM_INTENT_V3_SCHEMA_ID,
  title: "Why does bread rise?",
  hook: "Your bread is breathing.",
  logline: "Yeast eats sugar and breathes out gas; the dough traps it, and heat locks the bubbles in.",
  lang: "en",
  genre: "factual",
  aspect: "16:9",
  duration: "standard",
  locations: [
    {
      id: "kitchen",
      place: "a warm home kitchen with flour on the counter",
      setting: "indoor",
      scale: "room",
      timeOfDay: "morning",
      weather: "clear",
      mood: "warm",
      palette: "butter yellow and terracotta",
    },
    { id: "wheat-field", place: "a wheat field under a wide summer sky", setting: "outdoor", scale: "landscape", timeOfDay: "noon", weather: "clear", mood: "wonder" },
  ],
  cast: [{ id: "baker", name: "Baker", role: "Curious home baker", look: "main", accessory: "none" }],
  props: [
    { id: "dough-bowl", name: "Bowl of dough", importance: "hero" },
    { id: "oven", name: "Kitchen oven", importance: "support" },
  ],
  crowds: [{ id: "sparrows", what: "a flock of sparrows", species: "bird", count: 24, activity: "fly", location: "wheat-field" }],
  beats: [
    { id: "b01", narration: "Your bread is breathing.", speaker: "narrator", visual: "A bowl of dough slowly swells under a cloth", function: "establish", focus: "dough-bowl", energy: "low", location: "kitchen" },
    { id: "b02", narration: "It starts as wheat, swaying in the sun.", speaker: "narrator", visual: "Wind ripples across golden wheat", function: "insert", focus: "place", energy: "low", location: "wheat-field" },
    { id: "b03", narration: "Tiny yeast cells eat sugar and breathe out gas.", speaker: "narrator", visual: "Cutaway inside the dough: bubbles bloom around glowing yeast", function: "xray", focus: "dough-bowl", energy: "medium", location: "kitchen", hud: { kind: "counter", label: "CO₂ bubbles", value: "x1000" } },
    { id: "b04", narration: "Then the oven locks every bubble in place.", speaker: "actor:baker", visual: "The baker slides the loaf into the glowing oven; it puffs up", function: "reveal", focus: "baker", energy: "high", sfx: "oven door clunk" },
  ],
  sources: [
    { claim: "Yeast fermentation releases carbon dioxide", citation: "Encyclopaedia Britannica, 'Yeast'" },
    { claim: "Baking heat sets the dough around its gas bubbles", citation: "Wikipedia, 'Bread'" },
  ],
};

function rules(opts: IntentPromptOptions): string[] {
  const langLine =
    opts.lang === "id"
      ? `- Write title, hook, logline, narration, labels and names in natural Indonesian (Bahasa Indonesia). Keep JSON keys and enum values in English.`
      : `- Write all text in natural English.`;
  const duration = opts.duration ?? "standard";
  return [
    langLine,
    `- aspect = "${opts.aspect ?? "16:9"}", duration = "${duration}" → ${BEAT_RANGE[duration]} beats and about ${narrationWordBudget(duration)} spoken words in total (the narration IS the film's length).`,
    `- Hook in beat 1. One idea per beat. Narration is concrete and short (≤ 22 words per beat).`,
    `- Every "visual" shows something moving or changing; vary "function" across beats (explain with "xray"/"insert"/"compare", end with "reveal"/"climax" then "outro").`,
    `- Choose each location's place, setting, scale, time, weather and mood from THIS story; use several locations when the story travels. Do not default to trains, railways, golden hour or autumn.`,
    `- Never write camera positions, coordinates, colours as hex, timings or durations: Mehan Studio directs, lights and frames every shot itself.`,
    `- Factual films: only true statements; add at least 2 real "sources" (never invent one).`,
    `- Return ONLY one \`\`\`json fenced block, no other text.`,
  ];
}

/** Every ready-made thing the studio has, by id (the catalog and the Noun Kit). */
export function defaultPromptCatalog(): string {
  // Read from the registries when the prompt is made: a new catalog item, kit recipe or asset in
  // the Owner's bank shows up here without touching the prompt.
  const size = (d: readonly number[]) => d.map((n) => +n.toFixed(2)).join("×");
  const core = getAllAvailableCatalogProps()
    .filter((e) => e.stageRole !== "vignette" && !e.id.startsWith("alamehan") && e.sourceOrigin !== "noun_kit")
    .map((e) => `- ${e.id}: ${e.titleEn ?? e.id}${e.titleId && e.titleId !== e.titleEn ? ` / ${e.titleId}` : ""} (${size(e.dimensions)} m)`);
  const kit = NOUN_KIT_RECIPES.map((r) => `- kit-${r.slug}: ${r.titleEn} / ${r.titleId}`);
  return [...new Set([...core, ...kit])].join("\n");
}

/**
 * Props and their models: relevance first. A listed item only when it is the very thing; any
 * other hero or support prop is modelled by the AI itself, so nothing is a forced look-alike.
 */
function catalogBlock(opts: IntentPromptOptions): string[] {
  const list = opts.catalog?.length ? opts.catalog.map((c) => `${c.id} (${c.name})`).join(", ") : defaultPromptCatalog();
  return [
    ``,
    `## Props and their models`,
    `- Relevance first: set "catalogId" only when a listed item IS the thing (the same object, not a look-alike: a "guitar case" is not a "display case").`,
    `- Every "hero" and "support" prop that is not exactly a listed item gets "sculpt": its own model, written as below. Take care over the hero props: they are on screen the longest.`,
    `- "dressing" props may have neither; the studio picks them.`,
    ``,
    `### Ready-made items (ids for "catalogId")`,
    list,
    ``,
    `### Writing "sculpt"`,
    ...scultaGuideLines(),
  ];
}

/** Express mode: one prompt returns the whole Film Intent. */
export function buildExpressIntentPrompt(opts: IntentPromptOptions): string {
  return [
    `# Mehan Studio — Film Intent`,
    `You are a film director writing the plan for a short 3D animated film. Turn the idea into ONE JSON object of type "${FILM_INTENT_V3_SCHEMA_ID}".`,
    ``,
    `## Idea`,
    opts.idea.trim(),
    ``,
    `## Rules`,
    ...rules(opts),
    ``,
    `## What the studio can show`,
    buildCapabilityDigest(),
    ``,
    `## Fields`,
    buildIntentSchemaGuide(),
    ...catalogBlock(opts),
    ``,
    `## Example (different topic; copy the shape, not the content)`,
    "```json",
    JSON.stringify(EXAMPLE, null, 1),
    "```",
  ].join("\n");
}

function summarizePartial(partial: Partial<FilmIntentV3> | undefined): string {
  if (!partial) return "";
  const beats = (partial.beats ?? []).map((b) => `- ${b.id}: "${b.narration}" — ${b.visual}`).join("\n");
  return [
    partial.title ? `Title: ${partial.title}` : "",
    partial.logline ? `Logline: ${partial.logline}` : "",
    partial.locations?.length
      ? `Locations:\n${partial.locations.map((l) => `- ${l.id}: ${l.place} (${l.setting}, ${l.timeOfDay}, ${l.weather}, ${l.mood})`).join("\n")}`
      : "",
    beats ? `Beats:\n${beats}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Step-by-step mode: three small prompts for weaker or small-context models. Each answer is a
 * partial object; `mergeIntentParts` joins them and the intake validates the result.
 */
export function buildStepIntentPrompt(step: IntentStepId, opts: IntentPromptOptions, partial?: Partial<FilmIntentV3>): string {
  const context = summarizePartial(partial);
  const head = [`# Mehan Studio — Film Intent, step ${INTENT_STEPS.indexOf(step) + 1} of 3`, ``, `## Idea`, opts.idea.trim()];
  const ctx = context ? [``, `## Already decided`, context] : [];
  const tail = [``, `Return ONLY one \`\`\`json fenced block, no other text.`];
  const langLine = opts.lang === "id" ? `Write all text values in natural Indonesian; keep keys and enum values in English.` : `Write all text values in natural English.`;
  if (step === "story") {
    const duration = opts.duration ?? "standard";
    return [
      ...head,
      ...ctx,
      ``,
      `## Task`,
      `Write the story: title, hook, logline and ${BEAT_RANGE[duration]} beats, about ${narrationWordBudget(duration)} spoken words in total. ${langLine}`,
      `Hook in beat 1, one idea per beat, narration ≤ 22 words, every visual shows something changing, end with "reveal"/"climax" then "outro". No camera or timing details.`,
      `Factual films: only true statements, and at least 2 real "sources" for the claims (never invent one).`,
      ``,
      `## Shape`,
      "```json",
      `{ "title": "...", "hook": "...", "logline": "...", "lang": "${opts.lang}", "genre": ${e(IntentGenreSchema.options)}, "aspect": "${opts.aspect ?? "16:9"}", "duration": "${duration}",`,
      `  "beats": [ { "id": "b01", "narration": "...", "visual": "...", "function": ${e(IntentBeatFunctionSchema.options)}, "energy": ${e(IntentEnergySchema.options)} } ],`,
      `  "sources": [ { "claim": "...", "citation": "..." } ] }`,
      "```",
      ...tail,
    ].join("\n");
  }
  if (step === "world") {
    return [
      ...head,
      ...ctx,
      ``,
      `## Task`,
      `Describe each place this film visits (1 to 12), chosen from the story (not a default), and say where each beat happens. ${langLine}`,
      ``,
      `## Shape`,
      "```json",
      `{ "locations": [ { "id": "kebab-id", "place": "concrete place", "setting": ${e(IntentSettingSchema.options)}, "scale": ${e(IntentScaleSchema.options)}, "era": "optional", "timeOfDay": ${e(IntentTimeOfDaySchema.options)}, "weather": ${e(IntentWeatherSchema.options)}, "mood": ${e(IntentMoodSchema.options)}, "palette": "optional words, no hex" } ],`,
      `  "beatDetails": [ { "id": "b01", "location": "<location id>" } ] }`,
      "```",
      ...tail,
    ].join("\n");
  }
  return [
    ...head,
    ...ctx,
    ``,
    `## Task`,
    `Choose the cast and props, then say for each beat who speaks, what the shot is about, and any overlay or sound. ${langLine}`,
    ...catalogBlock(opts),
    ``,
    `## Shape`,
    "```json",
    `{ "cast": [ { "id": "kebab-id", "name": "...", "role": "...", "look": ${e(IntentCastLookV3Schema.options)}, "accessory": ${e(IntentAccessorySchema.options)} } ],`,
    `  "props": [ { "id": "kebab-id", "name": "...", "importance": ${e(IntentPropImportanceSchema.options)}, "catalogId": "optional", "sculpt": "optional Sculta-Pipe script", "location": "optional area id it dresses" } ],`,
    `  "beatDetails": [ { "id": "b01", "speaker": "narrator | actor:<cast id>", "focus": "<cast id> | <prop id> | place", "hud": { "kind": ${e(IntentHudKindSchema.options)}, "label": "...", "value": "...", "items": [ { "label": "...", "value": 1 } ], "from": "...", "to": "..." }, "shot": "optional recipe: ${SHOT_RECIPES.map((r) => r.id).join(" | ")}", "transition": "optional: cut | whip | flash | match | time", "sfx": "optional" } ] }`,
    "```",
    ...tail,
  ].join("\n");
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);

/** Merge step answers (story, world, cast/props + beatDetails) into one intent-shaped object. */
export function mergeIntentParts(parts: readonly unknown[]): Obj {
  const out: Obj = {};
  let details: Obj[] = [];
  for (const p of parts) {
    if (!isObj(p)) continue;
    for (const [k, v] of Object.entries(p)) {
      if (k === "beatDetails" && Array.isArray(v)) details = details.concat(v.filter(isObj));
      else if (v !== undefined) out[k] = v;
    }
  }
  if (details.length > 0 && Array.isArray(out.beats)) {
    out.beats = (out.beats as unknown[]).map((b, i) => {
      if (!isObj(b)) return b;
      // Several steps add details to the same beat (its location, then speaker and focus).
      const byId = details.filter((x) => x.id === b.id);
      const mine = byId.length > 0 ? byId : details.filter((x) => x.id === undefined && details.indexOf(x) === i);
      let merged: Obj = b;
      for (const d of mine) {
        const { id: _id, ...rest } = d;
        merged = { ...merged, ...rest };
      }
      return merged;
    });
  }
  return out;
}

/** Short prompt that asks the same AI to fix only what is missing or invalid. */
export function buildIntentRepairPrompt(input: { problems: readonly string[]; previousReply: string; lang: "en" | "id" }): string {
  const prev = input.previousReply.length > 12000 ? `${input.previousReply.slice(0, 12000)}\n…(truncated)` : input.previousReply;
  return [
    `# Mehan Studio — please fix your Film Intent`,
    `Your previous answer could not be used as-is. Fix ONLY these points and keep everything else:`,
    ...input.problems.map((p) => `- ${p}`),
    ``,
    `Write text values in ${input.lang === "id" ? "Indonesian" : "English"}. Return ONLY one \`\`\`json fenced block with the complete corrected "${FILM_INTENT_V3_SCHEMA_ID}" object.`,
    ``,
    `## Fields`,
    buildIntentSchemaGuide(),
    ``,
    `## Your previous answer`,
    "```",
    prev,
    "```",
  ].join("\n");
}
