import {
  FILM_IR_V2_SCHEMA_ID,
  type FilmIntentV2,
  type FilmIntentV3,
  type FilmIrAsset,
  type FilmIrCast,
  type FilmIrEvent,
  type FilmIrLocation,
  type FilmIrShot,
  type FilmIrV2,
  FilmIrV2Schema,
  type SceneDocumentV1,
  type TimeAnchor,
} from "@mehan-studio/schema";
import { type DirectedFilm, type DirectFilmOptions, directFilm, fitNarrationToDuration, type NarrationFit } from "../director/DirectorBrain.js";
import { directorViewOfIntent, toFilmIntentV3 } from "../intent/FilmIntentVersions.js";

/**
 * The Film Compiler: one deterministic path from a Film Intent to the film. It directs the
 * scene, then writes down what it decided as Film IR v2 (locations, cast, assets with their
 * source, shots with word-accurate events, audio, length) and a report of everything the user
 * must see: stand-ins, a narration that does not fit, shots that do not frame cleanly.
 */

export interface FilmCompileReport {
  warnings: string[];
  /** Names of things shown by a stand-in (props without a model, imported characters not loaded). */
  standIns: string[];
  duration: NarrationFit;
}

export interface CompiledFilm extends DirectedFilm {
  intent: FilmIntentV3;
  ir: FilmIrV2;
  report: FilmCompileReport;
}

export type CompileFilmOptions = DirectFilmOptions;

/** Main character the Owner chose; versioned in F3/F6, "latest" until a film pins one. */
const MAIN_CHARACTER = { characterId: "alamehan", version: "latest" } as const;

export function compileFilm(input: FilmIntentV2 | FilmIntentV3, opts: CompileFilmOptions): CompiledFilm {
  const intent = toFilmIntentV3(input);
  const directed = directFilm(intent, opts);
  const duration = fitNarrationToDuration(directorViewOfIntent(intent).intent);
  const ir = buildFilmIr(intent, directed, duration, opts.mainCharacter);
  const standIns = [
    ...ir.assets.filter((a) => a.standIn).map((a) => a.name),
    ...ir.cast.filter((c) => c.character.kind === "custom_glb" && c.character.standIn).map((c) => c.name),
  ];
  return { ...directed, intent, ir, report: { warnings: directed.warnings, standIns, duration } };
}

const anchorOf = (at: TimeAnchor): Pick<FilmIrEvent, "wordIndex" | "sec"> =>
  at.kind === "word" ? { wordIndex: at.wordIndex } : at.kind === "sec" ? { sec: at.sec } : {};

const beatOfAnchor = (at: TimeAnchor): string | null => (at.kind === "word" ? at.beatId : null);

function shotEvents(scene: SceneDocumentV1, beat: SceneDocumentV1["beats"][number]): FilmIrEvent[] {
  const events: FilmIrEvent[] = [];
  for (const kf of scene.cameraTrack) {
    if (beatOfAnchor(kf.at) !== beat.id) continue;
    const framing = kf.framing.kind === "preset" ? kf.framing.shot : kf.framing.kind;
    events.push({ kind: "camera", ...anchorOf(kf.at), ref: framing, ...(kf.focusTargetId ? { detail: kf.focusTargetId } : {}) });
  }
  for (const a of beat.actions) events.push({ kind: "actor", ...anchorOf(a.at), ref: a.actorId, detail: a.clip });
  for (const a of beat.propActions) {
    const what = a.clip ?? a.motion ?? (a.vfx && a.vfx !== "none" ? a.vfx : a.xray !== undefined ? "xray" : (a.joint ?? a.part));
    events.push({ kind: "prop", ...anchorOf(a.at), ref: a.propId, ...(what ? { detail: String(what) } : {}) });
  }
  for (const h of beat.hudOverlays) events.push({ kind: "hud", ...anchorOf(h.at), ref: h.kind, detail: h.content });
  for (const c of beat.sfxCues) events.push({ kind: "sfx", ...anchorOf(c.at), ref: c.sfxId });
  const order = (e: FilmIrEvent) => e.wordIndex ?? e.sec ?? 0;
  return events.sort((a, b) => order(a) - order(b));
}

