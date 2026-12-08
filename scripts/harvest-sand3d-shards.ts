import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  type CompiledSand3dAssetBundle,
  compileSand3dBundleToPackItem,
  computeSand3dRuntimeAssetId,
  convertSand3dUsdaToGlb,
  encodeSand3dPackBuffer,
  readSand3dPackTocFromFileSync,
  type Sand3dDatasetShortId,
  type UnpackedSand3dShardItem,
  writeSand3dPackFileAtomicSync,
} from "@mehan-studio/pipeline";

interface DatasetFeedSpec {
  dataset: Sand3dDatasetShortId;
  weightPagesPerCycle: number;
}

const DATASET_FEEDS: readonly DatasetFeedSpec[] = [
  { dataset: "sand3d-articraft", weightPagesPerCycle: 3 },
  { dataset: "sand3d-objaverse", weightPagesPerCycle: 4 },
  { dataset: "sand3d-simready", weightPagesPerCycle: 2 },
  { dataset: "sand3d-automate", weightPagesPerCycle: 1 },
  { dataset: "sand3d-nature", weightPagesPerCycle: 1 },
  { dataset: "sand3d-cad", weightPagesPerCycle: 1 },
];

interface RawHfSand3dRow {
  dataset: Sand3dDatasetShortId;
  id: string;
  entry?: string | null;
  family?: string | null;
  subject?: string | null;
  usda_path: string;
  usda_bytes: number;
  n_joints?: number | null;
  f_score?: number | null;
  attribution?: string | null;
}

interface HarvestCursorState {
  offsetsByDataset: Record<string, number>;
  exhaustedDatasets: string[];
}

