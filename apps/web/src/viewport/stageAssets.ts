import { ensureCatalogGlbLibrary, isCatalogGlbLibraryReady } from "@mehan-studio/engine";
import type { SceneDocumentV1 } from "@mehan-studio/schema";

/**
 * What a stage needs before it draws a film: the catalog's models and, when the film names one,
 * the Noun Kit (`kit-*` models, built on demand from their recipes). Both load after the first
 * paint, so neither weighs on the initial download.
 */
let nounKitReady = false;
let nounKitPending: Promise<void> | null = null;

function usesNounKit(scene: SceneDocumentV1): boolean {
  return [...scene.props, ...scene.scenes.flatMap((a) => a.props)].some(
    (p) => p.source.type === "catalog" && p.source.assetId.startsWith("kit-"),
  );
}

export function stageAssetsReady(scene: SceneDocumentV1): boolean {
  return isCatalogGlbLibraryReady() && (nounKitReady || !usesNounKit(scene));
}

export async function ensureStageAssets(scene: SceneDocumentV1): Promise<void> {
  const jobs: Promise<void>[] = [ensureCatalogGlbLibrary()];
  if (!nounKitReady && usesNounKit(scene)) {
    nounKitPending ??= import("@mehan-studio/pipeline").then((m) => {
      m.installNounKit();
      nounKitReady = true;
    });
    jobs.push(nounKitPending);
  }
  await Promise.all(jobs);
}
