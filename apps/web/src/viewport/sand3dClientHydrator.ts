import { hydrateScultaProps } from "@mehan-studio/pipeline/browser";
import { browserScultaCompilerOrNull } from "./scultaBrowser.js";
import { type CatalogPropEntry, registerCustomCatalogProps } from "@mehan-studio/assets-core";
import {
  hasRegisteredGlbAsset,
  registerExternalGlbBytes,
  resolveSand3dRuntimeAssetId,
} from "@mehan-studio/engine";
import type { SceneDocumentV1 } from "@mehan-studio/schema";
import { studioGetJson, studioPostJson } from "../security/studioRpcClient.js";

const inflightHydrations = new Map<string, Promise<boolean>>();
const failedHydrations = new Set<string>();

function decodeBase64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export interface Sand3dResolveApiResponse {
  ok: boolean;
  runtimeAssetId: string;
  requestedRuntimeId?: string;
  glbBase64: string;
  proxyGlbBase64?: string;
  dimensions?: [number, number, number];
  triangleCount?: number;
  joints?: Array<{ id: string; type: "revolute" | "prismatic" }>;
  attribution?: {
    runtimeAssetId: string;
    dataset: string;
    entryId: string;
    title: string;
    license: "CC-BY-4.0";
    citation: string;
    sourceUrl: string;
  };
}

export async function hydrateSingleSand3dSource(source: {
  query: string;
  dataset?: string;
  entryId?: string;
  usdaPath?: string;
}): Promise<Sand3dResolveApiResponse | null> {
  const runtimeId = resolveSand3dRuntimeAssetId(source);
  if (failedHydrations.has(runtimeId)) return null;

  try {
    const res = await studioPostJson<Sand3dResolveApiResponse>("/__studio/api/sand3d/resolve", {
      query: source.query,
      dataset: source.dataset,
      entryId: source.entryId,
      usdaPath: source.usdaPath,
    });
    if (!res.ok || !res.glbBase64) {
      failedHydrations.add(runtimeId);
      return null;
    }
    const bytes = decodeBase64ToBytes(res.glbBase64);
    const proxyBytes = res.proxyGlbBase64 ? decodeBase64ToBytes(res.proxyGlbBase64) : undefined;
    registerExternalGlbBytes(runtimeId, bytes, proxyBytes);
    if (res.runtimeAssetId && res.runtimeAssetId !== runtimeId) {
      registerExternalGlbBytes(res.runtimeAssetId, bytes, proxyBytes);
    }
    return res;
  } catch {
    failedHydrations.add(runtimeId);
    return null;
  }
}

export async function hydrateSingleLocalBankAsset(assetId: string): Promise<boolean> {
  if (hasRegisteredGlbAsset(assetId) || failedHydrations.has(assetId)) {
    return hasRegisteredGlbAsset(assetId);
  }
  try {
    const res = await studioGetJson<{
      ok: boolean;
      id: string;
      glbBase64: string;
      proxyGlbBase64?: string;
      catalogEntry?: CatalogPropEntry;
    }>(`/__studio/api/asset-bank/glb?id=${encodeURIComponent(assetId)}`);
    if (!res.ok || !res.glbBase64) {
      failedHydrations.add(assetId);
      return false;
    }
    if (res.catalogEntry) {
      registerCustomCatalogProps([res.catalogEntry]);
    }
    const proxyBytes = res.proxyGlbBase64 ? decodeBase64ToBytes(res.proxyGlbBase64) : undefined;
    registerExternalGlbBytes(assetId, decodeBase64ToBytes(res.glbBase64), proxyBytes);
    return true;
  } catch {
    failedHydrations.add(assetId);
    return false;
  }
}

/**
 * Ensures all `prop.source.type === "sand3d"` assets and user-pinned `custom-library/asset-bank/`
 * (`bank-*`) catalog assets referenced in `scene` are registered synchronously in `ArticulatedGlb`.
 * Returns `true` if at least one new `.glb` asset was registered during this pass.
 */
export async function ensureSceneSand3dAssetsHydrated(scene: SceneDocumentV1): Promise<boolean> {
  // The AI's own models (Sculta) compile on this device; a script that fails was already
  // reported when the film was built, and its stand-in stays.
  let sculpted = false;
  if (sceneHasSculpts(scene)) {
    const compile = await browserScultaCompilerOrNull();
    if (compile) sculpted = (await hydrateScultaProps(scene, compile)).compiled > 0;
  }
  const fetched = await ensureSand3dAndBankAssets(scene);
  return sculpted || fetched;
}

export function sceneHasSculpts(scene: SceneDocumentV1): boolean {
  return [...scene.props, ...scene.scenes.flatMap((s) => s.props)].some((p) => p.source.type === "sculta");
}

async function ensureSand3dAndBankAssets(scene: SceneDocumentV1): Promise<boolean> {
  const allProps = [...scene.props, ...scene.scenes.flatMap((s) => s.props)];
  const pendingSources =
    scene.assetPolicy === "local_only"
      ? []
      : allProps
          .map((p) => p.source)
          .filter((s): s is Extract<typeof s, { type: "sand3d" }> => s.type === "sand3d")
          .filter((s) => {
            const id = resolveSand3dRuntimeAssetId(s);
            return !hasRegisteredGlbAsset(id) && !failedHydrations.has(id);
          });

  const castBankIds = scene.cast
    .filter(
      (c) =>
        (c.rigStyle === "custom_glb" && Boolean(c.assetId)) ||
        c.rigStyle === "alamehan" ||
        c.rigStyle === "alamehan_npc",
    )
    .map(
      (c) =>
        c.assetId ??
        (c.rigStyle === "alamehan_npc" ? "bank-alamehan-npc" : "bank-alamehan-character"),
    );

  const pendingBankIds = Array.from(
    new Set([
      ...castBankIds.filter((id) => !hasRegisteredGlbAsset(id) && !failedHydrations.has(id)),
      ...allProps
        .map((p) => p.source)
        .filter((s): s is Extract<typeof s, { type: "catalog" }> => s.type === "catalog")
        .map((s) => s.assetId)
        .filter((id) => !hasRegisteredGlbAsset(id) && !failedHydrations.has(id)),
    ]),
  );

  if (pendingSources.length === 0 && pendingBankIds.length === 0) return false;

  const tasks: Array<Promise<boolean>> = pendingSources.map((src) => {
    const runtimeId = resolveSand3dRuntimeAssetId(src);
    const existing = inflightHydrations.get(runtimeId);
    if (existing) return existing;

    const p = hydrateSingleSand3dSource(src)
      .then((res) => Boolean(res))
      .finally(() => {
        inflightHydrations.delete(runtimeId);
      });
    inflightHydrations.set(runtimeId, p);
    return p;
  });

  for (const bankId of pendingBankIds) {
    const existing = inflightHydrations.get(bankId);
    if (existing) {
      tasks.push(existing);
      continue;
    }
    const p = hydrateSingleLocalBankAsset(bankId).finally(() => {
      inflightHydrations.delete(bankId);
    });
    inflightHydrations.set(bankId, p);
    tasks.push(p);
  }

  const outcomes = await Promise.all(tasks);
  return outcomes.some(Boolean);
}
