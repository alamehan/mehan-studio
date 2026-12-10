import { getCanvasSafeZoneSpec, StageRuntime } from "@mehan-studio/engine";
import type { EpisodeWordMap, SceneDocumentV1 } from "@mehan-studio/schema";
import type { StyleQualityTier } from "@mehan-studio/styles";
import * as MB from "mediabunny";
import { buildEpisodeStereoPcmAsync } from "../audio/StageAudioPlayer.js";
import {
  isStaticWebStudioMode,
  studioPostBinaryChunk,
  studioPostJson,
} from "../security/studioRpcClient.js";
import { ensureSceneSand3dAssetsHydrated } from "../viewport/sand3dClientHydrator.js";

export interface BrowserMp4ExportOptions {
  scene: SceneDocumentV1;
  wordMap: EpisodeWordMap;
  quality?: StyleQualityTier;
  fps?: number;
  onProgress?: (percent0To100: number) => void;
}

export interface BrowserMp4ExportResult {
  fileName: string;
  byteLength: number;
  durationSec: number;
  totalFrames: number;
}

/**
 * Renders & downloads a complete `60fps` `.mp4` (`H.264/VP9` + `-14 LUFS` stereo audio).
 * - On `127.0.0.1` Studio server: streams random-access 2 MiB chunks straight to disk (`0 MB` MP4 buffer in tab RAM, preventing `1080p60` OOM / WebGL crashes) and triggers a native browser file download.
 * - On static `dist-web/` (GitHub Pages): muxes via `BufferTarget` and downloads directly via Blob URL.
 */
