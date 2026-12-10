import {
  type FilmIntentV2,
  type SceneDocumentV1,
  SceneDocumentV1Schema,
  type StoryBriefV1,
  type WorldKitV1,
} from "@mehan-studio/schema";
import type { CatalogPropEntry } from "@mehan-studio/assets-core";
import { buildUniversalSceneFromPrompt } from "../showcase/UniversalPromptDirector.js";
import { intentToStoryBrief, intentToWorldKit, resolveIntentLook } from "./FilmIntentCompat.js";

/**
 * Interim Intent → film bridge (P1). The Director Brain (P2) will replace the universal builder;
 * until then this keeps the contract honest: every intent beat becomes exactly one scene beat
 * with the intent's own spoken line, and the world look comes from the intent's world fields
 * (never from keyword guessing on the narration).
 */

export interface FilmFromIntent {
  scene: SceneDocumentV1;
  storyBrief: StoryBriefV1;
  worldKit: WorldKitV1;
  warnings: string[];
}

export interface FilmFromIntentOptions {
  slug: string;
  preferredStyleId?: string;
  assetPolicy?: "local_only" | "smart_hybrid" | "custom_code";
  /** Keep camera/prop locks and assets from an existing scene of the same slug. */
  baseScene?: SceneDocumentV1;
  /** User asset-bank props the builder may cast (browser bank or local vault). */
  extraLocalCatalogProps?: readonly CatalogPropEntry[];
}

/** The universal builder splits on sentence ends and caps at 16 lines. */
const BUILDER_MAX_LINES = 16;

/**
 * Make one narration a single builder line: internal sentence breaks would split it (the builder
 * treats any Unicode space after `.!?` as a break). Only the builder sees this text; the real
 * narration is written back into `rawScript` afterwards.
 */
function asSingleLine(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim().replace(/[.!?]+\s+(?=\S)/g, ", ");
  return /[.!?]$/.test(flat) ? flat : `${flat}.`;
}

interface BeatGroup {
  narration: string;
  speaker: string;
  sourceIds: string[];
}

/** Group beats so the builder sees at most 16 lines; merged beats keep their order and text. */
function groupBeats(intent: FilmIntentV2): BeatGroup[] {
  const beats = intent.beats;
  const groups = Math.min(beats.length, BUILDER_MAX_LINES);
  const out: BeatGroup[] = [];
  for (let g = 0; g < groups; g += 1) {
    const from = Math.floor((g * beats.length) / groups);
    const to = Math.floor(((g + 1) * beats.length) / groups);
    const slice = beats.slice(from, to);
    out.push({
      narration: slice.map((b) => b.narration.trim()).join(" "),
      speaker: slice[0]!.speaker,
      sourceIds: slice.map((b) => b.id),
    });
  }
  return out;
}

export function buildFilmFromIntent(intent: FilmIntentV2, opts: FilmFromIntentOptions): FilmFromIntent {
  const warnings: string[] = [];
  const storyBrief = intentToStoryBrief(intent, opts.slug);
  const worldKit = intentToWorldKit(intent, opts.slug);
  const look = resolveIntentLook(intent.world);
  const slug = storyBrief.episodeSlug;

  const groups = groupBeats(intent);
  if (groups.length < intent.beats.length) {
    warnings.push(`${intent.beats.length} beats were combined into ${groups.length} shots (the current builder renders at most ${BUILDER_MAX_LINES}).`);
  }

  const built = buildUniversalSceneFromPrompt({
    episodeSlug: slug,
    prompt: groups.map((g) => asSingleLine(g.narration)).join("\n"),
    durationTarget: intent.duration,
    episodeLang: intent.lang,
    canvasFormat: intent.aspect,
    lightMood: look.lightMood,
    castMode: intent.cast.length === 0 ? "object_only" : "alamehan",
    multiScene: intent.duration === "standard" || intent.duration === "full60s",
    ...(opts.preferredStyleId ? { preferredStyleId: opts.preferredStyleId } : {}),
    ...(opts.assetPolicy ? { assetPolicy: opts.assetPolicy } : {}),
    ...(opts.baseScene ? { baseScene: opts.baseScene } : {}),
    ...(opts.extraLocalCatalogProps ? { extraLocalCatalogProps: opts.extraLocalCatalogProps } : {}),
  });

  const scene = structuredClone(built) as SceneDocumentV1;
  if (scene.beats.length !== groups.length) {
    warnings.push(`The builder produced ${scene.beats.length} beats for ${groups.length} lines; extra lines were dropped.`);
  }

  // Speakers: intent cast i ↔ scene cast i (the builder casts in order); otherwise the narrator.
  const castMap = new Map<string, string>();
  intent.cast.forEach((c, i) => {
    const actor = scene.cast[i];
    if (!actor) return;
    castMap.set(c.id, actor.id);
    actor.displayName = c.name.slice(0, 60);
    actor.accessory = c.accessory;
  });
  const unmapped = new Set<string>();
  scene.beats.forEach((beat, i) => {
    const g = groups[i];
    if (!g) return;
    beat.rawScript = g.narration;
    if (g.speaker.startsWith("actor:")) {
      const target = castMap.get(g.speaker.slice(6));
      if (target) beat.speaker = `actor:${target}`;
      else {
        beat.speaker = "narrator";
        unmapped.add(g.speaker.slice(6));
      }
    } else {
      beat.speaker = "narrator";
    }
  });
  if (unmapped.size > 0) warnings.push(`No on-screen character for ${[...unmapped].join(", ")}; the narrator reads those lines.`);

  // World look from the intent, applied to the film and every act.
  const applyLook = (env: SceneDocumentV1["environment"]) => {
    env.builder = look.builder;
    env.lightMood = look.lightMood;
    env.timeOfDay01 = look.timeOfDay01;
    env.keyFillRatio = look.keyFillRatio;
    if (look.weather === "none") delete env.weather;
    else env.weather = look.weather;
    env.worldKit = worldKit;
  };
  applyLook(scene.environment);
  for (const act of scene.scenes) applyLook(act.environment);

  scene.episodeSlug = slug;
  scene.title = intent.title.slice(0, 120);
  scene.episodeLang = intent.lang;
  scene.canvasFormat = intent.aspect;
  scene.storyGenre = intent.genre;
  if (intent.sources.length > 0) {
    scene.sources = intent.sources.map((s) => ({ claim: s.claim, title: s.citation.slice(0, 140), urlOrCitation: s.citation }));
  }

  const parsed = SceneDocumentV1Schema.safeParse(scene);
  if (!parsed.success) {
    // Never hand back an invalid scene: fall back to the builder's own (valid) output plus the look.
    warnings.push(`Kept the builder's defaults where the intent did not fit: ${parsed.error.issues[0]?.message ?? "invalid scene"}.`);
    const safe = structuredClone(built) as SceneDocumentV1;
    applyLook(safe.environment);
    return { scene: SceneDocumentV1Schema.parse(safe), storyBrief, worldKit, warnings };
  }
  return { scene: parsed.data, storyBrief, worldKit, warnings };
}
