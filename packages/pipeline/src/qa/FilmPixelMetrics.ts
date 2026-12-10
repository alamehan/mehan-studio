/**
 * Film Pixel Metrics — pure, DOM-free film quality analysis over decoded RGBA frames.
 *
 * Runs identically in Node and in any browser (Studio, headless gate), so the same
 * verdict is produced wherever the film is checked. Every check reads pixels from the
 * real rendered frames; nothing is inferred from the scene document.
 *
 * Two layers, calibrated on six professional reference films (all pass with margin):
 *
 * 1. Technical defects (fail): soft/ghosted image (Crete-Roffet no-reference blur), glitch
 *    flicker (the picture jumps away for a few frames and comes back: A-X-A), and camera shake
 *    on slow shots. Whip pans, wipes and crossfades are merged into one transition and never
 *    count as defects.
 * 2. Warnings: crushed shadows, clipped highlights, long flat-fill stretches (blank walls, a
 *    lens inside geometry), frozen long shots, and metrics outside the reference band.
 *
 * Pixels cannot judge staging, set density or acting, and cannot prove the camera is inside
 * geometry; the engine checks those geometrically. This gate catches what reaches the screen.
 */

/** Analysis resolution: frames are resized so their short side equals this value. */
export const FILM_QA_ANALYSIS_SHORT_SIDE = 540;

export interface FilmQaThresholds {
  /** Normalised RGB histogram distance (0..1) above which a frame differs from the previous one. */
  cutHistDistance: number;
  /** Cut candidates closer than this (seconds) form one transition (whip pan, wipe, crossfade). */
  transitionMergeSec: number;
  /** A-X-A glitch: an interruption at most this long (seconds)... */
  glitchMaxSec: number;
  /** ...after which the picture returns to within this histogram distance of the pre-glitch frame. */
  glitchReturnDistance: number;
  /** Fail when more than this many glitches occur. */
  maxGlitches: number;
  /** Fraction of flat tiles above which a frame counts as flat fill. */
  flatFrameFraction: number;
  /** Warn when flat-fill frames inside shots add up to more than this (seconds). */
  maxFlatSec: number;
  /** Median Crete-Roffet blur above which the film fails as soft / ghosted. */
  maxMedianBlur: number;
  /** Shake is only measured on shots whose smooth camera speed (% short side / s) is below this. */
  jitterMaxShotSpeed: number;
  /** Shot jitter (median high-pass trajectory amplitude, % of the short side) that marks a shaky shot. */
  maxShotJitter: number;
  /** Fail when shaky shots cover more than this fraction of the runtime. */
  maxJitterRuntimeFraction: number;
  /** 95th percentile of crushed-pixel percentage that triggers a shadow warning. */
  maxCrushP95Pct: number;
  /** 95th percentile of clipped-pixel percentage that triggers a highlight warning. */
  maxClipP95Pct: number;
  /** Shots at least this long (seconds) are checked for a frozen camera. */
  staticShotMinSec: number;
  /** Median block speed (% of short side per second) under which a long shot counts as static. */
  staticShotMaxMotion: number;
}

export const DEFAULT_FILM_QA_THRESHOLDS: FilmQaThresholds = {
  cutHistDistance: 0.3,
  transitionMergeSec: 0.3,
  glitchMaxSec: 0.2,
  glitchReturnDistance: 0.12,
  maxGlitches: 0,
  flatFrameFraction: 0.8,
  maxFlatSec: 1.5,
  maxMedianBlur: 0.5,
  jitterMaxShotSpeed: 25,
  maxShotJitter: 1.0,
  maxJitterRuntimeFraction: 0.1,
  maxCrushP95Pct: 6,
  maxClipP95Pct: 5,
  staticShotMinSec: 4,
  staticShotMaxMotion: 0.35,
};

/**
 * Inclusive ranges measured on the reference corpus. A film outside a range is not broken,
 * but it looks measurably different from the reference (for example far less camera and
 * subject motion, or far less visible detail), so the gate reports it as a warning.
 */
