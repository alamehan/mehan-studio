import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { getCanvasSafeZoneSpec } from "@mehan-studio/engine";
import {
  decodeWavToStereo,
  loadWorkspaceAssetBankSync,
  loadWorkspaceMotionBankSync,
  measureEbuR128,
  resolveSceneReferencedSand3dPackEntriesSync,
  runMathSafeZoneLinter,
} from "@mehan-studio/pipeline";
import {
  type EpisodeWordMap,
  resolveEffectiveSceneActs,
  resolveTimeAnchor,
  type SceneDocumentV1,
} from "@mehan-studio/schema";
import {
  buildEpisodeBrowserBundle,
  ensureEpisodeAudioAndAlignment,
  launchBestWebCodecsBrowser,
  resolveSafeTakePath,
  resolveSand3dGlbBase64ForRender,
  type BrowserChannelInfo,
} from "../render/WebCodecsRunner.js";
import {
  loadEpisodeScene,
  resolveEpisodeDir,
} from "../workspace/episodeFs.js";

export interface CueScoreBreakdown {
  light: 0 | 1 | 2;
  texture: 0 | 1 | 2;
  depth: 0 | 1 | 2;
  motion: 0 | 1 | 2;
  effects: 0 | 1 | 2;
  sound: 0 | 1 | 2;
  total12: number;
}

export interface HitSyncEntry {
  name: string;
  frame: number;
  timeSec: number;
  nearestAttackOffsetFrames: number;
  alignedWithin1p5Frames: boolean;
}

export interface LookHintSample {
  frame: number;
  timeSec: number;
  tonalRange255: number;
  flatFillRatio: number;
  meanSaturation: number;
}

export interface VisualAudioScoreReport {
  ok: boolean;
  episodeSlug: string;
  dimensions: string;
  fps: number;
  totalFrames: number;
  durationSec: number;
  blankFrames: number[];
  flashFrames: number[];
  frozenRuns: Array<[number, number]>;
  lowMotionRuns: Array<[number, number]>;
  cutFrames: number[];
  shotCount: number;
  avgShotSec: number;
  medianTonalRange255: number;
  medianFlatFillRatio: number;
  lookHints: LookHintSample[];
  sound: {
    present: boolean;
    loudnessLufs: number;
    truePeakDbtp: number;
    clippedSamples: number;
    silentStartSec: number;
    silentEndSec: number;
    silentStretchesSec: Array<[number, number]>;
    hitsAlignedCount: number;
    hitsTotalCount: number;
    hits: HitSyncEntry[];
  };
  cues: CueScoreBreakdown;
  problems: string[];
  hardFailures: string[];
  reportTxtPath: string;
  reportJsonPath: string;
}

function findBooleanRuns(flags: readonly boolean[], minLen: number): Array<[number, number]> {
  const runs: Array<[number, number]> = [];
  let start = -1;
  for (let i = 0; i < flags.length; i += 1) {
    if (flags[i]) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      if (i - start >= minLen) runs.push([start, i - 1]);
      start = -1;
    }
  }
  if (start >= 0 && flags.length - start >= minLen) {
    runs.push([start, flags.length - 1]);
  }
  return runs;
}

function medianOf(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]!
    : (sorted[mid - 1]! + sorted[mid]!) * 0.5;
}

/**
 * Detects real PCM audio transient attacks directly from `master-mix.wav` (`music_hits.py` `find_hits` port)
 * using an `8ms`-hop dual broadband + pre-emphasized high-frequency transient envelope (`0` planned-timestamp cheating).
 */
