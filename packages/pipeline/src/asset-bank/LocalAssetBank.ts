import {
  type CatalogPropEntry,
  CatalogPropEntrySchema,
} from "@mehan-studio/assets-core";
import { z } from "zod";
import {
  type CompiledSand3dAssetBundle,
  resolveAndCompileSand3dAsset,
  type Sand3dDatasetShortId,
} from "../sand3d/Sand3dHubClient.js";

export const LocalAssetBankOriginSchema = z.object({
  dataset: z.string().min(1),
  entryId: z.string().min(1),
  usdaPath: z.string().optional(),
  sourceUrl: z.string().min(1),
  citation: z.string().min(1),
});

export const LocalAssetBankEntrySchema = z.object({
  catalogEntry: CatalogPropEntrySchema,
  glbFileName: z.string().regex(/^glb\/[a-z0-9-]+\.glb$/),
  authoringFileName: z.string().regex(/^specs\/[a-z0-9-]+\.authoring\.json$/).optional(),
  byteLength: z.number().int().positive(),
  triangleCount: z.number().int().nonnegative(),
  pinnedAtIso: z.string().min(1),
  sand3dOrigin: LocalAssetBankOriginSchema.optional(),
});

export type LocalAssetBankEntry = z.infer<typeof LocalAssetBankEntrySchema> & {
  catalogEntry: CatalogPropEntry;
};

export const LocalAssetBankManifestSchema = z.object({
  schemaVersion: z.literal(1),
  entries: z.array(LocalAssetBankEntrySchema).default([]),
});

export type LocalAssetBankManifest = {
  schemaVersion: 1;
  entries: LocalAssetBankEntry[];
};

export function sanitizeLocalBankAssetId(raw: string): string {
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/^bank-+/i, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 44);
  return `bank-${slug || "asset"}`;
}

