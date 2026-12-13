import { z } from "zod";

/**
 * Film Intent v2 — the single contract every AI path writes (BYOAI copy/paste, an in-browser
 * API key, or a local agent). It holds creative decisions only: story, place, light, cast,
 * props and what each beat must achieve. It holds no camera coordinates, colours or timings;
 * the Director Brain derives those so every film meets the same quality floor.
 */

export const FILM_INTENT_SCHEMA_ID = "mehan.film_intent/v2";

export const IntentSettingSchema = z.enum(["indoor", "outdoor", "abstract", "underwater", "space", "micro"]);
export const IntentScaleSchema = z.enum([
  "macro",
  "tabletop",
  "room",
  "building",
  "street",
  "village",
  "valley",
  "landscape",
  "vast",
  "planet",
]);
export const IntentTimeOfDaySchema = z.enum(["dawn", "morning", "noon", "afternoon", "golden_hour", "dusk", "night"]);
export const IntentWeatherSchema = z.enum([
  "clear",
  "overcast",
  "rain",
  "storm",
  "snow",
  "blizzard",
  "fog",
  "autumn_leaves",
  "heat",
  "embers",
]);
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
export const IntentHudKindSchema = z.enum([
  "none", "counter", "gauge", "versus", "label", "progress_map",
  // F8 graphics
  "badge", "check", "cross", "chart", "photo", "calendar", "clock", "map",
]);
export const IntentCastLookSchema = z.enum(["alamehan", "alamehan_npc", "custom_glb"]);
export const IntentAccessorySchema = z.enum([
  "none",
  "glasses",
  "cap",
  "tie",
  "headband",
  "hardhat",
  "moustache",
  "beard",
  "top_hat",
  "straw_hat",
  "crown",
  "chef_hat",
  "helmet",
  "space_helmet",
  "scarf",
]);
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
  /** Show the place cut open (a cross-section: earth layers, a building's floors). */
  cutaway: z.boolean().optional(),
});
export type IntentWorld = z.infer<typeof IntentWorldSchema>;

export const IntentCastMemberSchema = z.object({
  id: slugId,
  name: z.string().min(1).max(60),
  role: z.string().max(140).default(""),
  look: IntentCastLookSchema.default("alamehan_npc"),
  accessory: IntentAccessorySchema.default("none"),
  /** This character is one of the props: the object gets a face and speaks its lines. */
  prop: slugId.optional(),
});
export type IntentCastMember = z.infer<typeof IntentCastMemberSchema>;

export const IntentPropSchema = z.object({
  id: slugId,
  name: z.string().min(1).max(100),
  importance: IntentPropImportanceSchema.default("support"),
  /** Existing catalog id when the AI knows one; otherwise the system picks or builds it. */
  catalogId: z.string().max(80).optional(),
  /** Give the object a cartoon face (eyes and a mouth). */
  face: z.boolean().optional(),
  /**
   * The AI's own model of an unusual object, as a Sculta-Pipe script (Z-up metres, named parts,
   * `mat` colours). Used when the library, the catalog and the Noun Kit do not know the thing.
   */
  sculpt: z.string().min(1).max(6000).optional(),
  /** The location (area) this thing dresses; otherwise it stands where the beats name it. */
  location: z.string().min(1).max(80).optional(),
});
export type IntentProp = z.infer<typeof IntentPropSchema>;

export const IntentHudSchema = z.object({
  kind: IntentHudKindSchema,
  label: z.string().max(48).optional(),
  /** Short value text, e.g. "3x", "1,420 m", "72%". */
  value: z.string().max(24).optional(),
  /** Chart bars (`chart`): up to six labelled values. */
  items: z.array(z.object({ label: z.string().max(16), value: z.number().min(0) })).max(6).optional(),
  /** Where a route starts and ends (`map`), or the date or hour it starts from (`calendar`, `clock`). */
  from: z.string().max(32).optional(),
  to: z.string().max(32).optional(),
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
  /** A physical event on the focus prop during this beat. */
  event: z.enum(["fall", "topple", "bounce", "shatter"]).optional(),
  /** A shot recipe id asked for this beat (see the shot recipe list); omitted: the Director picks. */
  shot: z.string().max(40).optional(),
  /** How this beat's first shot arrives: a hard cut, a whip pan, a white flash, a match cut, or a time jump. */
  transition: z.enum(["cut", "whip", "flash", "match", "time"]).optional(),
});

export const IntentCrowdSpeciesSchema = z.enum([
  "person", "dog", "cat", "horse", "cow", "sheep", "pig", "deer", "elephant", "mammoth", "camel", "bear", "rabbit",
  "chicken", "bird", "eagle", "duck", "penguin", "fish", "shark", "ant", "bee", "butterfly",
]);

