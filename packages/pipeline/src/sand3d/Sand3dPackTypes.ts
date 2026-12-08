import type { CatalogPropEntry } from "@mehan-studio/assets-core";
import type { Sand3dDatasetShortId } from "./Sand3dHubClient.js";

export interface Sand3dPackEntryMeta {
  catalogEntry: CatalogPropEntry;
  dataset: Sand3dDatasetShortId;
  entryId: string;
  family: string;
  usdaPath: string;
  usdaBytes: number;
  triangleCount: number;
  nJoints: number;
  offset: number;
  compLength: number;
  rawGlbLength: number;
}

export interface Sand3dPackTocV1 {
  schemaVersion: 1;
  shardIndex: number;
  shardId: string;
  createdAtIso: string;
  totalRawGlbBytes: number;
  totalCompGlbBytes: number;
  entries: Sand3dPackEntryMeta[];
}

export interface Sand3dPackShardSummary {
  shardId: string;
  shardIndex: number;
  fileName: string;
  assetCount: number;
  fileSizeBytes: number;
  totalRawGlbBytes: number;
}

export interface Sand3dPackVaultStats {
  packsDir: string;
  shardCount: number;
  totalAssets: number;
  totalPackBytes: number;
  totalRawGlbBytes: number;
  shards: Sand3dPackShardSummary[];
}

const DATASET_SHORT_TAG: Record<string, string> = {
  "sand3d-articraft": "art",
  "sand3d-simready": "sim",
  "sand3d-objaverse": "obj",
  "sand3d-nature": "nat",
  "sand3d-automate": "aut",
  "sand3d-cad": "cad",
};

function fnv1aHex8(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/**
 * Produces a human-readable, collision-free catalog ID (`/^[a-z0-9-]+$/`)
 * for up to 100,000+ packed Sand3D shard entries.
 */
export function sanitizeSand3dShardAssetId(
  dataset: string,
  entryId: string,
  title?: string,
): string {
  const dsTag = DATASET_SHORT_TAG[dataset] ?? "ext";
  const hash8 = fnv1aHex8(`${dataset}:${entryId}`);
  const readableRaw = (title?.trim() || entryId)
    .toLowerCase()
    .replace(/^(articraft|simready|objaverse|nature|automate|zero-to-cad)[-_]+/i, "")
    .replace(/^rec[-_]+/i, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 28)
    .replace(/-+$/g, "");
  return `s3d-${dsTag}-${readableRaw || "item"}-${hash8}`;
}
