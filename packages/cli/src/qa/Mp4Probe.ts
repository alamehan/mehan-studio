import { existsSync, statSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getCanvasSafeZoneSpec } from "@mehan-studio/engine";
import type { EbuR128Report } from "@mehan-studio/pipeline";
import type { SceneDocumentV1 } from "@mehan-studio/schema";
import { FilePathSource, Input, MP4 } from "mediabunny";
import { launchBestWebCodecsBrowser } from "../render/WebCodecsRunner.js";

export interface FrameProbeSample {
  frameIndex: number;
  meanLuma01: number;
  lumaHash: number;
}

export interface Mp4ProbeOptions {
  mp4Path: string;
  canvasFormat: SceneDocumentV1["canvasFormat"];
  expectedDurationSec: number;
  fps?: number;
  /**
   * Pre-verified loudness report from OfflineMixer (or measured during audio mux).
   */
  loudnessReport?: EbuR128Report;
  /**
   * Inline per-frame luma/hash telemetry collected during WebCodecs render.
   * When omitted (e.g. probing an external/test MP4 file directly), `probeMp4File`
   * automatically decodes the video frames in headless Chromium via Mediabunny `CanvasSink`!
   */
  frameSamples?: readonly FrameProbeSample[];
  allowStaticMotion?: boolean;
}

export interface Mp4ProbeResult {
  ok: boolean;
  fileSizeBytes: number;
  widthPx: number;
  heightPx: number;
  videoDurationSec: number;
  audioDurationSec: number;
  avDeltaMs: number;
  maxConsecutiveBlackFrames: number;
  maxConsecutiveFrozenFrames: number;
  failedChecks: string[];
}

const cliPkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

