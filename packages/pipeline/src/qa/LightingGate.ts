import type { FilmIntentV2 } from "@mehan-studio/schema";

/**
 * Lighting gate: judges rendered frames (RGBA pixels) against what the film's own intent
 * implies. Exposure, clipped highlights, crushed shadows and tonal range use one standard for
 * every film; the expected brightness band and the ground/sky read come from the intent's
 * time of day, weather and setting, so no film carries hand-tuned numbers.
 */

export interface FrameLightStats {
  meanLuma: number;
  p5: number;
  p50: number;
  p95: number;
  clipPct: number;
  crushPct: number;
  meanSaturation: number;
  /** Mean luma and saturation of the lower third (ground/floor in most shots). */
  lowerLuma: number;
  lowerSaturation: number;
  /** Dominant hue family of the lower third, by weight. */
  lowerGreenShare: number;
  /** Warmth: mean (R - B) over the frame, -1..1. */
  warmth: number;
}

export type LightingIssueCode =
  | "UNDEREXPOSED"
  | "OVEREXPOSED"
  | "CLIPPED_HIGHLIGHTS"
  | "CRUSHED_SHADOWS"
  | "FLAT_LIGHT"
  | "WEATHER_NOT_VISIBLE"
  | "TIME_OF_DAY_MISMATCH";

export interface LightingIssue {
  severity: "fail" | "warn";
  code: LightingIssueCode;
  frame: number;
  message: string;
}

export interface LightingReport {
  ok: boolean;
  frames: FrameLightStats[];
  issues: LightingIssue[];
  band: LightingBand;
}

export interface LightingBand {
  minMean: number;
  maxMean: number;
  minRange: number;
  expectSnowGround: boolean;
  expectWarm: boolean | null;
}

function luma(r: number, g: number, b: number): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/** Statistics for one frame; `rgba` is width*height*4 bytes. */
export function measureFrameLight(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number, step = 2): FrameLightStats {
  const hist = new Uint32Array(256);
  let n = 0;
  let sum = 0;
  let sat = 0;
  let clip = 0;
  let crush = 0;
  let warm = 0;
  let ln = 0;
  let lsum = 0;
  let lsat = 0;
  let lgreen = 0;
  const lowerStart = Math.floor(height * (2 / 3));
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4;
      const r = rgba[i]!;
      const g = rgba[i + 1]!;
      const b = rgba[i + 2]!;
      const l = luma(r, g, b);
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      const s = mx === 0 ? 0 : (mx - mn) / mx;
      hist[Math.min(255, Math.round(l * 255))]! += 1;
      n += 1;
      sum += l;
      sat += s;
      warm += (r - b) / 255;
      if (l > 0.98) clip += 1;
      if (l < 0.02) crush += 1;
      if (y >= lowerStart) {
        ln += 1;
        lsum += l;
        lsat += s;
        if (g > r * 1.08 && g > b * 1.05 && s > 0.18) lgreen += 1;
      }
    }
  }
  const pct = (p: number) => {
    const target = n * p;
    let acc = 0;
    for (let v = 0; v < 256; v += 1) {
      acc += hist[v]!;
      if (acc >= target) return v / 255;
    }
    return 1;
  };
  return {
    meanLuma: sum / n,
    p5: pct(0.05),
    p50: pct(0.5),
    p95: pct(0.95),
    clipPct: (clip / n) * 100,
    crushPct: (crush / n) * 100,
    meanSaturation: sat / n,
    lowerLuma: ln ? lsum / ln : 0,
    lowerSaturation: ln ? lsat / ln : 0,
    lowerGreenShare: ln ? lgreen / ln : 0,
    warmth: warm / n,
  };
}

