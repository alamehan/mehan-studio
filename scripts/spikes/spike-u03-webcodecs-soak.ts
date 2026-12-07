import { mkdirSync, readFileSync, rmSync } from "node:fs";
import fsPromises from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import { BufferSource, Input, MP4 } from "mediabunny";
import { type Browser, chromium } from "playwright";
import type { SpikeReceipt } from "./spike-types.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

async function launchBestLocalChromium(): Promise<{ browser: Browser; channelUsed: string }> {
  const args = process.platform === "win32" ? ["--use-angle=d3d11"] : [];
  for (const channel of ["chrome", "msedge"] as const) {
    try {
      const browser = await chromium.launch({ channel, headless: true, args });
      return { browser, channelUsed: channel };
    } catch {
      // Try next channel
    }
  }
  const browser = await chromium.launch({ headless: true, args });
  return { browser, channelUsed: "bundled-chromium" };
}

export async function runSpikeU03(): Promise<SpikeReceipt> {
  const t0 = performance.now();

  // Bundle mediabunny for the browser page in memory (<150ms via esbuild)
  const bundle = await esbuild.build({
    stdin: {
      contents: `import * as MB from "mediabunny"; window.MB = MB;`,
      resolveDir: repoRoot,
      loader: "ts",
    },
    bundle: true,
    format: "iife",
    platform: "browser",
    write: false,
  });
  const mediabunnyBrowserJs = bundle.outputFiles[0]!.text;

  const tempRenderDir = path.join(repoRoot, ".ops", "spike-u03-tmp");
  mkdirSync(tempRenderDir, { recursive: true });
  const tempMp4Path = path.join(tempRenderDir, "stream-soak.part.mp4");
  const fh = await fsPromises.open(tempMp4Path, "w+");

  let chunkWriteCount = 0;
  let backwardSeekWriteCount = 0;
  let maxWrittenEnd = 0;

  const renderServer = http.createServer((req, res) => {
    const url = req.url ?? "/";

    if (req.method === "POST" && url === "/__render/chunk") {
      const offsetHeader = req.headers["x-write-offset"];
      const writeOffset = Number(offsetHeader ?? "0");
      const parts: Buffer[] = [];
      req.on("data", (c: Buffer) => parts.push(c));
      req.on("end", async () => {
        try {
          const buf = Buffer.concat(parts);
          if (writeOffset < maxWrittenEnd) {
            backwardSeekWriteCount += 1;
          }
          await fh.write(buf, 0, buf.byteLength, writeOffset);
          maxWrittenEnd = Math.max(maxWrittenEnd, writeOffset + buf.byteLength);
          chunkWriteCount += 1;
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
        } catch (err) {
          res.writeHead(500);
          res.end(String(err));
        }
      });
      return;
    }

    if (url === "/mediabunny.js") {
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
      res.end(mediabunnyBrowserJs);
      return;
    }

    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><html><body>
      <canvas id="stage" width="1080" height="1920"></canvas>
      <script src="/mediabunny.js"></script>
      <script>
        window.__runWebCodecsStreamSoak = async (frameCount) => {
          const MB = window.MB;
          const aacCheck = typeof AudioEncoder !== "undefined"
            ? await AudioEncoder.isConfigSupported({ codec: "mp4a.40.2", sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 }).catch(() => ({ supported: false }))
            : { supported: false };
          const opusCheck = typeof AudioEncoder !== "undefined"
            ? await AudioEncoder.isConfigSupported({ codec: "opus", sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 }).catch(() => ({ supported: false }))
            : { supported: false };
          const avcHwCheck = typeof VideoEncoder !== "undefined"
            ? await VideoEncoder.isConfigSupported({
                codec: "avc1.640028",
                width: 1080,
                height: 1920,
                framerate: 60,
                hardwareAcceleration: "prefer-hardware"
              }).catch(() => ({ supported: false }))
            : { supported: false };

          const videoCodec = (await MB.canEncodeVideo("avc", { width: 1080, height: 1920 })) ? "avc" : "vp9";
          const audioCodec = (await MB.canEncodeAudio("aac", { sampleRate: 48000, numberOfChannels: 2 })) ? "aac" : "opus";

          const writable = new WritableStream({
            async write(chunk) {
              const resp = await fetch("/__render/chunk", {
                method: "POST",
                headers: {
                  "Content-Type": "application/octet-stream",
                  "X-Render-Id": "spike-u03",
                  "X-Write-Offset": String(chunk.position)
                },
                body: chunk.data
              });
              if (!resp.ok) throw new Error("Chunk write failed: " + resp.status);
            }
          });

          const target = new MB.StreamTarget(writable, { chunked: true, chunkSize: 262144 });
          const output = new MB.Output({
            format: new MB.Mp4OutputFormat(),
            target
          });

          const canvas = document.getElementById("stage");
          const ctx = canvas.getContext("2d");
          const canvasSource = new MB.CanvasSource(canvas, {
            codec: videoCodec,
            quality: MB.QUALITY_HIGH,
            keyFrameInterval: 1
          });
          const audioSource = new MB.AudioBufferSource({
            codec: audioCodec,
            quality: MB.QUALITY_HIGH
          });

          output.addVideoTrack(canvasSource, { frameRate: 60 });
          output.addAudioTrack(audioSource);
          await output.start();

          // Feed exact rational duration stereo audio buffer (frameCount / 60 seconds @ 48kHz)
          const fps = 60;
          const sampleRate = 48000;
          const totalAudioSamples = Math.round((frameCount / fps) * sampleRate);
          const audioCtx = new OfflineAudioContext(2, totalAudioSamples, sampleRate);
          const audioBuf = audioCtx.createBuffer(2, totalAudioSamples, sampleRate);
          for (let ch = 0; ch < 2; ch++) {
            const data = audioBuf.getChannelData(ch);
            for (let i = 0; i < totalAudioSamples; i++) {
              data[i] = Math.sin((2 * Math.PI * 220 * i) / sampleRate) * 0.15;
            }
          }
          await audioSource.add(audioBuf);

          for (let f = 0; f < frameCount; f++) {
            const hue = (f * 3) % 360;
            ctx.fillStyle = "hsl(" + hue + ", 65%, 18%)";
            ctx.fillRect(0, 0, 1080, 1920);
            ctx.fillStyle = "#ff4d00";
            ctx.fillRect(140, 300 + ((f * 12) % 900), 800, 120);
            // Rational timestamp f / fps + mandatory backpressure await
            await canvasSource.add(f / fps, 1 / fps);
          }

          await output.finalize();

          // Check WebGL renderer string to detect SwiftShader fallback
          const glCanvas = document.createElement("canvas");
          const gl = glCanvas.getContext("webgl2");
          let gpuRenderer = "unknown";
          if (gl) {
            const dbg = gl.getExtension("WEBGL_debug_renderer_info");
            gpuRenderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
          }

          const perfMem = performance.memory ? Math.round((performance.memory.usedJSHeapSize / (1024 * 1024)) * 10) / 10 : null;
          return {
            aacSupported: Boolean(aacCheck.supported),
            opusSupported: Boolean(opusCheck.supported),
            avcHwSupported: Boolean(avcHwCheck.supported),
            selectedVideoCodec: videoCodec,
            selectedAudioCodec: audioCodec,
            gpuRenderer,
            jsHeapUsedMb: perfMem
          };
        };
      </script>
    </body></html>`);
  });

  await new Promise<void>((resolve) => renderServer.listen(0, "127.0.0.1", () => resolve()));
  const port = (renderServer.address() as AddressInfo).port;

  let browser: Browser | undefined;
  try {
    const launched = await launchBestLocalChromium();
    browser = launched.browser;
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "load" });

    // Stream 180 frames (3.00s @ 60fps, 1080x1920) with full Mediabunny random-access muxing
    const frameCount = 180;
    const result = await page.evaluate(
      (fc) =>
        (
          window as unknown as {
            __runWebCodecsStreamSoak: (n: number) => Promise<Record<string, unknown>>;
          }
        ).__runWebCodecsStreamSoak(fc),
      frameCount,
    );

    await fh.close();

    // Demux & verify the random-access written MP4 right in Node using Mediabunny Input!
    const mp4Bytes = readFileSync(tempMp4Path);
    const input = new Input({
      source: new BufferSource(mp4Bytes),
      formats: [MP4],
    });
    const durationSec = await input.computeDuration();
    const videoTracks = await input.getVideoTracks();
    const audioTracks = await input.getAudioTracks();
    input.dispose();

    const durationDeltaMs = Math.abs(durationSec - frameCount / 60) * 1000;
    const validDemux =
      mp4Bytes.byteLength > 4096 &&
      videoTracks.length === 1 &&
      audioTracks.length === 1 &&
      durationDeltaMs < 35;

    return {
      id: "U-03",
      title: "Zero-LGPL WebCodecs H.264/AAC+Opus & Random-Access X-Write-Offset MP4 Sink",
      status: validDemux ? (result.aacSupported ? "PASS" : "PASS_WITH_FALLBACK") : "FAIL",
      elapsedMs: Number((performance.now() - t0).toFixed(1)),
      metrics: {
        browserChannel: launched.channelUsed,
        avcSupported: Boolean(result.avcHwSupported),
        osAacSupported: Boolean(result.aacSupported),
        webCodecsOpusSupported: Boolean(result.opusSupported),
        selectedVideoCodec: String(result.selectedVideoCodec),
        selectedAudioCodec: String(result.selectedAudioCodec),
        chunkWrites: chunkWriteCount,
        backwardHeaderSeeks: backwardSeekWriteCount,
        mp4Bytes: mp4Bytes.byteLength,
        avDurationDeltaMs: Number(durationDeltaMs.toFixed(2)),
        jsHeapUsedMb: (result.jsHeapUsedMb as number | null) ?? null,
      },
      notes: [
        `Channel '${launched.channelUsed}' encoded 1080x1920 @ 60fps (${result.selectedVideoCodec} + ${result.selectedAudioCodec}) with 0 LGPL codecs.`,
        `StreamTarget performed ${backwardSeekWriteCount} backward X-Write-Offset seek(s) to patch ISO BMFF headers; Node MP4 demux verified ${durationSec.toFixed(3)}s (${durationDeltaMs.toFixed(1)}ms delta).`,
        `GPU Renderer: ${String(result.gpuRenderer)}.`,
      ],
    };
  } finally {
    try {
      await fh.close();
    } catch {
      // Already closed
    }
    if (browser) await browser.close();
    renderServer.close();
    rmSync(tempRenderDir, { recursive: true, force: true });
  }
}
