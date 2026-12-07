import {
  hasRegisteredGlbAsset,
  registerExternalGlbBytes,
  resolveSand3dRuntimeAssetId,
} from "@mehan-studio/engine";
import type { SceneDocumentV1 } from "@mehan-studio/schema";
import { studioPostJson } from "../security/studioRpcClient.js";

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
    registerExternalGlbBytes(runtimeId, bytes);
    if (res.runtimeAssetId && res.runtimeAssetId !== runtimeId) {
      registerExternalGlbBytes(res.runtimeAssetId, bytes);
    }
    return res;
  } catch {
    failedHydrations.add(runtimeId);
    return null;
  }
}

/**
 * Ensures all `prop.source.type === "sand3d"` assets referenced in `scene` are downloaded,
 * converted from `#usda 1.0 -> .glb`, and registered synchronously in `ArticulatedGlb`.
 * Returns `true` if at least one new `.glb` asset was registered during this pass.
 */
export async function ensureSceneSand3dAssetsHydrated(
  scene: SceneDocumentV1,
): Promise<boolean> {
  const allProps = [...scene.props, ...scene.scenes.flatMap((s) => s.props)];
  const pendingSources = allProps
    .map((p) => p.source)
    .filter((s): s is Extract<typeof s, { type: "sand3d" }> => s.type === "sand3d")
    .filter((s) => {
      const id = resolveSand3dRuntimeAssetId(s);
      return !hasRegisteredGlbAsset(id) && !failedHydrations.has(id);
    });

  if (pendingSources.length === 0) return false;

  const tasks = pendingSources.map((src) => {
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

  const outcomes = await Promise.all(tasks);
  return outcomes.some(Boolean);
}