export interface FilmReferenceBand {
  source: string;
  medianMotion: [number, number];
  medianFlatFraction: [number, number];
  medianShotSec: [number, number];
  crushP95Pct: [number, number];
}

export interface FilmFrameStats {
  timeSec: number;
  meanLuma: number;
  clipPct: number;
  crushPct: number;
  meanSaturation: number;
  blur: number;
  flatFraction: number;
  histDistance: number;
  /** Median block speed in % of the short side per second (0 when no reliable blocks). */
  motion: number;
  isFlash: boolean;
}

export interface FilmShotStats {
  startSec: number;
  endSec: number;
  durationSec: number;
  /** Median high-pass trajectory residual (% of the short side); null when the shot is too short. */
  jitter: number | null;
  /** Smooth (low-passed) camera/content speed (% short side / s); null when the shot is too short. */
  smoothSpeed: number | null;
  /** Median block speed (% short side / s). */
  motion: number;
}

export type FilmQaIssueCode =
  | "SOFT_GHOSTED_IMAGE"
  | "GLITCH_FLICKER"
  | "CAMERA_SHAKE"
  | "FLAT_FRAMES"
  | "CRUSHED_SHADOWS"
  | "CLIPPED_HIGHLIGHTS"
  | "STATIC_SHOT"
  | "OUTSIDE_REFERENCE"
  | "TOO_FEW_FRAMES";

export interface FilmQaIssue {
  code: FilmQaIssueCode;
  severity: "fail" | "warn";
  message: string;
  atSec: number[];
}

export interface FilmQualityReport {
  ok: boolean;
  frameCount: number;
  durationSec: number;
  fps: number;
  metrics: {
    medianBlur: number;
    crushP95Pct: number;
    clipP95Pct: number;
    glitches: number;
    flatSec: number;
    medianFlatFraction: number;
    jitterRuntimeFraction: number;
    medianShotSec: number;
    shotCount: number;
    transitionCount: number;
    medianMotion: number;
  };
  shots: FilmShotStats[];
  issues: FilmQaIssue[];
}

const HIST_BINS = 64;
const FLAT_TILE = 16;
const FLAT_STD = 0.012;
const BLOCK = 12;
const SEARCH = 5;
const BLOCK_STEP = 32;
const BLOCK_MIN_STD = 0.02;

interface BlockGrid {
  xs: number[];
  ys: number[];
}

function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(p * (sorted.length - 1))));
  return sorted[idx]!;
}

function median(values: readonly number[]): number {
  return percentile(values, 0.5);
}

/**
 * Crete-Roffet no-reference blur estimate on a luma plane (values 0..1).
 * Compares neighbour differences before and after a 9-tap box blur along each axis.
 */
