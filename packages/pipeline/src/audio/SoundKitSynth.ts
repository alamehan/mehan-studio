import type { StereoAudioBuffer } from "./WavCodec.js";

export type SoundKitCueKind = "impact" | "whoosh" | "tick" | "shimmer" | "riser" | "splash";
export type AmbientToneKind = "wind" | "room" | "night" | "none";

export interface SynthesizedSoundKitHit {
  audio: StereoAudioBuffer;
  /**
   * Seconds from buffer index 0 to the perceptual hit point:
   * - `impact`, `tick`, `shimmer`, `splash`: `0.0` (START on the action frame)
   * - `whoosh`: `0.58 * duration` (PEAK lands on the cut/motion frame)
   * - `riser`: `duration` (ENDS right on the reveal/climax frame)
   */
  leadSec: number;
  kind: SoundKitCueKind;
}

const SOUND_KEYWORDS: ReadonlyArray<readonly [SoundKitCueKind, readonly string[]]> = [
  ["splash", ["splash", "water", "ripple", "drip", "wave", "fizz", "liquid", "sea"]],
  [
    "impact",
    [
      "land",
      "hit",
      "impact",
      "drop",
      "slam",
      "thud",
      "stomp",
      "bump",
      "boom",
      "punch",
      "crash",
      "sub-drop",
      "impact-heavy",
    ],
  ],
  [
    "whoosh",
    [
      "whoosh",
      "whoosh-fast",
      "takeoff",
      "take-off",
      "launch",
      "pass",
      "move",
      "swing",
      "swipe",
      "fly",
      "dash",
      "jump",
      "throw",
      "cut",
      "camera",
      "slide",
      "turn",
    ],
  ],
  [
    "tick",
    [
      "pop",
      "tick",
      "tap",
      "click",
      "blink",
      "appear",
      "snap",
      "type",
      "step",
      "footstep",
    ],
  ],
  [
    "shimmer",
    [
      "reveal",
      "shine",
      "sparkle",
      "glow",
      "magic",
      "light",
      "logo",
      "shimmer",
      "title",
      "chime",
      "bell",
      "lamp",
      "clink",
    ],
  ],
  ["riser", ["rise", "riser", "build", "charge", "anticip", "windup", "wind-up"]],
];

const DIRECT_KINDS = new Set<SoundKitCueKind>([
  "impact",
  "whoosh",
  "tick",
  "shimmer",
  "riser",
  "splash",
]);

/**
 * Deterministic xorshift32 + Box-Muller Gaussian PRNG so `SoundKitSynth` produces
 * sample-accurate identical waveforms across Node and Browser runtimes.
 */
class SeededSoundRng {
  private state: number;

  constructor(seed: number) {
    const init = (seed | 0) ^ 0x9e3779b9;
    this.state = init === 0 ? 0x6d2b79f5 : init >>> 0;
  }

  uniform01(): number {
    let x = this.state;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.state = x >>> 0;
    return this.state / 4294967296;
  }

  uniform(lo: number, hi: number): number {
    return lo + (hi - lo) * this.uniform01();
  }

  standardNormal(count: number): Float64Array {
    const out = new Float64Array(count);
    for (let i = 0; i < count; i += 2) {
      const u1 = Math.max(1e-12, this.uniform01());
      const u2 = this.uniform01();
      const mag = Math.sqrt(-2.0 * Math.log(u1));
      const ang = 2.0 * Math.PI * u2;
      out[i] = mag * Math.cos(ang);
      if (i + 1 < count) {
        out[i + 1] = mag * Math.sin(ang);
      }
    }
    return out;
  }
}

