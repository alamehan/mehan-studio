import {
  type BeatVoiceClip,
  decodeWavToStereo,
  type EngineWordTiming,
  encodeWavMono16,
  isEdgeVoiceId,
  selectKokoroVoiceForBeat,
  selectVoiceForBeat,
  type StereoAudioBuffer,
  synthesizeDeterministicDraftSpeech,
  type VoiceEngine,
} from "@mehan-studio/pipeline/browser";
import type { EpisodeWordMap, SceneDocumentV1 } from "@mehan-studio/schema";
import { isStaticWebStudioMode, studioPostJson } from "../security/studioRpcClient.js";
import { loadVoiceKey } from "../ai/aiProviders.js";
import { makeEdgeVoice, VoiceNeedsPcError } from "./edgeVoice.js";
import { makeGeminiVoice } from "./geminiVoice.js";
import { synthesizeVoice } from "./voiceSynth.js";

const SHOWCASE_SLUGS = new Set(["alamehan-sand-locomotive"]);

/**
 * In-memory custom voice store (holds live mic takes & browser-synthesized neural WAVs in static web mode,
 * plus decoded HTTP WAV cache entries in local server mode).
 */
const customBeatAudioMap = new Map<string, { script: string; audio: StereoAudioBuffer; voiceId?: string; fallbackFor?: string }>();
const beatTimingsMap = new Map<string, { script: string; words: EngineWordTiming[] }>();

/**
 * Every line's voice state, shown to the Owner: `ready` (the chosen voice), `web-voice` (an
 * Indonesian line spoken by the web voice because no PC is connected) or `failed` (with why).
 * Nothing is replaced silently.
 */
type VoiceLineState = "ready" | "web-voice" | "failed";
export interface VoiceLineStatus {
  beatId: string;
  engine: VoiceEngine;
  voiceId: string;
  state: VoiceLineState;
  error?: string;
  /** Who made an Indonesian voice on the web: Gemini (the Owner's key) instead of the PC. */
  via?: "gemini";
}
const voiceStatus = new Map<string, Map<string, VoiceLineStatus>>();
const statusListeners = new Set<() => void>();

function setVoiceStatus(slug: string, st: VoiceLineStatus): void {
  let m = voiceStatus.get(slug);
  if (!m) voiceStatus.set(slug, (m = new Map()));
  m.set(st.beatId, st);
  for (const fn of statusListeners) fn();
}

export function getVoiceStatus(slug: string): VoiceLineStatus[] {
  return [...(voiceStatus.get(slug)?.values() ?? [])];
}

export function subscribeVoiceStatus(fn: () => void): () => void {
  statusListeners.add(fn);
  return () => statusListeners.delete(fn);
}

/** The voice a line should have now (its speaker's voice in the film's language). */
export function expectedVoiceId(scene: SceneDocumentV1, beatIndex: number): string {
  return selectVoiceForBeat(scene, scene.beats[beatIndex]!, beatIndex).voiceId;
}

/** Engine word times of the lines whose voice is current, for voice-first captions. */
export function getBeatTimings(slug: string, scene: SceneDocumentV1): Map<string, EngineWordTiming[]> {
  const out = new Map<string, EngineWordTiming[]>();
  scene.beats.forEach((b, i) => {
    const t = beatTimingsMap.get(`${slug}:${b.id}`);
    const a = customBeatAudioMap.get(`${slug}:${b.id}`);
    if (t && a && t.script === b.rawScript && a.script === b.rawScript && a.voiceId === expectedVoiceId(scene, i)) out.set(b.id, t.words);
  });
  return out;
}

/** The film's current voices as WAV with their word times (for a render on the PC). */
export function exportBeatVoices(
  slug: string,
  scene: SceneDocumentV1,
): { beatId: string; rawScript: string; voiceId: string; wavBase64: string; words: EngineWordTiming[] }[] {
  const out: { beatId: string; rawScript: string; voiceId: string; wavBase64: string; words: EngineWordTiming[] }[] = [];
  scene.beats.forEach((b, i) => {
    const a = customBeatAudioMap.get(`${slug}:${b.id}`);
    if (!a || a.script !== b.rawScript || !a.voiceId || (a.voiceId !== expectedVoiceId(scene, i) && !a.fallbackFor)) return;
    const wav = encodeWavMono16(a.audio.left, a.audio.sampleRate);
    let bin = "";
    for (let k = 0; k < wav.length; k += 0x8000) bin += String.fromCharCode(...wav.subarray(k, k + 0x8000));
    const t = beatTimingsMap.get(`${slug}:${b.id}`);
    out.push({ beatId: b.id, rawScript: b.rawScript, voiceId: a.voiceId, wavBase64: btoa(bin), words: t && t.script === b.rawScript && !a.fallbackFor ? t.words : [] });
  });
  return out;
}