export function estimateBlur(luma: Float32Array, width: number, height: number): number {
  const k = 9;
  const half = k >> 1;
  let sumOrigV = 0;
  let sumVarV = 0;
  let sumOrigH = 0;
  let sumVarH = 0;
  const blurV = new Float32Array(width * height);
  const blurH = new Float32Array(width * height);
  for (let x = 0; x < width; x += 1) {
    let acc = 0;
    for (let y = -half; y <= half; y += 1) acc += luma[Math.min(height - 1, Math.max(0, y)) * width + x]!;
    for (let y = 0; y < height; y += 1) {
      blurV[y * width + x] = acc / k;
      const out = luma[Math.max(0, y - half) * width + x]!;
      const inn = luma[Math.min(height - 1, y + half + 1) * width + x]!;
      acc += inn - out;
    }
  }
  for (let y = 0; y < height; y += 1) {
    let acc = 0;
    const row = y * width;
    for (let x = -half; x <= half; x += 1) acc += luma[row + Math.min(width - 1, Math.max(0, x))]!;
    for (let x = 0; x < width; x += 1) {
      blurH[row + x] = acc / k;
      const out = luma[row + Math.max(0, x - half)]!;
      const inn = luma[row + Math.min(width - 1, x + half + 1)]!;
      acc += inn - out;
    }
  }
  for (let y = 1; y < height; y += 1) {
    for (let x = 1; x < width; x += 1) {
      const i = y * width + x;
      const dV = Math.abs(luma[i]! - luma[i - width]!);
      const dVb = Math.abs(blurV[i]! - blurV[i - width]!);
      const dH = Math.abs(luma[i]! - luma[i - 1]!);
      const dHb = Math.abs(blurH[i]! - blurH[i - 1]!);
      sumOrigV += dV;
      sumOrigH += dH;
      sumVarV += Math.max(0, dV - dVb);
      sumVarH += Math.max(0, dH - dHb);
    }
  }
  const bV = sumOrigV > 1e-6 ? (sumOrigV - sumVarV) / sumOrigV : 1;
  const bH = sumOrigH > 1e-6 ? (sumOrigH - sumVarH) / sumOrigH : 1;
  return Math.max(bV, bH);
}

function buildBlockGrid(w: number, h: number): BlockGrid {
  const xs: number[] = [];
  const ys: number[] = [];
  const margin = SEARCH + 1;
  for (let y = margin; y + BLOCK + margin <= h; y += BLOCK_STEP) {
    for (let x = margin; x + BLOCK + margin <= w; x += BLOCK_STEP) {
      xs.push(x);
      ys.push(y);
    }
  }
  return { xs, ys };
}

function blockStd(img: Float32Array, w: number, x0: number, y0: number): number {
  let s = 0;
  let s2 = 0;
  for (let y = 0; y < BLOCK; y += 1) {
    const row = (y0 + y) * w + x0;
    for (let x = 0; x < BLOCK; x += 1) {
      const v = img[row + x]!;
      s += v;
      s2 += v * v;
    }
  }
  const n = BLOCK * BLOCK;
  return Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2));
}

/**
 * Streaming analyser: push frames in display order, then call `finish()`.
 * All frames must share the same width and height (the analysis resolution).
 */
export class FilmFrameAnalyzer {
  private readonly width: number;
  private readonly height: number;
  private readonly fps: number;
  private readonly shortSide: number;
  private readonly halfW: number;
  private readonly halfH: number;
  private readonly grid: BlockGrid;
  private readonly frames: FilmFrameStats[] = [];
  private readonly blockVx: Float32Array[] = [];
  private readonly blockVy: Float32Array[] = [];
  private readonly hists: Float32Array[] = [];
  private prevHist: Float32Array | null = null;
  private prevHalf: Float32Array | null = null;

  constructor(options: { width: number; height: number; fps: number }) {
    this.width = options.width;
    this.height = options.height;
    this.fps = options.fps;
    this.shortSide = Math.min(options.width, options.height);
    this.halfW = options.width >> 1;
    this.halfH = options.height >> 1;
    this.grid = buildBlockGrid(this.halfW, this.halfH);
  }

  get frameCount(): number {
    return this.frames.length;
  }