function detectAudioAttackTimesSec(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
): number[] {
  const hop = Math.max(1, Math.round(sampleRate * 0.008)); // 8ms hop (< 0.5 frame at 60fps)
  const win = Math.max(2, Math.round(sampleRate * 0.014)); // 14ms window
  const numFrames = Math.floor((left.length - win) / hop);
  if (numFrames < 4) return [];

  const broadDb = new Float32Array(numFrames);
  const hfDb = new Float32Array(numFrames);
  for (let k = 0; k < numFrames; k += 1) {
    const start = k * hop;
    let sumSq = 0;
    let hfSumSq = 0;
    let prevM = start > 0 ? ((left[start - 1] ?? 0) + (right[start - 1] ?? 0)) * 0.5 : 0;
    for (let i = 0; i < win; i += 1) {
      const m = ((left[start + i] ?? 0) + (right[start + i] ?? 0)) * 0.5;
      const hf = m - 0.95 * prevM;
      prevM = m;
      sumSq += m * m;
      hfSumSq += hf * hf;
    }
    broadDb[k] = 20 * Math.log10(Math.sqrt(sumSq / win) + 1e-7);
    hfDb[k] = 20 * Math.log10(Math.sqrt(hfSumSq / win) + 1e-7);
  }

  const attacks: number[] = [];
  for (let k = 2; k < numFrames - 1; k += 1) {
    const curBroad = broadDb[k]!;
    const riseBroad = curBroad - Math.min(broadDb[k - 1]!, broadDb[k - 2]!);
    const isBroadPeak =
      curBroad > -48 && riseBroad >= 2.2 && curBroad >= broadDb[k + 1]! - 1.2;

    const curHf = hfDb[k]!;
    const riseHf = curHf - Math.min(hfDb[k - 1]!, hfDb[k - 2]!);
    const isHfPeak =
      curHf > -54 && riseHf >= 2.3 && curHf >= hfDb[k + 1]! - 1.2;

    if (isBroadPeak || isHfPeak) {
      const tSec = ((k + 0.5) * hop) / sampleRate;
      if (attacks.length === 0 || tSec - attacks[attacks.length - 1]! >= 0.016) {
        attacks.push(tSec);
      }
    }
  }
  return attacks;
}

function collectExpectedHitPoints(
  scene: SceneDocumentV1,
  wordMap: EpisodeWordMap,
  fps: number,
): Array<{ name: string; timeSec: number; frame: number }> {
  const raw: Array<{ name: string; timeSec: number; frame: number }> = [];
  const allPropsCount =
    scene.props.length + scene.scenes.reduce((acc, s) => acc + s.props.length, 0);

  if (scene.introTransition === "clay_drop" && (scene.cast.length > 0 || allPropsCount > 0)) {
    raw.push({
      name: "intro:clay_drop_impact",
      timeSec: 0.26,
      frame: Math.round(0.26 * fps),
    });
  }

  const acts = resolveEffectiveSceneActs(scene, wordMap);
  for (let aIdx = 1; aIdx < acts.length; aIdx += 1) {
    const act = acts[aIdx]!;
    if (act.startSec > 0.08 && act.startSec < wordMap.totalDurationSec - 0.1) {
      raw.push({
        name: `scene_cut:${act.id}`,
        timeSec: act.startSec,
        frame: Math.round(act.startSec * fps),
      });
    }
  }

  for (let c = 1; c < scene.cameraTrack.length; c += 1) {
    const kf = scene.cameraTrack[c]!;
    const sec = resolveTimeAnchor(kf.at, wordMap).sec;
    if (sec > 0.08 && sec < wordMap.totalDurationSec - 0.1) {
      raw.push({
        name: `cut:${kf.id}`,
        timeSec: sec,
        frame: Math.round(sec * fps),
      });
    }
  }

  for (const beat of scene.beats) {
    for (const act of beat.actions) {
      const sec = resolveTimeAnchor(act.at, wordMap).sec;
      raw.push({
        name: `action:${act.actorId}:${act.clip}`,
        timeSec: sec,
        frame: Math.round(sec * fps),
      });
    }
    for (const pa of beat.propActions) {
      const sec = resolveTimeAnchor(pa.at, wordMap).sec;
      raw.push({
        name: `prop:${pa.propId}:${pa.clip ?? pa.joint ?? pa.part ?? pa.motion ?? "motion"}`,
        timeSec: sec,
        frame: Math.round(sec * fps),
      });
    }
  }

  raw.sort((a, b) => a.frame - b.frame);
  const deduped: Array<{ name: string; timeSec: number; frame: number }> = [];
  for (const item of raw) {
    if (deduped.length === 0 || Math.abs(item.frame - deduped[deduped.length - 1]!.frame) >= 4) {
      deduped.push(item);
    }
  }
  return deduped;
}

