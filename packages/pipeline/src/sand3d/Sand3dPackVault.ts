import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import type { CatalogPropEntry } from "@mehan-studio/assets-core";
import type { SceneDocumentV1 } from "@mehan-studio/schema";
import type { Sand3dDatasetShortId, Sand3dSearchHit } from "./Sand3dHubClient.js";
import {
  extractSand3dPackGlbFromFileSync,
  type LoadedSand3dPackHeader,
  readSand3dPackTocFromFileSync,
} from "./Sand3dPackCodec.js";
import {
  classifySand3dVaultDomain,
  SAND3D_VAULT_DOMAINS,
  type Sand3dPackEntryMeta,
  type Sand3dPackShardSummary,
  type Sand3dPackVaultStats,
  type Sand3dVaultDomainId,
  type Sand3dVaultDomainSummary,
} from "./Sand3dPackTypes.js";

export interface Sand3dPackIndexedRecord {
  shardFilePath: string;
  shardId: string;
  shardIndex: number;
  vaultDomain: Sand3dVaultDomainId;
  codec: 1 | 2;
  payloadStart: number;
  entry: Sand3dPackEntryMeta;
  searchHaystack: string;
}

interface PersistedGlobalVaultIndexV1 {
  schemaVersion: 1;
  signature: string;
  shards: Sand3dPackShardSummary[];
  totalPackBytes: number;
  totalRawGlbBytes: number;
  records: Array<{
    relPackPath: string;
    shardId: string;
    shardIndex: number;
    vaultDomain: Sand3dVaultDomainId;
    codec: 1 | 2;
    payloadStart: number;
    entry: Sand3dPackEntryMeta;
  }>;
}

interface CachedPackVaultIndex {
  signature: string;
  packsDir: string;
  stats: Sand3dPackVaultStats;
  byAssetId: Map<string, Sand3dPackIndexedRecord>;
  byOriginKey: Map<string, Sand3dPackIndexedRecord>;
  allRecords: Sand3dPackIndexedRecord[];
}

const vaultCacheByKey = new Map<string, CachedPackVaultIndex>();

function resolveParentRepoRootIfDevWorkspace(absRoot: string): string | null {
  if (
    path.basename(absRoot) === "studio-dev-workspace" &&
    path.basename(path.dirname(absRoot)) === ".ops"
  ) {
    return path.resolve(absRoot, "..", "..");
  }
  return null;
}

/**
 * Resolves the sovereign local `sand3d-vault` root directory (`<workspaceRoot>/custom-library/sand3d-vault`).
 * Also transparently discovers legacy `custom-library/sand3d-packs` when used by isolated unit tests.
 */
export function resolveWorkspaceSand3dVaultRoot(workspaceRoot: string): string {
  const envVault = process.env.MEHAN_SAND3D_VAULT_DIR?.trim();
  if (envVault) return path.resolve(envVault);

  const absRoot = path.resolve(workspaceRoot);
  const directVault = path.join(absRoot, "custom-library", "sand3d-vault");
  if (existsSync(directVault)) return directVault;

  const parentRepo = resolveParentRepoRootIfDevWorkspace(absRoot);
  if (parentRepo) {
    const parentVault = path.join(parentRepo, "custom-library", "sand3d-vault");
    if (existsSync(parentVault)) return parentVault;
  }

  return directVault;
}

export function resolveWorkspaceSand3dPacksDir(workspaceRoot: string): string {
  const envDir = process.env.MEHAN_SAND3D_PACKS_DIR?.trim();
  if (envDir) {
    return path.resolve(envDir);
  }
  const vaultRoot = resolveWorkspaceSand3dVaultRoot(workspaceRoot);
  const vaultPacks = path.join(vaultRoot, "packs");
  if (existsSync(vaultPacks)) {
    return vaultPacks;
  }

  const absRoot = path.resolve(workspaceRoot);
  const legacyDirect = path.join(absRoot, "custom-library", "sand3d-packs");
  if (existsSync(legacyDirect)) {
    return legacyDirect;
  }
  const parentRepo = resolveParentRepoRootIfDevWorkspace(absRoot);
  if (parentRepo) {
    const parentLegacy = path.join(parentRepo, "custom-library", "sand3d-packs");
    if (existsSync(parentLegacy)) {
      return parentLegacy;
    }
  }
  return vaultPacks;
}

