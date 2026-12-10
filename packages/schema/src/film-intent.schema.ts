import { z } from "zod";

/**
 * Film Intent v2 — the single contract every AI path writes (BYOAI copy/paste, an in-browser
 * API key, or a local agent). It holds creative decisions only: story, place, light, cast,
 * props and what each beat must achieve. It holds no camera coordinates, colours or timings;
 * the Director Brain derives those so every film meets the same quality floor.
 */

export const FILM_INTENT_SCHEMA_ID = "mehan.film_intent/v2";

export const IntentSettingSchema = z.enum(["indoor", "outdoor", "abstract"]);
export const IntentScaleSchema = z.enum(["macro", "tabletop", "room", "building", "street", "landscape", "vast"]);
export const IntentTimeOfDaySchema = z.enum(["dawn", "morning", "noon", "afternoon", "golden_hour", "dusk", "night"]);
export const IntentWeatherSchema = z.enum(["clear", "overcast", "rain", "storm", "snow", "fog", "autumn_leaves", "embers"]);
export const IntentMoodSchema = z.enum([
  "warm",
  "calm",
  "playful",
  "wonder",
  "tense",
  "mysterious",
  "epic",
  "melancholy",
  "clinical",
]);
export const IntentDurationSchema = z.enum(["test8s", "short15s", "standard", "full60s"]);
export const IntentAspectSchema = z.enum(["16:9", "9:16", "1:1"]);
export const IntentGenreSchema = z.enum(["factual", "fiction", "promo", "simulation_take"]);

/** What a beat must achieve on screen; the Shot Planner turns it into shots. */
export const IntentBeatFunctionSchema = z.enum([
  "establish",
  "introduce",
  "explain",
  "reveal",
  "insert",
  "xray",
  "compare",
  "action",
  "react",
  "climax",
  "outro",
]);
export const IntentEnergySchema = z.enum(["low", "medium", "high"]);
export const IntentHudKindSchema = z.enum(["none", "counter", "gauge", "versus", "label", "progress_map"]);
export const IntentCastLookSchema = z.enum(["alamehan", "alamehan_npc", "custom_glb"]);
export const IntentAccessorySchema = z.enum(["none", "glasses", "cap", "tie", "headband", "hardhat"]);
export const IntentPropImportanceSchema = z.enum(["hero", "support", "dressing"]);

const slugId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,47}$/);

export const IntentWorldSchema = z.object({
  /** Free-text place, e.g. "a cramped 1920s bakery kitchen" or "an icy mountain pass". */
  place: z.string().min(1).max(200),
  setting: IntentSettingSchema,
  scale: IntentScaleSchema.default("room"),
  era: z.string().max(80).optional(),
  timeOfDay: IntentTimeOfDaySchema.default("afternoon"),
  weather: IntentWeatherSchema.default("clear"),
  mood: IntentMoodSchema.default("warm"),
  /** Optional palette words ("copper and teal", "pastel"); never hex codes. */
  palette: z.string().max(120).optional(),
});
export type IntentWorld = z.infer<typeof IntentWorldSchema>;

export const IntentCastMemberSchema = z.object({
  id: slugId,
  name: z.string().min(1).max(60),
  role: z.string().max(140).default(""),
  look: IntentCastLookSchema.default("alamehan_npc"),
  accessory: IntentAccessorySchema.default("none"),
});
export type IntentCastMember = z.infer<typeof IntentCastMemberSchema>;

export const IntentPropSchema = z.object({
  id: slugId,
  name: z.string().min(1).max(100),
  importance: IntentPropImportanceSchema.default("support"),
  /** Existing catalog id when the AI knows one; otherwise the system picks or builds it. */
  catalogId: z.string().max(80).optional(),
});
export type IntentProp = z.infer<typeof IntentPropSchema>;

export const IntentHudSchema = z.object({
  kind: IntentHudKindSchema,
  label: z.string().max(48).optional(),
  /** Short value text, e.g. "3x", "1,420 m", "72%". */
  value: z.string().max(24).optional(),
});

export const IntentBeatSchema = z.object({
  id: z.string().regex(/^b\d{2,3}$/),
  /** Spoken line (narration or dialogue), one or two short sentences. */
  narration: z.string().min(1).max(400),
  speaker: z.string().regex(/^(narrator|actor:[a-z0-9-]+)$/).default("narrator"),
  /** What the viewer sees happen. */
  visual: z.string().min(1).max(320),
  function: IntentBeatFunctionSchema.default("explain"),
  /** Cast id, prop id, or "place" — what the shot is about. */
  focus: z.string().max(60).default("place"),
  energy: IntentEnergySchema.default("medium"),
  /** Optional change of location for this beat onwards (multi-location films). */
  location: z.string().max(120).optional(),
  hud: IntentHudSchema.optional(),
  sfx: z.string().max(120).optional(),
});
export type IntentBeat = z.infer<typeof IntentBeatSchema>;

export const FilmIntentV2Schema = z.object({
  schema: z.literal(FILM_INTENT_SCHEMA_ID).default(FILM_INTENT_SCHEMA_ID),
  title: z.string().min(1).max(140),
  hook: z.string().min(1).max(240),
  logline: z.string().min(1).max(500),
  lang: z.enum(["en", "id"]).default("en"),
  genre: IntentGenreSchema.default("factual"),
  aspect: IntentAspectSchema.default("16:9"),
  duration: IntentDurationSchema.default("standard"),
  world: IntentWorldSchema,
  cast: z.array(IntentCastMemberSchema).max(8).default([]),
  props: z.array(IntentPropSchema).max(24).default([]),
  beats: z.array(IntentBeatSchema).min(1).max(40),
  sources: z
    .array(z.object({ claim: z.string().min(1).max(300), citation: z.string().min(1).max(300) }))
    .max(20)
    .default([]),
});
export type FilmIntentV2 = z.infer<typeof FilmIntentV2Schema>;