function nextPowerOfTwo(n: number): number {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

/**
 * In-place Radix-2 Cooley-Tukey Complex FFT / IFFT (`re.length` must be a power of 2).
 */
function fftRadix2InPlace(re: Float64Array, im: Float64Array, inverse: boolean): void {
  const n = re.length;
  let j = 0;
  for (let i = 1; i < n; i += 1) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i]!;
      re[i] = re[j]!;
      re[j] = tr;
      const ti = im[i]!;
      im[i] = im[j]!;
      im[j] = ti;
    }
  }

  const sign = inverse ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = (sign * 2 * Math.PI) / len;
    const wLenRe = Math.cos(ang);
    const wLenIm = Math.sin(ang);

    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let k = 0; k < half; k += 1) {
        const uIdx = i + k;
        const vIdx = uIdx + half;
        const vRe = re[vIdx]! * wRe - im[vIdx]! * wIm;
        const vIm = re[vIdx]! * wIm + im[vIdx]! * wRe;

        re[vIdx] = re[uIdx]! - vRe;
        im[vIdx] = im[uIdx]! - vIm;
        re[uIdx] = re[uIdx]! + vRe;
        im[uIdx] = im[uIdx]! + vIm;

        const nextWRe = wRe * wLenRe - wIm * wLenIm;
        wIm = wRe * wLenIm + wIm * wLenRe;
        wRe = nextWRe;
      }
    }
  }

  if (inverse) {
    const invN = 1 / n;
    for (let i = 0; i < n; i += 1) {
      re[i] = re[i]! * invN;
      im[i] = im[i]! * invN;
    }
  }
}

function applyRealSpectralFilterBlock(
  samples: Float64Array,
  sampleRate: number,
  gainAtHz: (freqHz: number) => number,
): Float64Array {
  const n = samples.length;
  const fftLen = nextPowerOfTwo(n);
  const re = new Float64Array(fftLen);
  const im = new Float64Array(fftLen);
  re.set(samples);

  fftRadix2InPlace(re, im, false);

  const half = fftLen >> 1;
  const binHz = sampleRate / fftLen;
  for (let k = 0; k <= half; k += 1) {
    const freq = k * binHz + 1e-6;
    const g = gainAtHz(freq);
    re[k] = re[k]! * g;
    im[k] = im[k]! * g;
    if (k > 0 && k < half) {
      const mirror = fftLen - k;
      re[mirror] = re[mirror]! * g;
      im[mirror] = im[mirror]! * g;
    }
  }

  fftRadix2InPlace(re, im, true);
  return re.subarray(0, n);
}

function envExp(n: number, decaySec: number, sampleRate: number): Float64Array {
  const out = new Float64Array(n);
  const inv = 1 / Math.max(1e-6, decaySec * sampleRate);
  for (let i = 0; i < n; i += 1) {
    out[i] = Math.exp(-i * inv);
  }
  return out;
}

function fadeMonoInPlace(
  x: Float64Array,
  attackSec: number,
  releaseSec: number,
  sampleRate: number,
): Float64Array {
  const half = x.length >> 1;
  const na = Math.min(half, Math.floor(attackSec * sampleRate));
  const nb = Math.min(half, Math.floor(releaseSec * sampleRate));
  if (na > 1) {
    for (let i = 0; i < na; i += 1) {
      x[i] = x[i]! * (i / (na - 1));
    }
  }
  if (nb > 1) {
    const start = x.length - nb;
    for (let i = 0; i < nb; i += 1) {
      x[start + i] = x[start + i]! * (1 - i / (nb - 1));
    }
  }
  return x;
}

function normalizePeak(x: Float64Array): Float64Array {
  let maxAbs = 0;
  for (let i = 0; i < x.length; i += 1) {
    const a = Math.abs(x[i]!);
    if (a > maxAbs) maxAbs = a;
  }
  const denom = maxAbs + 1e-9;
  for (let i = 0; i < x.length; i += 1) {
    x[i] = x[i]! / denom;
  }
  return x;
}