  push(rgba: Uint8ClampedArray | Uint8Array, timeSec: number): void {
    const { width: w, height: h } = this;
    const n = w * h;
    if (rgba.length < n * 4) throw new Error(`FilmFrameAnalyzer: expected ${n * 4} bytes, got ${rgba.length}.`);
    const luma = new Float32Array(n);
    const hist = new Float32Array(HIST_BINS);
    let sum = 0;
    let clip = 0;
    let crush = 0;
    let satSum = 0;
    for (let p = 0; p < n; p += 1) {
      const r = rgba[p * 4]!;
      const g = rgba[p * 4 + 1]!;
      const b = rgba[p * 4 + 2]!;
      const y = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      luma[p] = y;
      sum += y;
      if (y > 0.985) clip += 1;
      if (y < 0.03) crush += 1;
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      satSum += mx > 0 ? (mx - mn) / mx : 0;
      hist[((r >> 6) << 4) | ((g >> 6) << 2) | (b >> 6)]! += 1;
    }
    for (let i = 0; i < HIST_BINS; i += 1) hist[i]! /= n;
    let histDistance = 0;
    if (this.prevHist) {
      for (let i = 0; i < HIST_BINS; i += 1) histDistance += Math.abs(hist[i]! - this.prevHist[i]!);
      histDistance /= 2;
    }
    this.prevHist = hist;
    this.hists.push(hist);

    // Flat tiles: the lens buried in a wall shows a near-uniform fill.
    let flatTiles = 0;
    let tiles = 0;
    for (let ty = 0; ty + FLAT_TILE <= h; ty += FLAT_TILE) {
      for (let tx = 0; tx + FLAT_TILE <= w; tx += FLAT_TILE) {
        let s = 0;
        let s2 = 0;
        for (let y = 0; y < FLAT_TILE; y += 2) {
          const row = (ty + y) * w + tx;
          for (let x = 0; x < FLAT_TILE; x += 2) {
            const v = luma[row + x]!;
            s += v;
            s2 += v * v;
          }
        }
        const m = (FLAT_TILE / 2) ** 2;
        if (Math.sqrt(Math.max(0, s2 / m - (s / m) ** 2)) < FLAT_STD) flatTiles += 1;
        tiles += 1;
      }
    }

    // Half-resolution luma for block motion.
    const hw = this.halfW;
    const hh = this.halfH;
    const half = new Float32Array(hw * hh);
    for (let y = 0; y < hh; y += 1) {
      for (let x = 0; x < hw; x += 1) {
        const i = 2 * y * w + 2 * x;
        half[y * hw + x] = (luma[i]! + luma[i + 1]! + luma[i + w]! + luma[i + w + 1]!) * 0.25;
      }
    }
    const nb = this.grid.xs.length;
    const vx = new Float32Array(nb).fill(Number.NaN);
    const vy = new Float32Array(nb).fill(Number.NaN);
    const speeds: number[] = [];
    if (this.prevHalf) {
      const prev = this.prevHalf;
      // Convert half-res px/frame into % of the short side per second.
      const scale = (2 / this.shortSide) * 100 * this.fps;
      for (let b = 0; b < nb; b += 1) {
        const bx = this.grid.xs[b]!;
        const by = this.grid.ys[b]!;
        if (blockStd(half, hw, bx, by) < BLOCK_MIN_STD) continue;
        const sadAt = (dx: number, dy: number, limit: number): number => {
          let sad = 0;
          for (let y = 0; y < BLOCK && sad < limit; y += 1) {
            const rowCur = (by + y) * hw + bx;
            const rowPrev = (by + y + dy) * hw + bx + dx;
            for (let x = 0; x < BLOCK; x += 1) sad += Math.abs(half[rowCur + x]! - prev[rowPrev + x]!);
          }
          return sad;
        };
        let best = Number.POSITIVE_INFINITY;
        let bestDx = 0;
        let bestDy = 0;
        for (let dy = -SEARCH; dy <= SEARCH; dy += 1) {
          for (let dx = -SEARCH; dx <= SEARCH; dx += 1) {
            const sad = sadAt(dx, dy, best);
            if (sad < best) {
              best = sad;
              bestDx = dx;
              bestDy = dy;
            }
          }
        }
        // Sub-pixel refinement: fit a parabola through the SAD minimum on each axis.
        const refine = (sm: number, s0: number, sp: number): number => {
          const denom = sm - 2 * s0 + sp;
          return denom > 1e-9 ? Math.max(-0.5, Math.min(0.5, (sm - sp) / (2 * denom))) : 0;
        };
        let subDx = bestDx;
        let subDy = bestDy;
        if (Math.abs(bestDx) < SEARCH) {
          subDx += refine(sadAt(bestDx - 1, bestDy, Infinity), best, sadAt(bestDx + 1, bestDy, Infinity));
        }
        if (Math.abs(bestDy) < SEARCH) {
          subDy += refine(sadAt(bestDx, bestDy - 1, Infinity), best, sadAt(bestDx, bestDy + 1, Infinity));
        }
        // Motion of content between frames is the negative of the best match offset.
        vx[b] = -subDx * scale;
        vy[b] = -subDy * scale;
        speeds.push(Math.hypot(subDx, subDy) * scale);
      }
    }
    this.prevHalf = half;
    this.blockVx.push(vx);
    this.blockVy.push(vy);

    const meanLuma = sum / n;
    this.frames.push({
      timeSec,
      meanLuma,
      clipPct: (100 * clip) / n,
      crushPct: (100 * crush) / n,
      meanSaturation: satSum / n,
      blur: estimateBlur(luma, w, h),
      flatFraction: tiles > 0 ? flatTiles / tiles : 0,
      histDistance,
      motion: speeds.length > 0 ? median(speeds) : 0,
      isFlash: meanLuma > 0.92 || meanLuma < 0.04,
    });
  }

