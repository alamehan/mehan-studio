import type { CatalogPropEntry } from "@mehan-studio/assets-core";
import type { Sand3dDatasetShortId } from "./Sand3dHubClient.js";

export const SAND3D_VAULT_DOMAINS = [
  {
    id: "01-articulated",
    titleEn: "Articulated Props & Mechanisms",
    titleId: "Objek Bersendi & Mekanis",
    defaultCategory: "furniture" as const,
  },
  {
    id: "02-furniture-interior",
    titleEn: "Furniture & Interior",
    titleId: "Furnitur & Interior",
    defaultCategory: "furniture" as const,
  },
  {
    id: "03-appliances-electronics",
    titleEn: "Appliances & Electronics",
    titleId: "Perangkat & Elektronik",
    defaultCategory: "furniture" as const,
  },
  {
    id: "04-kitchen-everyday",
    titleEn: "Kitchen & Everyday Props",
    titleId: "Dapur & Benda Harian",
    defaultCategory: "artifact" as const,
  },
  {
    id: "05-nature-trees-flora",
    titleEn: "Trees, Moss, Ferns & Flora",
    titleId: "Pohon, Lumut, Pakis & Flora",
    defaultCategory: "nature" as const,
  },
  {
    id: "06-nature-rocks-water",
    titleEn: "Rocks, Logs, Terrain & Shoreline",
    titleId: "Batu, Kayu, Kontur & Pesisir",
    defaultCategory: "nature" as const,
  },
  {
    id: "07-architecture-street",
    titleEn: "Architecture, Docks & Street",
    titleId: "Arsitektur, Dermaga & Jalan",
    defaultCategory: "street" as const,
  },
  {
    id: "08-vehicles-transport",
    titleEn: "Vehicles & Transport",
    titleId: "Kendaraan & Transportasi",
    defaultCategory: "vehicle" as const,
  },
  {
    id: "09-tools-laboratory",
    titleEn: "Tools, Science & Laboratory",
    titleId: "Perkakas, Sains & Laboratorium",
    defaultCategory: "laboratory" as const,
  },
  {
    id: "10-music-art-relics",
    titleEn: "Musical Instruments, Art & Relics",
    titleId: "Alat Musik, Seni & Relik",
    defaultCategory: "artifact" as const,
  },
  {
    id: "11-characters-creatures",
    titleEn: "Creatures, Robots & Figurines",
    titleId: "Makhluk, Robot & Figurin",
    defaultCategory: "artifact" as const,
  },
  {
    id: "12-cad-mechanical",
    titleEn: "CAD & Mechanical Assemblies",
    titleId: "CAD & Rakitan Mekanik",
    defaultCategory: "laboratory" as const,
  },
] as const;

export type Sand3dVaultDomainId = (typeof SAND3D_VAULT_DOMAINS)[number]["id"];

export interface Sand3dVaultDomainSummary {
  domain: Sand3dVaultDomainId;
  titleEn: string;
  titleId: string;
  assetCount: number;
  bakedCount?: number;
  packCount: number;
  packBytes: number;
}

export interface Sand3dPackEntryMeta {
  catalogEntry: CatalogPropEntry;
  dataset: Sand3dDatasetShortId;
  entryId: string;
  family: string;
  usdaPath: string;
  usdaBytes: number;
  usdaSha256?: string;
  vaultDomain?: Sand3dVaultDomainId;
  triangleCount: number;
  proxyTriangleCount?: number;
  nJoints: number;
  offset: number;
  compLength: number;
  rawGlbLength: number;
  proxyOffset?: number;
  proxyCompLength?: number;
  proxyRawGlbLength?: number;
}

export interface Sand3dPackTocV1 {
  schemaVersion: 1;
  shardIndex: number;
  shardId: string;
  vaultDomain?: Sand3dVaultDomainId;
  createdAtIso: string;
  totalRawGlbBytes: number;
  totalCompGlbBytes: number;
  entries: Sand3dPackEntryMeta[];
}

export interface Sand3dPackShardSummary {
  shardId: string;
  shardIndex: number;
  vaultDomain?: Sand3dVaultDomainId;
  fileName: string;
  assetCount: number;
  fileSizeBytes: number;
  totalRawGlbBytes: number;
}

export interface Sand3dPackVaultStats {
  packsDir: string;
  shardCount: number;
  totalAssets: number;
  bakedAssets?: number;
  dnaAssets?: number;
  localCompilerReady?: boolean;
  totalPackBytes: number;
  totalRawGlbBytes: number;
  shards: Sand3dPackShardSummary[];
  domains?: Sand3dVaultDomainSummary[];
}

