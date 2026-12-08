import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import {
  classifySand3dVaultDomain,
  type CompiledSand3dAssetBundle,
  compileSand3dBundleToPackItem,
  computeSand3dRuntimeAssetId,
  convertSand3dUsdaToGlb,
  encodeSand3dPackBuffer,
  extractSand3dPackGlbFromFileSync,
  readSand3dPackTocFromFileSync,
  SAND3D_VAULT_DOMAINS,
  type Sand3dDatasetShortId,
  type Sand3dVaultDomainId,
  type UnpackedSand3dShardItem,
  writeSand3dGlobalIndexFileSync,
  writeSand3dPackFileAtomicSync,
} from "@mehan-studio/pipeline";

const MAX_ITEMS_PER_DOMAIN_PACK = 2000;
const MAX_BYTES_PER_DOMAIN_PACK = 35 * 1024 * 1024; // ~35 MB natural category pack cap

const KNOWN_SAND3D_DATASETS: readonly Sand3dDatasetShortId[] = [
  "sand3d-articraft",
  "sand3d-nature",
  "sand3d-simready",
  "sand3d-objaverse",
  "sand3d-automate",
  "sand3d-cad",
];

interface DiscoveredHfDatasetInfo {
  shortId: Sand3dDatasetShortId;
  repoId: string;
  commitSha: string;
  lastModified: string;
}

interface RawHfSand3dRow {
  dataset: Sand3dDatasetShortId;
  id: string;
  entry?: string | null;
  family?: string | null;
  domain?: string | null;
  subject?: string | null;
  usda_path: string;
  usda_bytes: number;
  usda_sha256?: string | null;
  n_joints?: number | null;
  f_score?: number | null;
  attribution?: string | null;
  program?: string | null;
}

interface DnaProgramRecord {
  originKey: string;
  dataset: string;
  entryId: string;
  title: string;
  domain: Sand3dVaultDomainId;
  program: string;
}

interface VaultManifestV1 {
  schemaVersion: 1;
  updatedAtIso: string;
  upstreamDatasets: Record<
    string,
    {
      repoId: string;
      commitSha: string;
      lastModified: string;
      cursorOffset: number;
      exhausted: boolean;
    }
  >;
  toolchainWheel?: {
    fileName: string;
    version: string;
    sha256: string;
    license: "Apache-2.0";
  };
  harvestedOrigins: Record<string, string>; // "<dataset>:<id>" -> usda_sha256
}

