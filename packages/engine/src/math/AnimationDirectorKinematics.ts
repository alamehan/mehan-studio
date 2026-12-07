/**
 * Closed-form stateless animation math ported 1:1 from `animation_director` (`template_3d.html:50-71`
 * & `principles.md`):
 * - `ease`: `linear`, `inOut`, `inOutSine`, `out`, `in`, `inBack`, `outBack`
 * - `key`: piecewise keyframe curve evaluator
 * - `settle`: exponentially damped cosine overshoot oscillation (`cos(dt * freq) * exp(-dt * damp)`)
 * - `evaluateAction3Phase`: 3-phase action envelope (15% reverse Anticipation -> fast Arc -> Overshoot & Settle)
 * - `squashStretchScale`: volume-preserving `[scaleXZ, scaleY, scaleXZ]` where `scaleXZ = 1 / sqrt(scaleY)`
 * - `evaluateBlink01`: deterministic irregular 2-frame eyelid blink curve (`0 = open`, `1 = closed`)
 * - `evaluateVisemeShape`: vowel/consonant mouth shape weights (`openY`, `widthX`, `roundZ`) from spoken word text
 */

export type DirectorEaseName =
  | "linear"
  | "inOut"
  | "inOutSine"
  | "out"
  | "in"
  | "inBack"
  | "outBack";

export function clamp01(x: number): number {
  return x <= 0 ? 0 : x >= 1 ? 1 : x;
}

export function easeDirector(uRaw: number, mode: DirectorEaseName = "inOut"): number {
  const u = clamp01(uRaw);
  switch (mode) {
    case "linear":
      return u;
    case "inOut":
      return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    case "inOutSine":
      return -(Math.cos(Math.PI * u) - 1) * 0.5;
    case "out":
      return 1 - Math.pow(1 - u, 3);
    case "in":
      return u * u * u;
    case "inBack": {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return c3 * u * u * u - c1 * u * u;
    }
    case "outBack": {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      const m = u - 1;
      return 1 + c3 * m * m * m + c1 * m * m;
    }
  }
}

export type KeyframeStop = readonly [time: number, value: number, ease?: DirectorEaseName];

export function keyDirector(t: number, stops: readonly KeyframeStop[]): number {
  if (stops.length === 0) return 0;
  const first = stops[0]!;
  if (t <= first[0]) return first[1];
  const last = stops[stops.length - 1]!;
  if (t >= last[0]) return last[1];

  for (let i = 0; i < stops.length - 1; i += 1) {
    const a = stops[i]!;
    const b = stops[i + 1]!;
    if (t >= a[0] && t <= b[0]) {
      const span = Math.max(1e-6, b[0] - a[0]);
      const u = easeDirector((t - a[0]) / span, b[2] ?? "inOut");
      return a[1] + (b[1] - a[1]) * u;
    }
  }
  return last[1];
}

/**
 * Exponentially damped spring residual after an impact or pose arrival:
 * starts at `1.0` when `dtSec == 0` and decays smoothly through zero.
 */
export function settleDirector(dtSec: number, freq = 14.0, damp = 6.5): number {
  if (dtSec <= 0) return 0;
  return Math.sin(dtSec * freq) * Math.exp(-dtSec * damp);
}

/**
 * Evaluates a classic 12-Principles 3-phase pose transition (`clipLocalSec` >= `lagSec`):
 * 1) `0..0.11s`: 14% reverse anticipation wind-up
 * 2) `0.11..0.38s`: fast `outBack` primary action arc into 108% overshoot
 * 3) `0.38s+`: damped spring `settle()` into `1.0` hold
 */
export function evaluateAction3Phase(clipLocalSec: number, lagSec = 0): number {
  const t = clipLocalSec - lagSec;
  if (t <= 0) return 0;
  if (t < 0.42) {
    return keyDirector(t, [
      [0.0, 0.0],
      [0.1, -0.14, "inOutSine"],
      [0.34, 1.07, "out"],
      [0.42, 1.0, "inOutSine"],
    ]);
  }
  return 1.0 + settleDirector(t - 0.42, 13.5, 7.0) * 0.045;
}

/**
 * Volume-preserving squash & stretch around ground/foot pivot (`scaleY * scaleXZ^2 == 1`).
 */
export function squashStretchScale(scaleY: number): { scaleY: number; scaleXZ: number } {
  const clampedY = Math.max(0.58, Math.min(1.42, scaleY));
  return {
    scaleY: clampedY,
    scaleXZ: 1 / Math.sqrt(clampedY),
  };
}

/**
 * Deterministic irregular 2-frame eyelid blink (`0 = open`, `1 = closed`):
 * - Blinks every `2.7s..3.9s` based on `(actorSeed)` with crisp 45ms close + 75ms open.
 * - Pure function of `(timeSec, seed)` — 100% out-of-order seek deterministic!
 */
export function evaluateBlink01(timeSec: number, seed: number): number {
  const period = 3.15 + ((seed & 15) / 15) * 0.65;
  const phaseOffset = ((seed >>> 4) & 31) * 0.11;
  const t = Math.max(0, timeSec + phaseOffset);
  const cycleIdx = Math.floor(t / period);
  // Subtle deterministic jitter per cycle so blinks never feel metronomic
  const jitter = Math.sin(cycleIdx * 12.9898 + seed * 0.17) * 0.28;
  const local = t - cycleIdx * period - (period * 0.58 + jitter);

  if (local < 0 || local > 0.15) return 0;
  if (local < 0.055) {
    return easeDirector(local / 0.055, "in");
  }
  return 1 - easeDirector((local - 0.055) / 0.095, "out");
}

export interface VisemeMouthShape {
  jawRad: number;
  widthScale: number;
  heightScale: number;
}

/**
 * Word-character & syllable-phase phoneme/viseme mouth shaper:
 * maps the active spoken word (`A/O/U/E/I` vs bilabial `M/B/P` closures) + `speechRms01`
 * into expressive animated mouth proportions instead of raw jaw-hinge flapping.
 */
export function evaluateVisemeShape(
  speechRms01: number,
  timeSec: number,
  activeWordText?: string,
): VisemeMouthShape {
  if (speechRms01 <= 0.02) {
    return { jawRad: 0, widthScale: 1.0, heightScale: 0.44 };
  }
  const rms = clamp01(speechRms01);
  const clean = (activeWordText ?? "a").toLowerCase().replace(/[^a-z0-9]/g, "") || "a";
  const charPos = Math.floor(Math.abs(timeSec * 13.5)) % clean.length;
  const ch = clean[charPos] ?? "a";

  // Bilabial closure consonants: brief pressed-lip beat
  if (ch === "m" || ch === "b" || ch === "p") {
    return {
      jawRad: rms * 0.08,
      widthScale: 1.18,
      heightScale: 0.36 + rms * 0.22,
    };
  }
  // Rounded "O / U / W" vowels: narrow oval aperture
  if (ch === "o" || ch === "u" || ch === "w" || ch === "q") {
    return {
      jawRad: rms * 0.31,
      widthScale: 0.76,
      heightScale: 0.75 + rms * 1.35,
    };
  }
  // Wide "E / I / Y" vowels: wider smile-like aperture
  if (ch === "e" || ch === "i" || ch === "y") {
    return {
      jawRad: rms * 0.24,
      widthScale: 1.24,
      heightScale: 0.58 + rms * 1.05,
    };
  }
  // Open "A" & general consonants
  return {
    jawRad: rms * 0.33,
    widthScale: 1.04 + rms * 0.14,
    heightScale: 0.62 + rms * 1.38,
  };
}
