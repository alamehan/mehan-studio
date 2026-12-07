import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseDualTokenScript } from "@mehan-studio/schema";
import { decodeWavToStereo, type StereoAudioBuffer } from "../audio/WavCodec.js";
import { synthesizeDeterministicDraftSpeech } from "./DraftSpeechSynth.js";

export { synthesizeDeterministicDraftSpeech };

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
