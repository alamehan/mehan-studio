import { isRelevantSand3dTitle } from "./Sand3dRelevance.js";
import {
  convertSand3dUsdaToGlb,
  type UsdaToGlbConversionResult,
} from "./UsdaToGlbConverter.js";

export type Sand3dDatasetShortId =
  | "sand3d-articraft"
  | "sand3d-objaverse"
  | "sand3d-nature"
  | "sand3d-simready"
  | "sand3d-cad"
  | "sand3d-automate";

export const SAND3D_DATASETS: readonly Sand3dDatasetShortId[] = [
  "sand3d-articraft",
  "sand3d-objaverse",
  "sand3d-nature",
  "sand3d-simready",
  "sand3d-cad",
  "sand3d-automate",
];

export const DEFAULT_MAX_USDA_BYTES = 2_200_000;

export interface Sand3dSearchHit {
  dataset: Sand3dDatasetShortId;
  entryId: string;
  title: string;
  family: string;
  usdaPath: string;
  usdaBytes: number;
  nJoints: number;
  nParts: number;
  fScore: number;
  relevanceScore: number;
  license: "CC-BY-4.0";
  upstreamAttribution?: string;
  thumbnailUrl?: string;
  datasetUrl: string;
  usdaDownloadUrl: string;
}

export interface Sand3dAttributionRecord {
  runtimeAssetId: string;
  dataset: Sand3dDatasetShortId;
  entryId: string;
  title: string;
  license: "CC-BY-4.0";
  citation: string;
  sourceUrl: string;
}

export interface CompiledSand3dAssetBundle {
  runtimeAssetId: string;
  hit: Sand3dSearchHit;
  conversion: UsdaToGlbConversionResult;
  attribution: Sand3dAttributionRecord;
}