/** Many figures at once: a crowd of people, a herd, a flock, a school of fish, a swarm. */
export const IntentCrowdSchema = z.object({
  id: slugId,
  /** What they are, in words: "Roman soldiers", "a herd of mammoths", "worker ants". */
  what: z.string().min(1).max(100),
  species: IntentCrowdSpeciesSchema.optional(),
  count: z.number().int().min(1).max(200).default(12),
  formation: z.enum(["cluster", "line", "rows", "ring", "scatter", "march", "swarm"]).optional(),
  activity: z.enum(["idle", "walk", "work", "cheer", "graze", "fly", "swim"]).optional(),
  /** Location id (multi-location films); omitted: the first location. */
  location: slugId.optional(),
});
export type IntentCrowd = z.infer<typeof IntentCrowdSchema>;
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
  crowds: z.array(IntentCrowdSchema).max(8).default([]),
  beats: z.array(IntentBeatSchema).min(1).max(40),
  sources: z
    .array(z.object({ claim: z.string().min(1).max(300), citation: z.string().min(1).max(300) }))
    .max(20)
    .default([]),
});
export type FilmIntentV2 = z.infer<typeof FilmIntentV2Schema>;

/**
 * Film Intent v3 — v2 plus several places. Each location has its own world (place, light,
 * weather, mood), beats name the location they happen in, and the house main character can be
 * cast by reference. `duration` is a real target: the compiler checks the narration against it.
 * A v2 intent is still accepted and migrated (its world becomes the first location).
 */
export const FILM_INTENT_V3_SCHEMA_ID = "mehan.film_intent/v3";

export const IntentLocationSchema = IntentWorldSchema.extend({
  id: slugId,
});
export type IntentLocation = z.infer<typeof IntentLocationSchema>;

export const IntentCastLookV3Schema = z.enum(["main", "alamehan", "alamehan_npc", "custom_glb"]);

export const IntentCastMemberV3Schema = IntentCastMemberSchema.extend({
  /** `main` is the Owner's main character from the character library. */
  look: IntentCastLookV3Schema.default("alamehan_npc"),
  /** Optional voice id from the voice registry; otherwise one is picked per character. */
  voice: z.string().max(60).optional(),
});
export type IntentCastMemberV3 = z.infer<typeof IntentCastMemberV3Schema>;

export const IntentBeatV3Schema = IntentBeatSchema.extend({
  /** Location id; omitted means the previous beat's location (the first beat: the first location). */
  location: slugId.optional(),
});
export type IntentBeatV3 = z.infer<typeof IntentBeatV3Schema>;

export const FilmIntentV3Schema = z
  .object({
    schema: z.literal(FILM_INTENT_V3_SCHEMA_ID).default(FILM_INTENT_V3_SCHEMA_ID),
    title: z.string().min(1).max(140),
    hook: z.string().min(1).max(240),
    logline: z.string().min(1).max(500),
    lang: z.enum(["en", "id"]).default("en"),
    genre: IntentGenreSchema.default("factual"),
    aspect: IntentAspectSchema.default("16:9"),
    duration: IntentDurationSchema.default("standard"),
    /** Optional score mood; defaults to the first location's mood. */
    musicMood: IntentMoodSchema.optional(),
    locations: z.array(IntentLocationSchema).min(1).max(12),
    cast: z.array(IntentCastMemberV3Schema).max(12).default([]),
    props: z.array(IntentPropSchema).max(40).default([]),
    crowds: z.array(IntentCrowdSchema).max(8).default([]),
    beats: z.array(IntentBeatV3Schema).min(1).max(60),
    sources: z
      .array(z.object({ claim: z.string().min(1).max(300), citation: z.string().min(1).max(300) }))
      .max(20)
      .default([]),
  })
  .superRefine((intent, ctx) => {
    const ids = new Set<string>();
    intent.locations.forEach((l, i) => {
      if (ids.has(l.id)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["locations", i, "id"], message: `Duplicate location id '${l.id}'.` });
      ids.add(l.id);
    });
    intent.beats.forEach((b, i) => {
      if (b.location && !ids.has(b.location)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["beats", i, "location"], message: `Unknown location '${b.location}'.` });
      }
    });
  });
export type FilmIntentV3 = z.infer<typeof FilmIntentV3Schema>;

/** Target film length in seconds for each duration choice. */
export const INTENT_DURATION_SEC: Readonly<Record<z.infer<typeof IntentDurationSchema>, number>> = {
  test8s: 8,
  short15s: 15,
  standard: 35,
  full60s: 60,
};
