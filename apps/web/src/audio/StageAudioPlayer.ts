import type { OfflineMixOptions } from "@mehan-studio/pipeline/mixer";
import type { MixWorkerReply, MixWorkerRequest } from "../workers/mix.worker.js";
import {
  computeSceneSha256,
  type EpisodeWordMap,
  type SceneDocumentV1,
} from "@mehan-studio/schema";
import { getVoiceCacheRevision, prepareEpisodeVoices, resolveEpisodeVoiceClipsAsync } from "./BeatVoiceStore.js";

const cachedMixByHash = new Map<
  string,
  { left: Float32Array; right: Float32Array; sampleRate: number }
>();

/**
 * Asynchronously resolves real human `.wav` beat voices (Kokoro-82M neural TTS or creator mic recordings),
 * mixes them with the 3-layer Schroeder-reverb acoustic score + modal Foley SFX at `-14.0 LUFS`,
 * and caches the stereo PCM master for instant `Play` & in-browser `Export MP4`.
 */
export async function buildEpisodeStereoPcmAsync(
  slug: string,
  scene: SceneDocumentV1,
  wordMap: EpisodeWordMap,
  baseSha256 = "",
  options?: { skipColdBrowserModelDownload?: boolean },
): Promise<{ left: Float32Array; right: Float32Array; sampleRate: number }> {
  const rev = getVoiceCacheRevision();
  const sha = baseSha256 || computeSceneSha256(scene);
  const modeTag = options?.skipColdBrowserModelDownload ? "draft" : "full";
  const key = `${slug}:${sha}:${wordMap.totalDurationSec.toFixed(3)}:r${rev}:${modeTag}`;
  const hit = cachedMixByHash.get(key);
  if (hit) return hit;

  const sampleRate = 48000;
  const voiceClips = await resolveEpisodeVoiceClipsAsync(
    slug,
    scene,
    wordMap,
    `${sha.slice(0, 8)}-${rev}`,
    options,
  );

  const master = await mixOffMainThread({
    scene,
    wordMap,
    voiceClips,
    sampleRate,
    targetLufs: -14.0,
  });

  const entry = {
    left: master.left,
    right: master.right,
    sampleRate,
  };

  if (cachedMixByHash.size >= 8) {
    const oldest = cachedMixByHash.keys().next().value;
    if (oldest) cachedMixByHash.delete(oldest);
  }
  const postRev = getVoiceCacheRevision();
  const postKey = `${slug}:${sha}:${wordMap.totalDurationSec.toFixed(3)}:r${postRev}:${modeTag}`;
  cachedMixByHash.set(key, entry);
  cachedMixByHash.set(postKey, entry);
  return entry;
}

let pendingWarmTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Pre-warms the episode's `-14.0 LUFS` mastered stereo PCM buffer in the background
 * after the first 3D WebGL stage frame has painted, so initial boot renders `<1s`
 * while pressing `Play` still starts at `0 ms` latency with real human voice + `sound_kit` SFX.
 */
export function warmEpisodeMasterAudio(
  slug: string,
  scene: SceneDocumentV1 | null,
  wordMap: EpisodeWordMap | null,
  baseSha256 = "",
  onVoicesMade?: () => void,
): void {
  if (!slug || !scene || !wordMap || typeof window === "undefined") return;
  if (pendingWarmTimer !== null) {
    clearTimeout(pendingWarmTimer);
    pendingWarmTimer = null;
  }
  pendingWarmTimer = setTimeout(() => {
    pendingWarmTimer = null;
    // Voice first: every film's voices are made in the worker (any length, off the main thread);
    // short films also get their full mix ready, longer ones mix when Play or Export asks.
    // When new voices were made, the word map is aligned to them (the caller refreshes it and
    // warms again); otherwise the mix is warmed with the word map we have.
    void prepareEpisodeVoices(slug, scene)
      .then((r) => {
        if (r.made > 0 && onVoicesMade) onVoicesMade();
        else if (wordMap.totalDurationSec <= 20) return buildEpisodeStereoPcmAsync(slug, scene, wordMap, baseSha256);
      })
      .catch(() => {});
  }, 1800);
}