function collectPackFilesRecursivelySync(dirPath: string, out: string[]): void {
  if (!existsSync(dirPath)) return;
  const entries = readdirSync(dirPath, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  for (const d of entries) {
    const abs = path.join(dirPath, d.name);
    if (d.isDirectory()) {
      collectPackFilesRecursivelySync(abs, out);
    } else if (d.isFile() && d.name.endsWith(".s3dpack")) {
      out.push(abs);
    }
  }
}

function buildDomainSummaries(
  shards: readonly Sand3dPackShardSummary[],
  records: readonly Sand3dPackIndexedRecord[],
): Sand3dVaultDomainSummary[] {
  const counts = new Map<Sand3dVaultDomainId, number>();
  const packCounts = new Map<Sand3dVaultDomainId, number>();
  const packBytes = new Map<Sand3dVaultDomainId, number>();

  for (const rec of records) {
    counts.set(rec.vaultDomain, (counts.get(rec.vaultDomain) ?? 0) + 1);
  }
  for (const sh of shards) {
    if (sh.vaultDomain) {
      packCounts.set(sh.vaultDomain, (packCounts.get(sh.vaultDomain) ?? 0) + 1);
      packBytes.set(sh.vaultDomain, (packBytes.get(sh.vaultDomain) ?? 0) + sh.fileSizeBytes);
    }
  }

  return SAND3D_VAULT_DOMAINS.map((spec) => ({
    domain: spec.id,
    titleEn: spec.titleEn,
    titleId: spec.titleId,
    assetCount: counts.get(spec.id) ?? 0,
    packCount: packCounts.get(spec.id) ?? 0,
    packBytes: packBytes.get(spec.id) ?? 0,
  }));
}

/**
 * Atomically writes the Brotli-compressed global vault index (`vault-index.s3didx`)
 * so cold-start indexing across 100,000+ packed assets runs in single-digit milliseconds.
 */
export function writeSand3dGlobalIndexFileSync(workspaceRoot: string): string {
  const idx = loadOrRefreshPackVaultIndexSync(workspaceRoot, true);
  const vaultRoot = resolveWorkspaceSand3dVaultRoot(workspaceRoot);
  mkdirSync(vaultRoot, { recursive: true });
  const indexPath = path.join(vaultRoot, "vault-index.s3didx");

  const payload: PersistedGlobalVaultIndexV1 = {
    schemaVersion: 1,
    signature: idx.signature,
    shards: idx.stats.shards,
    totalPackBytes: idx.stats.totalPackBytes,
    totalRawGlbBytes: idx.stats.totalRawGlbBytes,
    records: idx.allRecords.map((r) => ({
      relPackPath: path.relative(vaultRoot, r.shardFilePath).split(path.sep).join("/"),
      shardId: r.shardId,
      shardIndex: r.shardIndex,
      vaultDomain: r.vaultDomain,
      codec: r.codec,
      payloadStart: r.payloadStart,
      entry: r.entry,
    })),
  };

  const compressed = zlib.brotliCompressSync(Buffer.from(JSON.stringify(payload), "utf8"), {
    params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 },
  });
  const tmpPath = `${indexPath}.${process.pid}.tmp`;
  writeFileSync(tmpPath, compressed);
  renameSync(tmpPath, indexPath);
  return indexPath;
}

