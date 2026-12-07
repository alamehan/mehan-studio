import {
  type BeatVoiceClip,
  decodeWavToStereo,
  type StereoAudioBuffer,
  synthesizeDeterministicDraftSpeech,
} from "@mehan-studio/pipeline/browser";
import type { EpisodeWordMap, SceneDocumentV1 } from "@mehan-studio/schema";
import { isStaticWebStudioMode } from "../security/studioRpcClient.js";

const SHOWCASE_SLUGS = new Set([
  "starter-nobel-jar",
  "style-2-galileo-storybook",
  "style-3-archimedes-diorama",
  "style-4-rage-whitebox",
]);

/**
 * In-memory custom voice store (holds live mic takes & browser-synthesized neural WAVs in static web mode,
 * plus decoded HTTP WAV cache entries in local server mode).
 */
const customBeatAudioMap = new Map<string, StereoAudioBuffer>();
const httpDecodedWavCache = new Map<string, StereoAudioBuffer>();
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

export function setCustomBeatAudio(slug: string, beatId: string, audio: StereoAudioBuffer): void {
  customBeatAudioMap.set(`${slug}:${beatId}`, audio);
  invalidateEpisodeVoiceCache(slug);
}

export function getCustomBeatAudio(slug: string, beatId: string): StereoAudioBuffer | undefined {
  return customBeatAudioMap.get(`${slug}:${beatId}`);
}

export async function fetchAndDecodeBeatWav(
  slug: string,
  beat: SceneDocumentV1["beats"][number],
  versionKey = "",
): Promise<StereoAudioBuffer | null> {
  const custom = customBeatAudioMap.get(`${slug}:${beat.id}`);
  if (custom) return custom;

  const cacheKey = `${slug}:${beat.id}:${beat.recordedAudioPath ?? ""}:${beat.rawScript}:${versionKey}`;
  const cached = httpDecodedWavCache.get(cacheKey);
  if (cached) return cached;

  if (typeof fetch === "undefined") return null;

  try {
    let url: string | null = null;
    if (!isStaticWebStudioMode && beat.recordedAudioPath) {
      url = `/__studio/api/episode-audio?slug=${encodeURIComponent(slug)}&file=${encodeURIComponent(
        beat.recordedAudioPath,
      )}&v=${encodeURIComponent(versionKey || String(voiceCacheRevision))}`;
    } else if (isStaticWebStudioMode && SHOWCASE_SLUGS.has(slug)) {
      url = `./showcase-audio/${encodeURIComponent(slug)}/${encodeURIComponent(beat.id)}.wav`;
    }

    if (!url) return null;
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const ab = await resp.arrayBuffer();
    if (ab.byteLength < 44) return null;
    const decoded = decodeWavToStereo(new Uint8Array(ab));

    if (httpDecodedWavCache.size >= 48) {
      const firstKey = httpDecodedWavCache.keys().next().value;
      if (firstKey) httpDecodedWavCache.delete(firstKey);
    }
    httpDecodedWavCache.set(cacheKey, decoded);
    return decoded;
  } catch {
    return null;
  }
}

export async function resolveEpisodeVoiceClipsAsync(
  slug: string,
  scene: SceneDocumentV1,
  wordMap: EpisodeWordMap,
  versionKey = "",
): Promise<BeatVoiceClip[]> {
  const clips: BeatVoiceClip[] = [];

  for (let i = 0; i < scene.beats.length; i += 1) {
    const beat = scene.beats[i]!;
    const mapped = wordMap.beats.find((b) => b.beatId === beat.id);
    if (!mapped) continue;

    const realWav = await fetchAndDecodeBeatWav(slug, beat, versionKey);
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