/**
 * Deterministically assigns any Sand3D item into one of the 12 sovereign semantic vault domains.
 */
export function classifySand3dVaultDomain(input: {
  dataset: string;
  title: string;
  family?: string | null;
  subject?: string | null;
  nJoints?: number | null;
}): Sand3dVaultDomainId {
  const ds = input.dataset.toLowerCase();
  const hay = `${input.title} ${input.family ?? ""} ${input.subject ?? ""}`.toLowerCase();
  const joints = input.nJoints ?? 0;

  if (ds === "sand3d-cad" || ds === "sand3d-automate") {
    return joints > 0 && /door|drawer|hinge|clamp|plier|scissor|valve/i.test(hay)
      ? "01-articulated"
      : "12-cad-mechanical";
  }

  if (ds === "sand3d-nature") {
    if (
      /\b(rock|stone|boulder|cliff|pebble|terrain|cave|mountain|log|stump|driftwood|shore|coast|water|pond|lake|coral|reef|sand|island)\b/.test(
        hay,
      )
    ) {
      return "06-nature-rocks-water";
    }
    return "05-nature-trees-flora";
  }

  if (joints > 0 || ds === "sand3d-articraft") {
    return "01-articulated";
  }

  if (
    /\b(tree|oak|pine|birch|willow|palm|bush|shrub|fern|moss|grass|flower|plant|leaf|vine|bamboo|mushroom|cactus|succulent|foliage)\b/.test(
      hay,
    )
  ) {
    return "05-nature-trees-flora";
  }

  if (
    /\b(rock|boulder|stone|cliff|pebble|crystal|coral|driftwood|stump|log|pond|waterfall|terrain)\b/.test(
      hay,
    )
  ) {
    return "06-nature-rocks-water";
  }

  if (
    /\b(car|sedan|truck|bus|van|suv|bicycle|bike|motorcycle|scooter|boat|ship|yacht|canoe|kayak|plane|aircraft|helicopter|drone|train|locomotive|tractor|wagon|rocket|submarine)\b/.test(
      hay,
    )
  ) {
    return "08-vehicles-transport";
  }

  if (
    /\b(dock|pier|bridge|house|building|cabin|tower|arch|gate|fence|wall|bench|streetlight|street_lamp|lantern|fountain|signpost|hydrant|mailbox|gazebo|pavilion|stairs|pillar)\b/.test(
      hay,
    )
  ) {
    return "07-architecture-street";
  }

  if (
    /\b(violin|guitar|piano|drum|trumpet|flute|cello|harp|sax|statue|sculpture|trophy|medal|crown|sword|shield|anchor|artifact|relic|globe|treasure|vase|urn|frame|painting)\b/.test(
      hay,
    )
  ) {
    return "10-music-art-relics";
  }

  if (
    /\b(robot|mech|android|animal|dog|cat|bird|fish|horse|bear|deer|frog|turtle|dragon|creature|monster|character|figurine|doll|skull|skeleton)\b/.test(
      hay,
    )
  ) {
    return "11-characters-creatures";
  }

  if (
    /\b(microscope|telescope|flask|beaker|test_tube|syringe|centrifuge|scale|compass|caliper|wrench|hammer|screwdriver|drill|saw|pliers|anvil|gear|turbine|valve|gauge|medical|lab)\b/.test(
      hay,
    )
  ) {
    return "09-tools-laboratory";
  }

  if (
    /\b(washer|washing_machine|dryer|fridge|refrigerator|oven|stove|microwave|toaster|blender|kettle|coffee|espresso|tv|television|monitor|laptop|computer|keyboard|phone|camera|speaker|radio|fan|heater|printer|lamp)\b/.test(
      hay,
    )
  ) {
    return "03-appliances-electronics";
  }

  if (
    /\b(chair|armchair|sofa|couch|stool|table|desk|workbench|bed|mattress|cabinet|wardrobe|bookshelf|shelf|drawer|dresser|nightstand|mirror|rug|carpet|curtain|cushion|pillow)\b/.test(
      hay,
    )
  ) {
    return "02-furniture-interior";
  }

  return "04-kitchen-everyday";
}

export function mapSand3dDomainToCatalogCategory(
  domain: Sand3dVaultDomainId,
): CatalogPropEntry["category"] {
  const spec = SAND3D_VAULT_DOMAINS.find((d) => d.id === domain);
  return spec ? spec.defaultCategory : "artifact";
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