  /** Per-frame statistics gathered so far (read-only view). */
  getFrames(): readonly FilmFrameStats[] {
    return this.frames;
  }

  finish(
    thresholds: Partial<FilmQaThresholds> = {},
    reference: FilmReferenceBand | null = GOLD_REFERENCE_BAND,
  ): FilmQualityReport {
    return evaluateFilmQuality(
      { frames: this.frames, blockVx: this.blockVx, blockVy: this.blockVy, hists: this.hists, fps: this.fps },
      { ...DEFAULT_FILM_QA_THRESHOLDS, ...thresholds },
      reference,
    );
  }
}

/**
 * Shot jitter in the position domain: integrate each block's velocity into a screen
 * trajectory, high-pass it against a centred 0.4 s moving average (linear pans and eases
 * pass through untouched), and report the median residual amplitude in % of the short side.
 * Also returns the smooth (low-passed) speed, so shake is judged only where the camera is
 * slow enough for block matching to be reliable and for shake to be visible.
 */
function shotJitter(
  vx: readonly Float32Array[],
  vy: readonly Float32Array[],
  start: number,
  end: number,
  fps: number,
): { jitter: number; smoothSpeed: number } | null {
  const len = end - start;
  const k = Math.max(2, Math.round(0.2 * fps));
  if (len < 2 * k + 4) return null;
  const nb = vx[start]?.length ?? 0;
  const perBlock: number[] = [];
  const perBlockSpeed: number[] = [];
  const px = new Float64Array(len);
  const py = new Float64Array(len);
  for (let b = 0; b < nb; b += 1) {
    let reliable = 0;
    // Skip the first frame of a shot: its motion is measured against the previous shot.
    for (let i = start + 1; i < end; i += 1) if (!Number.isNaN(vx[i]![b]!)) reliable += 1;
    if (reliable < 0.7 * (len - 1)) continue;
    // Velocities are % short side per second; integrate per frame into % short side.
    px[0] = 0;
    py[0] = 0;
    for (let i = 1; i < len; i += 1) {
      const ax = vx[start + i]![b]!;
      const ay = vy[start + i]![b]!;
      px[i] = px[i - 1]! + (Number.isNaN(ax) ? 0 : ax / fps);
      py[i] = py[i - 1]! + (Number.isNaN(ay) ? 0 : ay / fps);
    }
    const residuals: number[] = [];
    const speeds: number[] = [];
    let prevAx = Number.NaN;
    let prevAy = Number.NaN;
    const c = 2 * k + 1;
    for (let i = 1 + k; i < len - k; i += 1) {
      let sx = 0;
      let sy = 0;
      for (let j = i - k; j <= i + k; j += 1) {
        sx += px[j]!;
        sy += py[j]!;
      }
      const ax = sx / c;
      const ay = sy / c;
      residuals.push(Math.hypot(px[i]! - ax, py[i]! - ay));
      if (!Number.isNaN(prevAx)) speeds.push(Math.hypot(ax - prevAx, ay - prevAy) * fps);
      prevAx = ax;
      prevAy = ay;
    }
    if (residuals.length >= k) {
      perBlock.push(median(residuals));
      perBlockSpeed.push(median(speeds));
    }
  }
  return perBlock.length >= 3 ? { jitter: median(perBlock), smoothSpeed: median(perBlockSpeed) } : null;
}