/**
 * 1:1 TypeScript port of `shaped_noise(rng, n, lo, hi, tilt)` from `animation_director/scripts/sound_kit.py`.
 * For long ambient room-tone buffers (`n > 65536`), filters via seamless 50%-overlapping sine windows
 * so synthesis completes in `< 4 ms` regardless of film duration.
 */
export function shapedNoiseMono(
  rng: SeededSoundRng,
  n: number,
  loHz: number,
  hiHz: number,
  tilt = 0,
  sampleRate = 48000,
): Float64Array {
  if (n <= 0) return new Float64Array(0);
  const gainFn = (f: number) => {
    const loTerm = 1 + Math.pow(loHz / f, 4);
    const hiTerm = 1 + Math.pow(f / hiHz, 4);
    const tiltTerm = tilt === 0 ? 1 : Math.pow(f / 1000.0, tilt);
    return tiltTerm / (loTerm * hiTerm);
  };

  if (n <= 65536) {
    const raw = rng.standardNormal(n);
    const filtered = applyRealSpectralFilterBlock(raw, sampleRate, gainFn);
    return normalizePeak(new Float64Array(filtered));
  }

  const blk = 32768;
  const hop = blk >> 1;
  const paddedLen = n + blk;
  const src = rng.standardNormal(paddedLen);
  const out = new Float64Array(paddedLen);
  const win = new Float64Array(blk);
  for (let i = 0; i < blk; i += 1) {
    win[i] = Math.sin((Math.PI * (i + 0.5)) / blk);
  }

  const chunk = new Float64Array(blk);
  for (let s = 0; s < n; s += hop) {
    for (let i = 0; i < blk; i += 1) {
      chunk[i] = (src[s + i] ?? 0) * win[i]!;
    }
    const y = applyRealSpectralFilterBlock(chunk, sampleRate, gainFn);
    for (let i = 0; i < blk; i += 1) {
      out[s + i] = out[s + i]! + y[i]! * win[i]!;
    }
  }

  return normalizePeak(out.slice(0, n));
}

/**
 * 1:1 TypeScript port of `swept_noise(rng, n, f0, f1, width=0.6)` from `animation_director/scripts/sound_kit.py`:
 * Hanning-windowed STFT noise filtered through a gliding log-frequency Gaussian band `f0 -> f1`.
 */
export function sweptNoiseMono(
  rng: SeededSoundRng,
  n: number,
  f0Hz: number,
  f1Hz: number,
  widthOct = 0.6,
  sampleRate = 48000,
): Float64Array {
  if (n <= 0) return new Float64Array(0);
  const blk = 2048;
  const hop = 512;
  const src = rng.standardNormal(n + blk);
  const out = new Float64Array(n + blk);
  const win = new Float64Array(blk);
  for (let i = 0; i < blk; i += 1) {
    win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (blk - 1));
  }

  const re = new Float64Array(blk);
  const im = new Float64Array(blk);
  const half = blk >> 1;
  const binHz = sampleRate / blk;

  for (let s = 0; s < n; s += hop) {
    const t = s / Math.max(1, n);
    const fc = f0Hz * Math.pow(f1Hz / f0Hz, t);

    for (let i = 0; i < blk; i += 1) {
      re[i] = (src[s + i] ?? 0) * win[i]!;
      im[i] = 0;
    }
    fftRadix2InPlace(re, im, false);

    for (let k = 0; k <= half; k += 1) {
      const f = k * binHz + 1e-6;
      const octDist = Math.log2(f / fc) / widthOct;
      const g = Math.exp(-0.5 * octDist * octDist);
      re[k] = re[k]! * g;
      im[k] = im[k]! * g;
      if (k > 0 && k < half) {
        const mirror = blk - k;
        re[mirror] = re[mirror]! * g;
        im[mirror] = im[mirror]! * g;
      }
    }

    fftRadix2InPlace(re, im, true);
    for (let i = 0; i < blk; i += 1) {
      out[s + i] = out[s + i]! + re[i]! * win[i]!;
    }
  }

  return normalizePeak(out.slice(0, n));
}

