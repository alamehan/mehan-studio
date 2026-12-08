import { getCanvasSafeZoneSpec, StageRuntime } from "@mehan-studio/engine";
import type { EpisodeWordMap, SceneDocumentV1 } from "@mehan-studio/schema";
import type { StyleQualityTier } from "@mehan-studio/styles";
import * as MB from "mediabunny";
import { buildEpisodeStereoPcmAsync } from "../audio/StageAudioPlayer.js";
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
 * Renders & downloads a complete `60fps` `.mp4` (`H.264/VP9` + `-14 LUFS` stereo audio)
 * directly inside the user's browser via WebCodecs + Mediabunny (`$0` server cost, works on GitHub Pages!).
 */
export async function exportEpisodeMp4InBrowser(
  options: BrowserMp4ExportOptions,
): Promise<BrowserMp4ExportResult> {
  const { scene, wordMap, quality = "ultra", onProgress } = options;
  const fps = options.fps ?? (quality === "draft" ? 30 : 60);
  const spec = getCanvasSafeZoneSpec(scene.canvasFormat);

  // Fast 540p @ 30fps in Draft mode (<4s export!) vs full 1080p @ 60fps in Ultra HD mode
  const scale = quality === "draft" ? 0.5 : 1;
  const width = Math.round((spec.widthPx * scale) / 2) * 2;
  const height = Math.round((spec.heightPx * scale) / 2) * 2;

  const exportCanvas = document.createElement("canvas");
  exportCanvas.width = width;
  exportCanvas.height = height;

  const stage = new StageRuntime({ canvas: exportCanvas, quality });
  try {
    await ensureSceneSand3dAssetsHydrated(scene);
    stage.loadEpisode({ scene, wordMap });
    stage.resize(width, height);

    const canAvc = await MB.canEncodeVideo("avc", { width, height });
    const videoCodec = canAvc ? "avc" : "vp9";
    const canAac = await MB.canEncodeAudio("aac", { sampleRate: 48000, numberOfChannels: 2 });
    const audioCodec = canAac ? "aac" : "opus";

    const target = new MB.BufferTarget();
    const output = new MB.Output({
      format: new MB.Mp4OutputFormat(),
      target,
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

    const totalFrames = Math.max(1, Math.round(wordMap.totalDurationSec * fps));
    const expectedSamples = Math.round((totalFrames / fps) * 48000);
    const pcm = await buildEpisodeStereoPcmAsync(scene.episodeSlug, scene, wordMap, "", {
      skipColdBrowserModelDownload: quality === "draft",
    });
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
          // Yield micro-slice so UI progress bar paints smoothly
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
        }
      }
    };

    await Promise.all([feedAudio(), feedVideo()]);
    await output.finalize();
    onProgress?.(100);

    const mp4Buffer = target.buffer;
    if (!mp4Buffer) {
      throw new Error("Mediabunny BufferTarget returned empty MP4 buffer.");
    }

    const fileName = `${scene.episodeSlug}-${scene.styleId}.mp4`;
    const blob = new Blob([mp4Buffer], { type: "video/mp4" });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 10_000);

    return {
      fileName,
      byteLength: mp4Buffer.byteLength,
      durationSec: Number((totalFrames / fps).toFixed(2)),
      totalFrames,
    };
  } finally {
    stage.dispose();
  }
}
