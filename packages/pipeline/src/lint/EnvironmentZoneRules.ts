import { getEnvironmentStageZones } from "@mehan-studio/engine";
import type { PropSpec, SceneDocumentV1 } from "@mehan-studio/schema";

/**
 * Where a world lets a thing stand: no washing machine on a meadow, no boat on the pier, no cafe
 * table in a traffic lane, nothing hanging off the island. One rule set, used by the layout lint
 * (which reports a breach) and by the Director (which never places one).
 */
export type EnvironmentBuilder = SceneDocumentV1["environment"]["builder"];

export interface ZoneBreach {
  code: "BIOME_REALM_MISMATCH" | "ENVIRONMENT_ZONE_VIOLATION";
  /** Plain-language reason, with the way out. */
  reason: string;
}

const INDOOR_ONLY_ASSETS = new Set([
  "washing-machine",
  "kitchen-stove",
  "cozy-bed",
  "wooden-door",
  "tall-bookshelf",
  "desktop-monitor",
]);
const VEHICLE = /(sedan|car|truck|bus|tank|train|locomotive|bicycle|bike|scooter|motorcycle|cart)/i;
const WATERCRAFT = /(sailboat|rowboat|boat|ship|canoe|kayak|yacht|ferry|raft)/i;
const STREET_FURNITURE = /(table|desk|chair|bench|espresso|mug|sofa|lamp|bookshelf|pot)/i;

/** True for things that only stand indoors (a washing machine, a bed, a stove). */
export function isIndoorOnlyAsset(assetKey: string): boolean {
  return INDOOR_ONLY_ASSETS.has(assetKey);
}

/** The name the zone rules read for a prop: its catalog id, or its Sand3D query. */
export function zoneAssetKey(source: PropSpec["source"], fallbackId: string): string {
  if (source.type === "catalog") return source.assetId;
  if (source.type === "sand3d") return `${source.query} ${source.entryId ?? ""}`;
  if (source.type === "sculta") return source.name;
  return fallbackId;
}

/** Why a ground prop may not stand at (x, z) in this world, or null when it may. */
export function environmentZoneBreach(builder: EnvironmentBuilder, assetKey: string, x: number, z: number): ZoneBreach | null {
  const env = getEnvironmentStageZones(builder);
  if (!env.isIndoor && INDOOR_ONLY_ASSETS.has(assetKey)) {
    return { code: "BIOME_REALM_MISMATCH", reason: `indoor-only '${assetKey}' cannot stand outdoors in '${builder}'` };
  }
  if (builder === "coastal_water" && WATERCRAFT.test(assetKey)) {
    const pier = env.zones.find((zone) => zone.kind === "pier_deck");
    if (pier && x >= pier.minX - 0.25 && x <= pier.maxX + 0.25 && z >= pier.minZ - 0.35 && z <= pier.maxZ + 0.35) {
      return {
        code: "ENVIRONMENT_ZONE_VIOLATION",
        reason: `the watercraft overlaps the wooden pier deck (${x.toFixed(2)}, ${z.toFixed(2)}); move it into open water (z < -1.8 or x > 3.2)`,
      };
    }
  }
  if (builder === "diorama_island" && (x < env.safeStageMinX || x > env.safeStageMaxX || z < env.safeStageMinZ || z > env.safeStageMaxZ)) {
    return { code: "ENVIRONMENT_ZONE_VIOLATION", reason: `(${x.toFixed(2)}, ${z.toFixed(2)}) overhangs the island's safe turf` };
  }
  if (builder === "exterior_road" && !VEHICLE.test(assetKey) && STREET_FURNITURE.test(assetKey) && Math.abs(x) < 4.2) {
    return {
      code: "ENVIRONMENT_ZONE_VIOLATION",
      reason: `'${assetKey}' sits inside the asphalt traffic lane (x=${x.toFixed(2)}); move it onto the sidewalk (|x| >= 5.2)`,
    };
  }
  return null;
}