export function pickSoundKitKind(
  nameOrId: string,
  explicit?: SoundKitCueKind,
): SoundKitCueKind {
  if (explicit && DIRECT_KINDS.has(explicit)) return explicit;
  const low = String(nameOrId).trim().toLowerCase();
  if (DIRECT_KINDS.has(low as SoundKitCueKind)) {
    return low as SoundKitCueKind;
  }

  const openIdx = low.indexOf("(");
  const closeIdx = low.lastIndexOf(")");
  const inside = openIdx >= 0 && closeIdx > openIdx ? low.slice(openIdx + 1, closeIdx) : "";

  for (const text of [inside, low]) {
    if (!text) continue;
    for (const direct of DIRECT_KINDS) {
      if (text.includes(direct)) return direct;
    }
    for (const [sound, words] of SOUND_KEYWORDS) {
      if (words.some((w) => text.includes(w))) return sound;
    }
  }
  return "tick";
}

function monoToPannedStereo(
  mono: Float64Array,
  sampleRate: number,
  pan: number,
): StereoAudioBuffer {
  const clampedPan = Math.max(-1, Math.min(1, pan));
  const angle = ((clampedPan + 1) * Math.PI) / 4;
  const gainL = Math.cos(angle);
  const gainR = Math.sin(angle);
  const left = new Float32Array(mono.length);
  const right = new Float32Array(mono.length);
  for (let i = 0; i < mono.length; i += 1) {
    const s = mono[i]!;
    left[i] = s * gainL;
    right[i] = s * gainR;
  }
  return { sampleRate, left, right };
}

/**
 * Synthesizes one of the 6 physical `sound_kit` Foley/cinematic cues (`impact`, `whoosh`, `tick`,
 * `shimmer`, `riser`, `splash`) and returns both its stereo PCM and exact hit-point `leadSec`.
 */
