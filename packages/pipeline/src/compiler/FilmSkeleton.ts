import {
  type FilmIntentV2,
  type SceneDocumentV1,
  type StoryBriefV1,
  type WorldKitV1,
} from "@mehan-studio/schema";
import { intentToStoryBrief, intentToWorldKit, resolveIntentLook } from "../intent/FilmIntentCompat.js";
import { musicForMood } from "../registries/music.js";

/**
 * The empty film a Film Intent is directed into: format, language, style, look, music and one
 * act on the intent's world. Everything inside it (cast, props, acts, beats, shots, HUD, light)
 * is filled by the Director. Replaces the legacy prompt builder, so nothing in a film comes from
 * keyword guesses on the narration.
 */

export interface FilmSkeletonOptions {
  slug: string;
  preferredStyleId?: string;
  assetPolicy?: "local_only" | "smart_hybrid" | "custom_code";
}

export interface FilmSkeleton {
  /** Not schema-valid until the Director adds beats and shots. */
  scene: SceneDocumentV1;
  storyBrief: StoryBriefV1;
  worldKit: WorldKitV1;
}

function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 10000;
}

export function environmentForIntent(intent: FilmIntentV2, worldKit: WorldKitV1): SceneDocumentV1["environment"] {
  const look = resolveIntentLook(intent.world);
  return {
    builder: look.builder,
    params: {},
    lightMood: look.lightMood,
    timeOfDay01: look.timeOfDay01,
    keyFillRatio: look.keyFillRatio,
    ...(look.weather === "none" ? {} : { weather: look.weather }),
    worldKit,
  } as SceneDocumentV1["environment"];
}

export function createFilmSkeleton(intent: FilmIntentV2, opts: FilmSkeletonOptions): FilmSkeleton {
  const storyBrief = intentToStoryBrief(intent, opts.slug);
  const worldKit = intentToWorldKit(intent, opts.slug);
  const environment = environmentForIntent(intent, worldKit);
  const scene = {
    schemaVersion: 1,
    episodeSlug: storyBrief.episodeSlug,
    title: intent.title.slice(0, 120),
    episodeLang: intent.lang,
    storyGenre: intent.genre,
    canvasFormat: intent.aspect,
    cameraSolver: "fit",
    durationMode: intent.duration === "full60s" ? "standard" : intent.duration,
    maxDurationSec: 90,
    ...(opts.assetPolicy ? { assetPolicy: opts.assetPolicy } : {}),
    captionStyle: "auto",
    styleId: opts.preferredStyleId ?? "cinema-3d",
    styleParams: {},
    seed: hashSeed(`${storyBrief.episodeSlug}:${intent.title}`),
    introTransition: "none",
    loopBridge: "whip_pan",
    sources: intent.sources.map((s) => ({ claim: s.claim, title: s.citation.slice(0, 140), urlOrCitation: s.citation })),
    environment,
    splines: [],
    cast: [],
    props: [],
    scenes: [
      {
        id: "s01",
        title: intent.world.place.slice(0, 120),
        transition: "cut",
        environment: structuredClone(environment),
        splines: [],
        castPlacements: [],
        props: [],
      },
    ],
    bakedTracks: [],
    beats: [],
    hudTrack: [],
    cameraTrack: [],
    music: { stemPackId: musicForMood(intent.world.mood), autoSfx: true, ambientTone: "auto" },
    userLockedPaths: [],
  } as unknown as SceneDocumentV1;
  return { scene, storyBrief, worldKit };
}
