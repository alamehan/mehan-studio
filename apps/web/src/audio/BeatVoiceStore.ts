import {
  type BeatVoiceClip,
  decodeWavToStereo,
  selectKokoroVoiceForBeat,
  type StereoAudioBuffer,
  synthesizeDeterministicDraftSpeech,
} from "@mehan-studio/pipeline/browser";
import type { EpisodeWordMap, SceneDocumentV1 } from "@mehan-studio/schema";
import { isStaticWebStudioMode, studioPostJson } from "../security/studioRpcClient.js";
import { synthesizeVoice } from "./voiceSynth.js";

const SHOWCASE_SLUGS = new Set(["alamehan-sand-locomotive"]);

/**
 * In-memory custom voice store (holds live mic takes & browser-synthesized neural WAVs in static web mode,
 * plus decoded HTTP WAV cache entries in local server mode).
 */
const customBeatAudioMap = new Map<string, { script: string; audio: StereoAudioBuffer }>();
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

async function tryFetchWavUrl(url: string): Promise<StereoAudioBuffer | null> {
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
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
): Promise<StereoAudioBuffer | null> {
  const custom = customBeatAudioMap.get(`${slug}:${beat.id}`);
  if (custom && (custom.script === "*" || custom.script === beat.rawScript)) {
    return custom.audio;
  }

  const effectiveRelPath = beat.recordedAudioPath || `audio/${beat.id}.wav`;
  const cacheKey = `${slug}:${beat.id}:${effectiveRelPath}:${beat.rawScript}:${versionKey}`;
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
    const decoded = await tryFetchWavUrl(url);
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
  const speedKey = (scene.speechSpeed ?? 1.0).toFixed(2);
  const inflightKey = `${slug}:${beat.id}:${speedKey}:${beat.rawScript}`;
  const existing = inflightAutoSynthMap.get(inflightKey);
  if (existing) return existing;

  const task = (async (): Promise<StereoAudioBuffer | null> => {
    // 1. Try local Studio Node server ONNX Kokoro-82M synthesis first (0 browser model download needed)
    if (!isStaticWebStudioMode) {
      try {
        await studioPostJson("/__studio/api/episode/synthesize-voice", {
          slug,
          beatId: beat.id,
        });
        invalidateEpisodeVoiceCache(slug);
        const fromServer = await fetchAndDecodeBeatWav(
          slug,
          { ...beat, recordedAudioPath: `audio/${beat.id}.wav` },
          `${versionKey}-autosynth`,
        );
        if (fromServer) {
          customBeatAudioMap.set(`${slug}:${beat.id}`, {
            script: beat.rawScript,
            audio: fromServer,
          });
          return fromServer;
        }
      } catch {
        // Fall through to in-browser Kokoro-82M WASM synthesis (e.g. stale server PID without endpoint)
      }
    }

    // 2. In Static Web Mode (or stale dev-server fallback), run Kokoro-82M in its worker
    // (cached across reloads, never on the main thread).
    try {
      const audio = await synthesizeVoice({
        rawScript: beat.rawScript,
        lang: scene.episodeLang,
        voiceId: selectKokoroVoiceForBeat(scene, beat, beatIndex),
        speed: scene.speechSpeed ?? (scene.episodeLang.startsWith("id") ? 0.96 : 1.0),
      });
      if (audio.left.length > 0) {
        customBeatAudioMap.set(`${slug}:${beat.id}`, { script: beat.rawScript, audio });
        voiceCacheRevision += 1;
        return audio;
      }
    } catch {
      // Offline air-gapped browser without cached Kokoro ONNX weights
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

    let realWav = await fetchAndDecodeBeatWav(slug, beat, versionKey);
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
export async function prepareEpisodeVoices(slug: string, scene: SceneDocumentV1): Promise<{ ready: number; failed: number }> {
  let ready = 0;
  let failed = 0;
  for (let i = 0; i < scene.beats.length; i += 1) {
    const beat = scene.beats[i]!;
    if (!beat.rawScript.trim()) continue;
    const have = await fetchAndDecodeBeatWav(slug, beat);
    const audio = have ?? (await autoSynthesizeMissingBeatHumanVoice(slug, scene, beat, i, ""));
    if (audio) ready += 1;
    else failed += 1;
  }
  return { ready, failed };
}