/** What the intent implies for brightness and look. */
export function lightingBandForIntent(world: FilmIntentV2["world"]): LightingBand {
  const night = world.timeOfDay === "night";
  const lowSun = world.timeOfDay === "dusk" || world.timeOfDay === "dawn";
  const dark = world.mood === "tense" || world.mood === "mysterious" || world.mood === "melancholy" || world.weather === "storm";
  let minMean = 0.3;
  let maxMean = 0.72;
  if (night) {
    minMean = 0.1;
    maxMean = 0.45;
  } else if (lowSun || dark) {
    minMean = 0.18;
    maxMean = 0.6;
  }
  if (world.weather === "snow" || world.weather === "fog") maxMean = Math.max(maxMean, 0.82);
  const warmMood = world.timeOfDay === "golden_hour" || world.timeOfDay === "dusk" || world.mood === "warm" || world.weather === "embers";
  const coolMood = world.weather === "snow" || world.weather === "rain";
  return {
    minMean,
    maxMean,
    minRange: night ? 0.22 : 0.3,
    expectSnowGround: world.weather === "snow" && world.setting === "outdoor",
    expectWarm: warmMood ? true : coolMood ? false : null,
  };
}

export function evaluateLighting(frames: readonly FrameLightStats[], world: FilmIntentV2["world"]): LightingReport {
  const band = lightingBandForIntent(world);
  const issues: LightingIssue[] = [];
  frames.forEach((f, i) => {
    if (f.meanLuma < band.minMean) {
      issues.push({ severity: f.meanLuma < band.minMean * 0.7 ? "fail" : "warn", code: "UNDEREXPOSED", frame: i, message: `Frame ${i + 1} is dark for this light (mean ${f.meanLuma.toFixed(2)}, expected ≥ ${band.minMean}).` });
    }
    if (f.meanLuma > band.maxMean) {
      issues.push({ severity: f.meanLuma > band.maxMean + 0.1 ? "fail" : "warn", code: "OVEREXPOSED", frame: i, message: `Frame ${i + 1} is washed out (mean ${f.meanLuma.toFixed(2)}, expected ≤ ${band.maxMean}).` });
    }
    if (f.clipPct > 5) issues.push({ severity: f.clipPct > 12 ? "fail" : "warn", code: "CLIPPED_HIGHLIGHTS", frame: i, message: `Frame ${i + 1} clips ${f.clipPct.toFixed(1)}% of pixels to white.` });
    if (f.crushPct > 6) issues.push({ severity: f.crushPct > 15 ? "fail" : "warn", code: "CRUSHED_SHADOWS", frame: i, message: `Frame ${i + 1} crushes ${f.crushPct.toFixed(1)}% of pixels to black.` });
    if (f.p95 - f.p5 < band.minRange) {
      issues.push({ severity: f.p95 - f.p5 < band.minRange * 0.6 ? "fail" : "warn", code: "FLAT_LIGHT", frame: i, message: `Frame ${i + 1} has a flat tonal range (${(f.p95 - f.p5).toFixed(2)}).` });
    }
  });
  if (band.expectSnowGround) {
    const green = frames.filter((f) => f.lowerGreenShare > 0.35).length;
    if (green > frames.length / 3) {
      issues.push({ severity: "fail", code: "WEATHER_NOT_VISIBLE", frame: -1, message: `A snowy world shows green ground in ${green} of ${frames.length} frames.` });
    }
  }
  if (band.expectWarm !== null) {
    const meanWarm = frames.reduce((a, f) => a + f.warmth, 0) / Math.max(1, frames.length);
    if (band.expectWarm && meanWarm < 0.0) {
      issues.push({ severity: "warn", code: "TIME_OF_DAY_MISMATCH", frame: -1, message: `Warm light was asked for but the film reads cool (warmth ${meanWarm.toFixed(3)}).` });
    }
    if (!band.expectWarm && meanWarm > 0.12) {
      issues.push({ severity: "warn", code: "TIME_OF_DAY_MISMATCH", frame: -1, message: `Cold light was asked for but the film reads warm (warmth ${meanWarm.toFixed(3)}).` });
    }
  }
  return { ok: !issues.some((i) => i.severity === "fail"), frames: [...frames], issues, band };
}
