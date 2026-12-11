import {
  FILM_INTENT_SCHEMA_ID,
  type FilmIntentV2,
  IntentAccessorySchema,
  IntentAspectSchema,
  IntentBeatFunctionSchema,
  IntentCastLookSchema,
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

/**
 * Universal Film Intent prompts. One contract for every AI path: a web chat (BYOAI copy/paste),
 * a free API key called from the browser, or a local agent. Each prompt is self-contained
 * (schema, enums, one example, rules), stays well under 8k tokens, and asks for exactly one
 * fenced JSON block so any model, large or small, can answer it.
 */

export interface IntentPromptOptions {
  idea: string;
  lang: "en" | "id";
  aspect?: FilmIntentV2["aspect"];
  duration?: FilmIntentV2["duration"];
  /** Optional short catalog list so the AI can reuse existing props by id. */
  catalog?: ReadonlyArray<{ id: string; name: string }>;
}

export type IntentStepId = "story" | "world" | "cast_props";
export const INTENT_STEPS: readonly IntentStepId[] = ["story", "world", "cast_props"];

const BEAT_RANGE: Record<FilmIntentV2["duration"], string> = {
  test8s: "1-2",
  short15s: "2-4",
  standard: "5-9",
  full60s: "9-14",
};

const e = (values: readonly string[]) => values.map((v) => `"${v}"`).join(" | ");

/** Rough token estimate (≈4 characters per token for mixed English/Indonesian text). */
export function estimatePromptTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/** Compact field guide shared by every prompt. */
export function buildIntentSchemaGuide(): string {
  return [
    `{`,
    `  "schema": "${FILM_INTENT_SCHEMA_ID}",`,
    `  "title": string (≤140), "hook": string (≤240, the first line the viewer hears), "logline": string (≤500),`,
    `  "lang": "en" | "id", "genre": ${e(IntentGenreSchema.options)},`,
    `  "aspect": ${e(IntentAspectSchema.options)}, "duration": ${e(IntentDurationSchema.options)},`,
    `  "world": {`,
    `    "place": string (concrete, e.g. "a cramped 1920s bakery kitchen"),`,
    `    "setting": ${e(IntentSettingSchema.options)},`,
    `    "scale": ${e(IntentScaleSchema.options)},`,
    `    "era": string (optional), "palette": string (optional, words only, never hex),`,
    `    "timeOfDay": ${e(IntentTimeOfDaySchema.options)},`,
    `    "weather": ${e(IntentWeatherSchema.options)},`,
    `    "mood": ${e(IntentMoodSchema.options)}`,
    `  },`,
    `  "cast": [ { "id": kebab-case, "name": string, "role": string, "look": ${e(IntentCastLookSchema.options)}, "accessory": ${e(IntentAccessorySchema.options)} } ] (0-8; first character usually "alamehan"),`,
    `  "props": [ { "id": kebab-case, "name": string, "importance": ${e(IntentPropImportanceSchema.options)}, "catalogId": string (optional, only from the catalog list) } ] (0-24),`,
    `  "beats": [ {`,
    `    "id": "b01", "b02", ...,`,
    `    "narration": string (spoken line, ≤ 2 short sentences),`,
    `    "speaker": "narrator" | "actor:<cast id>",`,
    `    "visual": string (what the viewer SEES change on screen),`,
    `    "function": ${e(IntentBeatFunctionSchema.options)},`,
    `    "focus": "<cast id>" | "<prop id>" | "place",`,
    `    "energy": ${e(IntentEnergySchema.options)},`,
    `    "location": string (optional, only when the story moves to a new place),`,
    `    "hud": { "kind": ${e(IntentHudKindSchema.options)}, "label": string, "value": string } (optional, only when a number or comparison is the point),`,
    `    "sfx": string (optional, short sound idea)`,
    `  } ],`,
    `  "sources": [ { "claim": string, "citation": string } ] (factual films: at least 2, one per non-obvious fact)`,
    `}`,
  ].join("\n");
}

const EXAMPLE: FilmIntentV2 = {
  schema: FILM_INTENT_SCHEMA_ID,
  title: "Why does bread rise?",
  hook: "Your bread is breathing.",
  logline: "Yeast eats sugar and breathes out gas; the dough traps it, and heat locks the bubbles in.",
  lang: "en",
  genre: "factual",
  aspect: "16:9",
  duration: "standard",
  world: {
    place: "a warm home kitchen with flour on the counter",
    setting: "indoor",
    scale: "room",
    timeOfDay: "morning",
    weather: "clear",
    mood: "warm",
    palette: "butter yellow and terracotta",
  },
  cast: [{ id: "baker", name: "Baker", role: "Curious home baker", look: "alamehan", accessory: "none" }],
  props: [
    { id: "dough-bowl", name: "Bowl of dough", importance: "hero" },
    { id: "oven", name: "Kitchen oven", importance: "support" },
  ],
  beats: [
    { id: "b01", narration: "Your bread is breathing.", speaker: "narrator", visual: "A bowl of dough slowly swells under a cloth", function: "establish", focus: "dough-bowl", energy: "low" },
    { id: "b02", narration: "Tiny yeast cells eat sugar and breathe out gas.", speaker: "narrator", visual: "Cutaway inside the dough: bubbles bloom around glowing yeast", function: "xray", focus: "dough-bowl", energy: "medium", hud: { kind: "counter", label: "CO₂ bubbles", value: "x1000" } },
    { id: "b03", narration: "Then the oven locks every bubble in place.", speaker: "actor:baker", visual: "The baker slides the loaf into the glowing oven; it puffs up", function: "reveal", focus: "baker", energy: "high", location: "beside the oven", sfx: "oven door clunk" },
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
    `- aspect = "${opts.aspect ?? "16:9"}", duration = "${duration}" → ${BEAT_RANGE[duration]} beats.`,
    `- Hook in beat 1. One idea per beat. Narration is concrete and short (≤ 22 words per beat).`,
    `- Every "visual" shows something moving or changing; vary "function" across beats (explain with "xray"/"insert"/"compare", end with "reveal"/"climax" then "outro").`,
    `- Choose place, setting, scale, time, weather and mood from THIS story. Do not default to trains, railways, golden hour or autumn.`,
    `- Never write camera positions, coordinates, colours as hex, timings or durations: Mehan Studio directs, lights and frames every shot itself.`,
    `- Factual films: only true statements; add at least 2 real "sources" (never invent one).`,
    `- Return ONLY one \`\`\`json fenced block, no other text.`,
  ];
}

function catalogBlock(opts: IntentPromptOptions): string[] {
  if (!opts.catalog || opts.catalog.length === 0) return [];
  const list = opts.catalog
    .slice(0, 60)
    .map((c) => `${c.id} (${c.name})`)
    .join(", ");
  return [``, `## Existing props you may reuse via "catalogId"`, list];
}

/** Express mode: one prompt returns the whole Film Intent. */
export function buildExpressIntentPrompt(opts: IntentPromptOptions): string {
  return [
    `# Mehan Studio — Film Intent`,
    `You are a film director writing the plan for a short 3D animated explainer. Turn the idea into ONE JSON object of type "${FILM_INTENT_SCHEMA_ID}".`,
    ``,
    `## Idea`,
    opts.idea.trim(),
    ``,
    `## Rules`,
    ...rules(opts),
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

function summarizePartial(partial: Partial<FilmIntentV2> | undefined): string {
  if (!partial) return "";
  const beats = (partial.beats ?? []).map((b) => `- ${b.id}: "${b.narration}" — ${b.visual}`).join("\n");
  return [
    partial.title ? `Title: ${partial.title}` : "",
    partial.logline ? `Logline: ${partial.logline}` : "",
    partial.world ? `World: ${partial.world.place} (${partial.world.setting}, ${partial.world.timeOfDay}, ${partial.world.weather}, ${partial.world.mood})` : "",
    beats ? `Beats:\n${beats}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Step-by-step mode: three small prompts for weaker or small-context models. Each answer is a
 * partial object; `mergeIntentParts` joins them and the intake validates the result.
 */
export function buildStepIntentPrompt(step: IntentStepId, opts: IntentPromptOptions, partial?: Partial<FilmIntentV2>): string {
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
      `Write the story: title, hook, logline and ${BEAT_RANGE[duration]} beats. ${langLine}`,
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
      `Describe the one place where this film happens, chosen from the story (not a default). ${langLine}`,
      ``,
      `## Shape`,
      "```json",
      `{ "world": { "place": "concrete place", "setting": ${e(IntentSettingSchema.options)}, "scale": ${e(IntentScaleSchema.options)}, "era": "optional", "timeOfDay": ${e(IntentTimeOfDaySchema.options)}, "weather": ${e(IntentWeatherSchema.options)}, "mood": ${e(IntentMoodSchema.options)}, "palette": "optional words, no hex" } }`,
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
    `{ "cast": [ { "id": "kebab-id", "name": "...", "role": "...", "look": ${e(IntentCastLookSchema.options)}, "accessory": ${e(IntentAccessorySchema.options)} } ],`,
    `  "props": [ { "id": "kebab-id", "name": "...", "importance": ${e(IntentPropImportanceSchema.options)}, "catalogId": "optional" } ],`,
    `  "beatDetails": [ { "id": "b01", "speaker": "narrator | actor:<cast id>", "focus": "<cast id> | <prop id> | place", "location": "optional", "hud": { "kind": ${e(IntentHudKindSchema.options)}, "label": "...", "value": "..." }, "sfx": "optional" } ] }`,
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
      const d = details.find((x) => x.id === b.id) ?? details[i];
      if (!d) return b;
      const { id: _id, ...rest } = d;
      return { ...b, ...rest };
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
    `Write text values in ${input.lang === "id" ? "Indonesian" : "English"}. Return ONLY one \`\`\`json fenced block with the complete corrected "${FILM_INTENT_SCHEMA_ID}" object.`,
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