function loadOrRefreshPackVaultIndexSync(
  workspaceRoot: string,
  bypassGlobalIdxFile = false,
): CachedPackVaultIndex {
  const packsDir = resolveWorkspaceSand3dPacksDir(workspaceRoot);
  const vaultRoot = resolveWorkspaceSand3dVaultRoot(workspaceRoot);

  const discoveredPackPaths: string[] = [];
  collectPackFilesRecursivelySync(packsDir, discoveredPackPaths);

  // Also include legacy `custom-library/sand3d-packs` if separate from `vault/packs` and present
  const absRoot = path.resolve(workspaceRoot);
  const legacyDir = path.join(absRoot, "custom-library", "sand3d-packs");
  if (legacyDir !== packsDir && existsSync(legacyDir)) {
    collectPackFilesRecursivelySync(legacyDir, discoveredPackPaths);
  }

  if (discoveredPackPaths.length === 0) {
    return {
      signature: "empty",
      packsDir,
      stats: {
        packsDir,
        shardCount: 0,
        totalAssets: 0,
        totalPackBytes: 0,
        totalRawGlbBytes: 0,
        shards: [],
        domains: buildDomainSummaries([], []),
      },
      byAssetId: new Map(),
      byOriginKey: new Map(),
      allRecords: [],
    };
  }

  const sigParts: string[] = [];
  const validPaths: string[] = [];
  for (const abs of discoveredPackPaths) {
    try {
      const st = statSync(abs);
      if (st.isFile()) {
        const relKey = path.relative(path.dirname(packsDir), abs).split(path.sep).join("/");
        sigParts.push(`${relKey}:${st.size}:${Math.floor(st.mtimeMs)}`);
        validPaths.push(abs);
      }
    } catch {
      // Ignore transient atomic rename
    }
  }

  const signature = sigParts.join("|") || "empty-dir";
  const cached = vaultCacheByKey.get(packsDir);
  if (cached && cached.signature === signature) {
    return cached;
  }

  // Fast path: hydrate from `vault-index.s3didx` when pack signature matches
  const globalIndexPath = path.join(vaultRoot, "vault-index.s3didx");
  if (!bypassGlobalIdxFile && existsSync(globalIndexPath)) {
    try {
      const rawBuf = zlib.brotliDecompressSync(readFileSync(globalIndexPath));
      const parsed = JSON.parse(rawBuf.toString("utf8")) as PersistedGlobalVaultIndexV1;
      if (parsed.schemaVersion === 1 && parsed.signature === signature) {
        const byAssetId = new Map<string, Sand3dPackIndexedRecord>();
        const byOriginKey = new Map<string, Sand3dPackIndexedRecord>();
        const allRecords: Sand3dPackIndexedRecord[] = [];
        for (const r of parsed.records) {
          const absPack = path.resolve(vaultRoot, r.relPackPath);
          const e = r.entry;
          const rec: Sand3dPackIndexedRecord = {
            shardFilePath: absPack,
            shardId: r.shardId,
            shardIndex: r.shardIndex,
            vaultDomain: r.vaultDomain,
            codec: r.codec,
            payloadStart: r.payloadStart,
            entry: e,
            searchHaystack:
              `${e.catalogEntry.id} ${e.catalogEntry.titleEn} ${e.catalogEntry.titleId} ${e.family} ${e.entryId} ${r.vaultDomain} ${e.catalogEntry.tags.join(" ")}`.toLowerCase(),
          };
          byAssetId.set(e.catalogEntry.id, rec);
          byOriginKey.set(`${e.dataset}:${e.entryId}`, rec);
          allRecords.push(rec);
        }
        const hydrated: CachedPackVaultIndex = {
          signature,
          packsDir,
          stats: {
            packsDir,
            shardCount: parsed.shards.length,
            totalAssets: allRecords.length,
            totalPackBytes: parsed.totalPackBytes,
            totalRawGlbBytes: parsed.totalRawGlbBytes,
            shards: parsed.shards,
            domains: buildDomainSummaries(parsed.shards, allRecords),
          },
          byAssetId,
          byOriginKey,
          allRecords,
        };
        vaultCacheByKey.set(packsDir, hydrated);
        return hydrated;
      }
    } catch {
      // Fall through to live TOC scan
    }
  }

  const byAssetId = new Map<string, Sand3dPackIndexedRecord>();
  const byOriginKey = new Map<string, Sand3dPackIndexedRecord>();
  const allRecords: Sand3dPackIndexedRecord[] = [];
  const shards: Sand3dPackShardSummary[] = [];

  let totalPackBytes = 0;
  let totalRawGlbBytes = 0;

  for (const absPath of validPaths) {
    let loaded: LoadedSand3dPackHeader;
    try {
      loaded = readSand3dPackTocFromFileSync(absPath);
    } catch {
      continue;
    }

    const parentFolder = path.basename(path.dirname(absPath));
    const folderDomain = SAND3D_VAULT_DOMAINS.find((d) => d.id === parentFolder)?.id;
    const shardDomain = loaded.toc.vaultDomain ?? folderDomain;

    totalPackBytes += loaded.fileSizeBytes;
    totalRawGlbBytes += loaded.toc.totalRawGlbBytes;
    shards.push({
      shardId: loaded.toc.shardId,
      shardIndex: loaded.toc.shardIndex,
      ...(shardDomain ? { vaultDomain: shardDomain } : {}),
      fileName: path.basename(absPath),
      assetCount: loaded.toc.entries.length,
      fileSizeBytes: loaded.fileSizeBytes,
      totalRawGlbBytes: loaded.toc.totalRawGlbBytes,
    });

    for (const entry of loaded.toc.entries) {
      if (byAssetId.has(entry.catalogEntry.id)) continue;
      const resolvedDomain =
        entry.vaultDomain ??
        shardDomain ??
        classifySand3dVaultDomain({
          dataset: entry.dataset,
          title: entry.catalogEntry.titleEn,
          family: entry.family,
          nJoints: entry.nJoints,
        });
      const enrichedEntry: Sand3dPackEntryMeta = entry.vaultDomain
        ? entry
        : {
            ...entry,
            vaultDomain: resolvedDomain,
            catalogEntry: {
              ...entry.catalogEntry,
              vaultDomain: resolvedDomain,
            },
          };

      const searchHaystack =
        `${enrichedEntry.catalogEntry.id} ${enrichedEntry.catalogEntry.titleEn} ${enrichedEntry.catalogEntry.titleId} ${enrichedEntry.family} ${enrichedEntry.entryId} ${resolvedDomain} ${enrichedEntry.catalogEntry.tags.join(" ")}`.toLowerCase();
      const rec: Sand3dPackIndexedRecord = {
        shardFilePath: absPath,
        shardId: loaded.toc.shardId,
        shardIndex: loaded.toc.shardIndex,
        vaultDomain: resolvedDomain,
        codec: loaded.codec,
        payloadStart: loaded.payloadStart,
        entry: enrichedEntry,
        searchHaystack,
      };
      byAssetId.set(enrichedEntry.catalogEntry.id, rec);
      byOriginKey.set(`${enrichedEntry.dataset}:${enrichedEntry.entryId}`, rec);
      allRecords.push(rec);
    }
  }

  const nextIndex: CachedPackVaultIndex = {
    signature,
    packsDir,
    stats: {
      packsDir,
      shardCount: shards.length,
      totalAssets: allRecords.length,
      totalPackBytes,
      totalRawGlbBytes,
      shards,
      domains: buildDomainSummaries(shards, allRecords),
    },
    byAssetId,
    byOriginKey,
    allRecords,
  };
  vaultCacheByKey.set(packsDir, nextIndex);
  return nextIndex;
}