function toTitleCase(raw: string): string {
  return raw
    .trim()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function inferCatalogCategory(
  text: string,
): CatalogPropEntry["category"] {
  const low = text.toLowerCase();
  if (/\b(car|truck|bike|bicycle|boat|ship|scooter|cart|train|plane|aircraft|drone|vehicle)\b/.test(low)) {
    return "vehicle";
  }
  if (/\b(tree|plant|flower|rock|stone|moss|mushroom|cactus|coral|bush|grass|nature)\b/.test(low)) {
    return "nature";
  }
  if (/\b(bench|lamp|gate|fence|sign|barrier|cone|bridge|fountain|statue|street)\b/.test(low)) {
    return "street";
  }
  if (/\b(microscope|flask|beaker|scale|gauge|valve|gear|sensor|lab|science)\b/.test(low)) {
    return "laboratory";
  }
  if (/\b(chair|table|desk|sofa|couch|bed|shelf|cabinet|wardrobe|chest|crate|stool|rack)\b/.test(low)) {
    return "furniture";
  }
  return "artifact";
}

function inferPrimaryMaterialRole(category: CatalogPropEntry["category"], text: string): CatalogPropEntry["primaryRole"] {
  const low = text.toLowerCase();
  if (/\b(glass|crystal|window|bottle|jar)\b/.test(low)) return "glass";
  if (/\b(stone|rock|concrete|marble|ceramic)\b/.test(low)) return "stone";
  if (/\b(sofa|couch|pillow|tent|bag|backpack|cloth)\b/.test(low)) return "fabric";
  if (/\b(book|box|paper|canvas|card)\b/.test(low)) return "paper";
  if (category === "vehicle" || category === "laboratory" || /\b(metal|steel|iron|brass|lamp|tool|engine|robot)\b/.test(low)) {
    return "metal";
  }
  return "wood";
}

/**
 * Converts a compiled `Sand3D` (`CC-BY-4.0`) asset bundle into a permanent, ready-to-stage
 * `LocalAssetBankEntry` + `.glb` binary with ground-snapped dimensions, ergonomic sockets,
 * articulated joint metadata, and commercial attribution.
 */
export function compileSand3dBundleToBankRecord(
  bundle: CompiledSand3dAssetBundle,
  options?: {
    customId?: string;
    customTitleEn?: string;
    customTitleId?: string;
    extraTags?: readonly string[];
    pinnedAtIso?: string;
  },
): {
  entry: LocalAssetBankEntry;
  glbBytes: Uint8Array;
} {
  const rawTitle = options?.customTitleEn?.trim() || toTitleCase(bundle.hit.title || bundle.hit.entryId);
  const titleId = options?.customTitleId?.trim() || `${rawTitle} (Bank Lokal)`;
  const baseSlugSource =
    options?.customId ||
    `${bundle.hit.title || bundle.hit.family || "item"}-${bundle.hit.entryId.slice(0, 8)}`;
  const id = sanitizeLocalBankAssetId(baseSlugSource);

  const combinedText = `${bundle.hit.title} ${bundle.hit.family} ${(options?.extraTags ?? []).join(" ")}`;
  const category = inferCatalogCategory(combinedText);
  const primaryRole = inferPrimaryMaterialRole(category, combinedText);
  const [w, h, d] = bundle.conversion.dimensions;

  const sockets: CatalogPropEntry["sockets"] = {
    top_surface: { position: [0, Number(h.toFixed(4)), 0], rotationDeg: [0, 0, 0] },
    center: { position: [0, Number(h.toFixed(4)), 0], rotationDeg: [0, 0, 0] },
    left: {
      position: [Number((-w * 0.28).toFixed(4)), Number(h.toFixed(4)), 0],
      rotationDeg: [0, 0, 0],
    },
    right: {
      position: [Number((w * 0.28).toFixed(4)), Number(h.toFixed(4)), 0],
      rotationDeg: [0, 0, 0],
    },
    grip_point: {
      position: [0, Number((h * 0.5).toFixed(4)), 0],
      rotationDeg: [0, 0, 0],
    },
  };

  if (/\b(chair|bench|stool|sofa|couch|seat|kursi|bangku)\b/i.test(combinedText)) {
    sockets.seat = {
      position: [0, Number(Math.min(0.54, Math.max(0.34, h * 0.52)).toFixed(4)), 0.02],
      rotationDeg: [0, 0, 0],
    };
  }

  const tagSet = new Set<string>(["local-bank", "sand3d"]);
  for (const tok of combinedText.toLowerCase().split(/[^a-z0-9]+/)) {
    if (tok.length >= 2 && tok.length <= 32) {
      tagSet.add(tok);
    }
  }
  for (const extra of options?.extraTags ?? []) {
    const clean = extra.trim().toLowerCase();
    if (clean) tagSet.add(clean);
  }

  const joints = bundle.conversion.joints.map((j) => j.id);
  const parts = (bundle.conversion.parts ?? []).slice(0, 32);
  const catalogEntry: CatalogPropEntry = {
    id,
    titleEn: rawTitle,
    titleId,
    category,
    license: "CC-BY-4.0",
    dimensions: [
      Number(Math.max(0.04, w).toFixed(4)),
      Number(Math.max(0.04, h).toFixed(4)),
      Number(Math.max(0.04, d).toFixed(4)),
    ],
    primaryRole,
    sockets,
    ...(joints.length > 0 ? { joints } : {}),
    ...(parts.length > 0 ? { parts } : {}),
    recommendedMotions:
      category === "vehicle"
        ? ["slide_in", "shake_impact"]
        : w <= 0.55 && h <= 0.65
          ? ["pop_in", "drop_bounce", "tilt_reveal"]
          : ["pop_in", "wobble_alert"],
    sourceOrigin: "local_bank",
    attribution: bundle.attribution.citation,
    tags: [...tagSet].slice(0, 18),
  };

  const entry: LocalAssetBankEntry = {
    catalogEntry,
    glbFileName: `glb/${id}.glb`,
    byteLength: bundle.conversion.glbBytes.byteLength,
    triangleCount: bundle.conversion.triangleCount,
    pinnedAtIso: options?.pinnedAtIso ?? new Date().toISOString(),
    sand3dOrigin: {
      dataset: bundle.hit.dataset,
      entryId: bundle.hit.entryId,
      ...(bundle.hit.usdaPath ? { usdaPath: bundle.hit.usdaPath } : {}),
      sourceUrl: bundle.attribution.sourceUrl,
      citation: bundle.attribution.citation,
    },
  };

  return {
    entry,
    glbBytes: bundle.conversion.glbBytes,
  };
}

/**
 * Resolves & compiles a `100K Sand3D` (`CC-BY-4.0`) asset from Hugging Face once
 * and returns a permanent `LocalAssetBankEntry` + `.glb` binary ready to persist locally.
 */
export async function resolveAndPinSand3dToBankRecord(options: {
  query: string;
  dataset?: Sand3dDatasetShortId;
  entryId?: string;
  usdaPath?: string;
  customId?: string;
  customTitleEn?: string;
  customTitleId?: string;
  extraTags?: readonly string[];
  fetchImpl?: typeof fetch;
}): Promise<{ entry: LocalAssetBankEntry; glbBytes: Uint8Array } | null> {
  const bundle = await resolveAndCompileSand3dAsset({
    query: options.query,
    dataset: options.dataset,
    entryId: options.entryId,
    usdaPath: options.usdaPath,
    preferArticulated: true,
    fetchImpl: options.fetchImpl,
  });
  if (!bundle) return null;
  return compileSand3dBundleToBankRecord(bundle, {
    customId: options.customId,
    customTitleEn: options.customTitleEn,
    customTitleId: options.customTitleId,
    extraTags: [options.query, ...(options.extraTags ?? [])],
  });
}