export async function exportEpisodeMp4InBrowser(
  options: BrowserMp4ExportOptions,
): Promise<BrowserMp4ExportResult> {
  const { scene, wordMap, quality = "ultra", onProgress } = options;
  const fps = options.fps ?? (quality === "draft" ? 30 : 60);
  const spec = getCanvasSafeZoneSpec(scene.canvasFormat);

  // Fast 540p @ 30fps in Draft smoke mode vs full 1080p @ 60fps in Ultra Cinema HD mode
  const scale = quality === "draft" ? 0.5 : 1;
  const width = Math.round((spec.widthPx * scale) / 2) * 2;
  const height = Math.round((spec.heightPx * scale) / 2) * 2;

  const exportCanvas = document.createElement("canvas");
  exportCanvas.width = width;
  exportCanvas.height = height;

  const stage = new StageRuntime({ canvas: exportCanvas, quality });
  try {
    await ensureSceneSand3dAssetsHydrated(scene);

    const totalFrames = Math.max(1, Math.round(wordMap.totalDurationSec * fps));
    const expectedSamples = Math.round((totalFrames / fps) * 48000);
    // Compute stereo PCM audio BEFORE loading stage so lip-sync reads real vocal RMS amplitude per frame!
    const pcm = await buildEpisodeStereoPcmAsync(scene.episodeSlug, scene, wordMap, "", {
      skipColdBrowserModelDownload: quality === "draft",
    });

    const speechRmsAt = (timeSec: number): number => {
      const center = Math.floor(timeSec * pcm.sampleRate);
      const halfWin = Math.floor(pcm.sampleRate * 0.02); // 40ms vocal envelope window
      const s0 = Math.max(0, center - halfWin);
      const s1 = Math.min(pcm.left.length, center + halfWin);
      if (s1 <= s0) return 0;
      let sumSq = 0;
      for (let i = s0; i < s1; i += 2) {
        const v = ((pcm.left[i] ?? 0) + (pcm.right[i] ?? 0)) * 0.5;
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / Math.max(1, (s1 - s0) * 0.5));
      return Math.max(0, Math.min(1, (rms - 0.015) * 4.2));
    };

    stage.loadEpisode({ scene, wordMap, speechRmsAt });
    stage.resize(width, height);

    const canAvc = await MB.canEncodeVideo("avc", { width, height });
    const videoCodec = canAvc ? "avc" : "vp9";
    const canAac = await MB.canEncodeAudio("aac", { sampleRate: 48000, numberOfChannels: 2 });
    const audioCodec = canAac ? "aac" : "opus";

    const fileName = `${scene.episodeSlug}-${scene.styleId}.mp4`;
    let streamId: string | null = null;
    if (!isStaticWebStudioMode) {
      try {
        const initRes = await studioPostJson<{ ok: boolean; streamId: string }>(
          "/__studio/api/render-stream/init",
          {},
        );
        if (initRes.ok && initRes.streamId) {
          streamId = initRes.streamId;
        }
      } catch {
        streamId = null;
      }
    }

    try {
      const bufferTarget = streamId ? null : new MB.BufferTarget();
    const streamTarget = streamId
      ? new MB.StreamTarget(
          new WritableStream({
            async write(chunk: { data: Uint8Array; position: number }) {
              await studioPostBinaryChunk("/__studio/api/render-stream/chunk", chunk.data, {
                "X-Stream-Id": streamId!,
                "X-Write-Offset": String(chunk.position),
              });
            },
          }),
          { chunked: true, chunkSize: 2 * 1024 * 1024 },
        )
      : null;

    const output = new MB.Output({
      format: new MB.Mp4OutputFormat(),
      target: (streamTarget ?? bufferTarget)!,
    });

    const canvasSource = new MB.CanvasSource(exportCanvas, {
      codec: videoCodec,
      quality: MB.QUALITY_HIGH,
      keyFrameInterval: 2,
    });
    const audioSource = new MB.AudioBufferSource({
      codec: audioCodec,
      quality: MB.QUALITY_HIGH,
    });

    output.addVideoTrack(canvasSource, { frameRate: fps });
    output.addAudioTrack(audioSource);
    await output.start();

    const offlineCtx = new OfflineAudioContext(2, expectedSamples, 48000);

    const feedAudio = async () => {
      const sliceSamples = 48000;
      const maxLen = Math.min(expectedSamples, pcm.left.length);
      for (let offset = 0; offset < maxLen; offset += sliceSamples) {
        const len = Math.min(sliceSamples, maxLen - offset);
        const buf = offlineCtx.createBuffer(2, len, 48000);
        buf.getChannelData(0).set(pcm.left.subarray(offset, offset + len));
        buf.getChannelData(1).set(pcm.right.subarray(offset, offset + len));
        await audioSource.add(buf);
      }
    };

    const feedVideo = async () => {
      for (let f = 0; f < totalFrames; f += 1) {
        stage.renderAt(f / fps);
        await canvasSource.add(f / fps, 1 / fps);
        if (f % 6 === 0 || f === totalFrames - 1) {
          onProgress?.(Math.min(99, Math.round(((f + 1) / totalFrames) * 100)));
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
        }
      }
    };

    await Promise.all([feedAudio(), feedVideo()]);
    await output.finalize();
    onProgress?.(100);

    let finalByteLength = 0;
    if (streamId) {
      const fin = await studioPostJson<{
        ok: boolean;
        byteLength: number;
        downloadUrl: string;
      }>("/__studio/api/render-stream/finalize", { streamId, fileName });
      finalByteLength = fin.byteLength;
      const a = document.createElement("a");
      a.href = fin.downloadUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } else {
      const mp4Buffer = bufferTarget?.buffer;
      if (!mp4Buffer) {
        throw new Error("Mediabunny BufferTarget returned empty MP4 buffer.");
      }
      finalByteLength = mp4Buffer.byteLength;
      const blob = new Blob([mp4Buffer], { type: "video/mp4" });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 10_000);
    }

      return {
        fileName,
        byteLength: finalByteLength,
        durationSec: Number((totalFrames / fps).toFixed(2)),
        totalFrames,
      };
    } catch (err) {
      if (streamId) {
        try {
          await studioPostJson("/__studio/api/render-stream/abort", { streamId });
        } catch {
          // Best-effort abort cleanup
        }
      }
      throw err;
    }
  } finally {
    stage.dispose();
    try {
      stage.renderer.forceContextLoss?.();
    } catch {
      // Safe cleanup
    }
  }
}