/** Forget the stand-in voices so the next pass asks for Ardi/Gadis again (after pairing a PC). */
export function clearStandInVoices(slug: string): void {
  for (const [k, v] of customBeatAudioMap) if (k.startsWith(`${slug}:`) && v.fallbackFor) customBeatAudioMap.delete(k);
  voiceStatus.delete(slug);
  voiceCacheRevision += 1;
  for (const fn of statusListeners) fn();
}
const httpDecodedWavCache = new Map<string, StereoAudioBuffer>();
const inflightAutoSynthMap = new Map<string, Promise<StereoAudioBuffer | null>>();
let voiceCacheRevision = 1;

export function getVoiceCacheRevision(): number {
  return voiceCacheRevision;
}

export function invalidateEpisodeVoiceCache(slug?: string): void {
  voiceCacheRevision += 1;
  if (!slug) {
    httpDecodedWavCache.clear();
    return;
  }
  const prefix = `${slug}:`;
  for (const k of Array.from(httpDecodedWavCache.keys())) {
    if (k.startsWith(prefix)) httpDecodedWavCache.delete(k);
  }
}

export function setCustomBeatAudio(
  slug: string,
  beatId: string,
  audio: StereoAudioBuffer,
  rawScript = "*",
): void {
  customBeatAudioMap.set(`${slug}:${beatId}`, { script: rawScript, audio });
  invalidateEpisodeVoiceCache(slug);
}

export function getCustomBeatAudio(slug: string, beatId: string): StereoAudioBuffer | undefined {
  return customBeatAudioMap.get(`${slug}:${beatId}`)?.audio;
}

async function tryFetchWavUrl(url: string, expectVoiceId?: string): Promise<StereoAudioBuffer | null> {
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    // An Indonesian line must be the voice its speaker has now (Ardi/Gadis, told by X-Voice-Id).
    if (expectVoiceId && isEdgeVoiceId(expectVoiceId) && resp.headers.get("x-voice-id") !== expectVoiceId) return null;
    const ct = resp.headers.get("content-type") ?? "";
    if (ct.includes("text/html") || ct.includes("application/json")) return null;
    const ab = await resp.arrayBuffer();
    if (ab.byteLength < 44) return null;
    return decodeWavToStereo(new Uint8Array(ab));
  } catch {
    return null;
  }
}

export async function fetchAndDecodeBeatWav(
  slug: string,
  beat: SceneDocumentV1["beats"][number],
  versionKey = "",
  voiceId?: string,
): Promise<StereoAudioBuffer | null> {
  const custom = customBeatAudioMap.get(`${slug}:${beat.id}`);
  const voiceOk = !voiceId || !custom?.voiceId || custom.voiceId === voiceId || custom.fallbackFor === voiceId;
  if (custom && voiceOk && (custom.script === "*" || custom.script === beat.rawScript)) {
    return custom.audio;
  }

  const effectiveRelPath = beat.recordedAudioPath || `audio/${beat.id}.wav`;
  const cacheKey = `${slug}:${beat.id}:${effectiveRelPath}:${beat.rawScript}:${versionKey}:${voiceId ?? ""}`;
  const cached = httpDecodedWavCache.get(cacheKey);
  if (cached) return cached;

  if (typeof fetch === "undefined") return null;

  const candidateUrls: string[] = [];
  if (!isStaticWebStudioMode) {
    candidateUrls.push(
      `/__studio/api/episode-audio?slug=${encodeURIComponent(slug)}&file=${encodeURIComponent(
        effectiveRelPath,
      )}&v=${encodeURIComponent(versionKey || String(voiceCacheRevision))}`,
    );
  }
  if (SHOWCASE_SLUGS.has(slug)) {
    candidateUrls.push(
      `./showcase-audio/${encodeURIComponent(slug)}/${encodeURIComponent(beat.id)}.wav`,
    );
  }

  for (const url of candidateUrls) {
    const decoded = await tryFetchWavUrl(url, url.startsWith("./showcase-audio/") ? undefined : voiceId);
    if (decoded) {
      if (httpDecodedWavCache.size >= 64) {
        const firstKey = httpDecodedWavCache.keys().next().value;
        if (firstKey) httpDecodedWavCache.delete(firstKey);
      }
      httpDecodedWavCache.set(cacheKey, decoded);
      return decoded;
    }
  }

  return null;
}

