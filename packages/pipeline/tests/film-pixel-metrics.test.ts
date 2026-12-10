import { describe, expect, it } from "vitest";
import {
  estimateBlur,
  FilmFrameAnalyzer,
  filmQaAnalysisSize,
  type FilmQualityReport,
} from "../src/qa/FilmPixelMetrics.js";

const W = 384;
const H = 216;
const FPS = 30;
const TEX = 640;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth value-noise texture (detail every 6 px) so block matching has real features. */
function makeTexture(seed: number): Float32Array {
  const rnd = mulberry32(seed);
  const cell = 6;
  const gw = Math.ceil(TEX / cell) + 2;
  const lattice = Float32Array.from({ length: gw * gw }, () => rnd());
  const tex = new Float32Array(TEX * TEX);
  for (let y = 0; y < TEX; y += 1) {
    for (let x = 0; x < TEX; x += 1) {
      const gx = x / cell;
      const gy = y / cell;
      const x0 = Math.floor(gx);
      const y0 = Math.floor(gy);
      const fx = gx - x0;
      const fy = gy - y0;
      const v00 = lattice[y0 * gw + x0]!;
      const v10 = lattice[y0 * gw + x0 + 1]!;
      const v01 = lattice[(y0 + 1) * gw + x0]!;
      const v11 = lattice[(y0 + 1) * gw + x0 + 1]!;
      tex[y * TEX + x] = (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy;
    }
  }
  return tex;
}

function frameFrom(tex: Float32Array, ox: number, oy: number, tint: [number, number, number]): Uint8ClampedArray {
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const v = 40 + 200 * tex[(y + oy) * TEX + (x + ox)]!;
      const p = (y * W + x) * 4;
      out[p] = v * tint[0];
      out[p + 1] = v * tint[1];
      out[p + 2] = v * tint[2];
      out[p + 3] = 255;
    }
  }
  return out;
}

function flatFrame(r: number, g: number, b: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(W * H * 4);
  for (let p = 0; p < W * H; p += 1) out.set([r, g, b, 255], p * 4);
  return out;
}

function analyze(frames: Uint8ClampedArray[], fps = FPS): FilmQualityReport {
  const an = new FilmFrameAnalyzer({ width: W, height: H, fps });
  frames.forEach((f, i) => an.push(f, i / fps));
  return an.finish();
}

const codes = (r: FilmQualityReport) => r.issues.map((i) => i.code);
const GREY: [number, number, number] = [1, 1, 1];
const texA = makeTexture(1);