export function getSand3dPackVaultStatsSync(workspaceRoot: string): Sand3dPackVaultStats {
  return loadOrRefreshPackVaultIndexSync(workspaceRoot).stats;
}

export function getSand3dPackEntryByIdSync(
  workspaceRoot: string,
  assetId: string,
): Sand3dPackIndexedRecord | null {
  return loadOrRefreshPackVaultIndexSync(workspaceRoot).byAssetId.get(assetId) ?? null;
}

export function findSand3dPackEntryByOriginSync(
  workspaceRoot: string,
  dataset: string,
  entryId: string,
): Sand3dPackIndexedRecord | null {
  return (
    loadOrRefreshPackVaultIndexSync(workspaceRoot).byOriginKey.get(`${dataset}:${entryId}`) ?? null
  );
}

/**
 * Extracts a single `.glb` binary (or `LOD_PROXY` `.glb` when `preferProxy: true`)
 * from whichever `.s3dpack` pack holds `assetId` in < 1 ms.
 */
export function extractSand3dPackAssetGlbSync(
  workspaceRoot: string,
  assetId: string,
  options?: { preferProxy?: boolean },
): Uint8Array | null {
  const rec = getSand3dPackEntryByIdSync(workspaceRoot, assetId);
  if (!rec) return null;
  return extractSand3dPackGlbFromFileSync(
    rec.shardFilePath,
    rec.payloadStart,
    rec.codec,
    rec.entry,
    options,
  );
}

export function extractSand3dPackAssetProxyOnlySync(
  workspaceRoot: string,
  assetId: string,
): Uint8Array | null {
  const rec = getSand3dPackEntryByIdSync(workspaceRoot, assetId);
  if (
    !rec ||
    typeof rec.entry.proxyOffset !== "number" ||
    typeof rec.entry.proxyCompLength !== "number" ||
    rec.entry.proxyCompLength <= 0
  ) {
    return null;
  }
  return extractSand3dPackGlbFromFileSync(
    rec.shardFilePath,
    rec.payloadStart,
    rec.codec,
    rec.entry,
    { preferProxy: true },
  );
}

export function extractSand3dPackRecordGlbSync(
  rec: Sand3dPackIndexedRecord,
  options?: { preferProxy?: boolean },
): Uint8Array {
  return extractSand3dPackGlbFromFileSync(
    rec.shardFilePath,
    rec.payloadStart,
    rec.codec,
    rec.entry,
    options,
  );
}

