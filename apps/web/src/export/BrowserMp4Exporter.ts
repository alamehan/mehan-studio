import {
  getCanvasSafeZoneSpec,
  IndexedDbRenderPacketStore,
  MemoryRenderPacketStore,
  type RenderPacketStore,
  runFinalRender,
  StageRuntime,
} from "@mehan-studio/engine";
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
import { ensureStageAssets } from "../viewport/stageAssets.js";
import { brandFontsReady, getActiveBrandOverlay } from "../settings/studioSettings.js";

export interface BrowserMp4ExportOptions {
  scene: SceneDocumentV1;
  wordMap: EpisodeWordMap;
  quality?: StyleQualityTier;
  fps?: number;
  onProgress?: (percent0To100: number) => void;
  /** Stops the render at the next frame; exporting the same film again resumes from there. */
  signal?: AbortSignal;
}

export interface BrowserMp4ExportResult {
  fileName: string;
  byteLength: number;
  durationSec: number;
  totalFrames: number;
  format: "mp4" | "png-zip";
  /** First frame rendered in this run; above 0 when an interrupted export was resumed. */
  resumedFromFrame: number;
  /** The file, to download it again from Result (absent when the local node streamed it). */
  blob?: Blob;
  /** Local-node download link, when the PC wrote the file. */
  downloadUrl?: string;
}

/** Final settings are the same on every device, so every device makes the same film. */
const FINAL_SUBFRAMES = 8;

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * A file in the origin-private file system, written at random offsets (the MP4 muxer patches its
 * header at the end). Keeps a long 1080p60 film out of tab memory on phones and small laptops.
 */
async function openOpfsTarget(fileName: string): Promise<{ target: MB.Target; finish: () => Promise<Blob> } | null> {
  try {
    const root = await navigator.storage.getDirectory();
    const handle = await root.getFileHandle(`export-${fileName}`, { create: true });
    if (typeof handle.createWritable !== "function") return null;
    const writable = await handle.createWritable({ keepExistingData: false });
    const stream = new WritableStream<{ data: Uint8Array; position: number }>({
      async write(chunk) {
        await writable.write({ type: "write", position: chunk.position, data: chunk.data as BufferSource });
      },
      async close() {
        await writable.close();
      },
      async abort() {
        await writable.abort();
      },
    });
    return {
      target: new MB.StreamTarget(stream, { chunked: true, chunkSize: 4 * 1024 * 1024 }),
      finish: async () => handle.getFile(),
    };
  } catch {
    return null;
  }
}

/**
 * Renders and downloads the film.
 * - Final (`ultra`): 1080p60 with sub-frame motion blur and supersampling, identical on every
 *   device; a weak device only takes longer. Draft: 540p30 without sub-frames, for quick checks.
 * - Resumable: encoded 2-second parts are kept in IndexedDB until the export succeeds, so a
 *   reload, a crash or a cancel continues where it stopped.
 * - Codec: the first this device can encode (H.264, VP9, HEVC, AV1). With none, a ZIP of PNG
 *   frames plus a WAV.
 * - Output: streamed to disk by the local Studio server, else to a private browser file, else
 *   kept in memory.
 */