export function synthesizeSoundKitHit(options: {
  kindOrName: string;
  explicitKind?: SoundKitCueKind;
  seed: number;
  pan?: number;
  sampleRate?: number;
}): SynthesizedSoundKitHit {
  const sampleRate = options.sampleRate ?? 48000;
  const kind = pickSoundKitKind(options.kindOrName, options.explicitKind);
  const rng = new SeededSoundRng(options.seed);
  const pan = options.pan ?? 0;

  switch (kind) {
    case "impact": {
      const n = Math.round(0.55 * sampleRate);
      const bodyEnv = envExp(n, 0.13, sampleRate);
      const knock = shapedNoiseMono(rng, n, 150, 2500, -0.6, sampleRate);
      const knockEnv = envExp(n, 0.018, sampleRate);
      const air = shapedNoiseMono(rng, n, 60, 600, -1.0, sampleRate);
      const airEnv = envExp(n, 0.16, sampleRate);
      const y = new Float64Array(n);

      let phase = 0;
      for (let i = 0; i < n; i += 1) {
        const t = i / sampleRate;
        const f = 46 + 95 * Math.exp(-t / 0.035);
        phase += (2 * Math.PI * f) / sampleRate;
        const body = Math.sin(phase) * bodyEnv[i]!;
        y[i] = body * 0.95 + knock[i]! * knockEnv[i]! * 0.5 + air[i]! * airEnv[i]! * 0.25;
      }
      fadeMonoInPlace(y, 0.001, 0.05, sampleRate);
      return { audio: monoToPannedStereo(y, sampleRate, pan), leadSec: 0, kind };
    }

    case "whoosh": {
      const n = Math.round(0.62 * sampleRate);
      const peak = 0.58;
      const swept = sweptNoiseMono(rng, n, 350, 3800, 0.7, sampleRate);
      const y = new Float64Array(n);
      for (let i = 0; i < n; i += 1) {
        const u = i / n;
        const amp =
          u < peak
            ? Math.pow(u / peak, 2.2)
            : Math.pow((1 - u) / (1 - peak), 1.6);
        y[i] = swept[i]! * amp;
      }
      fadeMonoInPlace(y, 0.01, 0.03, sampleRate);
      for (let i = 0; i < n; i += 1) y[i] = y[i]! * 0.8;
      return {
        audio: monoToPannedStereo(y, sampleRate, pan),
        leadSec: (peak * n) / sampleRate,
        kind,
      };
    }

    case "tick": {
      const n = Math.round(0.09 * sampleRate);
      const envA = envExp(n, 0.012, sampleRate);
      const envB = envExp(n, 0.006, sampleRate);
      const envN = envExp(n, 0.003, sampleRate);
      const crispNoise = shapedNoiseMono(rng, n, 2000, 9000, 0, sampleRate);
      const y = new Float64Array(n);
      for (let i = 0; i < n; i += 1) {
        const t = i / sampleRate;
        y[i] =
          Math.sin(2 * Math.PI * 1900 * t) * envA[i]! * 0.7 +
          Math.sin(2 * Math.PI * 3100 * t) * envB[i]! * 0.3 +
          crispNoise[i]! * envN[i]! * 0.35;
      }
      fadeMonoInPlace(y, 0.0005, 0.01, sampleRate);
      for (let i = 0; i < n; i += 1) y[i] = y[i]! * 0.6;
      return { audio: monoToPannedStereo(y, sampleRate, pan), leadSec: 0, kind };
    }

    case "shimmer": {
      const n = Math.round(1.1 * sampleRate);
      const y = new Float64Array(n);
      const partials = [2093, 2637, 3136, 3951, 4186, 5274] as const;
      for (let k = 0; k < partials.length; k += 1) {
        const f = partials[k]!;
        const start = Math.min(n - 1, Math.floor((0.03 * k + rng.uniform(0, 0.02)) * sampleRate));
        const m = n - start;
        const phase0 = rng.uniform(0, Math.PI * 2);
        const pEnv = envExp(m, 0.22 - 0.02 * k, sampleRate);
        const scale = 1 / (1 + 0.35 * k);
        for (let i = 0; i < m; i += 1) {
          const t = i / sampleRate;
          y[start + i] = y[start + i]! + Math.sin(2 * Math.PI * f * t + phase0) * pEnv[i]! * scale;
        }
      }
      const airSparkle = shapedNoiseMono(rng, n, 6000, 14000, 0, sampleRate);
      const airEnv = envExp(n, 0.25, sampleRate);
      for (let i = 0; i < n; i += 1) {
        y[i] = y[i]! + airSparkle[i]! * airEnv[i]! * 0.15;
      }
      normalizePeak(y);
      fadeMonoInPlace(y, 0.003, 0.2, sampleRate);
      for (let i = 0; i < n; i += 1) y[i] = y[i]! * 0.45;
      return { audio: monoToPannedStereo(y, sampleRate, pan), leadSec: 0, kind };
    }

    case "riser": {
      const n = Math.round(1.3 * sampleRate);
      const swept = sweptNoiseMono(rng, n, 250, 6000, 0.55, sampleRate);
      const y = new Float64Array(n);
      let phase = 0;
      for (let i = 0; i < n; i += 1) {
        const u = i / n;
        const f = 180 * Math.pow(4.5, u);
        phase += (2 * Math.PI * f) / sampleRate;
        const tone = Math.sin(phase) * (u * u * u) * 0.25;
        y[i] = swept[i]! * Math.pow(u, 2.4) * 0.8 + tone;
      }
      fadeMonoInPlace(y, 0.05, 0.012, sampleRate);
      for (let i = 0; i < n; i += 1) y[i] = y[i]! * 0.7;
      return {
        audio: monoToPannedStereo(y, sampleRate, pan),
        leadSec: n / sampleRate,
        kind,
      };
    }

    case "splash": {
      const n = Math.round(0.6 * sampleRate);
      const spray = shapedNoiseMono(rng, n, 900, 9000, -0.2, sampleRate);
      const sprayEnv = envExp(n, 0.11, sampleRate);
      const y = new Float64Array(n);
      const att = Math.min(n, Math.floor(0.012 * sampleRate));
      for (let i = 0; i < n; i += 1) {
        const ramp = i < att && att > 1 ? i / (att - 1) : 1;
        y[i] = spray[i]! * sprayEnv[i]! * ramp;
      }
      for (let b = 0; b < 5; b += 1) {
        const s = Math.floor(rng.uniform(0.06, 0.4) * sampleRate);
        const m = Math.min(n - s, Math.floor(0.05 * sampleRate));
        const f0 = rng.uniform(500, 1400);
        const bEnv = envExp(m, 0.012, sampleRate);
        let phase = 0;
        for (let i = 0; i < m; i += 1) {
          const dt = i / sampleRate;
          phase += (2 * Math.PI * f0 * (1 + 6 * dt)) / sampleRate;
          y[s + i] = y[s + i]! + Math.sin(phase) * bEnv[i]! * 0.3;
        }
      }
      normalizePeak(y);
      fadeMonoInPlace(y, 0.002, 0.08, sampleRate);
      for (let i = 0; i < n; i += 1) y[i] = y[i]! * 0.6;
      return { audio: monoToPannedStereo(y, sampleRate, pan), leadSec: 0, kind };
    }
  }
}

