import { getCanvasSafeZoneSpec, StageRuntime } from "@mehan-studio/engine";
import type { EpisodeWordMap, SceneDocumentV1 } from "@mehan-studio/schema";
import { brandFontsReady, getActiveBrandOverlay } from "../settings/studioSettings.js";
import { ensureStageAssets } from "../viewport/stageAssets.js";

/** The cover: one Final-quality frame of the hook (with the Brand Kit overlay), as a PNG. */
export async function renderCoverPng(scene: SceneDocumentV1, wordMap: EpisodeWordMap, atSec?: number): Promise<Blob> {
  const spec = getCanvasSafeZoneSpec(scene.canvasFormat);
  const canvas = document.createElement("canvas");
  canvas.width = spec.widthPx;
  canvas.height = spec.heightPx;
  await ensureStageAssets(scene);
  const stage = new StageRuntime({ canvas, quality: "ultra" });
  try {
    const brand = getActiveBrandOverlay(scene.episodeSlug);
    await brandFontsReady(brand);
    stage.loadEpisode({ scene, wordMap });
    stage.setBrandOverlay(brand);
    stage.resize(spec.widthPx, spec.heightPx);
    const t = atSec ?? Math.min(1.2, Math.max(0, wordMap.totalDurationSec - 0.1));
    stage.renderAt(t);
    stage.renderAt(t);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The cover could not be drawn."))), "image/png"),
    );
  } finally {
    stage.dispose();
  }
}