export function buildFilmIr(
  intent: FilmIntentV3,
  directed: DirectedFilm,
  duration: NarrationFit,
  mainCharacter: { characterId: string; version: string } = MAIN_CHARACTER,
): FilmIrV2 {
  const { scene } = directed;
  const first = intent.locations[0]!;
  // Each beat's location: its own, else the previous beat's (the director reads it the same way).
  const locationOfBeat = new Map<string, string>();
  let current = first.id;
  for (const b of intent.beats) {
    if (b.location) current = b.location;
    locationOfBeat.set(b.id, current);
  }
  const intentBeat = new Map(intent.beats.map((b) => [b.id, b]));
  const actById = new Map(scene.scenes.map((a) => [a.id, a]));

  const shots: FilmIrShot[] = scene.beats.map((b) => {
    const ib = intentBeat.get(b.id);
    const actId = b.sceneId ?? scene.scenes[0]?.id ?? "s01";
    const events = shotEvents(scene, b);
    return {
      id: b.id,
      actId,
      locationId: locationOfBeat.get(b.id) ?? first.id,
      speaker: b.speaker,
      narration: ib?.narration ?? b.rawScript,
      function: ib?.function ?? "explain",
      subject: directed.focusByBeat[b.id] ?? "place",
      framing: events.find((e) => e.kind === "camera")?.ref ?? "establishing_wide",
      events,
    };
  });

  const locations: FilmIrLocation[] = intent.locations.map((l) => {
    const actIds = [...new Set(shots.filter((s) => s.locationId === l.id).map((s) => s.actId))];
    const env = actIds.length ? actById.get(actIds[0]!)?.environment : undefined;
    return {
      id: l.id,
      place: l.place,
      setting: l.setting,
      scale: l.scale,
      timeOfDay: l.timeOfDay,
      weather: l.weather,
      mood: l.mood,
      ...(l.era ? { era: l.era } : {}),
      actIds,
      builder: env?.builder ?? "",
      lightMood: env?.lightMood ?? "",
    };
  });

  const cast: FilmIrCast[] = intent.cast.map((c) => ({
    id: directed.castIds[c.id] ?? c.id,
    intentId: c.id,
    name: c.name,
    character:
      c.look === "alamehan_npc"
        ? { kind: "npc", assetId: "alamehan-npc" }
        : c.look === "custom_glb"
          ? { kind: "custom_glb", assetId: c.id, standIn: true }
          : c.look === "main"
            ? { kind: "main", characterId: mainCharacter.characterId, version: mainCharacter.version }
            : { kind: "main", ...MAIN_CHARACTER },
    ...(c.voice ? { voice: c.voice } : {}),
  }));

  const assets: FilmIrAsset[] = directed.props.map((p) => ({
    id: p.id,
    intentId: p.intentId,
    name: p.name,
    importance: p.importance,
    layer: p.source,
    assetId: p.assetId,
    standIn: p.source === "stand_in",
  }));

  const body: Omit<FilmIrV2, "hash"> = {
    schema: FILM_IR_V2_SCHEMA_ID,
    slug: scene.episodeSlug,
    title: intent.title,
    lang: intent.lang,
    aspect: intent.aspect,
    styleId: scene.styleId,
    duration: {
      mode: intent.duration,
      targetSec: duration.targetSec,
      naturalSec: Math.max(0.1, duration.naturalSec),
      speechSpeed: scene.speechSpeed ?? 1,
      fits: !duration.warning,
    },
    locations,
    cast,
    assets,
    shots,
    audio: { musicPack: scene.music.stemPackId, musicMood: intent.musicMood ?? first.mood, autoSfx: scene.music.autoSfx ?? true },
  };
  return FilmIrV2Schema.parse({ ...body, hash: hashFilmIr(body) });
}

/** Stable JSON: object keys sorted, so the same decisions always give the same hash. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v);
}

/** 64-bit hash (two FNV-1a lanes) of the IR without its hash field; synchronous in any runtime. */
export function hashFilmIr(ir: Omit<FilmIrV2, "hash"> | FilmIrV2): string {
  const { hash: _h, ...body } = ir as FilmIrV2;
  const text = canonical(body);
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x01000193) ^ (b >>> 13);
  }
  return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
}