export interface SearchSand3dOptions {
  query: string;
  datasets?: readonly Sand3dDatasetShortId[];
  preferArticulated?: boolean;
  maxUsdaBytes?: number;
  limit?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

function sanitizeKeySegment(raw: string): string {
  return (
    raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "item"
  );
}

/**
 * Computes the canonical deterministic runtime asset ID used across `ArticulatedGlb`,
 * `SocketSolver`, `StageRuntime`, and `<workspace>/custom-library/sand3d/<id>.glb`.
 */
export function computeSand3dRuntimeAssetId(source: {
  query: string;
  dataset?: string;
  entryId?: string;
}): string {
  if (source.dataset && source.entryId) {
    const ds = sanitizeKeySegment(source.dataset.replace(/^Sandflow\//i, ""));
    const eid = sanitizeKeySegment(source.entryId);
    return `sand3d--${ds}--${eid}`;
  }
  return `sand3d--q--${sanitizeKeySegment(source.query)}`;
}

function inferTitleFromRow(row: Record<string, unknown>): string {
  const entry = typeof row.entry === "string" ? row.entry.trim() : "";
  if (entry) return entry.replace(/_/g, " ");
  const family = typeof row.family === "string" ? row.family.trim() : "";
  const id = typeof row.id === "string" ? row.id.trim() : "object";
  const program = typeof row.program === "string" ? row.program : "";
  const fnMatch = /def\s+([a-zA-Z0-9_]+)\s*\(/.exec(program);
  if (fnMatch && fnMatch[1] && fnMatch[1] !== "build" && fnMatch[1] !== "main") {
    return fnMatch[1].replace(/_/g, " ");
  }
  return family ? `${family.replace(/_/g, " ")} ${id.slice(0, 8)}` : id;
}

function chooseSearchDatasets(
  query: string,
  explicit?: readonly Sand3dDatasetShortId[],
): Sand3dDatasetShortId[] {
  if (explicit && explicit.length > 0) return [...explicit];
  const low = query.toLowerCase();
  if (/\b(tree|plant|flower|leaf|rock|stone|mushroom|moss|bush|grass|coral|pine|oak)\b/.test(low)) {
    return ["sand3d-nature", "sand3d-objaverse", "sand3d-simready"];
  }
  if (/\b(gear|hinge|valve|clamp|bearing|actuator|piston|vise|mechanism|gantry)\b/.test(low)) {
    return ["sand3d-articraft", "sand3d-automate", "sand3d-cad"];
  }
  return ["sand3d-simready", "sand3d-objaverse", "sand3d-articraft"];
}

function scoreSand3dCandidate(
  queryTokens: readonly string[],
  fullQueryLower: string,
  title: string,
  family: string,
  usdaBytes: number,
  nJoints: number,
  fScore: number,
  preferArticulated: boolean,
): number {
  const titleNorm = title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const familyNorm = family.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const titleWords = new Set(titleNorm.split(/\s+/).filter(Boolean));
  const familyWords = new Set(familyNorm.split(/\s+/).filter(Boolean));

  let score = 0;
  if (titleNorm === fullQueryLower || familyNorm === fullQueryLower) {
    score += 150;
  } else if (titleNorm.startsWith(`${fullQueryLower} `) || titleNorm.endsWith(` ${fullQueryLower}`)) {
    score += 115;
  }

  let matchedHeaderToken = false;
  for (const tok of queryTokens) {
    if (titleWords.has(tok) || familyWords.has(tok)) {
      score += 92;
      matchedHeaderToken = true;
    } else if (titleNorm.includes(tok) || familyNorm.includes(tok)) {
      score += 46;
      matchedHeaderToken = true;
    }
  }

  // Demote hits that only matched buried inside the Python `program` source column (e.g. `armored_car` -> `headlamp`)
  if (!matchedHeaderToken) {
    score += 4;
  }

  // Prefer whole everyday objects over sub-assemblies / industrial machine jigs unless explicitly requested
  const lastWord = queryTokens[queryTokens.length - 1];
  if (lastWord && (titleNorm.endsWith(` ${lastWord}`) || familyNorm.endsWith(` ${lastWord}`))) {
    score += 38;
  }
  const industrialSubpartRx =
    /\b(vise|gantry|actuator|crankset|seatpost|manifold|fixture|jig|chuck|collet|leadscrew|caliper)\b/;
  if (!industrialSubpartRx.test(fullQueryLower) && industrialSubpartRx.test(`${titleNorm} ${familyNorm}`)) {
    score -= 62;
  }

  if (nJoints > 0) {
    score += preferArticulated ? 42 : 16;
  }
  score += Math.round(Math.max(0, Math.min(1, fScore)) * 18);

  if (usdaBytes >= 12_000 && usdaBytes <= 680_000) {
    score += 10;
  } else if (usdaBytes > 1_400_000) {
    score -= 8;
  }

  return score;
}

const inMemoryCompiledCache = new Map<string, CompiledSand3dAssetBundle>();

/**
 * Searches the 100,000+ open-source (`CC-BY-4.0`) `Sandflow/sand3d-*` datasets on Hugging Face,
 * re-ranking by semantic `entry`/`family` relevance and filtering out oversized megascenes.
 */
export async function searchSand3dHub(
  options: SearchSand3dOptions,
): Promise<Sand3dSearchHit[]> {
  const cleanQuery = options.query.trim();
  if (!cleanQuery) return [];
  const fetchFn = options.fetchImpl ?? (typeof fetch !== "undefined" ? fetch : undefined);
  if (!fetchFn) return [];

  const maxUsdaBytes = options.maxUsdaBytes ?? DEFAULT_MAX_USDA_BYTES;
  const limit = options.limit ?? 18;
  const timeoutMs = options.timeoutMs ?? 20_000;
  const preferArticulated = Boolean(options.preferArticulated);

  const fullQueryLower = cleanQuery.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const queryTokens = fullQueryLower.split(/\s+/).filter((t) => t.length >= 2);
  if (queryTokens.length === 0) return [];

  const datasets = chooseSearchDatasets(cleanQuery, options.datasets);
  const primarySearchTerm = queryTokens[queryTokens.length - 1] ?? fullQueryLower;
  const normalizedSearchTerm = (
    fullQueryLower.length <= 28 ? fullQueryLower : primarySearchTerm
  ).trim();

  const queryOneDataset = async (ds: Sand3dDatasetShortId): Promise<Sand3dSearchHit[]> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const url = `https://datasets-server.huggingface.co/search?dataset=${encodeURIComponent(
        `Sandflow/${ds}`,
      )}&config=default&split=train&query=${encodeURIComponent(
        normalizedSearchTerm,
      )}&offset=0&length=16`;
      const resp = await fetchFn(url, { signal: controller.signal });
      if (!resp.ok) return [];
      const payload = (await resp.json()) as {
        rows?: Array<{ row?: Record<string, unknown> }>;
      };
      const rows = Array.isArray(payload.rows) ? payload.rows : [];
      const hits: Sand3dSearchHit[] = [];

      for (const wrapper of rows) {
        const row = wrapper.row;
        if (!row) continue;
        const usdaPath =
          typeof row.usda_path === "string"
            ? row.usda_path.trim()
            : typeof row.usda === "string"
              ? row.usda.trim()
              : "";
        const entryId = typeof row.id === "string" ? row.id.trim() : "";
        const usdaBytes = typeof row.usda_bytes === "number" ? row.usda_bytes : 0;
        if (!usdaPath || !entryId || usdaBytes <= 0 || usdaBytes > maxUsdaBytes) {
          continue;
        }

        const title = inferTitleFromRow(row);
        const family = typeof row.family === "string" ? row.family : "";
        const nJoints = typeof row.n_joints === "number" ? row.n_joints : 0;
        const nParts =
          typeof row.n_parts === "number"
            ? row.n_parts
            : Math.max(1, nJoints + 1);
        const fScore = typeof row.f_score === "number" ? row.f_score : 0.75;
        const upstreamAttribution =
          typeof row.attribution === "string" && row.attribution.trim().length > 0
            ? row.attribution.trim()
            : undefined;
        const renderObj =
          row.render && typeof row.render === "object"
            ? (row.render as { src?: unknown })
            : undefined;
        const thumbnailUrl =
          typeof renderObj?.src === "string" && renderObj.src.startsWith("https://")
            ? renderObj.src
            : undefined;

        const relevanceScore = scoreSand3dCandidate(
          queryTokens,
          fullQueryLower,
          title,
          family,
          usdaBytes,
          nJoints,
          fScore,
          preferArticulated,
        );

        hits.push({
          dataset: ds,
          entryId,
          title,
          family,
          usdaPath,
          usdaBytes,
          nJoints,
          nParts,
          fScore,
          relevanceScore,
          license: "CC-BY-4.0",
          ...(upstreamAttribution ? { upstreamAttribution } : {}),
          ...(thumbnailUrl ? { thumbnailUrl } : {}),
          datasetUrl: `https://huggingface.co/datasets/Sandflow/${ds}`,
          usdaDownloadUrl: `https://huggingface.co/datasets/Sandflow/${ds}/resolve/main/${usdaPath}`,
        });
      }
      return hits;
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  };

  const perDs = await Promise.all(datasets.map((ds) => queryOneDataset(ds)));
  let allHits = perDs.flat();

  // Fallback sweep to `sand3d-objaverse` (66.8K items) if specialized fast collections returned 0 hits
  if (allHits.length === 0 && !options.datasets) {
    allHits = await queryOneDataset("sand3d-objaverse");
  }

  // Retry with the head noun token if multi-word phrase was too specific for HF FTS
  if (allHits.length === 0 && queryTokens.length > 1) {
    const fallbackNoun = queryTokens[queryTokens.length - 1]!;
    return searchSand3dHub({
      ...options,
      query: fallbackNoun,
    });
  }

  allHits.sort((a, b) => b.relevanceScore - a.relevanceScore || a.usdaBytes - b.usdaBytes);

  const seen = new Set<string>();
  allHits = allHits.filter((h) => {
    const key = `${h.dataset}:${h.entryId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return allHits.slice(0, limit);
}

/**
 * Downloads a specific `Sandflow/sand3d-*` `.usda` file (or resolves the top-ranked search hit for `query`),
 * compiles it to a Khronos `glTF 2.0` `.glb` binary in `< 15 ms` pure TypeScript, and builds its `CC-BY-4.0` attribution.
 */
export async function resolveAndCompileSand3dAsset(options: {
  query: string;
  dataset?: Sand3dDatasetShortId;
  entryId?: string;
  usdaPath?: string;
  preferArticulated?: boolean;
  maxUsdaBytes?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<CompiledSand3dAssetBundle | null> {
  const runtimeAssetId = computeSand3dRuntimeAssetId({
    query: options.query,
    dataset: options.dataset,
    entryId: options.entryId,
  });
  const cached = inMemoryCompiledCache.get(runtimeAssetId);
  if (cached) return cached;

  const fetchFn = options.fetchImpl ?? (typeof fetch !== "undefined" ? fetch : undefined);
  if (!fetchFn) return null;

  let targetHit: Sand3dSearchHit | null = null;
  if (options.dataset && options.entryId && options.usdaPath) {
    const validDs = (SAND3D_DATASETS as readonly string[]).includes(options.dataset);
    const cleanUsdaPath = options.usdaPath.replace(/^\/+/, "");
    const safeUsdaPath =
      /^[a-zA-Z0-9_./-]+\.usda$/i.test(cleanUsdaPath) && !cleanUsdaPath.includes("..");
    if (!validDs || !safeUsdaPath) {
      return null;
    }
    targetHit = {
      dataset: options.dataset,
      entryId: options.entryId,
      title: options.query,
      family: "",
      usdaPath: cleanUsdaPath,
      usdaBytes: 0,
      nJoints: 0,
      nParts: 1,
      fScore: 0.85,
      relevanceScore: 200,
      license: "CC-BY-4.0",
      datasetUrl: `https://huggingface.co/datasets/Sandflow/${options.dataset}`,
      usdaDownloadUrl: `https://huggingface.co/datasets/Sandflow/${options.dataset}/resolve/main/${cleanUsdaPath}`,
    };
  } else {
    const searchQuery = options.entryId ? options.entryId : options.query;
    const candidates = await searchSand3dHub({
      query: searchQuery,
      datasets: options.dataset ? [options.dataset] : undefined,
      preferArticulated: options.preferArticulated,
      maxUsdaBytes: options.maxUsdaBytes,
      limit: 12,
      timeoutMs: options.timeoutMs,
      fetchImpl: fetchFn,
    });
    if (options.entryId) {
      targetHit =
        candidates.find((c) => c.entryId === options.entryId) ?? candidates[0] ?? null;
    } else {
      // Automatic pick: only an asset that really names the thing (else the caller's stand-in).
      targetHit = candidates.find((c) => isRelevantSand3dTitle(options.query, c.title)) ?? null;
    }
  }

  if (!targetHit) return null;

  const exactRuntimeId = computeSand3dRuntimeAssetId({
    query: options.query,
    dataset: targetHit.dataset,
    entryId: targetHit.entryId,
  });
  const exactCached = inMemoryCompiledCache.get(exactRuntimeId);
  if (exactCached) {
    inMemoryCompiledCache.set(runtimeAssetId, exactCached);
    return exactCached;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 25_000);
  try {
    const maxBytes = options.maxUsdaBytes ?? DEFAULT_MAX_USDA_BYTES;
    const resp = await fetchFn(targetHit.usdaDownloadUrl, { signal: controller.signal });
    if (!resp.ok) return null;
    const declaredLen = Number(resp.headers?.get?.("content-length") ?? "0");
    if (Number.isFinite(declaredLen) && declaredLen > maxBytes * 1.35) {
      return null;
    }
    const usdaText = await resp.text();
    if (usdaText.length > maxBytes * 1.35) return null;

    const conversion = convertSand3dUsdaToGlb(usdaText, {
      assetId: exactRuntimeId,
      snapToGroundAndCenterXZ: true,
    });

    const attribution: Sand3dAttributionRecord = {
      runtimeAssetId: exactRuntimeId,
      dataset: targetHit.dataset,
      entryId: targetHit.entryId,
      title: targetHit.title,
      license: "CC-BY-4.0",
      citation: targetHit.upstreamAttribution
        ? `${targetHit.upstreamAttribution} (Sandflow/${targetHit.dataset}, CC-BY-4.0)`
        : `Sand3D (${targetHit.dataset}/${targetHit.entryId}, "${targetHit.title}") by Sandflow — Licensed under CC-BY-4.0`,
      sourceUrl: targetHit.datasetUrl,
    };

    const bundle: CompiledSand3dAssetBundle = {
      runtimeAssetId: exactRuntimeId,
      hit: targetHit,
      conversion,
      attribution,
    };

    if (inMemoryCompiledCache.size >= 48) {
      const oldest = inMemoryCompiledCache.keys().next().value;
      if (oldest) inMemoryCompiledCache.delete(oldest);
    }
    inMemoryCompiledCache.set(exactRuntimeId, bundle);
    inMemoryCompiledCache.set(runtimeAssetId, bundle);
    return bundle;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
