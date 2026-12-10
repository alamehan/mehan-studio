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
import { isRelevantSand3dTitle } from "./Sand3dRelevance.js";
import {
  buildCatalogEntryFromCompiledMeta,
  compileSand3dProgramOffline,
  isLocalSand3dCompilerAvailableSync,
  persistBakedItemToDomainPackSync,
  readSand3dDnaBlockSync,
} from "./Sand3dLocalCompilerBridge.js";
import {
  extractSand3dPackGlbFromFileSync,
  type LoadedSand3dPackHeader,
  readSand3dPackTocFromFileSync,
} from "./Sand3dPackCodec.js";
import {
  classifySand3dVaultDomain,
  mapSand3dDomainToCatalogCategory,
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

/**
 * Compact sovereign DNA catalog tuple stored inside `dna-catalog.s3dcat`:
 * [0:assetId, 1:dsIdx, 2:entryId, 3:domIdx, 4:stageRoleBit, 5:nJoints, 6:fScore100,
 *  7:usdaKB, 8:dnaOffset, 9:dnaCompLen, 10:title, 11:tagsStr, 12:attribution]
 */
type RawDnaCatalogTuple = [
  string,
  number,
  string,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  string,
  string,
  string,
];

export interface Sand3dDnaCatalogItem {
  assetId: string;
  dataset: Sand3dDatasetShortId;
  entryId: string;
  vaultDomain: Sand3dVaultDomainId;
  category: CatalogPropEntry["category"];
  stageRole: "prop" | "vignette";
  nJoints: number;
  fScore: number;
  usdaBytes: number;
  dnaOffset: number;
  dnaCompLen: number;
  title: string;
  titleLower: string;
  tagsStr: string;
  attribution: string;
  searchHaystack: string;
}

interface PersistedDnaCatalogV1 {
  schemaVersion: 1;
  datasets: Sand3dDatasetShortId[];
  domains: Sand3dVaultDomainId[];
  totalAssets: number;
  rows: RawDnaCatalogTuple[];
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

interface CachedDnaCatalog {
  signature: string;
  items: Sand3dDnaCatalogItem[];
  byAssetId: Map<string, Sand3dDnaCatalogItem>;
  byOriginKey: Map<string, Sand3dDnaCatalogItem>;
}

interface CachedPackVaultIndex {
  signature: string;
  vaultRoot: string;
  packsDir: string;
  stats: Sand3dPackVaultStats;
  byAssetId: Map<string, Sand3dPackIndexedRecord>;
  byOriginKey: Map<string, Sand3dPackIndexedRecord>;
  allRecords: Sand3dPackIndexedRecord[];
  dnaCatalog: CachedDnaCatalog | null;
}

const vaultCacheByKey = new Map<string, CachedPackVaultIndex>();
const dnaCatalogCacheByPath = new Map<string, CachedDnaCatalog>();
const inFlightBakeByAssetKey = new Map<
  string,
  Promise<{ glbBytes: Uint8Array; proxyBytes?: Uint8Array; catalogEntry: CatalogPropEntry } | null>
>();

export function invalidateSand3dPackVaultCache(workspaceRoot?: string): void {
  if (!workspaceRoot) {
    vaultCacheByKey.clear();
    return;
  }
  const packsDir = resolveWorkspaceSand3dPacksDir(workspaceRoot);
  vaultCacheByKey.delete(packsDir);
}

function resolveParentRepoRootIfDevWorkspace(absRoot: string): string | null {
  if (
    path.basename(absRoot) === "studio-dev-workspace" &&
    path.basename(path.dirname(absRoot)) === ".ops"
  ) {
    return path.resolve(absRoot, "..", "..");
  }
  return null;
}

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

function loadOrRefreshDnaCatalogSync(vaultRoot: string): CachedDnaCatalog | null {
  const catPath = path.join(vaultRoot, "dna-catalog.s3dcat");
  if (!existsSync(catPath)) return null;
  let st;
  try {
    st = statSync(catPath);
  } catch {
    return null;
  }
  const sig = `${st.size}:${Math.floor(st.mtimeMs)}`;
  const prev = dnaCatalogCacheByPath.get(catPath);
  if (prev && prev.signature === sig) {
    return prev;
  }

  try {
    const raw = zlib.inflateSync(readFileSync(catPath)).toString("utf8");
    const parsed = JSON.parse(raw) as PersistedDnaCatalogV1;
    if (!Array.isArray(parsed.rows)) return null;

    const items: Sand3dDnaCatalogItem[] = new Array(parsed.rows.length);
    const byAssetId = new Map<string, Sand3dDnaCatalogItem>();
    const byOriginKey = new Map<string, Sand3dDnaCatalogItem>();

    for (let i = 0; i < parsed.rows.length; i += 1) {
      const r = parsed.rows[i]!;
      const dataset = parsed.datasets[r[1]] ?? "sand3d-objaverse";
      const vaultDomain = parsed.domains[r[3]] ?? "04-kitchen-everyday";
      const category = mapSand3dDomainToCatalogCategory(vaultDomain);
      const title = r[10] || r[2];
      const titleLower = title.toLowerCase();
      const tagsStr = r[11] || "";
      const item: Sand3dDnaCatalogItem = {
        assetId: r[0],
        dataset,
        entryId: r[2],
        vaultDomain,
        category,
        stageRole: r[4] === 1 ? "vignette" : "prop",
        nJoints: r[5] ?? 0,
        fScore: (r[6] ?? 95) / 100,
        usdaBytes: (r[7] ?? 32) * 1024,
        dnaOffset: r[8],
        dnaCompLen: r[9],
        title,
        titleLower,
        tagsStr,
        attribution: r[12] || "",
        searchHaystack: `${titleLower} ${tagsStr.toLowerCase()} ${vaultDomain} ${r[2].toLowerCase()}`,
      };
      items[i] = item;
      byAssetId.set(item.assetId, item);
      byOriginKey.set(`${item.dataset}:${item.entryId}`, item);
    }

    const loaded: CachedDnaCatalog = {
      signature: sig,
      items,
      byAssetId,
      byOriginKey,
    };
    dnaCatalogCacheByPath.set(catPath, loaded);
    return loaded;
  } catch {
    return null;
  }
}

export function materializeDnaCatalogEntry(dna: Sand3dDnaCatalogItem, isBaked = false): CatalogPropEntry {
  const tags = dna.tagsStr
    .split(/\s+/)
    .filter((t) => t.length >= 2)
    .slice(0, 6);
  if (tags.length === 0) tags.push(dna.vaultDomain, dna.dataset);
  const estSpan = dna.vaultDomain === "05-nature-trees-flora" ? 1.4 : 0.72;
  return {
    id: dna.assetId,
    titleEn: dna.title,
    titleId: dna.title,
    category: dna.category,
    license: "CC-BY-4.0",
    dimensions: [estSpan, estSpan, estSpan],
    primaryRole:
      dna.vaultDomain.startsWith("05-") || dna.vaultDomain.startsWith("06-") ? "wood" : "metal",
    sockets: {
      top_surface: { position: [0, estSpan, 0], rotationDeg: [0, 0, 0] },
      center: { position: [0, estSpan * 0.5, 0], rotationDeg: [0, 0, 0] },
      front: { position: [0, estSpan * 0.45, estSpan * 0.5], rotationDeg: [0, 0, 0] },
      interior: { position: [0, estSpan * 0.25, 0], rotationDeg: [0, 0, 0] },
    },
    nJoints: dna.nJoints,
    stageRole: dna.stageRole,
    isBaked,
    vaultDomain: dna.vaultDomain,
    sourceOrigin: "sand3d_shard",
    attribution:
      dna.attribution.length > 0
        ? dna.attribution
        : `Sandflow/${dna.dataset} (${dna.entryId}) · CC-BY-4.0`,
    tags,
  };
}

function buildDomainSummaries(
  shards: readonly Sand3dPackShardSummary[],
  bakedRecords: readonly Sand3dPackIndexedRecord[],
  dnaCatalog: CachedDnaCatalog | null,
  bakedOrigins: ReadonlySet<string>,
): Sand3dVaultDomainSummary[] {
  const bakedCounts = new Map<Sand3dVaultDomainId, number>();
  const totalCounts = new Map<Sand3dVaultDomainId, number>();
  const packCounts = new Map<Sand3dVaultDomainId, number>();
  const packBytes = new Map<Sand3dVaultDomainId, number>();

  for (const rec of bakedRecords) {
    bakedCounts.set(rec.vaultDomain, (bakedCounts.get(rec.vaultDomain) ?? 0) + 1);
    totalCounts.set(rec.vaultDomain, (totalCounts.get(rec.vaultDomain) ?? 0) + 1);
  }
  if (dnaCatalog) {
    for (const item of dnaCatalog.items) {
      if (bakedOrigins.has(`${item.dataset}:${item.entryId}`)) continue;
      totalCounts.set(item.vaultDomain, (totalCounts.get(item.vaultDomain) ?? 0) + 1);
    }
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
    assetCount: totalCounts.get(spec.id) ?? 0,
    bakedCount: bakedCounts.get(spec.id) ?? 0,
    packCount: packCounts.get(spec.id) ?? 0,
    packBytes: packBytes.get(spec.id) ?? 0,
  }));
}