async function autoSynthesizeMissingBeatHumanVoice(
  slug: string,
  scene: SceneDocumentV1,
  beat: SceneDocumentV1["beats"][number],
  beatIndex: number,
  versionKey: string,
): Promise<StereoAudioBuffer | null> {
  if (!beat.rawScript.trim()) return null;
  const choice = selectVoiceForBeat(scene, beat, beatIndex);
  const speedKey = (scene.speechSpeed ?? 1.0).toFixed(2);
  const inflightKey = `${slug}:${beat.id}:${choice.voiceId}:${speedKey}:${beat.rawScript}`;
  const existing = inflightAutoSynthMap.get(inflightKey);
  if (existing) return existing;
  const mapKey = `${slug}:${beat.id}`;

  const task = (async (): Promise<StereoAudioBuffer | null> => {
    // 1. Indonesian: Ardi or Gadis, made on the PC (local server or paired Turbo node).
    if (choice.engine === "edge") {
      try {
        const v = await makeEdgeVoice(beat.rawScript, choice.voiceId, scene.speechSpeed ?? 1);
        customBeatAudioMap.set(mapKey, { script: beat.rawScript, audio: v.audio, voiceId: choice.voiceId });
        beatTimingsMap.set(mapKey, { script: beat.rawScript, words: v.words });
        if (!isStaticWebStudioMode) {
          const wav = encodeWavMono16(v.audio.left, v.audio.sampleRate);
          let bin = "";
          for (let i = 0; i < wav.length; i += 0x8000) bin += String.fromCharCode(...wav.subarray(i, i + 0x8000));
          await studioPostJson("/__studio/api/episode/store-voice", { slug, beatId: beat.id, wavBase64: btoa(bin), words: v.words, voiceId: choice.voiceId });
          invalidateEpisodeVoiceCache(slug);
        }
        voiceCacheRevision += 1;
        setVoiceStatus(slug, { beatId: beat.id, ...choice, state: "ready" });
        return v.audio;
      } catch (err) {
        // No PC: Gemini TTS with the Owner's own key, when there is one.
        const voiceKey = err instanceof VoiceNeedsPcError ? loadVoiceKey() : null;
        let geminiError: string | null = null;
        if (voiceKey) {
          try {
            const v = await makeGeminiVoice(beat.rawScript, choice.voiceId, voiceKey.apiKey);
            customBeatAudioMap.set(mapKey, { script: beat.rawScript, audio: v.audio, voiceId: choice.voiceId });
            beatTimingsMap.set(mapKey, { script: beat.rawScript, words: v.words });
            voiceCacheRevision += 1;
            setVoiceStatus(slug, { beatId: beat.id, ...choice, state: "ready", via: "gemini" });
            return v.audio;
          } catch (gErr) {
            geminiError = gErr instanceof Error ? gErr.message : String(gErr);
          }
        }
        setVoiceStatus(slug, {
          beatId: beat.id,
          ...choice,
          state: err instanceof VoiceNeedsPcError ? "web-voice" : "failed",
          error: geminiError ?? (err instanceof Error ? err.message : String(err)),
        });
        // The line is spoken by the web voice below, and its status says so.
      }
    }

    // 2. English on the local studio server: Kokoro on this PC (no browser model download).
    if (choice.engine === "kokoro" && !isStaticWebStudioMode) {
      try {
        await studioPostJson("/__studio/api/episode/synthesize-voice", { slug, beatId: beat.id });
        invalidateEpisodeVoiceCache(slug);
        const fromServer = await fetchAndDecodeBeatWav(slug, { ...beat, recordedAudioPath: `audio/${beat.id}.wav` }, `${versionKey}-autosynth`);
        if (fromServer) {
          customBeatAudioMap.set(mapKey, { script: beat.rawScript, audio: fromServer, voiceId: choice.voiceId });
          setVoiceStatus(slug, { beatId: beat.id, ...choice, state: "ready" });
          return fromServer;
        }
      } catch {
        // Falls through to Kokoro in the browser worker.
      }
    }

    // 3. Kokoro in its worker (cached across reloads, never on the main thread).
    const kokoroVoice = choice.engine === "kokoro" ? choice.voiceId : selectKokoroVoiceForBeat(scene, beat, beatIndex);
    try {
      const audio = await synthesizeVoice({
        rawScript: beat.rawScript,
        lang: scene.episodeLang,
        voiceId: kokoroVoice,
        speed: scene.speechSpeed ?? (scene.episodeLang.startsWith("id") ? 0.96 : 1.0),
      });
      if (audio.left.length > 0) {
        customBeatAudioMap.set(mapKey, {
          script: beat.rawScript,
          audio,
          voiceId: kokoroVoice,
          ...(choice.engine === "edge" ? { fallbackFor: choice.voiceId } : {}),
        });
        if (choice.engine === "kokoro") setVoiceStatus(slug, { beatId: beat.id, ...choice, state: "ready" });
        voiceCacheRevision += 1;
        return audio;
      }
      throw new Error("The voice came back empty.");
    } catch (err) {
      setVoiceStatus(slug, { beatId: beat.id, ...choice, state: "failed", error: err instanceof Error ? err.message : String(err) });
    }

    return null;
  })();

  inflightAutoSynthMap.set(inflightKey, task);
  try {
    return await task;
  } finally {
    inflightAutoSynthMap.delete(inflightKey);
  }
}