function parseIntArg(argv: readonly string[], flag: string, fallback: number): number {
  const idx = argv.indexOf(flag);
  if (idx >= 0 && idx + 1 < argv.length) {
    const parsed = Number.parseInt(argv[idx + 1]!, 10);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return fallback;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(url: string, maxAttempts = 4, timeoutMs = 22000): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      clearTimeout(timer);
      if (res.ok) return res;
      if (res.status === 429 || res.status >= 500) {
        const retryHeader = Number(res.headers.get("retry-after") ?? "0");
        const backoffMs =
          retryHeader > 0 ? retryHeader * 1000 : Math.min(8000, 600 * Math.pow(2, attempt));
        await sleep(backoffMs);
        continue;
      }
      throw new Error(`HTTP ${res.status} for ${url}`);
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (attempt + 1 < maxAttempts) {
        await sleep(Math.min(5000, 450 * Math.pow(2, attempt)));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

/**
 * Queries HuggingFace `author=Sandflow` organization catalog to auto-discover all `sand3d-*`
 * datasets and their latest upstream `commitSha` for zero-waste delta-sync.
 */
async function discoverUpstreamSandflowDatasets(): Promise<DiscoveredHfDatasetInfo[]> {
  try {
    const res = await fetchWithRetry(
      "https://huggingface.co/api/datasets?author=Sandflow&limit=50",
      3,
      15000,
    );
    const items = (await res.json()) as Array<{
      id?: string;
      sha?: string;
      lastModified?: string;
    }>;
    const out: DiscoveredHfDatasetInfo[] = [];
    for (const item of items) {
      const repoId = typeof item.id === "string" ? item.id : "";
      if (!repoId.startsWith("Sandflow/sand3d-")) continue;
      const shortRaw = repoId.slice("Sandflow/".length);
      if ((KNOWN_SAND3D_DATASETS as readonly string[]).includes(shortRaw)) {
        out.push({
          shortId: shortRaw as Sand3dDatasetShortId,
          repoId,
          commitSha: typeof item.sha === "string" ? item.sha : "unknown",
          lastModified: typeof item.lastModified === "string" ? item.lastModified : "",
        });
      }
    }
    if (out.length > 0) return out;
  } catch {
    // Fallback to known list if HF org metadata endpoint is throttled
  }
  return KNOWN_SAND3D_DATASETS.map((shortId) => ({
    shortId,
    repoId: `Sandflow/${shortId}`,
    commitSha: "fallback",
    lastModified: "",
  }));
}

/**
 * Caches the standalone `Apache-2.0` `sand3d` Python compiler wheel (`~208 KB`) inside
 * `custom-library/sand3d-vault/toolchain/` for 100% sovereign offline parametric DNA archival.
 */
async function ensureOfflineSand3dToolchainWheel(
  vaultRoot: string,
  manifest: VaultManifestV1,
): Promise<void> {
  const toolchainDir = path.join(vaultRoot, "toolchain");
  mkdirSync(toolchainDir, { recursive: true });
  if (
    manifest.toolchainWheel &&
    existsSync(path.join(toolchainDir, manifest.toolchainWheel.fileName))
  ) {
    return;
  }
  try {
    const res = await fetchWithRetry("https://pypi.org/pypi/sand3d/json", 2, 12000);
    const meta = (await res.json()) as {
      info?: { version?: string };
      urls?: Array<{
        filename?: string;
        packagetype?: string;
        url?: string;
        digests?: { sha256?: string };
      }>;
    };
    const version = meta.info?.version ?? "1.7.0";
    const wheel = (meta.urls ?? []).find(
      (u) => u.packagetype === "bdist_wheel" && typeof u.url === "string" && typeof u.filename === "string",
    );
    if (!wheel?.url || !wheel.filename) return;
    const whlRes = await fetchWithRetry(wheel.url, 2, 15000);
    const whlBuf = Buffer.from(await whlRes.arrayBuffer());
    const sha256 = createHash("sha256").update(whlBuf).digest("hex");
    if (wheel.digests?.sha256 && wheel.digests.sha256 !== sha256) {
      return;
    }
    const dest = path.join(toolchainDir, wheel.filename);
    writeFileSync(dest, whlBuf);
    manifest.toolchainWheel = {
      fileName: wheel.filename,
      version,
      sha256,
      license: "Apache-2.0",
    };
    console.log(
      `[sync:sand3d] Cached offline toolchain ${wheel.filename} (${(whlBuf.byteLength / 1024).toFixed(1)} KB, Apache-2.0)`,
    );
  } catch {
    // Optional archival step — never blocks 3D geometry harvest
  }
}

function parseRawRow(dataset: Sand3dDatasetShortId, r: Record<string, unknown>): RawHfSand3dRow | null {
  const id = typeof r.id === "string" ? r.id : "";
  const usdaPath = typeof r.usda_path === "string" ? r.usda_path : "";
  const usdaBytes = typeof r.usda_bytes === "number" ? r.usda_bytes : Number(r.usda_bytes ?? 0);
  if (!id || !usdaPath || !Number.isFinite(usdaBytes) || usdaBytes <= 0) return null;
  return {
    dataset,
    id,
    entry: typeof r.entry === "string" ? r.entry : null,
    family: typeof r.family === "string" ? r.family : typeof r.domain === "string" ? r.domain : null,
    domain: typeof r.domain === "string" ? r.domain : null,
    subject: typeof r.subject === "string" ? r.subject : null,
    usda_path: usdaPath,
    usda_bytes: usdaBytes,
    usda_sha256: typeof r.usda_sha256 === "string" ? r.usda_sha256 : null,
    n_joints: typeof r.n_joints === "number" ? r.n_joints : 0,
    f_score: typeof r.f_score === "number" ? r.f_score : 0.95,
    attribution: typeof r.attribution === "string" ? r.attribution : null,
    program: typeof r.program === "string" && r.program.trim().length > 0 ? r.program : null,
  };
}

async function fetchRowsPage(
  dataset: Sand3dDatasetShortId,
  offset: number,
  length = 100,
): Promise<{ rows: RawHfSand3dRow[]; reachedEnd: boolean }> {
  const url = `https://datasets-server.huggingface.co/rows?dataset=Sandflow/${dataset}&config=default&split=train&offset=${offset}&length=${length}`;
  const res = await fetchWithRetry(url, 4, 22000);
  const data = (await res.json()) as {
    rows?: Array<{ row?: Record<string, unknown> }>;
    num_rows_total?: number;
  };
  const rawList = data.rows ?? [];
  const parsed: RawHfSand3dRow[] = [];
  for (const wrapper of rawList) {
    if (!wrapper.row) continue;
    const item = parseRawRow(dataset, wrapper.row);
    if (item) parsed.push(item);
  }
  const reachedEnd =
    rawList.length < length ||
    (typeof data.num_rows_total === "number" && offset + rawList.length >= data.num_rows_total);
  return { rows: parsed, reachedEnd };
}

async function searchRowsKeyword(
  dataset: Sand3dDatasetShortId,
  query: string,
  length = 28,
): Promise<RawHfSand3dRow[]> {
  try {
    const url = `https://datasets-server.huggingface.co/search?dataset=Sandflow/${dataset}&config=default&split=train&query=${encodeURIComponent(query)}&offset=0&length=${length}`;
    const res = await fetchWithRetry(url, 2, 16000);
    const data = (await res.json()) as { rows?: Array<{ row?: Record<string, unknown> }> };
    const out: RawHfSand3dRow[] = [];
    for (const w of data.rows ?? []) {
      if (!w.row) continue;
      const item = parseRawRow(dataset, w.row);
      if (item) out.push(item);
    }
    return out;
  } catch {
    return [];
  }
}

function deriveReadableTitle(row: RawHfSand3dRow): string {
  const candidates = [
    row.entry,
    row.subject,
    row.domain && !/^\d+$/.test(row.domain) ? `${row.domain}_${row.id.slice(-4)}` : null,
    row.family && !/^\d+$/.test(row.family) ? row.family : null,
    row.id
      .replace(/^(articraft|simready|objaverse|nature|automate|zero-to-cad)[-_]+/i, "")
      .replace(/^rec[-_]+/i, "")
      .replace(/[_-][0-9a-f]{16,}.*$/i, ""),
  ];
  for (const cand of candidates) {
    const clean = (cand ?? "").trim();
    if (clean.length >= 2 && !/^[0-9a-f-]{20,}$/i.test(clean)) {
      return clean;
    }
  }
  return `${row.dataset.replace("sand3d-", "")}_prop_${row.id.slice(-6)}`;
}

async function compileCandidateRow(
  row: RawHfSand3dRow,
): Promise<{ item: UnpackedSand3dShardItem; usdaSha256: string; dna?: DnaProgramRecord } | null> {
  const usdaUrl = `https://huggingface.co/datasets/Sandflow/${row.dataset}/resolve/main/${row.usda_path}`;
  const res = await fetchWithRetry(usdaUrl, 3, 22000);
  const usdaText = await res.text();
  if (!usdaText.includes("#usda")) return null;

  const usdaSha256 =
    row.usda_sha256 && row.usda_sha256.length >= 32
      ? row.usda_sha256
      : createHash("sha256").update(usdaText, "utf8").digest("hex");

  const title = deriveReadableTitle(row);
  const runtimeId = computeSand3dRuntimeAssetId({
    query: title,
    dataset: row.dataset,
    entryId: row.id,
  });
  const conversion = convertSand3dUsdaToGlb(usdaText, { assetId: runtimeId });
  if (
    conversion.triangleCount < 4 ||
    conversion.glbBytes.byteLength < 64 ||
    !conversion.dimensions.every((d) => Number.isFinite(d) && d > 0)
  ) {
    return null;
  }

  const vaultDomain = classifySand3dVaultDomain({
    dataset: row.dataset,
    title,
    family: row.family ?? row.domain,
    subject: row.subject,
    nJoints: conversion.joints.length,
  });

  const upstreamAttr = row.attribution?.trim();
  const citation = upstreamAttr
    ? `Sand3D (${row.dataset}/${row.id}) — ${upstreamAttr} [CC-BY-4.0]`
    : `Sand3D (${row.dataset}/${row.id}, "${title}") by Sandflow — CC-BY-4.0`;

  const bundle: CompiledSand3dAssetBundle = {
    runtimeAssetId: runtimeId,
    hit: {
      dataset: row.dataset,
      entryId: row.id,
      title,
      family: row.family ?? row.domain ?? title,
      usdaPath: row.usda_path,
      usdaBytes: usdaText.length,
      nJoints: conversion.joints.length,
      nParts: Math.max(1, conversion.parts.length),
      fScore: row.f_score ?? 0.95,
      relevanceScore: 100,
      license: "CC-BY-4.0",
      datasetUrl: `https://huggingface.co/datasets/Sandflow/${row.dataset}`,
      usdaDownloadUrl: usdaUrl,
    },
    conversion,
    attribution: {
      runtimeAssetId: runtimeId,
      dataset: row.dataset,
      entryId: row.id,
      title,
      license: "CC-BY-4.0",
      citation,
      sourceUrl: `https://huggingface.co/datasets/Sandflow/${row.dataset}`,
    },
  };

  const item = compileSand3dBundleToPackItem(bundle, {
    usdaSha256,
    vaultDomain,
  });

  const dna: DnaProgramRecord | undefined = row.program
    ? {
        originKey: `${row.dataset}:${row.id}`,
        dataset: row.dataset,
        entryId: row.id,
        title,
        domain: vaultDomain,
        program: row.program,
      }
    : undefined;

  return { item, usdaSha256, ...(dna ? { dna } : {}) };
}

function loadExistingDomainItems(vaultPacksDir: string): Map<Sand3dVaultDomainId, UnpackedSand3dShardItem[]> {
  const byDomain = new Map<Sand3dVaultDomainId, UnpackedSand3dShardItem[]>();
  for (const spec of SAND3D_VAULT_DOMAINS) {
    byDomain.set(spec.id, []);
    const domainDir = path.join(vaultPacksDir, spec.id);
    if (!existsSync(domainDir)) continue;
    const packFiles = readdirSync(domainDir)
      .filter((f) => f.endsWith(".s3dpack"))
      .sort((a, b) => a.localeCompare(b));
    for (const pf of packFiles) {
      const abs = path.join(domainDir, pf);
      try {
        const loaded = readSand3dPackTocFromFileSync(abs);
        for (const e of loaded.toc.entries) {
          const glbBytes = extractSand3dPackGlbFromFileSync(
            abs,
            loaded.payloadStart,
            loaded.codec,
            e,
            { preferProxy: false },
          );
          const glbProxyBytes =
            typeof e.proxyOffset === "number" && typeof e.proxyCompLength === "number"
              ? extractSand3dPackGlbFromFileSync(abs, loaded.payloadStart, loaded.codec, e, {
                  preferProxy: true,
                })
              : undefined;
          byDomain.get(spec.id)!.push({
            catalogEntry: { ...e.catalogEntry, vaultDomain: spec.id },
            dataset: e.dataset,
            entryId: e.entryId,
            family: e.family,
            usdaPath: e.usdaPath,
            usdaBytes: e.usdaBytes,
            ...(e.usdaSha256 ? { usdaSha256: e.usdaSha256 } : {}),
            vaultDomain: spec.id,
            triangleCount: e.triangleCount,
            ...(e.proxyTriangleCount ? { proxyTriangleCount: e.proxyTriangleCount } : {}),
            nJoints: e.nJoints,
            glbBytes,
            ...(glbProxyBytes ? { glbProxyBytes } : {}),
          });
        }
      } catch {
        // Ignore corrupt partial pack
      }
    }
  }
  return byDomain;
}

/**
 * Zero-download migration of legacy mixed `custom-library/sand3d-packs/*.s3dpack`
 * directly into the 12 semantic domain folders of `custom-library/sand3d-vault/packs/`.
 */
function migrateLegacyMixedShardsIfPresent(
  repoRoot: string,
  byDomain: Map<Sand3dVaultDomainId, UnpackedSand3dShardItem[]>,
  seenOrigins: Set<string>,
  manifest: VaultManifestV1,
): number {
  const legacyDir = path.join(repoRoot, "custom-library", "sand3d-packs");
  if (!existsSync(legacyDir)) return 0;

  let migrated = 0;
  const packFiles = readdirSync(legacyDir)
    .filter((f) => f.endsWith(".s3dpack"))
    .sort((a, b) => a.localeCompare(b));

  for (const pf of packFiles) {
    const abs = path.join(legacyDir, pf);
    try {
      const loaded = readSand3dPackTocFromFileSync(abs);
      for (const e of loaded.toc.entries) {
        const originKey = `${e.dataset}:${e.entryId}`;
        if (seenOrigins.has(originKey)) continue;
        const glbBytes = extractSand3dPackGlbFromFileSync(abs, loaded.payloadStart, loaded.codec, e);
        const domain = classifySand3dVaultDomain({
          dataset: e.dataset,
          title: e.catalogEntry.titleEn,
          family: e.family,
          nJoints: e.nJoints,
        });
        seenOrigins.add(originKey);
        manifest.harvestedOrigins[originKey] = e.usdaSha256 ?? `migrated-${e.usdaBytes}`;
        byDomain.get(domain)!.push({
          catalogEntry: {
            ...e.catalogEntry,
            vaultDomain: domain,
            tags: Array.from(new Set([...e.catalogEntry.tags, domain])).slice(0, 18),
          },
          dataset: e.dataset,
          entryId: e.entryId,
          family: e.family,
          usdaPath: e.usdaPath,
          usdaBytes: e.usdaBytes,
          vaultDomain: domain,
          triangleCount: e.triangleCount,
          nJoints: e.nJoints,
          glbBytes,
        });
        migrated += 1;
      }
    } catch {
      // Ignore unreadable legacy file
    }
  }

  if (migrated > 0) {
    rmSync(legacyDir, { recursive: true, force: true });
    console.log(
      `[sync:sand3d] Migrated ${migrated} local assets from legacy sand3d-packs/ into 12 semantic vault domains (0 network downloads) & cleaned legacy dir.`,
    );
  }
  return migrated;
}

function flushDomainPacksSync(
  vaultPacksDir: string,
  domain: Sand3dVaultDomainId,
  items: readonly UnpackedSand3dShardItem[],
): { packCount: number; packBytes: number } {
  const domainDir = path.join(vaultPacksDir, domain);
  mkdirSync(domainDir, { recursive: true });

  if (items.length === 0) {
    return { packCount: 0, packBytes: 0 };
  }

  // Split naturally when either item count reaches 2,000 or estimated compressed bytes reach ~35 MB
  const chunks: UnpackedSand3dShardItem[][] = [];
  let curChunk: UnpackedSand3dShardItem[] = [];
  let curEstCompBytes = 0;

  for (const it of items) {
    const estComp = Math.round(it.glbBytes.byteLength * 0.36);
    if (
      curChunk.length > 0 &&
      (curChunk.length >= MAX_ITEMS_PER_DOMAIN_PACK ||
        curEstCompBytes + estComp > MAX_BYTES_PER_DOMAIN_PACK)
    ) {
      chunks.push(curChunk);
      curChunk = [];
      curEstCompBytes = 0;
    }
    curChunk.push(it);
    curEstCompBytes += estComp;
  }
  if (curChunk.length > 0) {
    chunks.push(curChunk);
  }

  const validFileNames = new Set<string>();
  let totalBytes = 0;

  for (let idx = 0; idx < chunks.length; idx += 1) {
    const packId = `${domain}-pack-${String(idx).padStart(3, "0")}`;
    const fileName = `${packId}.s3dpack`;
    validFileNames.add(fileName);
    const outPath = path.join(domainDir, fileName);
    const encoded = encodeSand3dPackBuffer({
      shardIndex: idx,
      shardId: packId,
      vaultDomain: domain,
      codec: 1,
      items: chunks[idx]!,
    });
    writeSand3dPackFileAtomicSync(outPath, encoded.buffer);
    totalBytes += encoded.buffer.byteLength;
  }

  // Remove stale higher-numbered pack files if repacked into fewer natural files
  for (const existing of readdirSync(domainDir)) {
    if (existing.endsWith(".s3dpack") && !validFileNames.has(existing)) {
      rmSync(path.join(domainDir, existing), { force: true });
    }
  }

  return { packCount: chunks.length, packBytes: totalBytes };
}

function appendDnaProgramsSync(vaultRoot: string, dnaRecords: readonly DnaProgramRecord[]): void {
  if (dnaRecords.length === 0) return;
  const dnaDir = path.join(vaultRoot, "dna-programs");
  mkdirSync(dnaDir, { recursive: true });

  const grouped = new Map<Sand3dVaultDomainId, DnaProgramRecord[]>();
  for (const rec of dnaRecords) {
    const list = grouped.get(rec.domain) ?? [];
    list.push(rec);
    grouped.set(rec.domain, list);
  }

  for (const [domain, newRecs] of grouped) {
    const archivePath = path.join(dnaDir, `${domain}.s3dsrc`);
    const mapByOrigin = new Map<string, DnaProgramRecord>();
    if (existsSync(archivePath)) {
      try {
        const text = zlib.brotliDecompressSync(readFileSync(archivePath)).toString("utf8");
        for (const line of text.split("\n")) {
          if (!line.trim()) continue;
          const parsed = JSON.parse(line) as DnaProgramRecord;
          mapByOrigin.set(parsed.originKey, parsed);
        }
      } catch {
        // Fresh rewrite if corrupt
      }
    }
    for (const r of newRecs) {
      mapByOrigin.set(r.originKey, r);
    }
    const jsonl = [...mapByOrigin.values()].map((r) => JSON.stringify(r)).join("\n") + "\n";
    const compressed = zlib.brotliCompressSync(Buffer.from(jsonl, "utf8"), {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6 },
    });
    const tmp = `${archivePath}.${process.pid}.tmp`;
    writeFileSync(tmp, compressed);
    renameSync(tmp, archivePath);
  }
}

const STARTER_HIGH_IMPACT_QUERIES: ReadonlyArray<{
  dataset: Sand3dDatasetShortId;
  query: string;
  take: number;
}> = [
  // Rich nature flora, moss, ferns, trees, rocks & logs (`05-nature-trees-flora` & `06-nature-rocks-water`)
  { dataset: "sand3d-nature", query: "tree", take: 26 },
  { dataset: "sand3d-nature", query: "moss", take: 18 },
  { dataset: "sand3d-nature", query: "fern", take: 18 },
  { dataset: "sand3d-nature", query: "rock", take: 24 },
  { dataset: "sand3d-nature", query: "grass", take: 16 },
  { dataset: "sand3d-nature", query: "bush", take: 14 },
  { dataset: "sand3d-nature", query: "log", take: 12 },
  // Articulated hero props with real UsdPhysics joints (`01-articulated` & `03-appliances-electronics`)
  { dataset: "sand3d-articraft", query: "washing", take: 14 },
  { dataset: "sand3d-articraft", query: "lamp", take: 14 },
  { dataset: "sand3d-articraft", query: "door", take: 12 },
  { dataset: "sand3d-articraft", query: "cabinet", take: 12 },
  { dataset: "sand3d-articraft", query: "refrigerator", take: 10 },
  { dataset: "sand3d-articraft", query: "laptop", take: 10 },
  // Architecture, docks, vehicles, instruments, lab, creatures (`07`..`11`)
  { dataset: "sand3d-objaverse", query: "dock", take: 12 },
  { dataset: "sand3d-objaverse", query: "bridge", take: 12 },
  { dataset: "sand3d-objaverse", query: "bench", take: 12 },
  { dataset: "sand3d-objaverse", query: "boat", take: 14 },
  { dataset: "sand3d-objaverse", query: "car", take: 12 },
  { dataset: "sand3d-objaverse", query: "microscope", take: 12 },
  { dataset: "sand3d-objaverse", query: "violin", take: 12 },
  { dataset: "sand3d-objaverse", query: "robot", take: 14 },
  { dataset: "sand3d-objaverse", query: "bird", take: 10 },
];

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const vaultRoot = path.join(repoRoot, "custom-library", "sand3d-vault");
  const vaultPacksDir = path.join(vaultRoot, "packs");
  const manifestPath = path.join(vaultRoot, "vault-manifest.json");
  mkdirSync(vaultPacksDir, { recursive: true });

  const isAllMode = argv.includes("--all") || argv.includes("--full");
  const isStarterFlag = argv.includes("--starter");
  const maxNewAssets = isAllMode
    ? parseIntArg(argv, "--max", 120_000)
    : parseIntArg(argv, "--max", isStarterFlag ? 340 : 400);
  const concurrency = Math.max(1, Math.min(20, parseIntArg(argv, "--concurrency", 14)));
  const maxUsdaBytes = Math.max(64, parseIntArg(argv, "--max-usda-kb", 1280)) * 1024;

  const manifest: VaultManifestV1 = existsSync(manifestPath)
    ? (JSON.parse(readFileSync(manifestPath, "utf8")) as VaultManifestV1)
    : {
        schemaVersion: 1,
        updatedAtIso: new Date().toISOString(),
        upstreamDatasets: {},
        harvestedOrigins: {},
      };

  const t0 = performance.now();
  const discovered = await discoverUpstreamSandflowDatasets();
  await ensureOfflineSand3dToolchainWheel(vaultRoot, manifest);

  const byDomain = loadExistingDomainItems(vaultPacksDir);
  const seenOrigins = new Set<string>();
  for (const items of byDomain.values()) {
    for (const it of items) {
      const key = `${it.dataset}:${it.entryId}`;
      if (!manifest.harvestedOrigins[key]) {
        manifest.harvestedOrigins[key] = it.usdaSha256 ?? `existing-${it.usdaBytes}`;
      }
      seenOrigins.add(key);
    }
  }

  const migratedCount = migrateLegacyMixedShardsIfPresent(
    repoRoot,
    byDomain,
    seenOrigins,
    manifest,
  );

  let changedDatasets = 0;
  for (const ds of discovered) {
    const prev = manifest.upstreamDatasets[ds.shortId];
    if (!prev || prev.commitSha !== ds.commitSha) {
      changedDatasets += 1;
      manifest.upstreamDatasets[ds.shortId] = {
        repoId: ds.repoId,
        commitSha: ds.commitSha,
        lastModified: ds.lastModified,
        cursorOffset: prev?.cursorOffset ?? 0,
        exhausted: false,
      };
    }
  }

  console.log(
    `[sync:sand3d] Sovereign Local Vault: ${vaultRoot}\n` +
      `[sync:sand3d] Auto-discovered ${discovered.length} Sandflow datasets (${changedDatasets} with new/unseen commitSha) · existing local assets: ${seenOrigins.size}`,
  );

  const candidateQueue: Array<{ row: RawHfSand3dRow; nextCursor?: number }> = [];
  const queuedOrigins = new Set<string>();
  const enqueueRow = (r: RawHfSand3dRow, nextCursor?: number): boolean => {
    const key = `${r.dataset}:${r.id}`;
    if (queuedOrigins.has(key)) return false;
    if (r.usda_bytes > maxUsdaBytes) return false;
    const prevSha = manifest.harvestedOrigins[key];
    if (prevSha && (!r.usda_sha256 || prevSha === r.usda_sha256)) {
      return false;
    }
    // Allow updated upstream SHA to recompile cleanly
    seenOrigins.delete(key);
    queuedOrigins.add(key);
    candidateQueue.push({ row: r, nextCursor });
    return true;
  };

  const existingNatureCount =
    (byDomain.get("05-nature-trees-flora")?.length ?? 0) +
    (byDomain.get("06-nature-rocks-water")?.length ?? 0);

  // 1. High-Impact 12-Domain Starter Seed (does not advance sequential cursorOffset past unqueued rows)
  if (isStarterFlag || existingNatureCount < 80 || seenOrigins.size < 1200) {
    console.log("[sync:sand3d] Running targeted 12-domain high-impact keyword discovery...");
    const searchBatches = await Promise.all(
      STARTER_HIGH_IMPACT_QUERIES.map(async (q) => {
        const rows = await searchRowsKeyword(q.dataset, q.query, q.take * 2);
        return rows.slice(0, q.take);
      }),
    );
    for (const batch of searchBatches) {
      for (const row of batch) {
        enqueueRow(row);
      }
    }
    for (const ds of ["sand3d-nature", "sand3d-articraft", "sand3d-simready", "sand3d-cad"] as const) {
      const dsState = manifest.upstreamDatasets[ds];
      const off = dsState?.cursorOffset ?? 0;
      try {
        const page = await fetchRowsPage(ds, off, 35);
        for (const r of page.rows) {
          enqueueRow(r);
        }
      } catch {
        // Ignore transient page skip
      }
    }
  }

  // 2. Multi-page sequential cursor drain when `--full` / `--all` or additional `--max` budget remains
  if (isAllMode || candidateQueue.length < maxNewAssets) {
    for (const ds of discovered) {
      if (candidateQueue.length >= maxNewAssets * 1.2) break;
      const st = manifest.upstreamDatasets[ds.shortId]!;
      if (st.exhausted) continue;
      let localCursor = st.cursorOffset;
      while (!st.exhausted && candidateQueue.length < maxNewAssets * 1.2) {
        try {
          const page = await fetchRowsPage(ds.shortId, localCursor, 100);
          if (page.rows.length === 0) {
            st.cursorOffset = localCursor;
            st.exhausted = true;
            break;
          }
          let hitCap = false;
          for (let ri = 0; ri < page.rows.length; ri += 1) {
            const r = page.rows[ri]!;
            const nextOff = localCursor + ri + 1;
            const added = enqueueRow(r, nextOff);
            if (!added) {
              // Already harvested or oversize: safe to advance cursor if no earlier uncompiled items pending
              if (candidateQueue.length === 0) {
                st.cursorOffset = Math.max(st.cursorOffset, nextOff);
              }
            }
            if (candidateQueue.length >= maxNewAssets * 1.2) {
              hitCap = true;
              break;
            }
          }
          localCursor += page.rows.length;
          if (!hitCap && page.reachedEnd) {
            st.exhausted = true;
            break;
          }
          if (hitCap) break;
        } catch {
          break;
        }
      }
    }
  }

  const targetSlice = candidateQueue.slice(0, Math.ceil(maxNewAssets * 1.2));
  let newlyCompiled = 0;
  let queueCursor = 0;
  const newDnaRecords: DnaProgramRecord[] = [];
  const dirtyDomains = new Set<Sand3dVaultDomainId>();

  if (migratedCount > 0) {
    for (const spec of SAND3D_VAULT_DOMAINS) {
      if ((byDomain.get(spec.id)?.length ?? 0) > 0) {
        dirtyDomains.add(spec.id);
      }
    }
  }

  if (targetSlice.length > 0 && maxNewAssets > 0) {
    console.log(
      `[sync:sand3d] Compiling up to ${maxNewAssets} new/updated Sand3D assets (${concurrency} workers, v2.0 PBR + Sub-Parts + Dual-LOD)...`,
    );

    const workers = Array.from({ length: concurrency }, async () => {
      while (newlyCompiled < maxNewAssets) {
        const idx = queueCursor;
        queueCursor += 1;
        if (idx >= targetSlice.length) break;
        const entry = targetSlice[idx]!;
        const row = entry.row;
        const originKey = `${row.dataset}:${row.id}`;
        if (seenOrigins.has(originKey)) continue;

        try {
          const compiled = await compileCandidateRow(row);
          if (!compiled || newlyCompiled >= maxNewAssets) continue;
          if (seenOrigins.has(originKey)) continue;

          seenOrigins.add(originKey);
          manifest.harvestedOrigins[originKey] = compiled.usdaSha256;
          if (entry.nextCursor !== undefined) {
            const dsSt = manifest.upstreamDatasets[row.dataset];
            if (dsSt) dsSt.cursorOffset = Math.max(dsSt.cursorOffset, entry.nextCursor);
          }
          // Evict any older SHA version sharing the same origin or assetId before inserting updated item
          for (const [domId, list] of byDomain.entries()) {
            const beforeLen = list.length;
            const filtered = list.filter(
              (prev) =>
                prev.catalogEntry.id !== compiled.item.catalogEntry.id &&
                `${prev.dataset}:${prev.entryId}` !== originKey,
            );
            if (filtered.length !== beforeLen) {
              byDomain.set(domId, filtered);
              dirtyDomains.add(domId);
            }
          }
          const dom = compiled.item.vaultDomain ?? "04-kitchen-everyday";
          byDomain.get(dom)!.push(compiled.item);
          dirtyDomains.add(dom);
          if (compiled.dna) {
            newDnaRecords.push(compiled.dna);
          }
          newlyCompiled += 1;
          if (newlyCompiled % 50 === 0) {
            console.log(`[sync:sand3d]   -> ${newlyCompiled}/${maxNewAssets} compiled...`);
          }
        } catch {
          // Skip malformed upstream USDA row cleanly
        }
      }
    });

    await Promise.all(workers);
  }

  // 3. Flush all dirty semantic domain `.s3dpack` files + parametric DNA `.s3dsrc` + Brotli global `vault-index.s3didx`
  let totalVaultAssets = 0;
  let totalVaultPackBytes = 0;
  let activeDomainCount = 0;

  for (const spec of SAND3D_VAULT_DOMAINS) {
    const items = byDomain.get(spec.id) ?? [];
    totalVaultAssets += items.length;
    if (items.length > 0) activeDomainCount += 1;

    if (dirtyDomains.has(spec.id)) {
      const flushed = flushDomainPacksSync(vaultPacksDir, spec.id, items);
      totalVaultPackBytes += flushed.packBytes;
    } else {
      const domDir = path.join(vaultPacksDir, spec.id);
      if (existsSync(domDir)) {
        for (const f of readdirSync(domDir)) {
          if (f.endsWith(".s3dpack")) {
            totalVaultPackBytes += statSync(path.join(domDir, f)).size;
          }
        }
      }
    }
  }

  appendDnaProgramsSync(vaultRoot, newDnaRecords);
  const indexPath = writeSand3dGlobalIndexFileSync(repoRoot);

  manifest.updatedAtIso = new Date().toISOString();
  const tmpManifest = `${manifestPath}.${process.pid}.tmp`;
  writeFileSync(tmpManifest, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  renameSync(tmpManifest, manifestPath);

  const elapsedSec = ((performance.now() - t0) / 1000).toFixed(1);
  const totalMb = (totalVaultPackBytes / (1024 * 1024)).toFixed(2);
  console.log(
    `[sync:sand3d] DONE in ${elapsedSec}s — ${totalVaultAssets} local assets organized across ${activeDomainCount}/12 semantic domains (${totalMb} MB total)\n` +
      `[sync:sand3d] Global search index: ${indexPath} (${(statSync(indexPath).size / 1024).toFixed(1)} KB) · newly compiled: ${newlyCompiled} · migrated: ${migratedCount} · DNA programs archived: ${newDnaRecords.length}`,
  );
  for (const spec of SAND3D_VAULT_DOMAINS) {
    const cnt = byDomain.get(spec.id)?.length ?? 0;
    console.log(`  - ${spec.id.padEnd(28)} : ${String(cnt).padStart(5)} assets`);
  }
}

main().catch((err) => {
  console.error("[sync:sand3d] Fatal error:", err);
  process.exitCode = 1;
});
