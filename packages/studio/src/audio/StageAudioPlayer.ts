import {
  type BeatVoiceClip,
  renderOfflineMix,
  synthesizeDeterministicDraftSpeech,
} from "@mehan-studio/pipeline/browser";
import {
  computeSceneSha256,
  type EpisodeWordMap,
  parseDualTokenScript,
  type SceneDocumentV1,
} from "@mehan-studio/schema";

const cachedMixByHash = new Map<string, { left: Float32Array; right: Float32Array; sampleRate: number }>();

/**
 * Synthesizes & caches the full `-14.0 LUFS` stereo soundtrack (3-layer music score + Silence Drop +
 * Foley SFX cues + formant guide voice) directly in the browser for instant `Play` & `.mp4` export.
 */
export function buildEpisodeStereoPcm(
  scene: SceneDocumentV1,
  wordMap: EpisodeWordMap,
): { left: Float32Array; right: Float32Array; sampleRate: number } {
  const key = `${computeSceneSha256(scene)}:${wordMap.totalDurationSec.toFixed(3)}`;
  const hit = cachedMixByHash.get(key);
  if (hit) return hit;

  const sampleRate = 48000;
  const voiceClips: BeatVoiceClip[] = [];

  for (let i = 0; i < scene.beats.length; i += 1) {
    const beat = scene.beats[i]!;
    const mapped = wordMap.beats.find((b) => b.beatId === beat.id);
    if (!mapped) continue;
    const isNarrator = beat.speaker === "narrator";
    const clipAudio = synthesizeDeterministicDraftSpeech({
      rawScript: beat.rawScript,
      voicePitchHz: isNarrator ? 156 : 136 + (i % 2) * 8,
      sampleRate,
    });
    voiceClips.push({
      beatId: beat.id,
      startSec: mapped.startSec,
      audio: clipAudio,
    });
  }

  const mix = renderOfflineMix({
    scene,
    wordMap,
    voiceClips,
    sampleRate,
    targetLufs: -14.0,
  });

  const entry = {
    left: mix.master.left,
    right: mix.master.right,
    sampleRate,
  };

  if (cachedMixByHash.size >= 8) {
    const oldest = cachedMixByHash.keys().next().value;
    if (oldest) cachedMixByHash.delete(oldest);
  }
  cachedMixByHash.set(key, entry);
  return entry;
}

class LiveStageAudioController {
  private ctx: AudioContext | null = null;
  private activeSource: AudioBufferSourceNode | null = null;
  private gainNode: GainNode | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx({ sampleRate: 48000 });
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = 0.88;
      this.gainNode.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  start(options: {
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

    const pcm = buildEpisodeStereoPcm(options.scene, options.wordMap);
    const audioBuf = ctx.createBuffer(2, pcm.left.length, pcm.sampleRate);
    audioBuf.getChannelData(0).set(pcm.left);
    audioBuf.getChannelData(1).set(pcm.right);

    const src = ctx.createBufferSource();
    src.buffer = audioBuf;
    src.connect(this.gainNode);

    const safeOffset = Math.max(0, Math.min(options.offsetSec, audioBuf.duration - 0.02));
    src.start(0, safeOffset);
    this.activeSource = src;

    // Optional natural OS browser voiceover via Web Speech API alongside musical score
    if (
      options.useBrowserSpeechVoice &&
      typeof window !== "undefined" &&
      "speechSynthesis" in window
    ) {
      try {
        window.speechSynthesis.cancel();
        const remainingBeats = options.wordMap.beats.filter((b) => b.endSec > safeOffset + 0.15);
        for (const b of remainingBeats) {
          const beatDoc = options.scene.beats.find((sb) => sb.id === b.beatId);
          if (!beatDoc) continue;
          const spoken = parseDualTokenScript(beatDoc.rawScript)
            .map((seg) => seg.spoken)
            .join(" ")
            .trim();
          if (!spoken) continue;
          const utter = new SpeechSynthesisUtterance(spoken);
          utter.lang = options.scene.episodeLang === "id" ? "id-ID" : "en-US";
          utter.rate = 1.04;
          window.speechSynthesis.speak(utter);
        }
      } catch {
        // Ignore Web Speech API unavailability in headless environments
      }
    }
  }

  stop(): void {
    if (this.activeSource) {
      try {
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // Already stopped
      }
      this.activeSource = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }
}

export const stageAudioPlayer = new LiveStageAudioController();