export async function exportEpisodeMp4InBrowser(
  options: BrowserMp4ExportOptions,
): Promise<BrowserMp4ExportResult> {
  const { scene, wordMap, quality = "ultra", onProgress, signal } = options;
  const fps = options.fps ?? (quality === "draft" ? 30 : 60);
  const subframes = quality === "draft" ? 1 : FINAL_SUBFRAMES;
  const spec = getCanvasSafeZoneSpec(scene.canvasFormat);
  const scale = quality === "draft" ? 0.5 : 1;
  const width = Math.round((spec.widthPx * scale) / 2) * 2;
  const height = Math.round((spec.heightPx * scale) / 2) * 2;

  const exportCanvas = document.createElement("canvas");
  exportCanvas.width = width;
  exportCanvas.height = height;

  const stage = new StageRuntime({ canvas: exportCanvas, quality });
  let streamId: string | null = null;
  try {
    await ensureSceneSand3dAssetsHydrated(scene);
    await ensureStageAssets(scene);
    const totalFrames = Math.max(1, Math.round(wordMap.totalDurationSec * fps));
    const pcm = await buildEpisodeStereoPcmAsync(scene.episodeSlug, scene, wordMap, "", {
      skipColdBrowserModelDownload: quality === "draft",
    });
    const speechRmsAt = (timeSec: number): number => {
      const center = Math.floor(timeSec * pcm.sampleRate);
      const halfWin = Math.floor(pcm.sampleRate * 0.02);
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
    const brand = getActiveBrandOverlay(scene.episodeSlug);
    await brandFontsReady(brand);
    stage.loadEpisode({ scene, wordMap, speechRmsAt });
    stage.setBrandOverlay(brand);
    stage.resize(width, height);
    const brandKey = brand ? JSON.stringify({ ...brand, watermark: brand.watermark ? { ...brand.watermark, image: undefined } : undefined }) : "";

    // Identity of this render: the film, its timing, the settings and this build of the app
    // (hashed asset URLs change on every deploy), so stale parts are never mixed in.
    const renderKey = (
      await sha256Hex(
        JSON.stringify({ scene, wordMap, fps, quality, subframes, width, height, brandKey, build: import.meta.url }),
      )
    ).slice(0, 32);
    const store: RenderPacketStore = IndexedDbRenderPacketStore.isAvailable()
      ? new IndexedDbRenderPacketStore()
      : new MemoryRenderPacketStore();

    const baseName = `${scene.episodeSlug}-${scene.styleId}`;
    const fileName = `${baseName}.mp4`;
    if (!isStaticWebStudioMode) {
      try {
        const initRes = await studioPostJson<{ ok: boolean; streamId: string }>("/__studio/api/render-stream/init", {});
        if (initRes.ok && initRes.streamId) streamId = initRes.streamId;
      } catch {
        streamId = null;
      }
    }
    const opfs = streamId ? null : await openOpfsTarget(fileName);
    const bufferTarget = streamId || opfs ? null : new MB.BufferTarget();
    const zipParts: BlobPart[] = [];

    const result = await runFinalRender({
      stage,
      canvas: exportCanvas,
      fps,
      totalFrames,
      subframes,
      audio: { left: pcm.left, right: pcm.right, sampleRate: pcm.sampleRate },
      renderKey,
      store,
      ...(signal ? { signal } : {}),
      createMp4Target: () => {
        if (streamId) {
          const id = streamId;
          return new MB.StreamTarget(
            new WritableStream({
              async write(chunk: { data: Uint8Array; position: number }) {
                await studioPostBinaryChunk("/__studio/api/render-stream/chunk", chunk.data, {
                  "X-Stream-Id": id,
                  "X-Write-Offset": String(chunk.position),
                });
              },
            }),
            { chunked: true, chunkSize: 2 * 1024 * 1024 },
          );
        }
        return opfs ? opfs.target : bufferTarget!;
      },
      zipSink: (bytes) => {
        zipParts.push(bytes.slice());
      },
      onProgress: (p) => {
        const pct = p.phase === "render" ? (p.frame / p.totalFrames) * 97 : p.phase === "mux" ? 98 : 100;
        onProgress?.(Math.max(1, Math.min(100, Math.round(pct))));
      },
    });

    let byteLength = 0;
    let outName = fileName;
    let outBlob: Blob | undefined;
    let outUrl: string | undefined;
    if (result.format === "png-zip") {
      const blob = new Blob(zipParts, { type: "application/zip" });
      byteLength = blob.size;
      outName = `${baseName}-frames.zip`;
      outBlob = blob;
      downloadBlob(blob, outName);
    } else if (streamId) {
      const fin = await studioPostJson<{ ok: boolean; byteLength: number; downloadUrl: string }>(
        "/__studio/api/render-stream/finalize",
        { streamId, fileName },
      );
      streamId = null;
      byteLength = fin.byteLength;
      outUrl = fin.downloadUrl;
      const a = document.createElement("a");
      a.href = fin.downloadUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } else if (opfs) {
      const file = await opfs.finish();
      byteLength = file.size;
      outBlob = file;
      downloadBlob(file, fileName);
    } else {
      const buf = bufferTarget?.buffer;
      if (!buf) throw new Error("The MP4 muxer returned an empty file.");
      byteLength = buf.byteLength;
      outBlob = new Blob([buf], { type: "video/mp4" });
      downloadBlob(outBlob, fileName);
    }
    onProgress?.(100);
    return {
      fileName: outName,
      byteLength,
      durationSec: Number((totalFrames / fps).toFixed(2)),
      totalFrames,
      format: result.format,
      resumedFromFrame: result.resumedFromFrame,
      ...(outBlob ? { blob: outBlob } : {}),
      ...(outUrl ? { downloadUrl: outUrl } : {}),
    };
  } catch (err) {
    if (streamId) {
      try {
        await studioPostJson("/__studio/api/render-stream/abort", { streamId });
      } catch {
        // Best-effort cleanup.
      }
    }
    throw err;
  } finally {
    stage.dispose();
    try {
      stage.renderer.forceContextLoss?.();
    } catch {
      // Safe cleanup.
    }
  }
}
