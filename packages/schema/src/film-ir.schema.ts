import { z } from "zod";
import {
  IntentAspectSchema,
  IntentBeatFunctionSchema,
  IntentDurationSchema,
  IntentMoodSchema,
  IntentPropImportanceSchema,
  IntentScaleSchema,
  IntentSettingSchema,
  IntentTimeOfDaySchema,
  IntentWeatherSchema,
} from "./film-intent.schema.js";

/**
 * Film IR v2: what the Film Compiler decided, between the Film Intent (what the story is) and the
 * scene document (what the engine plays). Pre-production shows it, the lock stores its hash, and
 * the Final render must match it. It is derived, never hand-written.
 */
export const FILM_IR_V2_SCHEMA_ID = "mehan.film_ir/v2";

const id = z.string().regex(/^[a-z0-9-]+$/);
const actId = z.string().regex(/^s\d{2,3}$/);
const beatId = z.string().regex(/^b\d{2,3}$/);

export const FilmIrLocationSchema = z.object({
  id,
  place: z.string().min(1),
  setting: IntentSettingSchema,
  scale: IntentScaleSchema,
  timeOfDay: IntentTimeOfDaySchema,
  weather: IntentWeatherSchema,
  mood: IntentMoodSchema,
  era: z.string().optional(),
  /** Acts staged in this location, in film order. */
  actIds: z.array(actId),
  /** Set builder and light the compiler chose (empty when the location has no act). */
  builder: z.string(),
  lightMood: z.string(),
});

/** Who plays a character: the Owner's main character, an extra, or an imported model. */
export const FilmIrCharacterRefSchema = z.discriminatedUnion("kind", [
  /** `follow latest` until the film pins a version. */
  z.object({ kind: z.literal("main"), characterId: id, version: z.union([z.literal("latest"), z.string().min(1)]) }),
  z.object({ kind: z.literal("npc"), assetId: z.string().min(1) }),
  z.object({ kind: z.literal("custom_glb"), assetId: z.string().min(1), standIn: z.boolean() }),
]);

export const FilmIrCastSchema = z.object({
  id,
  intentId: z.string(),
  name: z.string(),
  character: FilmIrCharacterRefSchema,
  voice: z.string().optional(),
});

/** Where a noun's model comes from (MASTER-PLAN pillar 3; later layers arrive in F7). */
export const FilmIrAssetLayerSchema = z.enum(["library", "vault", "catalog", "sand3d", "ai_recipe", "sculta", "ai_3d", "stand_in"]);

export const FilmIrAssetSchema = z.object({
  id,
  /** The intent prop it stages; null for set dressing the compiler added (a table to stand on). */
  intentId: z.string().nullable(),
  name: z.string(),
  importance: z.union([IntentPropImportanceSchema, z.literal("carrier")]),
  layer: FilmIrAssetLayerSchema,
  assetId: z.string().min(1),
  /** True when what is seen is not the thing named: always shown to the user. */
  standIn: z.boolean(),
});

export const FilmIrEventSchema = z.object({
  kind: z.enum(["camera", "actor", "prop", "hud", "sfx"]),
  /** Word of the shot's narration the event lands on (word-accurate), or a time in seconds. */
  wordIndex: z.number().int().min(0).optional(),
  sec: z.number().min(0).optional(),
  /** What acts: a camera framing, an actor or prop id, a HUD kind or an SFX id. */
  ref: z.string(),
  detail: z.string().optional(),
});

export const FilmIrShotSchema = z.object({
  id: beatId,
  actId,
  locationId: id,
  speaker: z.string(),
  narration: z.string(),
  function: IntentBeatFunctionSchema,
  /** Entity the shot is about (an actor, a prop or the place). */
  subject: z.string(),
  framing: z.string(),
  events: z.array(FilmIrEventSchema),
});

export const FilmIrV2Schema = z.object({
  schema: z.literal(FILM_IR_V2_SCHEMA_ID),
  slug: id,
  title: z.string(),
  lang: z.enum(["en", "id"]),
  aspect: IntentAspectSchema,
  styleId: z.string(),
  duration: z.object({
    mode: IntentDurationSchema,
    targetSec: z.number().positive(),
    /** Estimated at normal speaking speed. */
    naturalSec: z.number().positive(),
    speechSpeed: z.number().min(0.8).max(1.5),
    fits: z.boolean(),
  }),
  locations: z.array(FilmIrLocationSchema).min(1),
  cast: z.array(FilmIrCastSchema),
  assets: z.array(FilmIrAssetSchema),
  shots: z.array(FilmIrShotSchema).min(1),
  audio: z.object({
    musicPack: z.string(),
    musicMood: IntentMoodSchema,
    autoSfx: z.boolean(),
  }),
  /** Hash of the decided film (every field above); the pre-production lock stores it. */
  hash: z.string().regex(/^[0-9a-f]{16}$/),
});

export type FilmIrLocation = z.infer<typeof FilmIrLocationSchema>;
export type FilmIrCharacterRef = z.infer<typeof FilmIrCharacterRefSchema>;
export type FilmIrCast = z.infer<typeof FilmIrCastSchema>;
export type FilmIrAssetLayer = z.infer<typeof FilmIrAssetLayerSchema>;
export type FilmIrAsset = z.infer<typeof FilmIrAssetSchema>;
export type FilmIrEvent = z.infer<typeof FilmIrEventSchema>;
export type FilmIrShot = z.infer<typeof FilmIrShotSchema>;
export type FilmIrV2 = z.infer<typeof FilmIrV2Schema>;
