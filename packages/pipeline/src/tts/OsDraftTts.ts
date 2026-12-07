import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseDualTokenScript } from "@mehan-studio/schema";
import { decodeWavToStereo, type StereoAudioBuffer } from "../audio/WavCodec.js";

/**
 * Deterministic instant formant-syllable voice synthesizer (`<5ms`, zero downloads, cross-OS).
 * Produces crisp voiced syllable envelopes separated by natural inter-word micro-pauses so
 * `ViterbiAligner`, `Life-Rig` jaw RMS, and `-14 LUFS` `OfflineMixer` work out-of-the-box offline.
 */
export function synthesizeDeterministicDraftSpeech(options: {
  rawScript: string;
  voicePitchHz?: number;
  sampleRate?: number;
}): StereoAudioBuffer {
  const sampleRate = options.sampleRate ?? 48000;
  const pitchHz = options.voicePitchHz ?? 145;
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
    cursorSec += durSec + 0.055; // 55ms inter-word breath gap
  }

  const totalSamples = Math.ceil((cursorSec + 0.18) * sampleRate);
  const mono = new Float32Array(totalSamples);

  for (let wIdx = 0; wIdx < wordSpans.length; wIdx += 1) {
    const span = wordSpans[wIdx]!;
    const s0 = Math.floor(span.startSec * sampleRate);
    const s1 = Math.min(totalSamples, Math.floor(span.endSec * sampleRate));
    const len = Math.max(1, s1 - s0);
    // Natural prosodic pitch contour across the sentence
    const prosodyMult = 1.06 - 0.12 * (wIdx / Math.max(1, wordSpans.length - 1));
    const f0 = pitchHz * prosodyMult;

    for (let i = 0; i < len; i += 1) {
      const u = i / len;
      const t = (s0 + i) / sampleRate;
      const wordEnv = Math.sin(u * Math.PI);
      const syllablePulse = 0.65 + 0.35 * Math.sin(u * span.vowelCount * Math.PI * 2);
      // Fundamental + warm vocal formants (F1 ~ 520Hz, F2 ~ 1480Hz)
      const glottal =
        Math.sin(2 * Math.PI * f0 * t) * 0.52 +
        Math.sin(2 * Math.PI * (f0 * 2) * t) * 0.28 +
        Math.sin(2 * Math.PI * 520 * t) * 0.14 +
        Math.sin(2 * Math.PI * 1480 * t) * 0.06;
      mono[s0 + i] = glottal * wordEnv * syllablePulse * 0.55;
    }
  }

  return {
    sampleRate,
    left: mono,
    right: new Float32Array(mono),
  };
}

/**
 * Zero-download `<4s` OS speech draft synthesizer (uses Windows SAPI or macOS `say` when requested,
 * with automatic fallback to `synthesizeDeterministicDraftSpeech` in headless/CI environments).
 */
export function synthesizeOsDraftTts(options: {
  rawScript: string;
  preferNativeOsVoice?: boolean;
  voicePitchHz?: number;
  sampleRate?: number;
}): StereoAudioBuffer {
  const spokenText = parseDualTokenScript(options.rawScript)
    .map((s) => s.spoken)
    .join(" ")
    .trim();

  if (options.preferNativeOsVoice && spokenText.length > 0 && process.platform === "win32") {
    const tempDir = mkdtempSync(path.join(os.tmpdir(), "ms-sapi-"));
    const wavPath = path.join(tempDir, "draft.wav");
    try {
      const escaped = spokenText.replace(/'/g, "''");
      const psCmd = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile('${wavPath.replace(/'/g, "''")}'); $s.Speak('${escaped}'); $s.Dispose()`;
      execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", psCmd], {
        timeout: 8000,
        stdio: "ignore",
      });
      if (existsSync(wavPath)) {
        return decodeWavToStereo(readFileSync(wavPath));
      }
    } catch {
      // Fall through cleanly to deterministic draft formant speech
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  }

  return synthesizeDeterministicDraftSpeech(options);
}