describe("FilmPixelMetrics", () => {
  it("analyses at a 540 px short side with even dimensions", () => {
    expect(filmQaAnalysisSize(1920, 1080)).toEqual({ width: 960, height: 540 });
    expect(filmQaAnalysisSize(720, 1280)).toEqual({ width: 540, height: 960 });
  });

  it("scores a blurred image as blurrier than a sharp one", () => {
    const luma = new Float32Array(W * H);
    for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) luma[y * W + x] = texA[y * TEX + x]!;
    const soft = new Float32Array(W * H);
    const r = 3;
    for (let y = r; y < H - r; y += 1) {
      for (let x = r; x < W - r; x += 1) {
        let s = 0;
        for (let dy = -r; dy <= r; dy += 1) for (let dx = -r; dx <= r; dx += 1) s += luma[(y + dy) * W + x + dx]!;
        soft[y * W + x] = s / (2 * r + 1) ** 2;
      }
    }
    expect(estimateBlur(soft, W, H)).toBeGreaterThan(estimateBlur(luma, W, H) + 0.1);
  });

  it("passes a smooth camera pan", () => {
    const frames = Array.from({ length: 60 }, (_, i) => frameFrom(texA, 20 + i * 2, 40 + i, GREY));
    const report = analyze(frames);
    expect(report.issues.filter((i) => i.severity === "fail")).toEqual([]);
    expect(report.metrics.jitterRuntimeFraction).toBe(0);
    expect(report.metrics.medianMotion).toBeGreaterThan(0.35);
  });

  it("fails a shaky slow camera with CAMERA_SHAKE", () => {
    const rnd = mulberry32(7);
    const frames = Array.from({ length: 60 }, (_, i) =>
      frameFrom(texA, 40 + i + Math.round((rnd() - 0.5) * 12), 40 + Math.round((rnd() - 0.5) * 12), GREY),
    );
    const report = analyze(frames);
    expect(codes(report)).toContain("CAMERA_SHAKE");
    expect(report.ok).toBe(false);
  });

  const RED: [number, number, number] = [1, 0.3, 0.3];
  const BLUE: [number, number, number] = [0.3, 0.3, 1];
  const GREEN: [number, number, number] = [0.3, 1, 0.3];

  it("fails an A-X-A glitch (picture jumps away and comes back) with GLITCH_FLICKER", () => {
    const frames = [
      ...Array.from({ length: 30 }, (_, i) => frameFrom(texA, 10 + i, 10, RED)),
      ...Array.from({ length: 2 }, (_, i) => frameFrom(texA, 40 + i, 10, BLUE)),
      ...Array.from({ length: 30 }, (_, i) => frameFrom(texA, 42 + i, 10, RED)),
    ];
    const report = analyze(frames);
    expect(report.metrics.glitches).toBe(1);
    expect(codes(report)).toContain("GLITCH_FLICKER");
  });

  it("treats a whip transition between two different shots as one transition, not a defect", () => {
    const frames = [
      ...Array.from({ length: 30 }, (_, i) => frameFrom(texA, 10 + i, 10, RED)),
      // Whip: a few in-between frames that differ from both shots and from each other.
      frameFrom(texA, 200, 10, [1, 1, 0.3]),
      frameFrom(texA, 300, 10, [0.3, 1, 1]),
      frameFrom(texA, 100, 10, [1, 0.3, 1]),
      ...Array.from({ length: 30 }, (_, i) => frameFrom(texA, 10 + i, 120, GREEN)),
    ];
    const report = analyze(frames);
    expect(report.metrics.glitches).toBe(0);
    expect(report.metrics.transitionCount).toBe(1);
    expect(report.metrics.shotCount).toBe(2);
    expect(report.issues.filter((i) => i.severity === "fail")).toEqual([]);
  });

  it("warns on long flat fill (blank wall or buried lens) but not on a bright overcast sky", () => {
    const shot = (n: number) => Array.from({ length: n }, (_, i) => frameFrom(texA, 10 + i, 10, GREY));
    const buried = analyze([...shot(30), ...Array.from({ length: 60 }, () => flatFrame(70, 48, 36)), ...shot(30)]);
    expect(codes(buried)).toContain("FLAT_FRAMES");
    expect(buried.issues.find((i) => i.code === "FLAT_FRAMES")?.severity).toBe("warn");
    const sky = analyze([...shot(30), ...Array.from({ length: 60 }, () => flatFrame(214, 220, 228)), ...shot(30)]);
    expect(codes(sky)).not.toContain("FLAT_FRAMES");
  });

  it("reports metrics outside a reference band as a warning", () => {
    const still = frameFrom(texA, 0, 0, GREY);
    const an = new FilmFrameAnalyzer({ width: W, height: H, fps: FPS });
    for (let i = 0; i < 40; i += 1) an.push(still, i / FPS);
    const report = an.finish(
      {},
      { source: "test", medianMotion: [5, 20], medianFlatFraction: [0, 1], medianShotSec: [0, 100], crushP95Pct: [0, 10] },
    );
    const issue = report.issues.find((i) => i.code === "OUTSIDE_REFERENCE");
    expect(issue?.severity).toBe("warn");
    expect(issue?.message).toMatch(/motion/);
  });

  it("warns, without failing, on a long frozen shot", () => {
    const still = frameFrom(texA, 0, 0, GREY);
    const report = analyze(
      Array.from({ length: 50 }, () => still),
      10,
    );
    expect(codes(report)).toContain("STATIC_SHOT");
    expect(report.ok).toBe(true);
  });
});