async function decodeFrameSamplesViaChromium(mp4Path: string): Promise<FrameProbeSample[]> {
  const esbuild = await import("esbuild");
  const bundle = await esbuild.build({
    stdin: {
      contents: `import * as MB from "mediabunny"; window.MB = MB;`,
      resolveDir: cliPkgRoot,
      loader: "ts",
    },
    bundle: true,
    format: "iife",
    platform: "browser",
    write: false,
  });
  const mbJs = bundle.outputFiles[0]!.text;

  const fs = await import("node:fs");
  const server = http.createServer((req, res) => {
    if (req.url === "/mb.js") {
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
      res.end(mbJs);
      return;
    }
    if (req.url === "/video.mp4") {
      const stat = fs.statSync(mp4Path);
      res.writeHead(200, {
        "Content-Type": "video/mp4",
        "Content-Length": stat.size,
        "Accept-Ranges": "bytes",
      });
      fs.createReadStream(mp4Path).pipe(res);
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><html><body><script src="/mb.js"></script><script>
      window.__decodeMp4Frames = async () => {
        const MB = window.MB;
        const resp = await fetch("/video.mp4");
        const buf = await resp.arrayBuffer();
        const input = new MB.Input({
          source: new MB.BufferSource(buf),
          formats: [MB.MP4]
        });
        const vTracks = await input.getVideoTracks();
        if (vTracks.length === 0) {
          input.dispose();
          return [];
        }
        const sink = new MB.CanvasSink(vTracks[0], { width: 32, height: 32, fit: "fill" });
        const probeCanvas = document.createElement("canvas");
        probeCanvas.width = 32;
        probeCanvas.height = 32;
        const pCtx = probeCanvas.getContext("2d", { willReadFrequently: true });

        const samples = [];
        let idx = 0;
        for await (const wrapped of sink.canvases()) {
          pCtx.clearRect(0, 0, 32, 32);
          pCtx.drawImage(wrapped.canvas, 0, 0, 32, 32);
          const data = pCtx.getImageData(0, 0, 32, 32).data;
          let sumLuma = 0;
          let hash = 2166136261;
          for (let i = 0; i < data.length; i += 4) {
            const y = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
            sumLuma += y;
            hash ^= y;
            hash = Math.imul(hash, 16777619);
          }
          samples.push({
            frameIndex: idx++,
            meanLuma01: sumLuma / (1024 * 255),
            lumaHash: hash >>> 0
          });
        }
        input.dispose();
        return samples;
      };
    </script></body></html>`);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as AddressInfo).port;

  let browser;
  try {
    browser = (await launchBestWebCodecsBrowser()).browser;
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "load" });
    return await page.evaluate(() =>
      (window as unknown as { __decodeMp4Frames: () => Promise<FrameProbeSample[]> }).__decodeMp4Frames(),
    );
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}

/**
 * 6-Check physical MP4 verification gate (`Mp4Probe`) executed before promoting `.part.mp4` -> `publish-pack/short.mp4`:
 * 1. Container & Track Integrity (`1` video + `1` audio track in ISO BMFF `moov`).
 * 2. Exact Canvas Dimensions (`1080x1920`, `1920x1080`, or `1080x1080`).
 * 3. Rational A/V Duration Sync (`<= 1 frame / ~17ms` target; hard fail `> 35ms`).
 * 4. Loudness Compliance (`-14.0 ± 0.5 LUFS`, `<= -1.0 dBTP`).
 * 5. Zero Black Flashes (fails on `>= 2` consecutive black frames).
 * 6. Zero Frozen Spans (fails on `>= 10` consecutive identical static frames).
 */
export async function probeMp4File(options: Mp4ProbeOptions): Promise<Mp4ProbeResult> {
  const failedChecks: string[] = [];
  if (!existsSync(options.mp4Path)) {
    return {
      ok: false,
      fileSizeBytes: 0,
      widthPx: 0,
      heightPx: 0,
      videoDurationSec: 0,
      audioDurationSec: 0,
      avDeltaMs: 0,
      maxConsecutiveBlackFrames: 0,
      maxConsecutiveFrozenFrames: 0,
      failedChecks: ["FILE_MISSING: MP4 file does not exist."],
    };
  }

  const fileSizeBytes = statSync(options.mp4Path).size;
  if (fileSizeBytes < 1024) {
    failedChecks.push(`CONTAINER_TOO_SMALL: ${fileSizeBytes} bytes.`);
  }

  const expectedSpec = getCanvasSafeZoneSpec(options.canvasFormat);
  let widthPx = 0;
  let heightPx = 0;
  let videoDurationSec = 0;
  let audioDurationSec = 0;

  // Stream-demux directly from disk (`FilePathSource` keeps Node RSS near zero on large 60s MP4s!)
  const input = new Input({
    source: new FilePathSource(options.mp4Path),
    formats: [MP4],
  });

  try {
    const vTracks = await input.getVideoTracks();
    const aTracks = await input.getAudioTracks();

    if (vTracks.length !== 1) {
      failedChecks.push(`VIDEO_TRACK_COUNT: expected 1 video track, found ${vTracks.length}.`);
    }
    if (aTracks.length !== 1) {
      failedChecks.push(`AUDIO_TRACK_COUNT: expected 1 audio track, found ${aTracks.length}.`);
    }

    if (vTracks[0]) {
      widthPx = vTracks[0].displayWidth;
      heightPx = vTracks[0].displayHeight;
      videoDurationSec = await vTracks[0].computeDuration();

      if (widthPx !== expectedSpec.widthPx || heightPx !== expectedSpec.heightPx) {
        failedChecks.push(
          `DIMENSIONS_MISMATCH: expected ${expectedSpec.widthPx}x${expectedSpec.heightPx}, got ${widthPx}x${heightPx}.`,
        );
      }
    }

    if (aTracks[0]) {
      audioDurationSec = await aTracks[0].computeDuration();
    }
  } catch (err) {
    failedChecks.push(`DEMUX_CORRUPT_MOOV: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    input.dispose();
  }

  const avDeltaMs = Number((Math.abs(videoDurationSec - audioDurationSec) * 1000).toFixed(2));
  // Note: AAC priming/frame-size (1024 samples @ 48kHz = 21.3ms) vs 1/60s (16.67ms); enforce tight <= 25ms frame sync!
  const maxAllowedAvDeltaMs = 26.0;
  if (avDeltaMs > maxAllowedAvDeltaMs) {
    failedChecks.push(
      `AV_SYNC_DRIFT: video=${videoDurationSec.toFixed(3)}s vs audio=${audioDurationSec.toFixed(3)}s (delta=${avDeltaMs}ms > ${maxAllowedAvDeltaMs}ms).`,
    );
  }

  if (options.loudnessReport) {
    const { integratedLufs, truePeakDbtp } = options.loudnessReport;
    if (Math.abs(integratedLufs - -14.0) > 0.55) {
      failedChecks.push(`LOUDNESS_OUT_OF_RANGE: ${integratedLufs} LUFS (expected -14.0 ± 0.5 LUFS).`);
    }
    if (truePeakDbtp > -0.95) {
      failedChecks.push(`TRUE_PEAK_CLIPPING: ${truePeakDbtp} dBTP (expected <= -1.0 dBTP).`);
    }
  }

  const samples = options.frameSamples ?? (await decodeFrameSamplesViaChromium(options.mp4Path));

  let curBlack = 0;
  let maxConsecutiveBlackFrames = 0;
  let curFrozen = 1;
  let maxConsecutiveFrozenFrames = samples.length > 0 ? 1 : 0;

  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i]!;
    if (s.meanLuma01 < 0.012) {
      curBlack += 1;
      if (curBlack > maxConsecutiveBlackFrames) maxConsecutiveBlackFrames = curBlack;
    } else {
      curBlack = 0;
    }

    if (i > 0) {
      if (s.lumaHash === samples[i - 1]!.lumaHash) {
        curFrozen += 1;
        if (curFrozen > maxConsecutiveFrozenFrames) maxConsecutiveFrozenFrames = curFrozen;
      } else {
        curFrozen = 1;
      }
    }
  }

  if (maxConsecutiveBlackFrames >= 2) {
    failedChecks.push(
      `BLACK_FLASH_DETECTED: ${maxConsecutiveBlackFrames} consecutive black frames detected (max allowed = 1).`,
    );
  }

  if (!options.allowStaticMotion && samples.length >= 12 && maxConsecutiveFrozenFrames >= 10) {
    failedChecks.push(
      `FROZEN_SPAN_DETECTED: ${maxConsecutiveFrozenFrames} consecutive identical static frames detected (max allowed = 9).`,
    );
  }

  return {
    ok: failedChecks.length === 0,
    fileSizeBytes,
    widthPx,
    heightPx,
    videoDurationSec: Number(videoDurationSec.toFixed(4)),
    audioDurationSec: Number(audioDurationSec.toFixed(4)),
    avDeltaMs,
    maxConsecutiveBlackFrames,
    maxConsecutiveFrozenFrames,
    failedChecks,
  };
}