/**
 * Pure TypeScript + Playwright WebGL port of `animation_director/scripts/check_animation.py` & `score.md` (`0` Python, `0` FFmpeg):
 * - Evaluates motion continuity (`blankFrames`, `flashFrames`, `frozenRuns >= 0.25s`, `lowMotionRuns >= 1.0s`, `cutFrames`)
 * - Measures 6-Cues visual craft (`p98 - p2` tonal range `>= 110/255`, `12x12`-block flat-fill share `<= 35%`, saturation)
 * - Audits `-14 LUFS` sound loudness, clipping, silent start/end/gaps, and `<= 1.5`-frame hit-point audio sync
 * - Computes a 12-point (`0..12`) 6-Cues quality scorecard (`>= 10/12` shipping bar, zero `0` cues).
 */
export async function scoreEpisodeQuality(options: {
  workspaceDir: string;
  episodeSlug: string;
  sampleFps?: number;
}): Promise<VisualAudioScoreReport> {
  const epDir = resolveEpisodeDir(options.workspaceDir, options.episodeSlug);
  const scene = loadEpisodeScene(epDir);
  const aligned = ensureEpisodeAudioAndAlignment(epDir, scene);
  const wordMap = aligned.wordMap;

  const fps = options.sampleFps ?? 20;
  const durationSec = Math.max(1.0, wordMap.totalDurationSec);
  const totalFrames = Math.max(8, Math.round(durationSec * fps));
  const spec = getCanvasSafeZoneSpec(scene.canvasFormat);

  // 1. Audit Sound & Hit-Point Alignment directly from `master-mix.wav`
  const problems: string[] = [];
  const hardFailures: string[] = [];

  const wavBytes = new Uint8Array(readFileSync(aligned.masterWavPath));
  const stereo = decodeWavToStereo(wavBytes);
  const r128 = measureEbuR128(stereo);
  const sr = stereo.sampleRate;
  const totalSamples = stereo.left.length;

  let clippedSamples = 0;
  for (let i = 0; i < totalSamples; i += 1) {
    if (Math.abs(stereo.left[i]!) >= 0.999) clippedSamples += 1;
    if (Math.abs(stereo.right[i]!) >= 0.999) clippedSamples += 1;
  }

  const win50ms = Math.max(1, Math.floor(sr * 0.05));
  const numWins = Math.floor(totalSamples / win50ms);
  const quietFlags: boolean[] = [];
  for (let w = 0; w < numWins; w += 1) {
    const base = w * win50ms;
    let sumSq = 0;
    for (let i = 0; i < win50ms; i += 1) {
      const m = ((stereo.left[base + i] ?? 0) + (stereo.right[base + i] ?? 0)) * 0.5;
      sumSq += m * m;
    }
    const rmsDb = 20 * Math.log10(Math.sqrt(sumSq / win50ms) + 1e-9);
    quietFlags.push(rmsDb < -58);
  }

  let firstLoudIdx = quietFlags.findIndex((q) => !q);
  if (firstLoudIdx < 0) firstLoudIdx = numWins;
  const silentStartSec = Number((firstLoudIdx * 0.05).toFixed(2));

  let lastLoudFromEnd = 0;
  for (let w = numWins - 1; w >= 0; w -= 1) {
    if (!quietFlags[w]) break;
    lastLoudFromEnd += 1;
  }
  const silentEndSec = Number((lastLoudFromEnd * 0.05).toFixed(2));
  const interiorQuietRuns = findBooleanRuns(quietFlags, 20)
    .filter(([a, b]) => a > 0 && b < numWins - 1)
    .map(([a, b]) => [Number((a * 0.05).toFixed(2)), Number(((b + 1) * 0.05).toFixed(2))] as [number, number]);

  if (clippedSamples > 20) problems.push(`sound clips (${clippedSamples} samples)`);
  if (silentStartSec > 0.3) problems.push(`silent start (${silentStartSec}s > 0.30s)`);
  if (silentEndSec > 0.5) problems.push(`silent end (${silentEndSec}s > 0.50s)`);

  // Hit-point verification strictly against real PCM-detected audio attacks (`60fps` reference frame grid)
  const refFps = 60;
  const attackSecs = detectAudioAttackTimesSec(stereo.left, stereo.right, sr);

  const expectedHits = collectExpectedHitPoints(scene, wordMap, refFps);
  const hitRows: HitSyncEntry[] = [];
  let hitsAlignedCount = 0;
  for (const h of expectedHits) {
    let bestDeltaFrames = Number.POSITIVE_INFINITY;
    for (const aSec of attackSecs) {
      const df = aSec * refFps - h.frame;
      if (Math.abs(df) < Math.abs(bestDeltaFrames)) {
        bestDeltaFrames = df;
      }
    }
    const rounded = Number.isFinite(bestDeltaFrames) ? Number(bestDeltaFrames.toFixed(1)) : 999;
    const ok = Math.abs(rounded) <= 1.5;
    if (ok) hitsAlignedCount += 1;
    hitRows.push({
      name: h.name,
      frame: h.frame,
      timeSec: Number(h.timeSec.toFixed(3)),
      nearestAttackOffsetFrames: rounded,
      alignedWithin1p5Frames: ok,
    });
  }

  // 2. Sample StageRuntime WebGL frames in headless Chromium using canonical buyer-bundle-compatible `__MS_HARNESS`
  const customCatalogProps = [
    ...loadWorkspaceAssetBankSync(options.workspaceDir).manifest.entries.map(
      (e) => e.catalogEntry,
    ),
    ...resolveSceneReferencedSand3dPackEntriesSync(options.workspaceDir, scene),
  ];
  const customMotionLibs = loadWorkspaceMotionBankSync(options.workspaceDir).libraries;
  const sand3dGlbBase64Map = await resolveSand3dGlbBase64ForRender(options.workspaceDir, scene);
  const bundleJs = await buildEpisodeBrowserBundle(epDir, options.workspaceDir, scene);

  const scale540 = 540 / Math.max(spec.widthPx, spec.heightPx);
  const evalW = Math.max(120, Math.round((spec.widthPx * scale540) / 12) * 12);
  const evalH = Math.max(120, Math.round((spec.heightPx * scale540) / 12) * 12);

  const server = http.createServer((req, res) => {
    const url = req.url ?? "/";
    if (url === "/bundle.js") {
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
      res.end(bundleJs);
      return;
    }
    if (url.startsWith("/takes/")) {
      const takePath = resolveSafeTakePath(epDir, url);
      if (takePath) {
        res.writeHead(200, { "Content-Type": "application/octet-stream" });
        res.end(readFileSync(takePath));
        return;
      }
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><html><body style="margin:0;background:#000;">
      <canvas id="stage" width="${evalW}" height="${evalH}"></canvas>
      <script src="/bundle.js"></script>
    </body></html>`);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as AddressInfo).port;
  let launched: BrowserChannelInfo | undefined;

  let visualProbe: {
    grayMeans: number[];
    grayStds: number[];
    frameDiffs: number[];
    skipDiffs: number[];
    lookHints: LookHintSample[];
  };

  try {
    launched = await launchBestWebCodecsBrowser();
    const page = await launched.browser.newPage({ viewport: { width: evalW, height: evalH } });
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "load" });

    visualProbe = await page.evaluate(
      async (arg) => {
        const { Engine, Schema, customProps, customBeats } = (
          window as unknown as { __MS_HARNESS: Record<string, any> }
        ).__MS_HARNESS;
        if (
          Array.isArray(arg.customCatalogProps) &&
          typeof Engine.registerCustomCatalogProps === "function"
        ) {
          Engine.registerCustomCatalogProps(arg.customCatalogProps);
        }
        if (
          Array.isArray(arg.customMotionLibs) &&
          typeof Engine.registerCustomMotionLibraries === "function"
        ) {
          Engine.registerCustomMotionLibraries(arg.customMotionLibs);
        }
        if (arg.sand3dGlbBase64Map && typeof Engine.registerExternalGlbBytes === "function") {
          for (const [id, b64] of Object.entries(arg.sand3dGlbBase64Map as Record<string, string>)) {
            const bin = atob(b64);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
            Engine.registerExternalGlbBytes(id, bytes);
          }
        }
        const bakedTracks = new Map<string, any>();
        for (const ref of arg.scene.bakedTracks ?? []) {
          const resp = await fetch("/" + ref.binPath);
          if (resp.ok) {
            const ab = await resp.arrayBuffer();
            bakedTracks.set(ref.id, Schema.decodeTakeBuffer(new Uint8Array(ab)));
          }
        }
        const canvas = document.getElementById("stage") as HTMLCanvasElement;
        const stage = new Engine.StageRuntime({ canvas, quality: "ultra" });
        stage.loadEpisode({
          scene: arg.scene,
          wordMap: arg.wordMap,
          customProps,
          customBeats,
          bakedTracks,
        });
        stage.resize(arg.evalW, arg.evalH);

        const gW = 96;
        const gH = Math.max(54, Math.round((arg.evalH / arg.evalW) * 96));
        const grayCanvas = document.createElement("canvas");
        grayCanvas.width = gW;
        grayCanvas.height = gH;
        const gCtx = grayCanvas.getContext("2d", { willReadFrequently: true })!;

        const lookCanvas = document.createElement("canvas");
        lookCanvas.width = arg.evalW;
        lookCanvas.height = arg.evalH;
        const lCtx = lookCanvas.getContext("2d", { willReadFrequently: true })!;

        const lookSet = new Set<number>();
        for (let k = 0; k < 10; k += 1) {
          lookSet.add(Math.min(arg.totalFrames - 1, Math.round((k / 9) * (arg.totalFrames - 1))));
        }

        const grayBuffers: Float32Array[] = [];
        const grayMeans: number[] = [];
        const grayStds: number[] = [];
        const lookHints: LookHintSample[] = [];

        for (let f = 0; f < arg.totalFrames; f += 1) {
          const tSec = Math.min(arg.durationSec, f / arg.fps);
          stage.renderAt(tSec);

          gCtx.drawImage(canvas, 0, 0, gW, gH);
          const gData = gCtx.getImageData(0, 0, gW, gH).data;
          const pxCount = gW * gH;
          const gray = new Float32Array(pxCount);
          let sum = 0;
          for (let i = 0; i < pxCount; i += 1) {
            const o = i * 4;
            const lum = 0.2126 * gData[o]! + 0.7152 * gData[o + 1]! + 0.0722 * gData[o + 2]!;
            gray[i] = lum;
            sum += lum;
          }
          const mean = sum / pxCount;
          let varSum = 0;
          for (let i = 0; i < pxCount; i += 1) {
            const d = gray[i]! - mean;
            varSum += d * d;
          }
          grayBuffers.push(gray);
          grayMeans.push(mean);
          grayStds.push(Math.sqrt(varSum / pxCount));

          if (lookSet.has(f)) {
            lCtx.drawImage(canvas, 0, 0, arg.evalW, arg.evalH);
            const rgba = lCtx.getImageData(0, 0, arg.evalW, arg.evalH).data;
            const lumaArr = new Float32Array(arg.evalW * arg.evalH);
            let satSum = 0;
            for (let p = 0; p < lumaArr.length; p += 1) {
              const r = rgba[p * 4]!;
              const g = rgba[p * 4 + 1]!;
              const b = rgba[p * 4 + 2]!;
              lumaArr[p] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
              const mx = Math.max(r, g, b);
              const mn = Math.min(r, g, b);
              satSum += (mx - mn) / (mx + 1e-4);
            }
            const sortedLuma = Float32Array.from(lumaArr).sort();
            const p2 = sortedLuma[Math.floor(sortedLuma.length * 0.02)] ?? 0;
            const p98 = sortedLuma[Math.floor(sortedLuma.length * 0.98)] ?? 255;

            // 12x12 block flatness check (`check_animation.py:39-44`: `blocks < 0.6`)
            const bSize = 12;
            const bxCount = Math.floor(arg.evalW / bSize);
            const byCount = Math.floor(arg.evalH / bSize);
            let flatBlocks = 0;
            const totalBlocks = Math.max(1, bxCount * byCount);
            for (let by = 0; by < byCount; by += 1) {
              for (let bx = 0; bx < bxCount; bx += 1) {
                let bSum = 0;
                for (let yy = 0; yy < bSize; yy += 1) {
                  const row = (by * bSize + yy) * arg.evalW + bx * bSize;
                  for (let xx = 0; xx < bSize; xx += 1) {
                    bSum += lumaArr[row + xx]!;
                  }
                }
                const bMean = bSum / (bSize * bSize);
                let bVar = 0;
                for (let yy = 0; yy < bSize; yy += 1) {
                  const row = (by * bSize + yy) * arg.evalW + bx * bSize;
                  for (let xx = 0; xx < bSize; xx += 1) {
                    const diff = lumaArr[row + xx]! - bMean;
                    bVar += diff * diff;
                  }
                }
                if (Math.sqrt(bVar / (bSize * bSize)) < 0.6) {
                  flatBlocks += 1;
                }
              }
            }

            lookHints.push({
              frame: f,
              timeSec: Number(tSec.toFixed(2)),
              tonalRange255: Number((p98 - p2).toFixed(1)),
              flatFillRatio: Number((flatBlocks / totalBlocks).toFixed(3)),
              meanSaturation: Number((satSum / lumaArr.length).toFixed(3)),
            });
          }
        }

        const frameDiffs: number[] = [0];
        const skipDiffs: number[] = [0];
        for (let f = 1; f < grayBuffers.length; f += 1) {
          const cur = grayBuffers[f]!;
          const prev = grayBuffers[f - 1]!;
          let dSum = 0;
          for (let i = 0; i < cur.length; i += 1) {
            dSum += Math.abs(cur[i]! - prev[i]!);
          }
          frameDiffs.push(dSum / cur.length);

          if (f + 1 < grayBuffers.length) {
            const next = grayBuffers[f + 1]!;
            let sSum = 0;
            for (let i = 0; i < prev.length; i += 1) {
              sSum += Math.abs(next[i]! - prev[i]!);
            }
            skipDiffs.push(sSum / prev.length);
          } else {
            skipDiffs.push(999);
          }
        }

        stage.dispose();
        return { grayMeans, grayStds, frameDiffs, skipDiffs, lookHints };
      },
      {
        scene,
        wordMap,
        evalW,
        evalH,
        totalFrames,
        fps,
        durationSec,
        sand3dGlbBase64Map,
        customCatalogProps,
        customMotionLibs,
      },
    );
  } finally {
    if (launched) {
      await launched.browser.close();
    }
    server.close();
  }

  // 3. Analyze Blank, Flash, Frozen, Low-Motion, Semantic Stage Lint & Cuts (`check_animation.py:150-204`)
  const semanticLint = runMathSafeZoneLinter(scene, wordMap);
  for (const diag of semanticLint.diagnostics) {
    if (
      diag.severity === "error" &&
      (diag.code === "ENVIRONMENT_ZONE_VIOLATION" || diag.code === "BIOME_REALM_MISMATCH")
    ) {
      hardFailures.push(`${diag.code}: ${diag.message}`);
    }
  }
  const blankFlags = visualProbe.grayStds.map((s) => s < 1.5);
  const blankFrames = blankFlags.flatMap((isBlank, idx) => (isBlank ? [idx] : []));
  const blankRuns = findBooleanRuns(blankFlags, 1);
  if (blankRuns.some(([a, b]) => b - a + 1 >= 3)) {
    hardFailures.push("blank frames (>= 3 consecutive flat/black/white frames)");
  } else if (blankFrames.length > 0) {
    problems.push(`a blank frame or two (${blankFrames.length})`);
  }

  const flashFrames: number[] = [];
  for (let i = 1; i < visualProbe.frameDiffs.length - 1; i += 1) {
    const dCur = visualProbe.frameDiffs[i]!;
    const dNext = visualProbe.frameDiffs[i + 1]!;
    const dSkip = visualProbe.skipDiffs[i]!;
    if (dCur > 8 && dNext > 8 && dSkip < 0.35 * Math.min(dCur, dNext)) {
      flashFrames.push(i);
    }
  }
  if (flashFrames.length > 0) {
    problems.push(`single-frame glitch flashes (${flashFrames.length})`);
  }

  const stillFlags = visualProbe.frameDiffs.map((d, idx) =>
    idx === 0 ? (visualProbe.frameDiffs[1] ?? 1) < 0.03 : d < 0.03,
  );
  const frozenMinLen = Math.max(2, Math.round(0.25 * fps));
  const frozenRuns = findBooleanRuns(stillFlags, frozenMinLen);
  const stillShare = stillFlags.filter(Boolean).length / Math.max(1, stillFlags.length);
  if (stillShare > 0.9) {
    hardFailures.push("the video never moves (>90% static frames)");
  } else if (frozenRuns.length > 0) {
    problems.push(`frozen stretches / dead air (${frozenRuns.length})`);
  }

  const slowFlags = visualProbe.frameDiffs.map((d, idx) =>
    idx === 0 ? (visualProbe.frameDiffs[1] ?? 1) < 0.12 : d < 0.12,
  );
  const lowMotionRuns = findBooleanRuns(slowFlags, Math.max(3, Math.round(1.0 * fps))).filter(
    ([a, b]) => !frozenRuns.some(([f0, f1]) => a >= f0 && b <= f1),
  );

  const medDiff = Math.max(0.5, medianOf(visualProbe.frameDiffs.slice(1)));
  const cutThreshold = Math.max(9.5, medDiff * 4.5);
  const cutFrames: number[] = [];
  for (let i = 1; i < visualProbe.frameDiffs.length; i += 1) {
    if (
      visualProbe.frameDiffs[i]! > cutThreshold &&
      !flashFrames.includes(i) &&
      !flashFrames.includes(i - 1) &&
      (cutFrames.length === 0 || i - cutFrames[cutFrames.length - 1]! >= Math.round(fps * 0.35))
    ) {
      cutFrames.push(i);
    }
  }

  const shotCount = Math.max(scene.cameraTrack.length, scene.scenes.length, cutFrames.length + 1);
  const avgShotSec = Number((durationSec / Math.max(1, shotCount)).toFixed(2));
  const medianTonalRange255 = Number(
    medianOf(visualProbe.lookHints.map((h) => h.tonalRange255)).toFixed(1),
  );
  const medianFlatFillRatio = Number(
    medianOf(visualProbe.lookHints.map((h) => h.flatFillRatio)).toFixed(3),
  );

  if (medianTonalRange255 < 110) {
    problems.push(`narrow tonal range (${medianTonalRange255}/255 < 110): check LIGHT cue`);
  }
  if (medianFlatFillRatio > 0.35 && scene.styleId !== "whitebox-lab") {
    problems.push(
      `large flat fills (${(medianFlatFillRatio * 100).toFixed(0)}% > 35%): check TEXTURE cue`,
    );
  }

  // 4. Score the 6 Cues (`0 | 1 | 2` each -> `total12` out of `12`, `score.md` rubric)
  const lightScore: 0 | 1 | 2 =
    blankRuns.some(([a, b]) => b - a + 1 >= 3) || medianTonalRange255 < 75
      ? 0
      : medianTonalRange255 >= 110
        ? 2
        : 1;

  const textureScore: 0 | 1 | 2 =
    scene.styleId === "whitebox-lab"
      ? medianFlatFillRatio <= 0.65
        ? 2
        : 1
      : medianFlatFillRatio > 0.55
        ? 0
        : medianFlatFillRatio <= 0.35
          ? 2
          : 1;

  const totalScenePropsCount =
    scene.props.length + scene.scenes.reduce((acc, s) => acc + s.props.length, 0);
  const hasStageDepthEntities = totalScenePropsCount >= 1 || scene.bakedTracks.length >= 1;
  const depthScore: 0 | 1 | 2 =
    hasStageDepthEntities && scene.cameraTrack.length >= 2
      ? 2
      : hasStageDepthEntities || scene.cast.length >= 1
        ? 1
        : 0;

  const motionScore: 0 | 1 | 2 =
    stillShare > 0.9
      ? 0
      : frozenRuns.length === 0 && flashFrames.length === 0 && scene.cameraTrack.length >= 2
        ? 2
        : 1;

  const hasAtmosphereAndReactions =
    scene.introTransition === "clay_drop" ||
    scene.beats.some(
      (b) =>
        b.hudOverlays.length > 0 ||
        b.propActions.length > 0 ||
        b.actions.length > 0 ||
        Boolean(b.customBeatModule),
    );
  const effectsScore: 0 | 1 | 2 = hasAtmosphereAndReactions ? 2 : 1;

  const hitRatio =
    expectedHits.length === 0 ? 1 : hitsAlignedCount / Math.max(1, expectedHits.length);
  const loudnessOk = Math.abs(r128.integratedLufs - -14.0) <= 1.2 && clippedSamples <= 20;
  const soundScore: 0 | 1 | 2 =
    totalSamples === 0
      ? 0
      : loudnessOk && silentStartSec <= 0.3 && hitRatio >= 0.65
        ? 2
        : 1;

  const total12 =
    lightScore + textureScore + depthScore + motionScore + effectsScore + soundScore;
  const cues: CueScoreBreakdown = {
    light: lightScore,
    texture: textureScore,
    depth: depthScore,
    motion: motionScore,
    effects: effectsScore,
    sound: soundScore,
    total12,
  };

  const hasAnyZeroCue =
    cues.light === 0 ||
    cues.texture === 0 ||
    cues.depth === 0 ||
    cues.motion === 0 ||
    cues.effects === 0 ||
    cues.sound === 0;
  const ok = hardFailures.length === 0 && !hasAnyZeroCue && total12 >= 10;

  // 5. Persist human-readable `score-report.txt` & structured `score-report.json` in `episodes/<slug>/.cache/`
  const cacheDir = path.join(epDir, ".cache");
  mkdirSync(cacheDir, { recursive: true });
  const reportTxtPath = path.join(cacheDir, "score-report.txt");
  const reportJsonPath = path.join(cacheDir, "score-report.json");

  const lines = [
    `EPISODE    ${options.episodeSlug} (${scene.styleId}, ${spec.widthPx}x${spec.heightPx}, ${durationSec.toFixed(2)}s, ${totalFrames} sampled frames @ ${fps}fps)`,
    `BLANK      ${blankFrames.length === 0 ? "none" : `! ${blankFrames.length} frames`}`,
    `FLASHES    ${flashFrames.length === 0 ? "none" : `! ${flashFrames.join(", ")}`}`,
    `FROZEN     ${frozenRuns.length === 0 ? "none" : `! ${frozenRuns.length} frozen stretches`}`,
    `CUTS       ${shotCount} shots (avg ${avgShotSec}s/shot)`,
    `LOOK HINTS tonal range ${medianTonalRange255}/255; ${(medianFlatFillRatio * 100).toFixed(0)}% flat fill`,
    `SOUND      loudness ${r128.integratedLufs.toFixed(2)} LUFS, peak ${r128.truePeakDbtp.toFixed(2)} dBTP, clipped ${clippedSamples}, silent start ${silentStartSec}s`,
    `HITS       ${hitsAlignedCount} of ${expectedHits.length} actions/cuts aligned within 1.5 frames`,
    `6-CUES     ${total12}/12 (LIGHT=${lightScore} TEXTURE=${textureScore} DEPTH=${depthScore} MOTION=${motionScore} EFFECTS=${effectsScore} SOUND=${soundScore})`,
    `RESULT     ${ok ? "PASS (>= 10/12, 0 broken cues)" : `REVIEW (${[...hardFailures, ...problems].join("; ") || `${total12}/12`})`}`,
  ];
  writeFileSync(reportTxtPath, `${lines.join("\n")}\n`, "utf8");

  const report: VisualAudioScoreReport = {
    ok,
    episodeSlug: options.episodeSlug,
    dimensions: `${spec.widthPx}x${spec.heightPx}`,
    fps,
    totalFrames,
    durationSec: Number(durationSec.toFixed(3)),
    blankFrames,
    flashFrames,
    frozenRuns,
    lowMotionRuns,
    cutFrames,
    shotCount,
    avgShotSec,
    medianTonalRange255,
    medianFlatFillRatio,
    lookHints: visualProbe.lookHints,
    sound: {
      present: totalSamples > 0,
      loudnessLufs: r128.integratedLufs,
      truePeakDbtp: r128.truePeakDbtp,
      clippedSamples,
      silentStartSec,
      silentEndSec,
      silentStretchesSec: interiorQuietRuns,
      hitsAlignedCount,
      hitsTotalCount: expectedHits.length,
      hits: hitRows,
    },
    cues,
    problems,
    hardFailures,
    reportTxtPath,
    reportJsonPath,
  };
  writeFileSync(reportJsonPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  return report;
}