export function writeSand3dGlobalIndexFileSync(workspaceRoot: string): string {
  const idx = loadOrRefreshPackVaultIndexSync(workspaceRoot, true);
  const vaultRoot = resolveWorkspaceSand3dVaultRoot(workspaceRoot);
  mkdirSync(vaultRoot, { recursive: true });
  const indexPath = path.join(vaultRoot, "vault-index.s3didx");

  const packOnlySig = idx.signature.split("||dna:")[0] ?? idx.signature;
  const payload: PersistedGlobalVaultIndexV1 = {
    schemaVersion: 1,
    signature: packOnlySig,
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
  const dnaCatalog = process.env.MEHAN_SAND3D_PACKS_DIR
    ? null
    : loadOrRefreshDnaCatalogSync(vaultRoot);
  const compilerReady = isLocalSand3dCompilerAvailableSync(workspaceRoot);

  const discoveredPackPaths: string[] = [];
  collectPackFilesRecursivelySync(packsDir, discoveredPackPaths);

  const absRoot = path.resolve(workspaceRoot);
  const legacyDir = path.join(absRoot, "custom-library", "sand3d-packs");
  if (legacyDir !== packsDir && existsSync(legacyDir)) {
    collectPackFilesRecursivelySync(legacyDir, discoveredPackPaths);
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

  validPaths.sort(
    (a, b) =>
      Number(a.endsWith("-baked-local.s3dpack")) - Number(b.endsWith("-baked-local.s3dpack")) ||
      a.localeCompare(b),
  );

  const packSig = sigParts.join("|") || "empty-dir";
  const fullSig = `${packSig}||dna:${dnaCatalog?.signature ?? "none"}`;
  const cached = vaultCacheByKey.get(packsDir);
  if (cached && cached.signature === fullSig) {
    return cached;
  }

  let byAssetId = new Map<string, Sand3dPackIndexedRecord>();
  let byOriginKey = new Map<string, Sand3dPackIndexedRecord>();
  let allRecords: Sand3dPackIndexedRecord[] = [];
  let shards: Sand3dPackShardSummary[] = [];
  let totalPackBytes = 0;
  let totalRawGlbBytes = 0;
  let loadedFromIdx = false;

  const globalIndexPath = path.join(vaultRoot, "vault-index.s3didx");
  if (!bypassGlobalIdxFile && validPaths.length > 0 && existsSync(globalIndexPath)) {
    try {
      const rawBuf = zlib.brotliDecompressSync(readFileSync(globalIndexPath));
      const parsed = JSON.parse(rawBuf.toString("utf8")) as PersistedGlobalVaultIndexV1;
      if (parsed.schemaVersion === 1 && parsed.signature === packSig) {
        shards = parsed.shards;
        totalPackBytes = parsed.totalPackBytes;
        totalRawGlbBytes = parsed.totalRawGlbBytes;
        for (const r of parsed.records) {
          const absPack = path.resolve(vaultRoot, r.relPackPath);
          const e: Sand3dPackEntryMeta = {
            ...r.entry,
            catalogEntry: {
              ...r.entry.catalogEntry,
              isBaked: true,
              nJoints: r.entry.nJoints,
            },
          };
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
          const originKey = `${e.dataset}:${e.entryId}`;
          const prev = byAssetId.get(e.catalogEntry.id) ?? byOriginKey.get(originKey);
          if (!prev || absPack.endsWith("-baked-local.s3dpack")) {
            if (prev) {
              const idxPrev = allRecords.indexOf(prev);
              if (idxPrev >= 0) allRecords[idxPrev] = rec;
            } else {
              allRecords.push(rec);
            }
            byAssetId.set(e.catalogEntry.id, rec);
            if (prev) byAssetId.set(prev.entry.catalogEntry.id, rec);
            byOriginKey.set(originKey, rec);
          }
        }
        loadedFromIdx = true;
      }
    } catch {
      byAssetId = new Map();
      byOriginKey = new Map();
      allRecords = [];
      loadedFromIdx = false;
    }
  }

  if (!loadedFromIdx) {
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
        // Newer local bakes (`-baked-local.s3dpack`) sort cleanly or override older entries
        const resolvedDomain =
          entry.vaultDomain ??
          shardDomain ??
          classifySand3dVaultDomain({
            dataset: entry.dataset,
            title: entry.catalogEntry.titleEn,
            family: entry.family,
            nJoints: entry.nJoints,
          });
        const enrichedEntry: Sand3dPackEntryMeta = {
          ...entry,
          vaultDomain: resolvedDomain,
          catalogEntry: {
            ...entry.catalogEntry,
            vaultDomain: resolvedDomain,
            isBaked: true,
            nJoints: entry.nJoints,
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
        const originKey = `${enrichedEntry.dataset}:${enrichedEntry.entryId}`;
        const prev =
          byAssetId.get(enrichedEntry.catalogEntry.id) ?? byOriginKey.get(originKey);
        if (!prev || absPath.endsWith("-baked-local.s3dpack")) {
          if (prev) {
            const idxPrev = allRecords.indexOf(prev);
            if (idxPrev >= 0) allRecords[idxPrev] = rec;
          } else {
            allRecords.push(rec);
          }
          byAssetId.set(enrichedEntry.catalogEntry.id, rec);
          if (prev) byAssetId.set(prev.entry.catalogEntry.id, rec);
          byOriginKey.set(originKey, rec);
        }
      }
    }
  }

  const bakedOriginSet = new Set(byOriginKey.keys());
  let unbakedDnaCount = 0;
  if (dnaCatalog) {
    for (const d of dnaCatalog.items) {
      if (!bakedOriginSet.has(`${d.dataset}:${d.entryId}`) && !byAssetId.has(d.assetId)) {
        unbakedDnaCount += 1;
      }
    }
  }

  const domains = buildDomainSummaries(shards, allRecords, dnaCatalog, bakedOriginSet);
  const unifiedTotalAssets = allRecords.length + unbakedDnaCount;

  const nextIndex: CachedPackVaultIndex = {
    signature: fullSig,
    vaultRoot,
    packsDir,
    stats: {
      packsDir,
      shardCount: shards.length,
      totalAssets: unifiedTotalAssets,
      bakedAssets: allRecords.length,
      dnaAssets: dnaCatalog?.items.length ?? 0,
      localCompilerReady: compilerReady,
      totalPackBytes,
      totalRawGlbBytes,
      shards,
      domains,
    },
    byAssetId,
    byOriginKey,
    allRecords,
    dnaCatalog,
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

export function getSand3dVaultCatalogEntryByIdSync(
  workspaceRoot: string,
  assetId: string,
): CatalogPropEntry | null {
  const idx = loadOrRefreshPackVaultIndexSync(workspaceRoot);
  const baked = idx.byAssetId.get(assetId);
  if (baked) return baked.entry.catalogEntry;
  const dna = idx.dnaCatalog?.byAssetId.get(assetId);
  if (dna) return materializeDnaCatalogEntry(dna, false);
  return null;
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

/**
 * Ensures any of the 116,151 sovereign Sand3D Vault assets (whether already in `.s3dpack`
 * or stored as parametric Python DNA in `.s3ddna`) is compiled offline via warm `bpy 5.2.5 + sand3d 1.7.0`
 * and permanently cached into `packs/<domain>/<domain>-baked-local.s3dpack` (`0` network!).
 */
export async function ensureSand3dVaultAssetBakedAsync(
  workspaceRoot: string,
  assetIdOrOrigin: { assetId?: string; dataset?: string; entryId?: string },
): Promise<{
  glbBytes: Uint8Array;
  proxyBytes?: Uint8Array;
  catalogEntry: CatalogPropEntry;
} | null> {
  const idx = loadOrRefreshPackVaultIndexSync(workspaceRoot);

  const existingRec = assetIdOrOrigin.assetId
    ? (idx.byAssetId.get(assetIdOrOrigin.assetId) ?? null)
    : assetIdOrOrigin.dataset && assetIdOrOrigin.entryId
      ? (idx.byOriginKey.get(`${assetIdOrOrigin.dataset}:${assetIdOrOrigin.entryId}`) ?? null)
      : null;

  if (existingRec) {
    const glbBytes = extractSand3dPackRecordGlbSync(existingRec, { preferProxy: false });
    const proxyBytes =
      typeof existingRec.entry.proxyCompLength === "number" && existingRec.entry.proxyCompLength > 0
        ? extractSand3dPackRecordGlbSync(existingRec, { preferProxy: true })
        : undefined;
    return {
      glbBytes,
      ...(proxyBytes ? { proxyBytes } : {}),
      catalogEntry: existingRec.entry.catalogEntry,
    };
  }

  const dnaItem = assetIdOrOrigin.assetId
    ? (idx.dnaCatalog?.byAssetId.get(assetIdOrOrigin.assetId) ?? null)
    : assetIdOrOrigin.dataset && assetIdOrOrigin.entryId
      ? (idx.dnaCatalog?.byOriginKey.get(`${assetIdOrOrigin.dataset}:${assetIdOrOrigin.entryId}`) ??
        null)
      : null;

  if (!dnaItem) return null;

  const flightKey = `${idx.vaultRoot}::${dnaItem.assetId}`;
  const inFlight = inFlightBakeByAssetKey.get(flightKey);
  if (inFlight) return inFlight;

  const task = (async () => {
    try {
      const dnaPayload = readSand3dDnaBlockSync(
        idx.vaultRoot,
        dnaItem.vaultDomain,
        dnaItem.dnaOffset,
        dnaItem.dnaCompLen,
      );
      if (!dnaPayload) return null;

      const maxTrisLod0 =
        dnaItem.vaultDomain === "05-nature-trees-flora" ||
        dnaItem.vaultDomain === "06-nature-rocks-water"
          ? 22_000
          : 16_000;
      const compiled = await compileSand3dProgramOffline(workspaceRoot, dnaPayload, {
        maxTrisLod0,
        maxTrisProxy: 1_800,
      });

      const tags = dnaItem.tagsStr
        .split(/\s+/)
        .filter((t) => t.length >= 2)
        .slice(0, 6);
      const catalogEntry = buildCatalogEntryFromCompiledMeta({
        assetId: dnaItem.assetId,
        dataset: dnaItem.dataset,
        entryId: dnaItem.entryId,
        domain: dnaItem.vaultDomain,
        stageRole: dnaItem.stageRole,
        title: dnaItem.title,
        tags,
        attribution: dnaItem.attribution,
        compiled,
      });

      persistBakedItemToDomainPackSync(workspaceRoot, dnaItem.vaultDomain, {
        catalogEntry,
        dataset: dnaItem.dataset,
        entryId: dnaItem.entryId,
        family: tags[0] ?? dnaItem.vaultDomain,
        usdaPath: `dna://${dnaItem.dataset}/${dnaItem.entryId}`,
        usdaBytes: dnaItem.usdaBytes,
        vaultDomain: dnaItem.vaultDomain,
        triangleCount: compiled.triangleCount,
        proxyTriangleCount: compiled.proxyTriangleCount,
        nJoints: compiled.joints.length,
        glbBytes: compiled.lod0Bytes,
        ...(compiled.proxyBytes ? { glbProxyBytes: compiled.proxyBytes } : {}),
      });

      return {
        glbBytes: compiled.lod0Bytes,
        ...(compiled.proxyBytes ? { proxyBytes: compiled.proxyBytes } : {}),
        catalogEntry,
      };
    } catch {
      return null;
    } finally {
      inFlightBakeByAssetKey.delete(flightKey);
    }
  })();

  inFlightBakeByAssetKey.set(flightKey, task);
  return task;
}

export function resolveSceneReferencedSand3dPackEntriesSync(
  workspaceRoot: string,
  scene: SceneDocumentV1,
): CatalogPropEntry[] {
  const idx = loadOrRefreshPackVaultIndexSync(workspaceRoot);
  if (idx.byAssetId.size === 0 && !idx.dnaCatalog) return [];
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
      continue;
    }
    const dna = idx.dnaCatalog?.byAssetId.get(id);
    if (dna) {
      out.push(materializeDnaCatalogEntry(dna, false));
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
  stageRole?: "prop" | "vignette" | "all";
  bakedOnly?: boolean;
  limit?: number;
  offset?: number;
}

/**
 * Pick a vault asset for a film prop automatically. Unlike browsing, an automatic pick must
 * really be the thing named: the query's head noun has to appear as a whole word in the asset
 * title ("ion" must not match "pavilion", "cell" must not match "cellar"). Returns null when
 * nothing relevant exists, so the caller keeps its stand-in.
 */
export function pickRelevantSand3dVaultMatch(
  workspaceRoot: string,
  options: Pick<SearchSand3dPackOptions, "query" | "dataset" | "stageRole">,
): CatalogPropEntry | null {
  const query = options.query ?? "";
  if (!query.trim()) return null;
  const { items } = searchSand3dPackVaultSync(workspaceRoot, { ...options, limit: 12 });
  return items.find((it) => isRelevantSand3dTitle(query, it.titleEn)) ?? null;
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
  const limit = Math.max(1, Math.min(200, options.limit ?? 60));
  const offset = Math.max(0, options.offset ?? 0);
  const rawQuery = (options.query ?? "").trim().toLowerCase();
  const tokens = rawQuery.split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
  const catFilter =
    options.category && options.category !== "all" ? options.category : null;
  const domFilter =
    options.domain && options.domain !== "all" ? options.domain : null;
  const roleFilter =
    options.stageRole && options.stageRole !== "all" ? options.stageRole : null;

  type UnifiedMatch =
    | { kind: "baked"; rec: Sand3dPackIndexedRecord; score: number }
    | { kind: "dna"; dna: Sand3dDnaCatalogItem; score: number };

  const scored: UnifiedMatch[] = [];
  const bakedOrigins = new Set<string>();
  const bakedIds = new Set<string>();

  for (const rec of idx.allRecords) {
    const e = rec.entry;
    bakedOrigins.add(`${e.dataset}:${e.entryId}`);
    bakedIds.add(e.catalogEntry.id);

    if (catFilter && e.catalogEntry.category !== catFilter) continue;
    if (domFilter && rec.vaultDomain !== domFilter) continue;
    if (options.dataset && e.dataset !== options.dataset) continue;
    if (options.articulatedOnly && e.nJoints <= 0) continue;
    const itemRole = e.catalogEntry.stageRole ?? "prop";
    if (roleFilter && itemRole !== roleFilter) continue;

    if (tokens.length === 0) {
      const defaultScore =
        18 +
        (e.nJoints > 0 ? 15 : 0) +
        (e.dataset === "sand3d-nature" ? 12 : 0) +
        (e.dataset === "sand3d-simready" ? 10 : 0);
      scored.push({ kind: "baked", rec, score: defaultScore });
      continue;
    }

    let score = 8; // Small instant-ready bonus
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
    if (e.nJoints > 0) score += 10;

    scored.push({ kind: "baked", rec, score });
  }

  if (!options.bakedOnly && idx.dnaCatalog) {
    const dnaItems = idx.dnaCatalog.items;
    for (let i = 0; i < dnaItems.length; i += 1) {
      const d = dnaItems[i]!;
      if (bakedIds.has(d.assetId) || bakedOrigins.has(`${d.dataset}:${d.entryId}`)) continue;
      if (domFilter && d.vaultDomain !== domFilter) continue;
      if (catFilter && d.category !== catFilter) continue;
      if (options.dataset && d.dataset !== options.dataset) continue;
      if (options.articulatedOnly && d.nJoints <= 0) continue;
      if (roleFilter && d.stageRole !== roleFilter) continue;

      if (tokens.length === 0) {
        const defaultScore =
          (d.nJoints > 0 ? 15 : 0) +
          (d.dataset === "sand3d-nature" ? 12 : 0) +
          (d.dataset === "sand3d-simready" ? 10 : 0);
        scored.push({ kind: "dna", dna: d, score: defaultScore });
        continue;
      }

      // Fast first-token rejection across 116K entries before detailed scoring
      if (!d.searchHaystack.includes(tokens[0]!)) {
        let anyOther = false;
        for (let ti = 1; ti < tokens.length; ti += 1) {
          if (d.searchHaystack.includes(tokens[ti]!)) {
            anyOther = true;
            break;
          }
        }
        if (!anyOther) continue;
      }

      let score = 0;
      if (d.titleLower === rawQuery) score += 140;
      else if (d.titleLower.includes(rawQuery)) score += 90;

      let matchedTokens = 0;
      for (let ti = 0; ti < tokens.length; ti += 1) {
        const tok = tokens[ti]!;
        if (d.titleLower.includes(tok)) {
          score += 40;
          matchedTokens += 1;
        } else if (d.searchHaystack.includes(tok)) {
          score += 20;
          matchedTokens += 1;
        }
      }
      if (matchedTokens === 0) continue;
      if (matchedTokens === tokens.length) score += 35;
      if (d.nJoints > 0) score += 10;
      if (d.stageRole === "prop") score += 4;

      scored.push({ kind: "dna", dna: d, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);

  const pageSlice = scored.slice(offset, offset + limit);
  const items: CatalogPropEntry[] = pageSlice.map((s) =>
    s.kind === "baked" ? s.rec.entry.catalogEntry : materializeDnaCatalogEntry(s.dna, false),
  );
  const hits: Sand3dSearchHit[] = pageSlice.map((s) => {
    if (s.kind === "baked") {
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
        usdaDownloadUrl: `dna://${e.dataset}/${e.entryId}`,
      };
    }
    const d = s.dna;
    return {
      dataset: d.dataset,
      entryId: d.entryId,
      title: d.title,
      family: d.tagsStr.split(/\s+/)[0] ?? d.vaultDomain,
      usdaPath: `dna://${d.dataset}/${d.entryId}`,
      usdaBytes: d.usdaBytes,
      nJoints: d.nJoints,
      nParts: Math.max(1, d.nJoints + 1),
      fScore: d.fScore,
      relevanceScore: s.score,
      license: "CC-BY-4.0",
      datasetUrl: `https://huggingface.co/datasets/Sandflow/${d.dataset}`,
      usdaDownloadUrl: `dna://${d.dataset}/${d.entryId}`,
    };
  });

  return {
    totalMatches: scored.length,
    totalVaultAssets: idx.stats.totalAssets,
    shardCount: idx.stats.shardCount,
    items,
    hits,
  };
}