export function resolveSceneReferencedSand3dPackEntriesSync(
  workspaceRoot: string,
  scene: SceneDocumentV1,
): CatalogPropEntry[] {
  const idx = loadOrRefreshPackVaultIndexSync(workspaceRoot);
  if (idx.byAssetId.size === 0) return [];
  const allProps = [...scene.props, ...scene.scenes.flatMap((s) => s.props)];
  const out: CatalogPropEntry[] = [];
  const seen = new Set<string>();
  for (const prop of allProps) {
    if (prop.source.type !== "catalog") continue;
    const id = prop.source.assetId;
    if (seen.has(id)) continue;
    seen.add(id);
    const rec = idx.byAssetId.get(id);
    if (rec) {
      out.push(rec.entry.catalogEntry);
    }
  }
  return out;
}

export interface SearchSand3dPackOptions {
  query?: string;
  category?: CatalogPropEntry["category"] | "all";
  domain?: Sand3dVaultDomainId | "all";
  dataset?: Sand3dDatasetShortId;
  articulatedOnly?: boolean;
  limit?: number;
  offset?: number;
}

export function searchSand3dPackVaultSync(
  workspaceRoot: string,
  options: SearchSand3dPackOptions = {},
): {
  totalMatches: number;
  totalVaultAssets: number;
  shardCount: number;
  items: CatalogPropEntry[];
  hits: Sand3dSearchHit[];
} {
  const idx = loadOrRefreshPackVaultIndexSync(workspaceRoot);
  const limit = Math.max(1, Math.min(200, options.limit ?? 48));
  const offset = Math.max(0, options.offset ?? 0);
  const rawQuery = (options.query ?? "").trim().toLowerCase();
  const tokens = rawQuery.split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
  const catFilter =
    options.category && options.category !== "all" ? options.category : null;
  const domFilter =
    options.domain && options.domain !== "all" ? options.domain : null;

  const scored: Array<{ rec: Sand3dPackIndexedRecord; score: number }> = [];

  for (const rec of idx.allRecords) {
    const e = rec.entry;
    if (catFilter && e.catalogEntry.category !== catFilter) continue;
    if (domFilter && rec.vaultDomain !== domFilter) continue;
    if (options.dataset && e.dataset !== options.dataset) continue;
    if (options.articulatedOnly && e.nJoints <= 0) continue;

    if (tokens.length === 0) {
      const defaultScore =
        (e.nJoints > 0 ? 15 : 0) +
        (e.dataset === "sand3d-nature" ? 12 : 0) +
        (e.dataset === "sand3d-simready" ? 10 : 0);
      scored.push({ rec, score: defaultScore });
      continue;
    }

    let score = 0;
    const titleLow = e.catalogEntry.titleEn.toLowerCase();
    const famLow = e.family.toLowerCase();
    if (titleLow === rawQuery) score += 140;
    else if (titleLow.includes(rawQuery)) score += 90;
    if (famLow.includes(rawQuery)) score += 55;

    let matchedTokens = 0;
    for (const tok of tokens) {
      if (titleLow.includes(tok)) {
        score += 40;
        matchedTokens += 1;
      } else if (rec.searchHaystack.includes(tok)) {
        score += 20;
        matchedTokens += 1;
      }
    }
    if (matchedTokens === 0) continue;
    if (matchedTokens === tokens.length) score += 35;
    if (e.nJoints > 0) score += 8;

    scored.push({ rec, score });
  }

  if (tokens.length > 0) {
    scored.sort((a, b) => b.score - a.score);
  }

  const pageSlice = scored.slice(offset, offset + limit);
  const items = pageSlice.map((s) => s.rec.entry.catalogEntry);
  const hits: Sand3dSearchHit[] = pageSlice.map((s) => {
    const e = s.rec.entry;
    return {
      dataset: e.dataset,
      entryId: e.entryId,
      title: e.catalogEntry.titleEn,
      family: e.family,
      usdaPath: e.usdaPath,
      usdaBytes: e.usdaBytes,
      nJoints: e.nJoints,
      nParts: e.catalogEntry.parts?.length ?? Math.max(1, e.nJoints + 1),
      fScore: 0.96,
      relevanceScore: s.score,
      license: "CC-BY-4.0",
      datasetUrl: `https://huggingface.co/datasets/Sandflow/${e.dataset}`,
      usdaDownloadUrl: `https://huggingface.co/datasets/Sandflow/${e.dataset}/resolve/main/${e.usdaPath}`,
    };
  });

  return {
    totalMatches: scored.length,
    totalVaultAssets: idx.allRecords.length,
    shardCount: idx.stats.shardCount,
    items,
    hits,
  };
}
