import { StageRuntime } from "@mehan-studio/engine";
import { ensureStageAssets } from "../viewport/stageAssets.js";
import { type EpisodeWordMap, resolveTimeAnchor, type SceneDocumentV1 } from "@mehan-studio/schema";
import { useCallback, useEffect, useRef, useState } from "react";
import { brandFontsReady, getActiveBrandOverlay } from "../settings/studioSettings.js";

export interface ShotStill {
  keyframeId: string;
  timeSec: number;
  label: string;
  dataUrl: string;
}

/** Stills survive a tab switch: kept per film for as long as its scene document is unchanged. */
const stillsCache = new Map<string, { scene: SceneDocumentV1; stills: ShotStill[] }>();

function cachedStills(filmKey: string | null, scene: SceneDocumentV1 | null): ShotStill[] {
  if (!filmKey || !scene) return [];
  const hit = stillsCache.get(filmKey);
  return hit && hit.scene === scene ? hit.stills : [];
}

/**
 * One frame of every shot, rendered off screen with the same engine as the film (Draft quality),
 * shortly after each cut. Stills appear one by one; a new film clears them.
 */
export function useShotStills(filmKey: string | null, scene: SceneDocumentV1 | null, wordMap: EpisodeWordMap | null) {
  const [stills, setStills] = useState<ShotStill[]>(() => cachedStills(filmKey, scene));
  const [rendering, setRendering] = useState(false);
  const [total, setTotal] = useState(0);
  const runId = useRef(0);

  useEffect(() => {
    runId.current += 1;
    setStills(cachedStills(filmKey, scene));
    setRendering(false);
  }, [filmKey, scene]);

  const render = useCallback(async (): Promise<number> => {
    if (!scene || !wordMap) return 0;
    const id = ++runId.current;
    setRendering(true);
    setStills([]);
    setTotal(scene.cameraTrack.length);
    // Let the button show its busy state before the first frame.
    await new Promise((r) => window.setTimeout(r, 16));
    try {
      const portrait = scene.canvasFormat === "9:16";
      const square = scene.canvasFormat === "1:1";
      const w = portrait ? 320 : square ? 400 : 512;
      const h = portrait ? 568 : square ? 400 : 288;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      await ensureStageAssets(scene);
      const runtime = new StageRuntime({ canvas, quality: "draft" });
      const captured: ShotStill[] = [];
      try {
        const brand = getActiveBrandOverlay(scene.episodeSlug);
        await brandFontsReady(brand);
        runtime.loadEpisode({ scene, wordMap });
        runtime.setBrandOverlay(brand);
        runtime.resize(w, h);
        for (const kf of scene.cameraTrack) {
          if (id !== runId.current) return captured.length;
          const t = Math.min(Math.max(0, wordMap.totalDurationSec - 0.1), resolveTimeAnchor(kf.at, wordMap).sec + 0.45);
          runtime.renderAt(t);
          captured.push({
            keyframeId: kf.id,
            timeSec: t,
            label: kf.framing.kind === "preset" ? `${kf.framing.shot.replace(/_/g, " ")} · ${kf.framing.subjectId}` : `${kf.framing.fovDeg}°`,
            dataUrl: canvas.toDataURL("image/jpeg", 0.84),
          });
          setStills([...captured]);
          await new Promise((r) => window.setTimeout(r, 0));
        }
      } finally {
        runtime.dispose();
      }
      if (filmKey) stillsCache.set(filmKey, { scene, stills: captured });
      return captured.length;
    } finally {
      if (id === runId.current) setRendering(false);
    }
  }, [filmKey, scene, wordMap]);

  return { stills, rendering, total, render };
}