function parseIntArg(argv: readonly string[], flag: string, fallback: number): number {
  const idx = argv.indexOf(flag);
  if (idx >= 0 && idx + 1 < argv.length) {
    const parsed = Number.parseInt(argv[idx + 1]!, 10);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return fallback;
}

function parseStrArg(argv: readonly string[], flag: string): string | undefined {
  const idx = argv.indexOf(flag);
  if (idx >= 0 && idx + 1 < argv.length) {
    return argv[idx + 1];
  }
  return undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(url: string, maxAttempts = 4, timeoutMs = 20000): Promise<Response> {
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
          retryHeader > 0 ? retryHeader * 1000 : Math.min(8000, 650 * Math.pow(2, attempt));
        await sleep(backoffMs);
        continue;
      }
      throw new Error(`HTTP ${res.status} for ${url}`);
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (attempt + 1 < maxAttempts) {
        await sleep(Math.min(6000, 500 * Math.pow(2, attempt)));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

async function fetchRowsPage(
  dataset: Sand3dDatasetShortId,
  offset: number,
  length = 100,
): Promise<{ rows: RawHfSand3dRow[]; reachedEnd: boolean }> {
  const url = `https://datasets-server.huggingface.co/rows?dataset=Sandflow/${dataset}&config=default&split=train&offset=${offset}&length=${length}`;
  const res = await fetchWithRetry(url, 4, 25000);
  const data = (await res.json()) as {
    rows?: Array<{ row?: Record<string, unknown> }>;
    num_rows_total?: number;
  };
  const rawList = data.rows ?? [];
  const parsed: RawHfSand3dRow[] = [];
  for (const wrapper of rawList) {
    const r = wrapper.row;
    if (!r) continue;
    const id = typeof r.id === "string" ? r.id : "";
    const usdaPath = typeof r.usda_path === "string" ? r.usda_path : "";
    const usdaBytes = typeof r.usda_bytes === "number" ? r.usda_bytes : Number(r.usda_bytes ?? 0);
    if (!id || !usdaPath || !Number.isFinite(usdaBytes) || usdaBytes <= 0) continue;
    parsed.push({
      dataset,
      id,
      entry: typeof r.entry === "string" ? r.entry : null,
      family: typeof r.family === "string" ? r.family : null,
      subject: typeof r.subject === "string" ? r.subject : null,
      usda_path: usdaPath,
      usda_bytes: usdaBytes,
      n_joints: typeof r.n_joints === "number" ? r.n_joints : 0,
      f_score: typeof r.f_score === "number" ? r.f_score : 0.95,
      attribution: typeof r.attribution === "string" ? r.attribution : null,
    });
  }
  const reachedEnd =
    rawList.length < length ||
    (typeof data.num_rows_total === "number" && offset + rawList.length >= data.num_rows_total);
  return { rows: parsed, reachedEnd };
}

function deriveReadableTitle(row: RawHfSand3dRow): string {
  const candidates = [
    row.entry,
    row.subject,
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

async function compileCandidateRow(row: RawHfSand3dRow): Promise<UnpackedSand3dShardItem | null> {
  const usdaUrl = `https://huggingface.co/datasets/Sandflow/${row.dataset}/resolve/main/${row.usda_path}`;
  const res = await fetchWithRetry(usdaUrl, 3, 25000);
  const usdaText = await res.text();
  if (!usdaText.includes("#usda")) return null;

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
      family: row.family ?? title,
      usdaPath: row.usda_path,
      usdaBytes: usdaText.length,
      nJoints: conversion.joints.length,
      nParts: Math.max(1, conversion.joints.length + 1),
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

  return compileSand3dBundleToPackItem(bundle);
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const startShard = parseIntArg(argv, "--shard", 0);
  const shardCount = Math.max(1, parseIntArg(argv, "--shards", 1));
  const perShard = Math.max(1, parseIntArg(argv, "--per-shard", 1000));
  const maxUsdaKb = parseIntArg(argv, "--max-usda-kb", 1024);
  const maxUsdaBytes = maxUsdaKb > 0 ? maxUsdaKb * 1024 : Number.POSITIVE_INFINITY;
  const concurrency = Math.max(1, Math.min(32, parseIntArg(argv, "--concurrency", 20)));
  const force = argv.includes("--force");
  const outDir = path.resolve(
    parseStrArg(argv, "--out-dir") ?? path.join(repoRoot, "custom-library", "sand3d-packs"),
  );

  mkdirSync(outDir, { recursive: true });

  // Scan existing shards so no origin asset or catalog ID is ever duplicated across 100+ shards
  const seenOriginKeys = new Set<string>();
  const seenCatalogIds = new Set<string>();
  const existingFiles = readdirSync(outDir).filter((f) => f.endsWith(".s3dpack"));

  for (const fileName of existingFiles) {
    const m = /^shard-(\d+)\.s3dpack$/.exec(fileName);
    const fileShardIdx = m ? Number.parseInt(m[1]!, 10) : -1;
    if (
      force &&
      fileShardIdx >= startShard &&
      fileShardIdx < startShard + shardCount
    ) {
      continue;
    }
    try {
      const hdr = readSand3dPackTocFromFileSync(path.join(outDir, fileName));
      for (const e of hdr.toc.entries) {
        seenOriginKeys.add(`${e.dataset}:${e.entryId}`);
        seenCatalogIds.add(e.catalogEntry.id);
      }
    } catch {
      // Ignore corrupt/unreadable non-pack file
    }
  }

  const cursorPath = path.join(outDir, "harvest-cursor.json");
  let cursor: HarvestCursorState = {
    offsetsByDataset: {},
    exhaustedDatasets: [],
  };
  if (existsSync(cursorPath) && !(force && startShard === 0 && seenOriginKeys.size === 0)) {
    try {
      cursor = JSON.parse(readFileSync(cursorPath, "utf8")) as HarvestCursorState;
    } catch {
      // Start fresh cursor if unreadable
    }
  }

  const exhausted = new Set<string>(cursor.exhaustedDatasets);
  const candidateQueue: RawHfSand3dRow[] = [];

  const refillCandidates = async (neededEstimate: number): Promise<number> => {
    let added = 0;
    while (added < neededEstimate && exhausted.size < DATASET_FEEDS.length) {
      const pageTasks: Array<
        Promise<{ spec: DatasetFeedSpec; offset: number; rows: RawHfSand3dRow[]; reachedEnd: boolean }>
      > = [];

      for (const spec of DATASET_FEEDS) {
        if (exhausted.has(spec.dataset)) continue;
        for (let p = 0; p < spec.weightPagesPerCycle; p += 1) {
          const curOffset = cursor.offsetsByDataset[spec.dataset] ?? 0;
          cursor.offsetsByDataset[spec.dataset] = curOffset + 100;
          pageTasks.push(
            fetchRowsPage(spec.dataset, curOffset, 100).then((res) => ({
              spec,
              offset: curOffset,
              ...res,
            })),
          );
        }
      }
      if (pageTasks.length === 0) break;

      // Run metadata page requests in polite batches of 4 to avoid datasets-server 429s
      for (let i = 0; i < pageTasks.length; i += 4) {
        const batch = await Promise.all(pageTasks.slice(i, i + 4));
        for (const page of batch) {
          if (page.reachedEnd) {
            exhausted.add(page.spec.dataset);
          }
          for (const row of page.rows) {
            const originKey = `${row.dataset}:${row.id}`;
            if (seenOriginKeys.has(originKey)) continue;
            if (row.usda_bytes > maxUsdaBytes) continue;
            seenOriginKeys.add(originKey);
            candidateQueue.push(row);
            added += 1;
          }
        }
      }
    }
    cursor.exhaustedDatasets = [...exhausted];
    writeFileSync(cursorPath, `${JSON.stringify(cursor, null, 2)}\n`, "utf8");
    return added;
  };

  console.log(
    `[Sand3D Harvester] Target: shards ${startShard}..${startShard + shardCount - 1} (${perShard} assets/file, maxUsda=${maxUsdaKb > 0 ? `${maxUsdaKb}KB` : "unlimited"}, concurrency=${concurrency}) -> ${outDir}`,
  );

  for (let s = 0; s < shardCount; s += 1) {
    const shardIndex = startShard + s;
    const shardId = `shard-${String(shardIndex).padStart(3, "0")}`;
    const outPath = path.join(outDir, `${shardId}.s3dpack`);

    if (!force && existsSync(outPath)) {
      try {
        const existing = readSand3dPackTocFromFileSync(outPath);
        if (existing.toc.entries.length >= perShard) {
          console.log(
            `[Sand3D Harvester] Skipping ${shardId}.s3dpack (already complete: ${existing.toc.entries.length} assets, ${(existing.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB)`,
          );
          continue;
        }
      } catch {
        // Overwrite invalid pack
      }
    }

    const tShardStart = performance.now();
    const collected: UnpackedSand3dShardItem[] = [];
    let failedCount = 0;

    while (collected.length < perShard) {
      const remaining = perShard - collected.length;
      if (candidateQueue.length < remaining + concurrency * 2) {
        const refilled = await refillCandidates(Math.max(300, Math.ceil(remaining * 1.25)));
        if (refilled === 0 && candidateQueue.length === 0) {
          console.warn(
            `[Sand3D Harvester] Upstream datasets exhausted at ${collected.length}/${perShard} items for ${shardId}.`,
          );
          break;
        }
      }

      const batchSize = Math.min(candidateQueue.length, Math.max(remaining, concurrency));
      const batchRows = candidateQueue.splice(0, batchSize);

      let cursorIdx = 0;
      const workers = Array.from({ length: Math.min(concurrency, batchRows.length) }, async () => {
        while (collected.length < perShard) {
          const myIdx = cursorIdx;
          cursorIdx += 1;
          if (myIdx >= batchRows.length) return;
          const row = batchRows[myIdx]!;
          try {
            const item = await compileCandidateRow(row);
            if (!item) {
              failedCount += 1;
              continue;
            }
            if (collected.length < perShard && !seenCatalogIds.has(item.catalogEntry.id)) {
              seenCatalogIds.add(item.catalogEntry.id);
              collected.push(item);
              if (collected.length % 100 === 0 || collected.length === perShard) {
                const elapsedSec = ((performance.now() - tShardStart) / 1000).toFixed(1);
                console.log(
                  `  [${shardId}] Compiled ${collected.length}/${perShard} assets (${elapsedSec}s elapsed, skipped=${failedCount})`,
                );
              }
            }
          } catch {
            failedCount += 1;
          }
        }
      });

      await Promise.all(workers);
    }

    if (collected.length === 0) {
      console.warn(`[Sand3D Harvester] No assets collected for ${shardId}; stopping.`);
      break;
    }

    const tPack = performance.now();
    const encoded = encodeSand3dPackBuffer({
      shardIndex,
      shardId,
      codec: 1,
      items: collected,
    });
    writeSand3dPackFileAtomicSync(outPath, encoded.buffer);
    const packMs = (performance.now() - tPack).toFixed(0);
    const totalSec = ((performance.now() - tShardStart) / 1000).toFixed(1);

    const dsBreakdown: Record<string, number> = {};
    let articulatedCount = 0;
    let totalUsdaBytes = 0;
    for (const item of collected) {
      dsBreakdown[item.dataset] = (dsBreakdown[item.dataset] ?? 0) + 1;
      if (item.nJoints > 0) articulatedCount += 1;
      totalUsdaBytes += item.usdaBytes;
    }

    console.log(
      `\n[Sand3D Harvester] WROTE ${outPath}\n` +
        `  Assets packed     : ${encoded.toc.entries.length} (articulated: ${articulatedCount})\n` +
        `  Source USDA size  : ${(totalUsdaBytes / (1024 * 1024)).toFixed(2)} MB\n` +
        `  Raw GLB size      : ${(encoded.toc.totalRawGlbBytes / (1024 * 1024)).toFixed(2)} MB\n` +
        `  Single-file pack  : ${(encoded.buffer.byteLength / (1024 * 1024)).toFixed(2)} MB (${(encoded.buffer.byteLength / encoded.toc.entries.length / 1024).toFixed(1)} KB/asset)\n` +
        `  Pack encode time  : ${packMs} ms (total harvest: ${totalSec}s)\n` +
        `  Dataset mix       : ${JSON.stringify(dsBreakdown)}\n`,
    );
  }
}

main().catch((err) => {
  console.error("[Sand3D Harvester] Fatal error:", err);
  process.exit(1);
});