function histL1(a: Float32Array, b: Float32Array): number {
  let d = 0;
  for (let i = 0; i < a.length; i += 1) d += Math.abs(a[i]! - b[i]!);
  return d / 2;
}

export interface FilmQaEvaluationInput {
  frames: readonly FilmFrameStats[];
  blockVx: readonly Float32Array[];
  blockVy: readonly Float32Array[];
  /** Per-frame colour histograms; without them glitch (A-X-A) detection is skipped. */
  hists?: readonly Float32Array[];
  fps: number;
}

/** Evaluate per-frame statistics and block motion into a pass / fail film report. */
export function evaluateFilmQuality(
  input: FilmQaEvaluationInput,
  t: FilmQaThresholds = DEFAULT_FILM_QA_THRESHOLDS,
  reference: FilmReferenceBand | null = null,
): FilmQualityReport {
  const { frames, blockVx, blockVy, hists, fps } = input;
  const issues: FilmQaIssue[] = [];
  const frameDur = 1 / fps;
  const durationSec = frames.length > 0 ? frames[frames.length - 1]!.timeSec + frameDur : 0;
  if (frames.length < 12) {
    issues.push({ code: "TOO_FEW_FRAMES", severity: "fail", message: `Only ${frames.length} frames decoded.`, atSec: [] });
  }

  // 1. Cut candidates: frame i looks different from frame i-1.
  const candidates: number[] = [];
  for (let i = 1; i < frames.length; i += 1) {
    if (frames[i]!.histDistance >= t.cutHistDistance) candidates.push(i);
  }

  // 2. Transitions: candidates closer than transitionMergeSec merge (whip pans, wipes, crossfades).
  const mergeFrames = Math.max(1, Math.round(t.transitionMergeSec * fps));
  const transitions: Array<{ first: number; last: number }> = [];
  for (const i of candidates) {
    const prev = transitions[transitions.length - 1];
    if (prev && i - prev.last <= mergeFrames) prev.last = i;
    else transitions.push({ first: i, last: i });
  }
  const inTransition = new Uint8Array(frames.length);
  for (const tr of transitions) for (let i = tr.first; i < tr.last; i += 1) inTransition[i] = 1;

  // 3. Glitches (A-X-A): the picture jumps away and, within glitchMaxSec, returns to the
  //    pre-glitch look. Pure flash frames (impact flashes) are intentional and skipped.
  const glitchAt: number[] = [];
  if (hists && hists.length === frames.length) {
    const maxSpan = Math.max(1, Math.round(t.glitchMaxSec * fps));
    let skipUntil = -1;
    for (let a = 0; a < candidates.length; a += 1) {
      const i = candidates[a]!;
      if (i <= skipUntil) continue;
      for (let b = a + 1; b < candidates.length; b += 1) {
        const j = candidates[b]!;
        if (j - i > maxSpan) break;
        let allFlash = true;
        for (let f = i; f < j; f += 1) if (!frames[f]!.isFlash) allFlash = false;
        if (allFlash) continue;
        if (histL1(hists[i - 1]!, hists[j]!) < t.glitchReturnDistance) {
          glitchAt.push(Number(frames[i]!.timeSec.toFixed(2)));
          skipUntil = j;
          break;
        }
      }
    }
  }

  // 4. Shots: the stable stretches between transitions.
  const bounds: Array<[number, number]> = [];
  let cursor = 0;
  for (const tr of transitions) {
    if (tr.first > cursor) bounds.push([cursor, tr.first]);
    cursor = tr.last;
  }
  if (frames.length > cursor) bounds.push([cursor, frames.length]);

  const shots: FilmShotStats[] = [];
  let jitterySec = 0;
  const jitterAt: number[] = [];
  const staticAt: number[] = [];
  for (const [a, b] of bounds) {
    const startSec = frames[a]!.timeSec;
    const shotDur = (b - a) * frameDur;
    const shotFrames = frames.slice(a, b);
    const motion = median(shotFrames.slice(1).map((f) => f.motion));
    const j = shotJitter(blockVx, blockVy, a, b, fps);
    shots.push({
      startSec,
      endSec: startSec + shotDur,
      durationSec: shotDur,
      jitter: j ? Number(j.jitter.toFixed(3)) : null,
      smoothSpeed: j ? Number(j.smoothSpeed.toFixed(2)) : null,
      motion,
    });
    if (j && j.smoothSpeed < t.jitterMaxShotSpeed && j.jitter > t.maxShotJitter) {
      jitterySec += shotDur;
      jitterAt.push(Number(startSec.toFixed(2)));
    }
    if (shotDur >= t.staticShotMinSec && motion < t.staticShotMaxMotion) staticAt.push(Number(startSec.toFixed(2)));
  }

  const lit = frames.filter((f) => !f.isFlash);
  const medianBlur = median(lit.map((f) => f.blur));
  const crushP95Pct = percentile(lit.map((f) => f.crushPct), 0.95);
  const clipP95Pct = percentile(lit.map((f) => f.clipPct), 0.95);
  // Flat fill inside shots; bright desaturated flat frames are sky, haze or snow, not a defect.
  const flatFrames = frames.filter(
    (f, i) =>
      !f.isFlash &&
      !inTransition[i] &&
      f.flatFraction >= t.flatFrameFraction &&
      !(f.meanLuma > 0.65 && f.meanSaturation < 0.2),
  );
  const flatSec = flatFrames.length * frameDur;
  const jitterRuntimeFraction = durationSec > 0 ? jitterySec / durationSec : 0;
  const medianShotSec = median(shots.map((s) => s.durationSec));
  const medianMotion = median(lit.map((f) => f.motion));
  const medianFlatFraction = median(lit.map((f) => f.flatFraction));

  if (medianBlur > t.maxMedianBlur) {
    issues.push({
      code: "SOFT_GHOSTED_IMAGE",
      severity: "fail",
      message: `Median blur ${medianBlur.toFixed(3)} exceeds ${t.maxMedianBlur} (soft or ghosted image).`,
      atSec: [],
    });
  }
  if (glitchAt.length > t.maxGlitches) {
    issues.push({
      code: "GLITCH_FLICKER",
      severity: "fail",
      message: `${glitchAt.length} glitch(es): the picture jumps away for under ${t.glitchMaxSec}s and comes back (camera clipping through geometry or a broken cut).`,
      atSec: glitchAt.slice(0, 12),
    });
  }
  if (jitterRuntimeFraction > t.maxJitterRuntimeFraction) {
    issues.push({
      code: "CAMERA_SHAKE",
      severity: "fail",
      message: `${(jitterRuntimeFraction * 100).toFixed(1)}% of the runtime shows shake above ${t.maxShotJitter}% of the frame on slow shots.`,
      atSec: jitterAt,
    });
  }
  if (flatSec > t.maxFlatSec) {
    issues.push({
      code: "FLAT_FRAMES",
      severity: "warn",
      message: `${flatSec.toFixed(1)}s of frames dominated by flat fill (blank walls, a lens inside geometry, or empty cards).`,
      atSec: flatFrames.slice(0, 12).map((f) => Number(f.timeSec.toFixed(2))),
    });
  }
  if (crushP95Pct > t.maxCrushP95Pct) {
    issues.push({
      code: "CRUSHED_SHADOWS",
      severity: "warn",
      message: `p95 crushed pixels ${crushP95Pct.toFixed(2)}% exceeds ${t.maxCrushP95Pct}%.`,
      atSec: [],
    });
  }
  if (clipP95Pct > t.maxClipP95Pct) {
    issues.push({
      code: "CLIPPED_HIGHLIGHTS",
      severity: "warn",
      message: `p95 clipped pixels ${clipP95Pct.toFixed(2)}% exceeds ${t.maxClipP95Pct}%.`,
      atSec: [],
    });
  }
  if (staticAt.length > 0) {
    issues.push({
      code: "STATIC_SHOT",
      severity: "warn",
      message: `${staticAt.length} shot(s) of ${t.staticShotMinSec}s+ with a frozen camera.`,
      atSec: staticAt,
    });
  }
  if (reference) {
    const outside: string[] = [];
    const check = (label: string, value: number, [lo, hi]: [number, number], hint: string) => {
      if (value < lo || value > hi) outside.push(`${label} ${value.toFixed(2)} (reference ${lo}–${hi}: ${hint})`);
    };
    check("motion", medianMotion, reference.medianMotion, "camera and subjects move far less or more than the reference");
    check("flat fill", medianFlatFraction, reference.medianFlatFraction, "visibly less or more surface detail");
    check("shot length", medianShotSec, reference.medianShotSec, "cutting pace differs");
    check("crushed shadows", crushP95Pct, reference.crushP95Pct, "darker shadow handling");
    if (outside.length > 0) {
      issues.push({
        code: "OUTSIDE_REFERENCE",
        severity: "warn",
        message: `Outside the ${reference.source} band: ${outside.join("; ")}.`,
        atSec: [],
      });
    }
  }

  return {
    ok: issues.every((i) => i.severity !== "fail"),
    frameCount: frames.length,
    durationSec: Number(durationSec.toFixed(3)),
    fps,
    metrics: {
      medianBlur: Number(medianBlur.toFixed(4)),
      crushP95Pct: Number(crushP95Pct.toFixed(2)),
      clipP95Pct: Number(clipP95Pct.toFixed(2)),
      glitches: glitchAt.length,
      flatSec: Number(flatSec.toFixed(2)),
      medianFlatFraction: Number(medianFlatFraction.toFixed(3)),
      jitterRuntimeFraction: Number(jitterRuntimeFraction.toFixed(4)),
      medianShotSec: Number(medianShotSec.toFixed(3)),
      shotCount: shots.length,
      transitionCount: transitions.length,
      medianMotion: Number(medianMotion.toFixed(3)),
    },
    shots,
    issues,
  };
}

/**
 * Reference band measured on six professional reference shorts (2026-12-10; per-film numbers
 * in `benchmarks/gold-reference-metrics.json`). Observed ranges, widened by a small margin:
 * motion 9.7–14.4 %/s, flat fill 0.14–0.45, median shot 1.7–15.5 s, crushed p95 1.3–4.0 %.
 */
export const GOLD_REFERENCE_BAND: FilmReferenceBand | null = {
  source: "reference-corpus-v1",
  medianMotion: [7, 18],
  medianFlatFraction: [0.08, 0.5],
  medianShotSec: [1.2, 16],
  crushP95Pct: [0, 5],
};

/** Analysis size for a source video: short side scaled to FILM_QA_ANALYSIS_SHORT_SIDE, even dimensions. */
export function filmQaAnalysisSize(srcWidth: number, srcHeight: number): { width: number; height: number } {
  const scale = FILM_QA_ANALYSIS_SHORT_SIDE / Math.min(srcWidth, srcHeight);
  const even = (v: number) => Math.max(2, Math.round((v * scale) / 2) * 2);
  return { width: even(srcWidth), height: even(srcHeight) };
}