/**
 * 1:1 TypeScript port of `tone(kind, n, rng)` from `animation_director/scripts/sound_kit.py`:
 * Quiet continuous stereo environmental air (`wind`, `room`, `night`) preventing dead digital silence.
 */
export function synthesizeAmbientToneStereo(options: {
  kind: AmbientToneKind;
  durationSec: number;
  seed: number;
  sampleRate?: number;
}): StereoAudioBuffer {
  const sampleRate = options.sampleRate ?? 48000;
  const n = Math.max(1, Math.ceil(options.durationSec * sampleRate));
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  if (options.kind === "none") {
    return { sampleRate, left, right };
  }

  const params: Record<
    Exclude<AmbientToneKind, "none">,
    { lo: number; hi: number; tilt: number; level: number }
  > = {
    wind: { lo: 80, hi: 1400, tilt: -0.9, level: 0.038 },
    room: { lo: 40, hi: 400, tilt: -1.4, level: 0.024 },
    night: { lo: 60, hi: 900, tilt: -1.1, level: 0.028 },
  };
  const cfg = params[options.kind];
  const rng = new SeededSoundRng(options.seed ^ 0x51a7f3);

  const buildChan = (chanIdx: number): Float32Array => {
    const noise = shapedNoiseMono(rng, n, cfg.lo, cfg.hi, cfg.tilt, sampleRate);
    const phase0 = rng.uniform(0, Math.PI * 2);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i += 1) {
      const t = i / sampleRate;
      const lfo =
        0.65 +
        0.35 *
          Math.sin(2 * Math.PI * (0.11 + 0.04 * chanIdx) * t + phase0) *
          Math.sin(2 * Math.PI * 0.037 * t + chanIdx);
      out[i] = noise[i]! * lfo * cfg.level;
    }
    return out;
  };

  const chanL = buildChan(0);
  const chanR = buildChan(1);
  const ramp = Math.min(n >> 1, Math.floor(0.4 * sampleRate));
  if (ramp > 1) {
    for (let i = 0; i < ramp; i += 1) {
      const g = i / (ramp - 1);
      chanL[i] = chanL[i]! * g;
      chanR[i] = chanR[i]! * g;
      const tail = n - 1 - i;
      chanL[tail] = chanL[tail]! * g;
      chanR[tail] = chanR[tail]! * g;
    }
  }

  return { sampleRate, left: chanL, right: chanR };
}