class LiveStageAudioController {
  private ctx: AudioContext | null = null;
  private activeSource: AudioBufferSourceNode | null = null;
  private gainNode: GainNode | null = null;
  private playGen = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx({ sampleRate: 48000 });
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = 0.9;
      this.gainNode.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /** Opens the audio device ahead of the first Play. */
  warm(): void {
    this.ensureContext();
  }

  start(options: {
    slug?: string;
    baseSha256?: string;
    scene: SceneDocumentV1;
    wordMap: EpisodeWordMap;
    offsetSec: number;
    muted: boolean;
    useBrowserSpeechVoice?: boolean;
  }): void {
    this.stop();
    if (options.muted) return;

    const ctx = this.ensureContext();
    if (!ctx || !this.gainNode) return;

    const myGen = ++this.playGen;
    const slug = options.slug || options.scene.episodeSlug;
    const startedAtWallMs = performance.now();

    void buildEpisodeStereoPcmAsync(slug, options.scene, options.wordMap, options.baseSha256)
      .then((pcm) => {
        if (myGen !== this.playGen || !this.gainNode || !this.ctx) return;
        const elapsedWhileLoadingSec = Math.max(0, (performance.now() - startedAtWallMs) / 1000);
        const audioBuf = this.ctx.createBuffer(2, pcm.left.length, pcm.sampleRate);
        audioBuf.getChannelData(0).set(pcm.left);
        audioBuf.getChannelData(1).set(pcm.right);

        const src = this.ctx.createBufferSource();
        src.buffer = audioBuf;
        src.connect(this.gainNode);

        const safeOffset = Math.max(
          0,
          Math.min(options.offsetSec + elapsedWhileLoadingSec, audioBuf.duration - 0.02),
        );
        src.start(0, safeOffset);
        this.activeSource = src;
      })
      .catch(() => {
        // Non-fatal in headless test browsers without WebAudio sink
      });
  }

  stop(): void {
    this.playGen += 1;
    if (this.activeSource) {
      try {
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // Already stopped
      }
      this.activeSource = null;
    }
  }
}

export const stageAudioPlayer = new LiveStageAudioController();

// Opening the audio device can block for a few hundred ms (notably on Windows): do it on the
// first interaction with the app, so pressing Play starts at once.
if (typeof window !== "undefined") {
  const warm = () => {
    window.removeEventListener("pointerdown", warm, true);
    window.removeEventListener("keydown", warm, true);
    setTimeout(() => stageAudioPlayer.warm(), 0);
  };
  window.addEventListener("pointerdown", warm, true);
  window.addEventListener("keydown", warm, true);
}

let mixWorker: Worker | null = null;
let nextMixId = 1;
const pendingMixes = new Map<number, { resolve: (m: { left: Float32Array; right: Float32Array }) => void; reject: (e: Error) => void }>();

/** The mix runs in a worker so Play and the editor never freeze while it is made. */
async function mixOffMainThread(options: OfflineMixOptions): Promise<{ left: Float32Array; right: Float32Array }> {
  if (typeof Worker === "undefined") {
    const { renderOfflineMix } = await import("@mehan-studio/pipeline/mixer");
    return renderOfflineMix(options).master;
  }
  if (!mixWorker) {
    mixWorker = new Worker(new URL("../workers/mix.worker.ts", import.meta.url), { type: "module" });
    mixWorker.onmessage = (ev: MessageEvent<MixWorkerReply>) => {
      const r = ev.data;
      const p = pendingMixes.get(r.id);
      if (!p) return;
      pendingMixes.delete(r.id);
      if (r.ok) p.resolve({ left: r.left, right: r.right });
      else p.reject(new Error(r.error));
    };
    mixWorker.onerror = (ev) => {
      const err = new Error(ev.message || "The audio mix worker stopped.");
      for (const p of pendingMixes.values()) p.reject(err);
      pendingMixes.clear();
      mixWorker = null;
    };
  }
  const worker = mixWorker;
  return new Promise((resolve, reject) => {
    const id = nextMixId++;
    pendingMixes.set(id, { resolve, reject });
    worker.postMessage({ id, options } satisfies MixWorkerRequest);
  });
}
