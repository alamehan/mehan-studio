import type { StereoAudioBuffer } from "./WavCodec.js";

export type VoiceAudioIssueCode =
  | "VOICE_SILENT"
  | "VOICE_CLIPPING"
  | "VOICE_NAN"
  | "VOICE_TAIL_TRUNCATED";

export interface VoiceAudioAuditReport {
  ok: boolean;
  durationSec: number;
  rmsDb: number;
  bodyRmsDb: number;
  tailRmsDb: number;
  peakDb: number;
  issues: VoiceAudioIssueCode[];
}

function toDb(lin: number): number {
  return lin > 1e-6 ? Number((20 * Math.log10(lin)).toFixed(2)) : -96;
}

/**
 * Deterministic PCM auditor for synthesized & recorded beat `.wav` clips:
 * - Verifies finite samples (`0` NaN/Infinity), audible body RMS (`> -44 dBFS`), and safe headroom (`<= 0.0 dBFS`).
 * - Detects abruptly clipped speech endings (`VOICE_TAIL_TRUNCATED`) whenever the final `35ms`
 *   still carries active speech energy without a clean post-syllable release cushion.
 */
export function auditVoiceClipPcm(audio: StereoAudioBuffer): VoiceAudioAuditReport {
  const len = Math.min(audio.left.length, audio.right.length);
  const durationSec = audio.sampleRate > 0 ? len / audio.sampleRate : 0;
  const issues: VoiceAudioIssueCode[] = [];

  if (len === 0 || audio.sampleRate <= 0) {
    return {
      ok: false,
      durationSec: 0,
      rmsDb: -96,
      bodyRmsDb: -96,
      tailRmsDb: -96,
      peakDb: -96,
      issues: ["VOICE_SILENT"],
    };
  }

  let hasNan = false;
  let peak = 0;
  let totalSq = 0;

  const bodyStart = Math.floor(len * 0.08);
  const bodyEnd = Math.max(bodyStart + 1, Math.floor(len * 0.85));
  let bodySq = 0;

  const tailFrames = Math.min(len, Math.max(1, Math.round(audio.sampleRate * 0.035)));
  const tailStart = len - tailFrames;
  let tailSq = 0;

  for (let i = 0; i < len; i += 1) {
    const l = audio.left[i]!;
    const r = audio.right[i]!;
    if (!Number.isFinite(l) || !Number.isFinite(r)) {
      hasNan = true;
      continue;
    }
    const m = (l + r) * 0.5;
    const absMax = Math.max(Math.abs(l), Math.abs(r));
    if (absMax > peak) peak = absMax;
    const sq = m * m;
    totalSq += sq;
    if (i >= bodyStart && i < bodyEnd) bodySq += sq;
    if (i >= tailStart) tailSq += sq;
  }

  if (hasNan) issues.push("VOICE_NAN");

  const rmsDb = toDb(Math.sqrt(totalSq / len));
  const bodyRmsDb = toDb(Math.sqrt(bodySq / Math.max(1, bodyEnd - bodyStart)));
  const tailRmsDb = toDb(Math.sqrt(tailSq / tailFrames));
  const peakDb = toDb(peak);

  if (rmsDb < -45) {
    issues.push("VOICE_SILENT");
  }
  if (peak > 1.001) {
    issues.push("VOICE_CLIPPING");
  }
  if (bodyRmsDb > -38 && tailRmsDb > -28 && bodyRmsDb - tailRmsDb < 10) {
    issues.push("VOICE_TAIL_TRUNCATED");
  }

  return {
    ok: issues.length === 0,
    durationSec: Number(durationSec.toFixed(4)),
    rmsDb,
    bodyRmsDb,
    tailRmsDb,
    peakDb,
    issues,
  };
}

/**
 * Trims dead leading/trailing silence from raw neural TTS output while preserving a crisp `35ms`
 * pre-onset breath lead and a smooth `140ms` post-speech tail cushion so final consonants never clip.
 */
export function trimAndCushionSpeechMono(
  rawMono: Float32Array,
  sampleRate: number,
): Float32Array {
  if (rawMono.length === 0) return rawMono;

  let peak = 0;
  for (let i = 0; i < rawMono.length; i += 1) {
    const a = Math.abs(rawMono[i]!);
    if (a > peak) peak = a;
  }
  if (peak < 1e-5) return rawMono;

  const activeThreshold = Math.max(0.004, peak * 0.018);
  let firstActive = 0;
  while (firstActive < rawMono.length && Math.abs(rawMono[firstActive]!) < activeThreshold) {
    firstActive += 1;
  }
  let lastActive = rawMono.length - 1;
  while (lastActive > firstActive && Math.abs(rawMono[lastActive]!) < activeThreshold) {
    lastActive -= 1;
  }

  const leadPad = Math.round(sampleRate * 0.035); // 35ms natural onset lead
  const tailSpeechKeep = Math.round(sampleRate * 0.055); // keep faint trailing fricatives/release
  const silentCushion = Math.round(sampleRate * 0.11); // +110ms clean zero cushion (>35ms audit tail)

  const sliceStart = Math.max(0, firstActive - leadPad);
  const sliceEnd = Math.min(rawMono.length, lastActive + tailSpeechKeep);
  const coreLen = Math.max(1, sliceEnd - sliceStart);

  const out = new Float32Array(coreLen + silentCushion);
  const normGain = peak > 0.88 ? 0.88 / peak : peak < 0.25 ? Math.min(2.4, 0.55 / peak) : 1.0;

  const fadeInLen = Math.min(coreLen, Math.round(sampleRate * 0.008));
  const fadeOutLen = Math.min(coreLen, Math.round(sampleRate * 0.022));

  for (let i = 0; i < coreLen; i += 1) {
    let g = normGain;
    if (i < fadeInLen) {
      g *= i / Math.max(1, fadeInLen);
    } else if (i >= coreLen - fadeOutLen) {
      const rem = coreLen - 1 - i;
      g *= rem / Math.max(1, fadeOutLen);
    }
    out[i] = rawMono[sliceStart + i]! * g;
  }

  return out;
}