export async function resolveEpisodeVoiceClipsAsync(
  slug: string,
  scene: SceneDocumentV1,
  wordMap: EpisodeWordMap,
  versionKey = "",
  options?: { skipColdBrowserModelDownload?: boolean },
): Promise<BeatVoiceClip[]> {
  const clips: BeatVoiceClip[] = [];

  for (let i = 0; i < scene.beats.length; i += 1) {
    const beat = scene.beats[i]!;
    const mapped = wordMap.beats.find((b) => b.beatId === beat.id);
    if (!mapped) continue;

    let realWav = await fetchAndDecodeBeatWav(slug, beat, versionKey, expectedVoiceId(scene, i));
    if (
      !realWav &&
      beat.rawScript.trim().length > 0 &&
      !(options?.skipColdBrowserModelDownload && isStaticWebStudioMode)
    ) {
      realWav = await autoSynthesizeMissingBeatHumanVoice(slug, scene, beat, i, versionKey);
    }

    const clipAudio =
      realWav ??
      synthesizeDeterministicDraftSpeech({
        rawScript: beat.rawScript,
        voicePitchHz: beat.speaker === "narrator" ? 156 : 136 + (i % 2) * 8,
        sampleRate: 24000,
      });

    clips.push({
      beatId: beat.id,
      startSec: mapped.startSec,
      audio: clipAudio,
    });
  }

  return clips;
}

/**
 * Voice first: as soon as a film is loaded, make every missing voice in the background (in the
 * worker), so the first play and the export do not wait for them. Resolves when all are ready.
 */
export async function prepareEpisodeVoices(slug: string, scene: SceneDocumentV1): Promise<{ ready: number; failed: number; made: number }> {
  let ready = 0;
  let failed = 0;
  let made = 0;
  for (let i = 0; i < scene.beats.length; i += 1) {
    const beat = scene.beats[i]!;
    if (!beat.rawScript.trim()) continue;
    const have = await fetchAndDecodeBeatWav(slug, beat, "", expectedVoiceId(scene, i));
    if (have && !voiceStatus.get(slug)?.has(beat.id)) {
      const choice = selectVoiceForBeat(scene, beat, i);
      setVoiceStatus(slug, { beatId: beat.id, ...choice, ...(beat.recordedAudioPath ? { voiceId: "recorded" } : {}), state: "ready" });
    }
    const audio = have ?? (await autoSynthesizeMissingBeatHumanVoice(slug, scene, beat, i, ""));
    if (!have && audio) made += 1;
    if (audio) ready += 1;
    else failed += 1;
  }
  return { ready, failed, made };
}
