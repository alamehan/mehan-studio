import { parseDualTokenScript } from "@mehan-studio/schema";
import type { StereoAudioBuffer } from "../audio/WavCodec.js";

/**
 * Pure browser- & Node-safe deterministic formant-syllable voice synthesizer (`<5ms`, zero downloads).
 * Produces natural voiced prosody envelopes separated by inter-word breath pauses so
 * `ViterbiAligner`, `Life-Rig` jaw RMS, live browser Web Audio playback, and `-14 LUFS` `OfflineMixer`
 * work identically in both local Desktop mode and 100% static GitHub Pages mode.
 */
export function synthesizeDeterministicDraftSpeech(options: {
  rawScript: string;
  voicePitchHz?: number;
  sampleRate?: number;
}): StereoAudioBuffer {
  const sampleRate = options.sampleRate ?? 48000;
  const pitchHz = options.voicePitchHz ?? 142;
  const segments = parseDualTokenScript(options.rawScript);
  const spokenWords = segments.flatMap((s) => s.spokenTokens);

  if (spokenWords.length === 0) {
    const silentLen = Math.ceil(1.5 * sampleRate);
    return {
      sampleRate,
      left: new Float32Array(silentLen),
      right: new Float32Array(silentLen),
    };
  }

  const wordSpans: Array<{ startSec: number; endSec: number; vowelCount: number }> = [];
  let cursorSec = 0.08;
  for (const w of spokenWords) {
    const vowelCount = Math.max(1, (w.match(/[aeiouy]/gi) ?? []).length);
    const durSec = 0.12 + vowelCount * 0.072;
    wordSpans.push({ startSec: cursorSec, endSec: cursorSec + durSec, vowelCount });
    cursorSec += durSec + 0.055;
  }

  const totalSamples = Math.ceil((cursorSec + 0.18) * sampleRate);
  const mono = new Float32Array(totalSamples);

  for (let wIdx = 0; wIdx < wordSpans.length; wIdx += 1) {
    const span = wordSpans[wIdx]!;
    const s0 = Math.floor(span.startSec * sampleRate);
    const s1 = Math.min(totalSamples, Math.floor(span.endSec * sampleRate));
    const len = Math.max(1, s1 - s0);
    const prosodyMult = 1.06 - 0.12 * (wIdx / Math.max(1, wordSpans.length - 1));
    const f0 = pitchHz * prosodyMult;

    for (let i = 0; i < len; i += 1) {
      const u = i / len;
      const t = (s0 + i) / sampleRate;
      const wordEnv = Math.sin(u * Math.PI);
      const syllablePulse = 0.65 + 0.35 * Math.sin(u * span.vowelCount * Math.PI * 2);
      // Warm soft-reed vocal formants (pleasant musical guide voice + clear syllabic cadence)
      const glottal =
        Math.sin(2 * Math.PI * f0 * t) * 0.54 +
        Math.sin(2 * Math.PI * (f0 * 2) * t) * 0.26 +
        Math.sin(2 * Math.PI * 480 * t) * 0.14 +
        Math.sin(2 * Math.PI * 1320 * t) * 0.06;
      mono[s0 + i] = glottal * wordEnv * syllablePulse * 0.48;
    }
  }

  return {
    sampleRate,
    left: mono,
    right: new Float32Array(mono),
  };
}
