import type { StereoAudioBuffer } from "./WavCodec.js";

function detNoise(seed: number, index: number): number {
  let h = (seed ^ Math.imul(index, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1.0;
}

export type StemLayerKind = "bed" | "pulse" | "climax";

const PACK_TEMPOS: Record<string, { bpm: number; rootHz: number; minorThird: boolean }> = {
  "acoustic-tension-01": { bpm: 96, rootHz: 110.0, minorThird: true }, // A2 minor cello/piano
  "kinetic-pulse-01": { bpm: 124, rootHz: 82.41, minorThird: true }, // E2 tactical drive
  "storybook-warm-01": { bpm: 88, rootHz: 130.81, minorThird: false }, // C3 warm major pluck
  "whitebox-telemetry-01": { bpm: 112, rootHz: 98.0, minorThird: false }, // G2 lab clean fifth
};

/**
 * Generates deterministic `$0` copyright-proof stereo stem layers (`bed`, `pulse`, `climax`)
 * with rich harmonic cello/pad beds, rhythmic pulses, and climax swells.
 */
export function synthesizeStemLayer(options: {
  stemPackId: string;
  layer: StemLayerKind;
  durationSec: number;
  seed: number;
  sampleRate?: number;
}): StereoAudioBuffer {
  const sampleRate = options.sampleRate ?? 48000;
  const totalFrames = Math.max(1, Math.ceil(options.durationSec * sampleRate));
  const left = new Float32Array(totalFrames);
  const right = new Float32Array(totalFrames);

  const spec = PACK_TEMPOS[options.stemPackId] ?? PACK_TEMPOS["acoustic-tension-01"]!;
  const beatDurSec = 60 / spec.bpm;
  const thirdRatio = spec.minorThird ? 1.189207 : 1.259921;
  const fifthRatio = 1.498307;

  for (let i = 0; i < totalFrames; i += 1) {
    const t = i / sampleRate;
    const beatPos = t / beatDurSec;
    const beatFrac = beatPos - Math.floor(beatPos);
    const barIdx = Math.floor(beatPos / 4);
    const rootMult = barIdx % 2 === 0 ? 1.0 : 0.890899; // Alternating I -> bVII progression
    const fRoot = spec.rootHz * rootMult;

    if (options.layer === "bed") {
      // Warm bowed/acoustic harmonic pad with stereo chorus detune
      const slowSwell = 0.7 + 0.3 * Math.sin(t * 0.65);
      const lVal =
        (Math.sin(2 * Math.PI * fRoot * t) * 0.55 +
          Math.sin(2 * Math.PI * fRoot * thirdRatio * 1.002 * t) * 0.28 +
          Math.sin(2 * Math.PI * fRoot * fifthRatio * t) * 0.2) *
        0.22 *
        slowSwell;
      const rVal =
        (Math.sin(2 * Math.PI * fRoot * 0.999 * t) * 0.55 +
          Math.sin(2 * Math.PI * fRoot * thirdRatio * 0.998 * t) * 0.28 +
          Math.sin(2 * Math.PI * fRoot * fifthRatio * 1.003 * t) * 0.2) *
        0.22 *
        slowSwell;
      left[i] = lVal;
      right[i] = rVal;
    } else if (options.layer === "pulse") {
      // Plucked transient + sub heartbeat locked to BPM eighth/quarter grid
      const eighthFrac = (beatPos * 2) - Math.floor(beatPos * 2);
      const env = Math.exp(-eighthFrac * 7.5);
      const body = Math.sin(2 * Math.PI * (fRoot * 2) * t) * env * 0.2;
      const click = detNoise(options.seed, i) * Math.exp(-eighthFrac * 42) * 0.04;
      const panOffset = (Math.floor(beatPos * 2) % 2 === 0 ? -0.18 : 0.18);
      left[i] = (body + click) * (1 - panOffset);
      right[i] = (body + click) * (1 + panOffset);
    } else {
      // Climax octave shimmer + sub reinforcement
      const env = Math.exp(-beatFrac * 3.2);
      const oct =
        (Math.sin(2 * Math.PI * fRoot * 0.5 * t) * 0.5 +
          Math.sin(2 * Math.PI * fRoot * 4.0 * t) * 0.22) *
        env *
        0.26;
      left[i] = oct * 1.04;
      right[i] = oct * 0.96;
    }
  }

  return { sampleRate, left, right };
}

/**
 * Synthesizes procedural Foley, transition whooshes, glass shatters, and sub-drops (`$0`, `CC0`-clean)
 * with 3D constant-power stereo panning (`pan` in `[-1, 1]`).
 */
export function synthesizeSfxCue(options: {
  sfxId: string;
  seed: number;
  pan?: number;
  sampleRate?: number;
}): StereoAudioBuffer {
  const sampleRate = options.sampleRate ?? 48000;
  const pan = Math.max(-1, Math.min(1, options.pan ?? 0));
  const angle = ((pan + 1) * Math.PI) / 4;
  const gainL = Math.cos(angle);
  const gainR = Math.sin(angle);

  let durationSec = 0.55;
  if (options.sfxId === "acid-fizz") durationSec = 1.1;
  else if (options.sfxId === "footstep-wood") durationSec = 0.22;
  else if (options.sfxId === "sub-drop") durationSec = 0.9;
  else if (options.sfxId === "glass-shatter") durationSec = 0.85;

  const frames = Math.ceil(durationSec * sampleRate);
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);

  let lpState = 0;

  for (let i = 0; i < frames; i += 1) {
    const t = i / sampleRate;
    let mono = 0;

    switch (options.sfxId) {
      case "glass-clink": {
        mono =
          (Math.sin(2 * Math.PI * 2480 * t) * Math.exp(-t * 18) +
            Math.sin(2 * Math.PI * 3920 * t) * Math.exp(-t * 26) * 0.6) *
          0.42;
        break;
      }
      case "acid-fizz": {
        const n = detNoise(options.seed + 3, i);
        lpState = lpState * 0.55 + n * 0.45;
        const env = Math.sin(Math.min(1, t / durationSec) * Math.PI);
        mono = (n - lpState) * env * 0.28;
        break;
      }
      case "glass-shatter": {
        const burst = detNoise(options.seed + 11, i) * Math.exp(-t * 9.5) * 0.5;
        const chimes =
          (Math.sin(2 * Math.PI * 3150 * t) + Math.sin(2 * Math.PI * 4680 * t)) *
          Math.exp(-t * 12) *
          0.22;
        mono = burst + chimes;
        break;
      }
      case "sub-drop":
      case "impact-heavy": {
        const sweepFreq = 92 * Math.exp(-t * 2.6) + 32;
        mono =
          Math.sin(2 * Math.PI * sweepFreq * t) * Math.exp(-t * 3.2) * 0.65 +
          detNoise(options.seed + 19, i) * Math.exp(-t * 28) * 0.25;
        break;
      }
      case "whoosh-fast": {
        const n = detNoise(options.seed + 29, i);
        const bell = Math.sin((t / durationSec) * Math.PI);
        lpState = lpState * (0.88 - bell * 0.35) + n * (0.12 + bell * 0.35);
        mono = lpState * bell * 0.48;
        break;
      }
      case "tire-screech": {
        const fm = Math.sin(2 * Math.PI * 1120 * t + Math.sin(2 * Math.PI * 48 * t) * 4);
        mono = (fm * 0.3 + detNoise(options.seed + 41, i) * 0.15) * Math.exp(-t * 2.4);
        break;
      }
      case "footstep-wood":
      default: {
        mono =
          (Math.sin(2 * Math.PI * 135 * t) * Math.exp(-t * 26) +
            detNoise(options.seed + 7, i) * Math.exp(-t * 45) * 0.3) *
          0.45;
        break;
      }
    }

    left[i] = mono * gainL;
    right[i] = mono * gainR;
  }

  return { sampleRate, left, right };
}
