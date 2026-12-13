import type { CatalogPropEntry } from "@mehan-studio/assets-core";
import { findCatalogProp, getAllAvailableCatalogProps, UPSTREAM_SFX_CUES } from "@mehan-studio/assets-core";
import { getEnvironmentStageZones, getEnvironmentStructureBoxes, planInteriorDressing } from "@mehan-studio/engine";
import {
  type CameraKeyframe,
  type CastMember,
  type CrowdSpec,
  type FilmIntentV2,
  type FilmIntentV3,
  INTENT_DURATION_SEC,
  type InfographicHudWidget,
  type IntentBeat,
  type PropDecalSpec,
  type PropSpec,
  type SceneBeat,
  type SceneDocumentV1,
  SceneDocumentV1Schema,
  type StorySceneAct,
  type StoryBriefV1,
  type WorldKitV1,
} from "@mehan-studio/schema";
import { createFilmSkeleton, environmentForIntent } from "../compiler/FilmSkeleton.js";
import { intentToWorldKit } from "../intent/FilmIntentCompat.js";
import { directorViewOfIntent, locationKey, toFilmIntentV3 } from "../intent/FilmIntentVersions.js";
import { accessoryForRole, crowdArea, planCrowd } from "../registries/crowds.js";
import { musicForMood } from "../registries/music.js";
import { kitOpenJoints } from "../registries/nounKit/index.js";
import { environmentZoneBreach, isIndoorOnlyAsset, zoneAssetKey } from "../lint/EnvironmentZoneRules.js";
import { buildPacedWordMap, evaluateFraming } from "../qa/FramingGate.js";
import { isLightSourceName, resolveLightPlan } from "./LookResolver.js";
import {
  autoHudForBeat,
  graphicHudWidget,
  recipeById,
  recipesForBeat,
  resolveFilmLook,
  type ShotRecipe,
  shotCutsForBeat,
  transitionForBeat,
} from "./Cinematography.js";
import { SIGN_LIKE, splitInWorldText, textDecalFor } from "./InWorldText.js";
import { entrySizeClass, isCarrierEntry, type ResolvedProp, resolveIntentProp } from "./PropResolver.js";

/**
 * Director Brain (P2): compiles a Film Intent into a staged, shot and performed film.
 * The AI only says what happens; every number here (positions, shots, angles, clips, HUD
 * placement) is derived from the intent, the catalog and the world's stage zones, and each
 * shot is checked against the framing gate before it is kept.
 */

export interface DirectedFilm {
  scene: SceneDocumentV1;
  storyBrief: StoryBriefV1;
  worldKit: WorldKitV1;
  warnings: string[];
  /** Beat id → entity id the shot is about (what the framing gate checks). */
  focusByBeat: Record<string, string>;
  /** Intent cast id → scene actor id. */
  castIds: Record<string, string>;
  /** How every staged prop was resolved, intent props and added set dressing alike. */
  props: StagedPropReport[];
}

export interface StagedPropReport {
  id: string;
  intentId: string | null;
  name: string;
  importance: StagedProp["importance"];
  source: "library" | "catalog" | "ai_recipe" | "sculta" | "sand3d" | "stand_in";
  assetId: string;
}

/** The Owner's main character (character library), played by every `look: "main"` cast member. */
export interface MainCharacterRef {
  characterId: string;
  /** `latest` follows the library; a pinned version keeps this film's look. */
  version: string;
  /** Asset-bank model for an imported character; omitted for the house character. */
  assetId?: string;
}

export interface DirectFilmOptions {
  slug: string;
  mainCharacter?: MainCharacterRef;
  preferredStyleId?: string;
  assetPolicy?: "local_only" | "smart_hybrid" | "custom_code";
  /** The film's previous scene, when it is re-directed (its manual locks are reported, not kept). */
  baseScene?: SceneDocumentV1;
  /** User asset-bank props the Director may cast (browser bank or local vault). */
  extraLocalCatalogProps?: readonly CatalogPropEntry[];
}

/** The Director could not produce a valid film; the message says why. Never silently replaced. */
export class FilmDirectionError extends Error {
  constructor(
    message: string,
    readonly warnings: readonly string[],
  ) {
    super(message);
    this.name = "FilmDirectionError";
  }
}

type Shot = Extract<CameraKeyframe["framing"], { kind: "preset" }>["shot"];
type Scale = FilmIntentV2["world"]["scale"];

const SPREAD: Record<Scale, number> = {
  macro: 0.6,
  tabletop: 0.75,
  room: 1,
  building: 1.25,
  street: 1.2,
  village: 1.35,
  valley: 1.5,
  landscape: 1.5,
  vast: 1.8,
  planet: 1.6,
};
const ACCENTS = ["#2563eb", "#e11d48", "#059669", "#d97706", "#7c3aed", "#0891b2", "#db2777", "#65a30d"];
const SEC_PER_WORD = 0.36;

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function safeId(raw: string, taken: Set<string>, prefix: string): string {
  let id = raw.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || prefix;
  if (taken.has(id)) id = `${prefix}-${id}`;
  let n = 2;
  const base = id;
  while (taken.has(id)) id = `${base}-${n++}`;
  taken.add(id);
  return id;
}

const MAX_SPEECH_SPEED = 1.25;

export interface NarrationFit {
  /** Estimated film length at normal speaking speed. */
  naturalSec: number;
  targetSec: number;
  /** Set when the narration must be spoken faster to fit. */
  speechSpeed?: number;
  /** Set when it does not fit even at the fastest natural speed. */
  warning?: string;
}

/** Compare the narration with the chosen duration (MASTER-PLAN: a duration is a real target). */
export function fitNarrationToDuration(intent: Pick<FilmIntentV2, "beats" | "duration" | "lang">): NarrationFit {
  const targetSec = INTENT_DURATION_SEC[intent.duration];
  const naturalSec = +intent.beats.reduce((t, b) => t + beatSeconds(b), 0).toFixed(1);
  if (naturalSec <= targetSec * 1.05) return { naturalSec, targetSec };
  const speechSpeed = +Math.min(MAX_SPEECH_SPEED, naturalSec / targetSec).toFixed(2);
  const fittedSec = naturalSec / speechSpeed;
  if (fittedSec <= targetSec * 1.15) return { naturalSec, targetSec, speechSpeed };
  const words = intent.beats.reduce((n, b) => n + b.narration.trim().split(/\s+/).filter(Boolean).length, 0);
  const cut = Math.max(1, Math.ceil(words * (1 - (targetSec * 1.15) / fittedSec)));
  const warning =
    intent.lang === "id"
      ? `Narasi sekitar ${Math.round(fittedSec)} detik untuk film ${targetSec} detik; pangkas sekitar ${cut} kata atau pilih durasi lebih panjang.`
      : `The narration runs about ${Math.round(fittedSec)} s for a ${targetSec} s film; cut about ${cut} words or choose a longer duration.`;
  return { naturalSec, targetSec, speechSpeed, warning };
}

function beatSeconds(b: IntentBeat): number {
  const words = b.narration.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(2.4, words * SEC_PER_WORD + 0.6);
}

// ───────────────────────── Set Dresser ─────────────────────────

interface StagedProp {
  intentId: string | null;
  id: string;
  resolved: ResolvedProp;
  /** Words the prop carries (a sign's text), on its text panel. */
  decals?: PropDecalSpec[];
  importance: "hero" | "support" | "dressing" | "carrier";
  /** Set when the prop belongs to one act only (a landmark added for it). */
  actId?: string;
}

/** What stands on the floor, as its world-axis box (half extents): the box the layout lint checks. */
interface Footprint {
  x: number;
  z: number;
  hx: number;
  hz: number;
}

/** Half extents of a prop's floor box once turned by `yawDeg` (an 8 m train is long, not round). */
function boxHalf(e: CatalogPropEntry, scale: number, yawDeg: number): { hx: number; hz: number } {
  const hw = (e.dimensions[0] * scale) / 2;
  const hd = (e.dimensions[2] * scale) / 2;
  const c = Math.abs(Math.cos((yawDeg * Math.PI) / 180));
  const sn = Math.abs(Math.sin((yawDeg * Math.PI) / 180));
  return { hx: c * hw + sn * hd, hz: sn * hw + c * hd };
}

/** How much two floor boxes overlap (m²), after keeping `gap` between them; 0 when clear. */
function overlapArea(a: Footprint, b: Footprint, gap: number): number {
  const ox = a.hx + b.hx + gap - Math.abs(a.x - b.x);
  const oz = a.hz + b.hz + gap - Math.abs(a.z - b.z);
  return ox > 0 && oz > 0 ? ox * oz : 0;
}

interface StageArea {
  builder: SceneDocumentV1["environment"]["builder"];
  /** The set's own buildings: taken ground. */
  structures: Footprint[];
  anchorX: number;
  anchorZ: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  walkable: { minX: number; maxX: number; minZ: number; maxZ: number }[];
}

function stageArea(
  builder: SceneDocumentV1["environment"]["builder"],
  finish?: NonNullable<SceneDocumentV1["environment"]["worldKit"]>["interiorFinish"],
): StageArea {
  const zones = { ...getEnvironmentStageZones(builder) };
  // A furnished room: the stage stops in front of the furniture along the walls.
  const dressing = finish ? planInteriorDressing(finish) : null;
  if (finish && dressing) {
    const [rw, , rd] = finish.roomSize;
    zones.safeStageMinX = Math.max(zones.safeStageMinX, -rw / 2 + dressing.inset.left + 0.12);
    zones.safeStageMaxX = Math.min(zones.safeStageMaxX, rw / 2 - dressing.inset.right - 0.12);
    zones.safeStageMinZ = Math.max(zones.safeStageMinZ, -rd / 2 + dressing.inset.back + 0.12);
  }
  const walkable = zones.zones.filter((z) => z.kind !== "open_water");
  const primary = [...walkable].sort((a, b) => (b.maxX - b.minX) * (b.maxZ - b.minZ) - (a.maxX - a.minX) * (a.maxZ - a.minZ))[0];
  const clampIn = (v: number, lo: number, hi: number) => (hi - lo < 2.4 ? (lo + hi) / 2 : Math.min(hi - 1.2, Math.max(lo + 1.2, v)));
  const minX = Math.max(zones.safeStageMinX, primary?.minX ?? -12);
  const maxX = Math.min(zones.safeStageMaxX, primary?.maxX ?? 12);
  const minZ = Math.max(zones.safeStageMinZ, primary?.minZ ?? -14);
  const maxZ = Math.min(zones.safeStageMaxZ, primary?.maxZ ?? 10);
  return {
    builder,
    structures: getEnvironmentStructureBoxes(builder).map((b) => ({
      x: (b.min.x + b.max.x) / 2,
      z: (b.min.z + b.max.z) / 2,
      hx: (b.max.x - b.min.x) / 2,
      hz: (b.max.z - b.min.z) / 2,
    })),
    anchorX: clampIn(0, minX, maxX),
    anchorZ: clampIn(zones.isIndoor && builder === "interior_room" ? -0.4 : 0, minZ, maxZ),
    minX: zones.safeStageMinX,
    maxX: zones.safeStageMaxX,
    minZ: zones.safeStageMinZ,
    maxZ: zones.safeStageMaxZ,
    walkable,
  };
}

function footprintRadius(e: CatalogPropEntry, scale = 1): number {
  return (Math.max(e.dimensions[0], e.dimensions[2]) * scale) / 2;
}

const PLACE_GAP = 0.14;

/**
 * Find a free, walkable spot near (x, z) for a thing whose floor box at a spot is `shapeAt`:
 * first pushing outward from the stage anchor (the composed look), then anywhere on the stage,
 * nearest first. `clear: false` means nothing fits; `pos` is then the least crowded spot.
 */
function placeFree(
  area: StageArea,
  occupied: readonly Footprint[],
  x: number,
  z: number,
  shapeAt: (px: number, pz: number) => { hx: number; hz: number },
  /** The world's rules for this thing (no boat on the pier, no table in the lane). */
  allowedAt: (px: number, pz: number) => boolean = () => true,
): { pos: { x: number; z: number }; clear: boolean } {
  const fits = (px: number, pz: number) => {
    const { hx, hz } = shapeAt(px, pz);
    return (
      allowedAt(px, pz) &&
      px - hx >= area.minX &&
      px + hx <= area.maxX &&
      pz - hz >= area.minZ &&
      pz + hz <= area.maxZ &&
      area.walkable.some((w) => px >= w.minX && px <= w.maxX && pz >= w.minZ && pz <= w.maxZ)
    );
  };
  const crowding = (px: number, pz: number) => {
    const fp = { x: px, z: pz, ...shapeAt(px, pz) };
    return occupied.reduce((sum, o) => sum + overlapArea(o, fp, PLACE_GAP), 0);
  };
  const ok = (px: number, pz: number) => fits(px, pz) && crowding(px, pz) === 0;
  const at = (px: number, pz: number) => ({ x: +px.toFixed(2), z: +pz.toFixed(2) });
  let dx = x - area.anchorX;
  let dz = z - area.anchorZ;
  const len = Math.hypot(dx, dz);
  if (len < 1e-3) {
    dx = 0;
    dz = -1;
  } else {
    dx /= len;
    dz /= len;
  }
  for (const mirror of [1, -1]) {
    const bx = mirror === 1 ? x : area.anchorX - (x - area.anchorX);
    const ddx = dx * mirror;
    for (let step = 0; step < 16; step += 1) {
      const px = bx + ddx * step * 0.35;
      const pz = z + dz * step * 0.35;
      if (ok(px, pz)) return { pos: at(px, pz), clear: true };
    }
  }
  // Anywhere on the stage, ring by ring around the wanted spot.
  const STEP = 0.35;
  const rings = Math.ceil(Math.max(area.maxX - area.minX, area.maxZ - area.minZ) / STEP);
  let best: { x: number; z: number; crowd: number } | null = null;
  for (let k = 1; k <= rings; k += 1) {
    const ring: Array<[number, number]> = [];
    for (let i = -k; i <= k; i += 1) {
      ring.push([i, -k], [i, k]);
      if (i > -k && i < k) ring.push([-k, i], [k, i]);
    }
    ring.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
    for (const [i, j] of ring) {
      const px = x + i * STEP;
      const pz = z + j * STEP;
      if (!fits(px, pz)) continue;
      const crowd = crowding(px, pz);
      if (crowd === 0) return { pos: at(px, pz), clear: true };
      if (!best || crowd < best.crowd) best = { x: px, z: pz, crowd };
    }
  }
  return { pos: best ? at(best.x, best.z) : at(x, z), clear: false };
}

function yawToward(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return +((Math.atan2(toX - fromX, toZ - fromZ) * 180) / Math.PI).toFixed(1);
}

function carrierForPlace(intent: FilmIntentV2): string {
  const place = `${intent.world.place} ${intent.logline}`.toLowerCase();
  if (intent.world.setting === "outdoor") return "wooden-crate";
  if (/\b(lab|laborator\w*|workshop|garage|bengkel)\b/.test(place)) return "wooden-workbench";
  if (/\b(kitchen|cafe|café|dining|bakery|restaurant|dapur|kafe)\b/.test(place)) return "cafe-round-table";
  if (/\b(class|classroom|school|kelas|sekolah)\b/.test(place)) return "classroom-desk";
  return "studio-desk";
}

interface ActStaging {
  props: PropSpec[];
  /** Props left out of the act because the stage had no room for them (no beat of the act needs them). */
  leftOut: string[];
  /** Needed props that could only stand crowded. */
  crowded: string[];
  castPlacements: StorySceneAct["castPlacements"];
  /** Where each prop stands (for facing and HUD decisions). */
  heroId: string | null;
}

/** Story-scale size (metres) of a celestial body by its name, English or Indonesian. */
export function celestialHeightM(name: string): number | null {
  const n = name.toLowerCase();
  if (/\b(sun|matahari|star|bintang)\b/.test(n) && !/\b(sunflower|starfish)\b/.test(n)) return 7;
  if (/\b(jupiter|saturn|saturnus|uranus|neptune|neptunus|gas giant)\b/.test(n)) return 3.2;
  if (/\b(earth|bumi|venus)\b/.test(n)) return 1.6;
  if (/\b(mars|mercury|merkurius)\b/.test(n)) return 1.0;
  if (/\b(moon|bulan)\b/.test(n)) return 0.55;
  if (/\b(pluto|asteroid|comet|komet|meteor)\b/.test(n)) return 0.4;
  return null;
}

function stageAct(
  intent: FilmIntentV2,
  area: StageArea,
  props: readonly StagedProp[],
  castIds: readonly string[],
  heroId: string | null,
  seed: number,
  /** This actor walks onto their mark as the act opens (entrance blocking). */
  entranceActorId?: string,
  /** Props a beat of this act shows or points at: never left out. */
  needed: ReadonlySet<string> = new Set(),
): ActStaging {
  const spread = SPREAD[intent.world.scale];
  const abstract = intent.world.setting === "abstract";
  const occupied: Footprint[] = [...area.structures];
  const out: PropSpec[] = [];
  const byId = new Map(props.map((p) => [p.id, p]));
  const hero = heroId ? byId.get(heroId) : undefined;
  const carrier = props.find((p) => p.importance === "carrier") ?? props.find((p) => p.importance !== "hero" && isCarrierEntry(p.resolved.entry));

  const space = intent.world.setting === "space" || intent.world.scale === "planet";
  const scaleFor = (p: StagedProp): number => {
    // Out in space the bodies keep their order of size (a story scale, not the true 109:1).
    if (space) {
      const name = `${intent.props.find((ip) => ip.id === p.intentId)?.name ?? ""} ${p.resolved.entry.id}`;
      const h = celestialHeightM(name);
      if (h) return +Math.min(12, Math.max(0.2, h / Math.max(0.05, p.resolved.entry.dimensions[1]))).toFixed(2);
    }
    if (!abstract) return 1;
    const target = p.importance === "hero" ? 0.95 : 0.6;
    return +Math.min(6, Math.max(0.5, target / Math.max(0.05, p.resolved.entry.dimensions[1]))).toFixed(2);
  };
  const onCarrier = (p: StagedProp) =>
    !abstract && carrier !== undefined && p !== carrier && p.resolved.sizeClass === "small" && p.importance !== "dressing";

  const ax = area.anchorX;
  const az = area.anchorZ;
  const jitter = (k: number) => (((seed >>> (k % 24)) & 7) - 3.5) * 2; // ±7°

  // 1. Centre piece: the carrier (when the hero is small) or the hero itself.
  const centre = hero && onCarrier(hero) ? carrier! : (hero ?? carrier);
  let centreR = 0.4;
  const allowedFor = (p: StagedProp) => {
    const key = zoneAssetKey(p.resolved.source, p.id);
    return (px: number, pz: number) => environmentZoneBreach(area.builder, key, px, pz) === null;
  };
  if (centre) {
    const sc = scaleFor(centre);
    centreR = footprintRadius(centre.resolved.entry, sc);
    const allowed = allowedFor(centre);
    const shape = () => boxHalf(centre.resolved.entry, sc, jitter(1));
    // The anchor, unless the set's own buildings stand in the way (a long train beside a depot).
    const anchorClear = occupied.every((o) => overlapArea(o, { x: ax, z: az, ...shape() }, PLACE_GAP) === 0);
    const spot = allowed(ax, az) && anchorClear ? { x: ax, z: az } : placeFree(area, occupied, ax, az, shape, allowed).pos;
    occupied.push({ x: spot.x, z: spot.z, ...boxHalf(centre.resolved.entry, sc, jitter(1)) });
    out.push({
      id: centre.id,
      source: centre.resolved.source,
      placement: { mode: "ground", x: +spot.x.toFixed(2), z: +spot.z.toFixed(2), yawDeg: jitter(1) },
      scale: sc,
      explode01: 0,
      ...(abstract && centre === hero ? { idleMotion: "spin_turntable" as const } : {}),
    });
  }

  // 2. Small props ride on the carrier (placed after the carrier itself, wherever it stands).
  const placed = new Set<string>(centre ? [centre.id] : []);
  const smallOnCarrier = carrier
    ? props.filter((p) => !placed.has(p.id) && onCarrier(p)).sort((a, b) => (a === hero ? -1 : b === hero ? 1 : 0)).slice(0, 3)
    : [];
  for (const p of smallOnCarrier) placed.add(p.id);
  const placeOnCarrier = () => {
    const surfaceSlots = ["center", "left", "right"] as const;
    smallOnCarrier.forEach((p, slot) => {
      out.push({
        id: p.id,
        source: p.resolved.source,
        placement: { mode: "surface", targetId: carrier!.id, socket: "top_surface", align: surfaceSlots[slot]!, offsetXZ: [0, 0] },
        scale: 1,
        explode01: 0,
      });
    });
  };

  // 3. Cast downstage of the centre piece, facing between the centre and the camera.
  const castPlacements: StorySceneAct["castPlacements"] = [];
  const side = centreR + 0.55;
  const castSlots = [
    [-side, 0.45],
    [side, 0.45],
    [-side - 0.9, -0.35],
    [side + 0.9, -0.35],
    [-side - 1.6, 0.6],
    [side + 1.6, 0.6],
    [-side - 2.2, -0.9],
    [side + 2.2, -0.9],
  ] as const;
  castIds.forEach((id, i) => {
    const [sx, sz] = castSlots[i % castSlots.length]!;
    const { pos } = placeFree(area, occupied, ax + sx * Math.max(1, spread * 0.85), az + sz, () => ({ hx: 0.3, hz: 0.3 }));
    occupied.push({ x: pos.x, z: pos.z, hx: 0.3, hz: 0.3 });
    castPlacements.push({
      actorId: id,
      placement: { mode: "ground", x: pos.x, z: pos.z, yawDeg: yawToward(pos.x, pos.z, ax * 0.6 + pos.x * 0.4, az + 4) },
      visible: true,
    });
  });

  // 4. Everything else: support upstage, dressing on the back ring; big things further out.
  // A carrier that is not the centre piece stands just beside the cast, so its items read.
  const rest = props
    .filter((p) => !placed.has(p.id))
    .sort((a, b) => (a === carrier ? -1 : b === carrier ? 1 : 0));
  const ring = [
    [1.9, -1.0],
    [-2.1, -1.2],
    [2.9, -2.1],
    [-3.1, -2.3],
    [0.6, -2.9],
    [-1.0, -3.1],
    [3.6, -0.6],
    [-3.8, -0.4],
  ] as const;
  const leftOut: string[] = [];
  const crowded: string[] = [];
  rest
    .sort((a, b) => (a.importance === "support" ? 0 : 1) - (b.importance === "support" ? 0 : 1))
    .forEach((p, i) => {
      const sc = scaleFor(p);
      const r = footprintRadius(p.resolved.entry, sc);
      const [rx, rz] = p === carrier ? ([-(centreR + 1.6) / spread, 0.2] as const) : ring[i % ring.length]!;
      const grow = p.resolved.sizeClass === "tall" ? 1.35 : 1;
      // Each prop half-turns toward the action, so its floor box depends on where it stands.
      const yawAt = (px: number, pz: number) => +(yawToward(px, pz, ax, az + 5) * 0.5 + jitter(i + 3)).toFixed(1);
      const { pos, clear } = placeFree(
        area,
        occupied,
        ax + rx * spread * grow + Math.sign(rx) * r,
        az + rz * spread * grow - r * 0.5,
        (px, pz) => boxHalf(p.resolved.entry, sc, yawAt(px, pz)),
        allowedFor(p),
      );
      if (!clear) {
        if (p !== carrier && !needed.has(p.id)) {
          leftOut.push(p.id);
          return;
        }
        crowded.push(p.id);
      }
      const yawDeg = yawAt(pos.x, pos.z);
      occupied.push({ x: pos.x, z: pos.z, ...boxHalf(p.resolved.entry, sc, yawDeg) });
      out.push({
        id: p.id,
        source: p.resolved.source,
        placement: { mode: "ground", x: pos.x, z: pos.z, yawDeg },
        scale: sc,
        explode01: 0,
        ...(abstract ? { idleMotion: "float_hover" as const } : {}),
      });
    });

  if (carrier && out.some((p) => p.id === carrier.id)) placeOnCarrier();
  if (entranceActorId && !abstract) addEntrance(area, occupied, castPlacements, entranceActorId, ax, az);
  return { props: out, leftOut, crowded, castPlacements, heroId: centre?.id ?? null };
}

/** Walking pace of a calm entrance, metres per second. */
const ENTRANCE_SPEED = 1.15;

/**
 * The actor starts ~1.9 m off their mark (away from the centre piece, or to a side) and walks on
 * as the act opens. The path must stay in the walkable stage and clear of everything placed.
 */
function addEntrance(
  area: StageArea,
  occupied: readonly Footprint[],
  castPlacements: StorySceneAct["castPlacements"],
  actorId: string,
  ax: number,
  az: number,
): void {
  const block = castPlacements.find((c) => c.actorId === actorId);
  if (!block || block.placement.mode !== "ground") return;
  const mark = block.placement;
  const r = 0.3;
  const others = occupied.filter((o) => Math.hypot(o.x - mark.x, o.z - mark.z) > 0.05);
  const free = (px: number, pz: number) =>
    px - r >= area.minX &&
    px + r <= area.maxX &&
    pz - r >= area.minZ &&
    pz + r <= area.maxZ &&
    area.walkable.some((w) => px >= w.minX && px <= w.maxX && pz >= w.minZ && pz <= w.maxZ) &&
    others.every((o) => overlapArea(o, { x: px, z: pz, hx: r, hz: r }, 0.1) === 0);
  let ox = mark.x - ax;
  let oz = mark.z - az;
  const len = Math.hypot(ox, oz) || 1;
  ox /= len;
  oz /= len;
  // Away from the centre, then the two sides, then diagonals toward the camera side.
  const dirs: Array<[number, number]> = [
    [ox, oz],
    [-oz, ox],
    [oz, -ox],
    [(ox - oz) * 0.7071, (oz + ox) * 0.7071],
    [(ox + oz) * 0.7071, (oz - ox) * 0.7071],
  ];
  for (const dist of [1.9, 1.4]) {
    for (const [dx, dz] of dirs) {
      const sx = mark.x + dx * dist;
      const sz = mark.z + dz * dist;
      let clear = true;
      for (let k = 0; k <= 6 && clear; k += 1) clear = free(sx + (mark.x - sx) * (k / 6), sz + (mark.z - sz) * (k / 6));
      if (!clear) continue;
      block.placement = { ...mark, x: +sx.toFixed(2), z: +sz.toFixed(2) };
      block.walkTo = {
        x: mark.x,
        z: mark.z,
        ...(mark.yawDeg !== undefined ? { yawDeg: mark.yawDeg } : {}),
        durationSec: +(dist / ENTRANCE_SPEED).toFixed(2),
        delaySec: 0.35,
      };
      return;
    }
  }
}

// ───────────────────────── Shot Planner ─────────────────────────

type SubjectKind = "actor" | "small" | "big";

/** Speaking paces (seconds per word) a shot must hold up at: brisk draft voice to slow narrator. */
const PACES = [0.28, 0.42] as const;

/** Shots that fill the frame with the subject alone. */
const TIGHT_SHOTS = new Set<Shot>(["macro_prop", "low_angle_close_up", "top_down", "isometric_telephoto"]);

const SHOTS: Record<IntentBeat["function"], Record<SubjectKind, Shot[]>> = {
  establish: { actor: ["establishing_wide", "crane_reveal"], small: ["establishing_wide", "isometric_telephoto"], big: ["establishing_wide", "crane_reveal"] },
  introduce: { actor: ["medium_two_shot", "over_shoulder"], small: ["macro_prop", "isometric_telephoto"], big: ["isometric_telephoto", "establishing_wide"] },
  explain: { actor: ["medium_two_shot", "over_shoulder"], small: ["macro_prop", "isometric_telephoto"], big: ["isometric_telephoto", "medium_two_shot"] },
  reveal: { actor: ["low_angle_close_up", "medium_two_shot"], small: ["macro_prop", "low_angle_close_up"], big: ["low_angle_close_up", "crane_reveal"] },
  insert: { actor: ["low_angle_close_up", "over_shoulder"], small: ["macro_prop", "top_down"], big: ["low_angle_close_up", "isometric_telephoto"] },
  xray: { actor: ["isometric_telephoto", "medium_two_shot"], small: ["macro_prop", "top_down"], big: ["isometric_telephoto", "top_down"] },
  compare: { actor: ["medium_two_shot", "isometric_telephoto"], small: ["top_down", "isometric_telephoto"], big: ["isometric_telephoto", "establishing_wide"] },
  action: { actor: ["over_shoulder", "medium_two_shot"], small: ["macro_prop", "over_shoulder"], big: ["isometric_telephoto", "low_angle_close_up"] },
  react: { actor: ["low_angle_close_up", "medium_two_shot"], small: ["macro_prop", "low_angle_close_up"], big: ["low_angle_close_up", "isometric_telephoto"] },
  climax: { actor: ["low_angle_close_up", "crane_reveal"], small: ["macro_prop", "low_angle_close_up"], big: ["crane_reveal", "low_angle_close_up"] },
  outro: { actor: ["medium_two_shot", "establishing_wide"], small: ["establishing_wide", "isometric_telephoto"], big: ["establishing_wide", "crane_reveal"] },
};

const ORBIT: Partial<Record<Shot, number>> = {
  establishing_wide: 14,
  crane_reveal: 10,
  medium_two_shot: 20,
  over_shoulder: 30,
  low_angle_close_up: 16,
  macro_prop: 24,
  isometric_telephoto: 34,
  top_down: 0,
};

/**
 * The camera always moves, as in the reference films: it circles the subject while it explains,
 * pushes in on reveals and reactions, and pulls back to close. Energy sets the speed.
 */
const MOVE: Record<IntentBeat["function"], "arc" | "push_in" | "pull_out"> = {
  establish: "arc",
  introduce: "arc",
  explain: "arc",
  reveal: "push_in",
  insert: "push_in",
  xray: "arc",
  compare: "arc",
  action: "arc",
  react: "push_in",
  climax: "push_in",
  outro: "pull_out",
};
const MOVE_SPEED: Record<IntentBeat["energy"], number> = { low: 0.8, medium: 1, high: 1.25 };

function shakeFor(b: IntentBeat, shot: Shot): CameraKeyframe["shakePreset"] {
  if (shot === "macro_prop" || shot === "top_down") return "none";
  if (b.function === "climax" && b.energy === "high") return "tense_pulse";
  if (b.function === "react" && b.energy === "high") return "impact";
  return b.energy === "low" ? "none" : "handheld_subtle";
}

// ───────────────────────── Motion Director ─────────────────────────

const CLIP: Record<IntentBeat["function"], string> = {
  establish: "idle",
  introduce: "wave",
  explain: "explain",
  reveal: "point_prop",
  insert: "point_prop",
  xray: "think",
  compare: "explain",
  action: "point_prop",
  react: "react_shock",
  climax: "celebrate",
  outro: "bow_thank",
};

/** Beats an act may open on with its performer walking onto the mark. */
const ENTRANCE_FUNCTIONS: ReadonlySet<IntentBeat["function"]> = new Set(["establish", "introduce", "action", "reveal"]);

/**
 * Gesture phrases: a beat's narration is acted phrase by phrase, each phrase with its own
 * gesture (the first one is the beat's signature clip).
 */
const PHRASES: Record<IntentBeat["function"], readonly string[]> = {
  establish: ["idle_attentive", "welcome_open", "idle"],
  introduce: ["wave", "welcome_open", "explain_calm"],
  explain: ["explain", "count_list", "explain_calm", "point_prop"],
  reveal: ["point_prop", "point_up_idea", "explain_excited"],
  insert: ["point_prop", "nod", "explain_calm"],
  xray: ["think", "point_prop", "explain_calm"],
  compare: ["compare_weigh", "explain", "count_list"],
  action: ["point_prop", "explain_excited", "nod"],
  react: ["react_shock", "anxious_glance", "sigh_relief"],
  climax: ["celebrate", "fist_pump", "thumbs_up"],
  outro: ["bow_thank", "wave", "idle_relaxed"],
};
const LISTEN: readonly string[] = ["listen_tilt", "nod", "idle_attentive", "think"];

/**
 * Word indices where a beat's narration falls into phrases: after punctuation, or every
 * 7 words, never shorter than 3 words, at most 4 phrases.
 */
export function narrationPhraseStarts(text: string): number[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const starts = [0];
  let last = 0;
  for (let i = 0; i < words.length - 3; i += 1) {
    const brk = /[,.;:!?\u2014]$/.test(words[i]!) || i + 1 - last >= 7;
    if (brk && i + 1 - last >= 3) {
      starts.push(i + 1);
      last = i + 1;
      if (starts.length === 4) break;
    }
  }
  return starts;
}

type VfxKind = NonNullable<SceneBeat["propActions"][number]["vfx"]>;

/**
 * Effects a beat calls for, read from what the viewer sees (`visual`), its sound cue and the
 * name of the prop it is about. Each effect plays on that prop for the given seconds
 * (`0` = the whole beat).
 */
export function vfxForBeat(
  b: Pick<IntentBeat, "visual" | "sfx" | "function" | "energy">,
  propName: string,
): Array<{ vfx: VfxKind; durationSec: number }> {
  const text = `${b.visual} ${b.sfx ?? ""}`.toLowerCase();
  const name = propName.toLowerCase();
  const out: Array<{ vfx: VfxKind; durationSec: number }> = [];
  const shows = b.function === "insert" || b.function === "reveal" || b.function === "explain" || b.function === "xray";
  const hot = /\b(kettle|teapot|pot|pan|wok|stove|oven|coffee|espresso|tea|mug|soup|stew|noodles?|ramen|boiler|chimney|kopi|teh|panci|kompor|wajan|bakso|mie)\b/;
  const smoky = /\b(candle|incense|torch|campfire|bonfire|lantern|cigar|lilin|dupa|obor|api unggun)\b/;
  const mech = /\b(engine|machine|motor|generator|drill|blender|mixer|robot|compressor|turbine|pump|mesin|bor|pompa)\b/;
  if (/\b(steam\w*|boil\w*|simmer\w*|brew\w*|uap|beruap|mendidih|kukus\w*)\b/.test(text) || (shows && hot.test(name))) {
    out.push({ vfx: "chimney_steam", durationSec: 0 });
  } else if (/\b(smoke|smoking|smoulder\w*|smolder\w*|asap|berasap)\b/.test(text) || (shows && smoky.test(name))) {
    out.push({ vfx: "smoke_ribbon", durationSec: 0 });
  }
  if (/\b(sparks|sparking|weld\w*|grind\w*|percikan|bunga api|mengelas)\b/.test(text)) out.push({ vfx: "wheel_sparks", durationSec: 1.2 });
  if (/\b(shak\w*|vibrat\w*|rattl\w*|rumbl\w*|buzz\w*|whirr\w*|getar\w*|bergetar|berguncang)\b/.test(text) || (b.function === "action" && mech.test(name))) {
    out.push({ vfx: "mechanical_vibrate", durationSec: 1.4 });
  }
  if (/\b(crash\w*|slam\w*|thud\w*|lands?|landing|stomp\w*|smash\w*|dust\w*|debu|jatuh|menghantam|hantam\w*|ambruk)\b/.test(text)) {
    out.push({ vfx: "impact_dust", durationSec: 0.9 });
  }
  if (/\b(zoom\w*|rush\w*|speed\w*|races?|racing|dash\w*|whoosh\w*|melesat|ngebut|kencang)\b/.test(text) && b.energy !== "low") {
    out.push({ vfx: "speed_lines", durationSec: 1.0 });
  }
  // "Snow blasts across" is wind, not an explosion: only explosions, detonations and bombs.
  if (/\b(explo\w*|detonat\w*|bomb\w*|ledak\w*|meledak)\b/.test(text)) {
    out.push({ vfx: "explosion_burst", durationSec: 1.4 });
  } else if (/\b(fire|fires|flames?|flaming|burn\w*|blaz\w*|torch\w*|campfire|bonfire|api|terbakar|membakar|nyala\w*|obor)\b/.test(text) || (shows && /\b(torch|campfire|bonfire|brazier|furnace|forge|obor|tungku)\b/.test(name))) {
    out.push({ vfx: "fire_flames", durationSec: 0 });
  }
  if (/\b(sparkl\w*|glitter\w*|shin(?:e|es|ing)|gleam\w*|glint\w*|magic\w*|treasure|berkilau|berkilauan|bersinar|ajaib|harta karun)\b/.test(text)) {
    out.push({ vfx: "sparkle_glints", durationSec: 0 });
  }
  return out;
}

const EXPRESSION: Partial<Record<IntentBeat["function"], SceneBeat["actions"][number]["expression"]>> = {
  explain: "focused",
  xray: "focused",
  reveal: "idea",
  react: "shock",
  climax: "happy",
  outro: "happy",
  introduce: "happy",
};

const STOP_WORDS = new Set(["the", "and", "with", "from", "for", "that", "this", "very", "old", "new", "big", "small", "tiny", "tall", "little", "his", "her", "their", "our", "yang", "dan", "dengan", "sebuah", "seorang", "tua", "kecil", "besar"]);

type EmoteKind = NonNullable<SceneBeat["actions"][number]["emote"]>;

/** A symbol over the performer's head for the moments that earn one (a question, an idea, a shock). */
export function emoteForBeat(b: IntentBeat, expression: SceneBeat["actions"][number]["expression"] | undefined): EmoteKind | undefined {
  if (b.speaker !== "narrator" && /\?\s*["'”’)]?\s*$/.test(b.narration.trim())) return "question";
  switch (expression) {
    case "idea":
      return "idea";
    case "shock":
      return "exclaim";
    case "panic_sweat":
      return "sweat";
    case "angry":
      return "angry";
    case "tired":
      return "sleep";
    default:
      break;
  }
  if (/\b(love|loves|heart|cinta|sayang|suka sekali)\b/i.test(b.narration)) return "love";
  if (/\b(sing\w*|song|music|nyanyi\w*|lagu|musik)\b/i.test(b.visual)) return "music";
  return undefined;
}

type PhysicsEvent = NonNullable<IntentBeat["event"]>;
const EVENT_MOTION: Record<PhysicsEvent, NonNullable<SceneBeat["propActions"][number]["motion"]>> = {
  fall: "fall",
  topple: "tip_over",
  bounce: "bounce",
  shatter: "shatter",
};

const OPEN_WORDS =
  /\b(open|opens|opened|opening|swings? open|lifts?|lifted|raises?|raised|lowers?|lowered|unlocks?|unlocked|buka|membuka|dibuka|terbuka|diangkat|mengangkat|diturunkan|menurunkan)\b/i;
const CLOSE_WORDS = /\b(close|closes|closed|closing|shuts?|shut|tutup|menutup|ditutup|tertutup)\b/i;

/**
 * Hinges a beat moves: when its words open (or close) a thing that has doors, a gate, a barrier
 * arm or a ramp, the thing's joints swing to their open pose (or back to rest). The thing is the
 * beat's subject, else a prop the beat names.
 */
function jointActionsForBeat(
  b: Pick<IntentBeat, "visual" | "narration">,
  subject: string,
  staged: readonly StagedProp[],
  namesById: ReadonlyMap<string, string>,
  opened: Set<string>,
): { propId: string; joint: string; target: number }[] {
  const text = `${b.visual} ${b.narration}`;
  const opening = OPEN_WORDS.test(text);
  const closing = CLOSE_WORDS.test(text);
  if (opening === closing) return [];
  const low = text.toLowerCase();
  const names = (p: StagedProp): boolean => {
    const name = (p.intentId && namesById.get(p.intentId)) || "";
    return name.toLowerCase().split(/[^a-z]+/).some((w) => w.length >= 4 && low.includes(w));
  };
  const assetOf = (p: StagedProp): string => (p.resolved.source.type === "catalog" ? p.resolved.source.assetId : "");
  const withJoints = staged.filter((p) => kitOpenJoints(assetOf(p)).length > 0);
  const chosen = withJoints.filter((p) => p.id === subject);
  if (chosen.length === 0) chosen.push(...withJoints.filter(names));
  const out: { propId: string; joint: string; target: number }[] = [];
  for (const p of chosen) {
    if (opening === opened.has(p.id)) continue;
    for (const j of kitOpenJoints(assetOf(p))) out.push({ propId: p.id, joint: j.joint, target: opening ? j.target : 0 });
    if (opening) opened.add(p.id);
    else opened.delete(p.id);
  }
  return out;
}

/** The physics event a beat shows on its subject: the one asked for, else one the visual names on it. */
export function physicsEventForBeat(b: IntentBeat, subjectName: string | null): PhysicsEvent | undefined {
  if (b.event) return b.event;
  if (!subjectName) return undefined;
  const text = b.visual.toLowerCase();
  const nameWords = subjectName.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
  if (!nameWords.some((w) => text.includes(w))) return undefined;
  // "A burst of flame" or "bursts into light" breaks nothing; "the jar bursts" does.
  if (/\b(shatter\w*|smash\w*|breaks? apart|pecah\w*|hancur\w*|remuk)\b|\bburst(?:s|ing)?\b(?!\s+(?:of|into|with|through|out)\b)/.test(text)) return "shatter";
  if (/\b(topple\w*|tips? over|tipped over|knock\w* over|roboh|terguling|tumbang|terjungkal)\b/.test(text)) return "topple";
  if (/\b(bounc\w*|memantul|melambung|terpental)\b/.test(text)) return "bounce";
  if (/\b(falls?|falling|fell|drops?|dropping|dropped|plummet\w*|jatuh|terjatuh|menjatuhkan)\b/.test(text)) return "fall";
  return undefined;
}

const PROP_MOTION: Partial<Record<IntentBeat["function"], NonNullable<SceneBeat["propActions"][number]["motion"]>>> = {
  reveal: "tilt_reveal",
  insert: "spin_once",
  react: "wobble_alert",
  climax: "hop_attention",
  action: "shake_impact",
};

const TRANSITION_SFX: Partial<Record<string, string>> = { whip: "whoosh-fast", flash: "impact", time: "tick", match: "whoosh" };

const FUNCTION_SFX: Partial<Record<IntentBeat["function"], string>> = {
  reveal: "shimmer",
  react: "impact",
  climax: "riser",
  insert: "tick",
};

function sfxFromText(text: string | undefined): string | null {
  if (!text) return null;
  const ws = text.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 3);
  for (const cue of UPSTREAM_SFX_CUES as readonly { id: string; tags?: readonly string[] }[]) {
    const keys = [...cue.id.split("-"), ...(cue.tags ?? [])];
    if (ws.some((w) => keys.includes(w) || keys.includes(w.replace(/s$/, "")))) return cue.id;
  }
  return null;
}

// ───────────────────────── HUD ─────────────────────────

function hudFor(b: IntentBeat, aspect: FilmIntentV2["aspect"], startSec: number, hudIn: IntentBeat["hud"] = b.hud): InfographicHudWidget | null {
  const hud = hudIn;
  if (!hud || hud.kind === "none") return null;
  const at = { kind: "word" as const, beatId: b.id, wordIndex: 0, offsetSec: 0.25 };
  const durationSec = +Math.min(120, Math.max(2.2, beatSeconds(b) - 0.4)).toFixed(2);
  const portrait = aspect === "9:16";
  const corner = portrait ? "top_center" : "top_right";
  const title = hud.label?.slice(0, 64);
  void startSec;
  const pct = hud.value?.match(/(\d+(?:[.,]\d+)?)\s*%/);
  const base = { id: `hud-${b.id}`, at, durationSec, popSfx: true } as const;
  switch (hud.kind) {
    case "counter":
      return { ...base, kind: "floating_counter", position: corner, counterText: (hud.value ?? hud.label ?? "").slice(0, 32) || "+1", ...(title ? { title } : {}), screenAnchor: portrait ? [0.5, 0.2] : [0.8, 0.22] };
    case "gauge":
    case "progress_map":
      return {
        ...base,
        kind: "gauge_meter",
        position: portrait ? "top_center" : "top_left",
        valueStart01: 0.12,
        valueEnd01: pct ? Math.min(1, Math.max(0.05, Number(pct[1]!.replace(",", ".")) / 100)) : 0.86,
        ...(title ? { title } : {}),
        ...(hud.value && !pct ? { unit: hud.value.slice(0, 24) } : {}),
      };
    case "versus": {
      const parts = (hud.label ?? "").split(/\s+(?:vs\.?|versus|lawan)\s+|\s*\/\s*/i);
      return {
        ...base,
        kind: "versus_bar",
        position: "top_center",
        leftLabel: (parts[0] ?? "A").slice(0, 32) || "A",
        rightLabel: (parts[1] ?? hud.value ?? "B").slice(0, 32) || "B",
        valueStart01: 0.5,
        valueEnd01: pct ? Math.min(1, Number(pct[1]!.replace(",", ".")) / 100) : 0.72,
      };
    }
    case "label":
      return { ...base, kind: "hero_stage_pill", position: "center_top", title: title ?? "", ...(hud.value ? { subtitle: hud.value.slice(0, 80) } : {}) };
    default:
      return graphicHudWidget(hud, base, portrait);
  }
}

// ───────────────────────── Compiler ─────────────────────────

export function directFilm(input: FilmIntentV2 | FilmIntentV3, opts: DirectFilmOptions): DirectedFilm {
  // v3 is the contract; the Director reads a v2-shaped view plus each location's own world.
  const v3 = toFilmIntentV3(input);
  const { intent, worldByLocation } = directorViewOfIntent(v3);
  const base = createFilmSkeleton(intent, {
    slug: opts.slug,
    ...(opts.preferredStyleId ? { preferredStyleId: opts.preferredStyleId } : {}),
    ...(opts.assetPolicy ? { assetPolicy: opts.assetPolicy } : {}),
  });
  const warnings: string[] = [];
  const scene = base.scene;
  if (v3.musicMood) scene.music.stemPackId = musicForMood(v3.musicMood);
  // Each act stands in its own location: world, stage area and light.
  const actWorldOf = (g: readonly IntentBeat[]) => worldByLocation.get(locationKey(g[0]!.location)) ?? intent.world;
  const actIntentOf = (g: readonly IntentBeat[]): FilmIntentV2 => ({ ...intent, world: actWorldOf(g) });
  const seed = hashString(`${base.storyBrief.episodeSlug}:${intent.title}`);
  const taken = new Set<string>();

  // Cast: every intent member gets a performer.
  const baseActor = scene.cast[0];
  const castMap = new Map<string, string>();
  const cast: CastMember[] = intent.cast.map((c, i) => {
    const id = safeId(c.id, taken, "actor");
    castMap.set(c.id, id);
    const npc = c.look === "alamehan_npc";
    const mainModel = v3.cast[i]?.look === "main" ? opts.mainCharacter?.assetId : undefined;
    return {
      id,
      displayName: c.name.slice(0, 60),
      rigStyle: mainModel ? "custom_glb" : npc ? "alamehan_npc" : "alamehan",
      assetId: mainModel ?? (npc ? "alamehan-npc" : "alamehan-character"),
      accentColor: ACCENTS[i % ACCENTS.length]!,
      // Character Kit: the role dresses the character (a king's crown, a chef's hat) unless one was asked for.
      accessory: accessoryForRole(c.accessory, c.role, c.name),
      costumeId: baseActor?.costumeId ?? "casual-hoodie",
      bodyBuild: (["regular", "slim", "stocky"] as const)[i % 3]!,
      initialPlacement: { mode: "ground", x: 0, z: 0, yawDeg: 0 },
      ...(v3.cast[i]?.voice ? { voiceProfileId: v3.cast[i]!.voice } : {}),
    };
  });
  if (intent.cast.some((c) => c.look === "custom_glb")) warnings.push("Custom models are staged with the house character until the model is imported.");

  // Props: resolve every intent prop by meaning, never by keyword luck.
  const s = intent.world.setting;
  const context = { setting: s === "indoor" || s === "abstract" ? s : ("outdoor" as const), place: intent.world.place };
  const catalog = opts.extraLocalCatalogProps?.length ? [...getAllAvailableCatalogProps(), ...opts.extraLocalCatalogProps] : undefined;
  if (opts.baseScene?.userLockedPaths?.length) {
    warnings.push("The film was re-directed from the new intent; earlier manual locks were not carried over.");
  }
  const staged: StagedProp[] = intent.props.map((p) => {
    // A thing named with its words ("a sign saying 'Open'") is the thing plus a text decal.
    const words = splitInWorldText(p.name);
    const resolveOpts = {
      ...(opts.assetPolicy ? { assetPolicy: opts.assetPolicy } : {}),
      ...(catalog ? { catalog } : {}),
      context,
    };
    let resolved = resolveIntentProp(words.name, p.catalogId, { ...resolveOpts, ...(p.sculpt ? { sculpt: p.sculpt } : {}) });
    let decals: PropDecalSpec[] | undefined;
    if (words.text) {
      const assetOf = (r: ResolvedProp) => (r.source.type === "catalog" ? r.source.assetId : "");
      let decal = textDecalFor(assetOf(resolved), words.text);
      // A sign whose model has no face for words is shown as a signboard that has one.
      if (!decal && SIGN_LIKE.test(words.name) && !p.catalogId) {
        const board = resolveIntentProp("signboard", undefined, resolveOpts);
        const boardDecal = textDecalFor(assetOf(board), words.text);
        if (boardDecal) {
          resolved = board;
          decal = boardDecal;
        }
      }
      if (decal) decals = [decal];
      else warnings.push(`"${p.name}": the model has no surface for words, so "${words.text}" is not shown.`);
      if (words.truncated) warnings.push(`"${p.name}": the words are shortened to fit the sign.`);
    }
    if (!resolved.exact) {
      warnings.push(
        resolved.source.type === "sand3d"
          ? `"${p.name}" is fetched from the Sand3D library (stand-in: ${resolved.entry.id}).`
          : `"${p.name}" has no catalog model; a ${resolved.entry.id} stands in.`,
      );
    }
    return { intentId: p.id, id: safeId(p.id, taken, "prop"), resolved, importance: p.importance, ...(decals ? { decals } : {}) };
  });
  const propMap = new Map(staged.filter((p) => p.intentId).map((p) => [p.intentId!, p.id]));
  // Characters that are objects (a talking clock): no body; their prop gets a face that speaks.
  const embodied = new Map<string, string>();
  const faceFor = new Map<string, { speakerId?: string }>();
  intent.cast.forEach((c, i) => {
    if (!c.prop) return;
    const pid = propMap.get(c.prop);
    if (!pid) {
      warnings.push(`"${c.name}" is meant to be the prop "${c.prop}", which is not in the film; they get a body instead.`);
      return;
    }
    cast[i]!.embodiedPropId = pid;
    embodied.set(cast[i]!.id, pid);
    faceFor.set(pid, { speakerId: cast[i]!.id });
  });
  for (const p of intent.props) {
    const pid = propMap.get(p.id);
    if (p.face && pid && !faceFor.has(pid)) faceFor.set(pid, {});
  }
  /** Where to look or frame for an id: a character that is an object is its prop. */
  const bodyOf = (id: string): string => embodied.get(id) ?? id;
  const bodies = cast.filter((c) => !c.embodiedPropId);
  const needsCarrier =
    intent.world.setting !== "abstract" &&
    staged.some((p) => p.importance !== "dressing" && p.resolved.sizeClass === "small") &&
    !staged.some((p) => isCarrierEntry(p.resolved.entry));
  if (needsCarrier) {
    const entry = findCatalogProp(carrierForPlace(intent))!;
    staged.push({
      intentId: null,
      id: safeId("set-table", taken, "set"),
      resolved: { source: { type: "catalog", assetId: entry.id }, layer: "catalog", entry, exact: true, score: 100, sizeClass: "medium" },
      importance: "carrier",
    });
  }

  const resolveFocus = (focus: string | undefined, fallbackHero: string | null): string => {
    const f = (focus ?? "place").trim();
    if (castMap.has(f)) return bodyOf(castMap.get(f)!);
    if (propMap.has(f)) return propMap.get(f)!;
    const fuzzy = intent.props.find((p) => p.id.includes(f) || f.includes(p.id) || p.name.toLowerCase().includes(f.toLowerCase()));
    if (fuzzy) return propMap.get(fuzzy.id)!;
    return fallbackHero ?? cast[0]?.id ?? staged[0]?.id ?? "place";
  };
  const heroIntent = intent.props.find((p) => p.importance === "hero") ?? intent.props[0];
  const filmHero = heroIntent ? propMap.get(heroIntent.id)! : null;

  // Acts: a new act whenever the beat says the place changed; each act is re-staged around
  // what it is about.
  const groups: IntentBeat[][] = [];
  let lastLoc: string | undefined;
  for (const b of intent.beats) {
    const loc = b.location?.trim().toLowerCase();
    if (groups.length === 0 || (loc && loc !== lastLoc && groups.length < 12)) groups.push([b]);
    else groups[groups.length - 1]!.push(b);
    if (loc) lastLoc = loc;
  }
  // Who and what each act needs (multi-location films): a character who speaks, is the focus or
  // is named there; a prop that is the focus or named there. A prop named nowhere dresses the first
  // act only; a set table follows the small things it carries.
  const multiAct = groups.length > 1;
  const escapeRx = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const headWords = (...texts: string[]) =>
    [...new Set(texts.flatMap((t) => {
      const ws = t.toLowerCase().split(/[^a-z0-9\u00c0-\u024f]+/).filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
      return ws.length > 0 ? [ws[ws.length - 1]!] : [];
    }))];
  const named = (g: readonly IntentBeat[], words: readonly string[]) =>
    words.length > 0 && g.some((b) => words.some((w) => new RegExp(`\\b${escapeRx(w)}s?\\b`, "i").test(`${b.narration} ${b.visual}`)));
  const castWords = new Map(intent.cast.map((c) => [c.id, [...headWords(c.role), ...c.id.split("-").filter((w) => w.length >= 3), ...c.name.toLowerCase().split(/\s+/).filter((w) => w.length >= 3)]]));
  const castInGroup = (g: readonly IntentBeat[], intentCastId: string) =>
    g.some((b) => b.speaker === `actor:${intentCastId}` || b.focus === intentCastId) || named(g, castWords.get(intentCastId) ?? []);
  const propWords = new Map(intent.props.map((p) => [p.id, [...headWords(p.name), ...p.id.split("-").filter((w) => w.length >= 3)]]));
  const embodiedBy = new Map(intent.cast.filter((c) => c.prop).map((c) => [c.prop!, c.id]));
  const propInGroup = (g: readonly IntentBeat[], intentPropId: string) =>
    g.some((b) => b.focus === intentPropId) || named(g, propWords.get(intentPropId) ?? []) || (embodiedBy.has(intentPropId) && castInGroup(g, embodiedBy.get(intentPropId)!));
  const propNamedAnywhere = new Set(intent.props.filter((p) => groups.some((g) => propInGroup(g, p.id))).map((p) => p.id));
  const crowdLocations = new Set(v3.crowds.map((c) => c.location ?? v3.locations[0]!.id));
  const v3LocOfBeat = new Map<string, string>();
  {
    let cur = v3.locations[0]!.id;
    for (const b of v3.beats) {
      if (b.location) cur = b.location;
      v3LocOfBeat.set(b.id, cur);
    }
  }
  const propArea = new Map(v3.props.filter((p) => p.location).map((p) => [p.id, p.location!]));
  const mainBody = bodies.find((c) => v3.cast[cast.indexOf(c)]?.look === "main") ?? bodies[0];

  const baseAct = scene.scenes[0]!;
  const area = stageArea(baseAct.environment.builder, baseAct.environment.worldKit?.interiorFinish);
  const acts: StorySceneAct[] = [];
  const beatAct = new Map<string, string>();
  const actHero = new Map<string, string | null>();
  groups.forEach((g, i) => {
    const actId = `s${String(i + 1).padStart(2, "0")}`;
    const actIntent = actIntentOf(g);
    const actEnv = i === 0 ? structuredClone(baseAct.environment) : environmentForIntent(actIntent, intentToWorldKit(actIntent, `${opts.slug}-${i + 1}`));
    const actArea = i === 0 ? area : stageArea(actEnv.builder, actEnv.worldKit?.interiorFinish);
    // Only what can stand in this set: indoor-only things stay out of outdoor scenes.
    const actIndoor = getEnvironmentStageZones(actEnv.builder).isIndoor;
    const groupLoc = v3LocOfBeat.get(g[0]!.id);
    const belongs = (p: StagedProp): boolean => {
      if (!multiAct || p.actId !== undefined || !p.intentId) return true;
      // A thing given an area dresses that area (build rounds fill each place).
      const area = propArea.get(p.intentId);
      if (area) return area === groupLoc;
      return propNamedAnywhere.has(p.intentId) ? propInGroup(g, p.intentId) : i === 0;
    };
    const fits = (p: StagedProp) => actIndoor || !isIndoorOnlyAsset(zoneAssetKey(p.resolved.source, p.id));
    const actProps = staged.filter((p) => (p.actId === undefined || p.actId === actId) && fits(p) && (p.intentId !== null || p.actId !== undefined) && belongs(p));
    // A set table only where something small stands on it.
    if (actProps.some((p) => p.importance !== "dressing" && p.resolved.sizeClass === "small")) {
      for (const p of staged) if (p.intentId === null && p.actId === undefined && p.importance === "carrier" && fits(p)) actProps.push(p);
    }
    const crowdHere = g.some((b) => crowdLocations.has(v3LocOfBeat.get(b.id) ?? ""));
    const namedBodies = bodies.filter((c) => castInGroup(g, intent.cast[cast.indexOf(c)]!.id));
    const aboutThings = g.every((b) => b.focus !== "place" && propMap.has(b.focus));
    const actBodies = !multiAct ? bodies : namedBodies.length > 0 ? namedBodies : crowdHere || aboutThings || !mainBody ? [] : [mainBody];
    // Nothing to film here (no cast, nothing that can stand on this set): a landmark that fits the
    // place is the subject, flagged as a stand-in so the user knows to name what the scene is about.
    // A crowd scene with nothing of its own on the ground gets a rock (outdoors) or a table
    // (indoors) to frame its wide shots around, the crowd gathered behind it.
    if (actProps.length === 0 && (actBodies.length === 0 || crowdHere)) {
      const entry = findCatalogProp(actIndoor ? carrierForPlace(actIntent) : crowdHere ? "boulder-formation" : "wooden-signpost")!;
      const landmark: StagedProp = {
        intentId: null,
        id: safeId(`${actId}-landmark`, taken, "set"),
        resolved: { source: { type: "catalog", assetId: entry.id }, layer: "stand_in", entry, exact: false, score: 0, sizeClass: entrySizeClass(entry) },
        importance: "carrier",
        actId,
      };
      staged.push(landmark);
      actProps.push(landmark);
      if (!crowdHere) warnings.push(`${actId}: nothing named can stand in this scene; a ${entry.id} stands in as what the camera frames.`);
    }
    const needed = new Set(g.map((b) => resolveFocus(b.focus, null)));
    const outOfRealm = staged.filter((p) => !actProps.includes(p) && (needed.has(p.id) || p.id === filmHero));
    if (outOfRealm.length > 0) {
      warnings.push(`${actId}: ${outOfRealm.map((p) => p.id).join(", ")} only stand${outOfRealm.length === 1 ? "s" : ""} indoors; left out of this outdoor scene.`);
    }
    const inAct = (id: string | null | undefined) => (id && actProps.some((p) => p.id === id) ? id : null);
    const focusProp = g.map((b) => resolveFocus(b.focus, null)).find((id) => actProps.some((p) => p.id === id));
    const heroId = i === 0 ? (inAct(filmHero) ?? focusProp ?? null) : (focusProp ?? inAct(filmHero) ?? null);
    const opener = g[0]!;
    const openerActor = opener.speaker.startsWith("actor:") ? castMap.get(opener.speaker.slice(6)) : undefined;
    const entranceActor = openerActor && actBodies.some((c) => c.id === openerActor) ? openerActor : actBodies[0]?.id;
    const entrance = ENTRANCE_FUNCTIONS.has(opener.function) ? entranceActor : undefined;
    const st = stageAct(actIntent, actArea, actProps, actBodies.map((c) => c.id), heroId, seed + i * 7919, entrance, needed);
    // Characters not in this act stand nowhere in it.
    for (const c of bodies) {
      if (!actBodies.includes(c)) st.castPlacements.push({ actorId: c.id, placement: { mode: "ground", x: 0, z: 0, yawDeg: 0 }, visible: false });
    }
    if (st.leftOut.length > 0) warnings.push(`${actId}: no room on this set for ${st.leftOut.join(", ")}; left out of this scene.`);
    if (st.crowded.length > 0) warnings.push(`${actId}: ${st.crowded.join(", ")} could only stand crowded; the set is too small for everything.`);
    actHero.set(actId, st.heroId);
    acts.push({
      id: actId,
      title: (g[0]!.location ? `${g[0]!.location}` : i === 0 ? intent.world.place : `Scene ${i + 1}`).slice(0, 120),
      transition: i === 0 ? "cut" : "crossfade",
      environment: actEnv,
      splines: [],
      castPlacements: st.castPlacements,
      props: st.props,
    });
    for (const b of g) beatAct.set(b.id, actId);
  });
  for (const c of cast) {
    const first = acts.flatMap((a) => a.castPlacements).find((p) => p.actorId === c.id && p.visible !== false) ?? acts[0]!.castPlacements.find((p) => p.actorId === c.id);
    if (first) c.initialPlacement = first.placement;
  }

  // Beats: one scene beat per intent beat, with performance, prop motion, sound and HUD.
  const focusByBeat: Record<string, string> = {};
  const namesById = new Map(intent.props.map((p) => [p.id, p.name]));
  const hudTrack: InfographicHudWidget[] = [];
  let clock = 0;
  // Doors, gates, barriers and ramps open when a beat says so, and stay open until one closes them.
  const opened = new Set<string>();
  // What each act has already shown: a thing already on screen cannot "fall in" later (the
  // engine hides a falling thing until its fall), so "the piston drops" there is its own motion.
  const shownInAct = new Set<string>();
  const beats: SceneBeat[] = intent.beats.map((b, bi) => {
    const actId = beatAct.get(b.id)!;
    // "place" is about the set: frame it wide around the film's hero, not around a table.
    // The subject is always something on this act's set (a prop left out of it cannot be framed).
    const act = acts.find((a) => a.id === actId)!;
    const onSet = (id: string) => act.props.some((p) => p.id === id) || act.castPlacements.some((c) => c.actorId === id);
    const wanted = resolveFocus(b.focus, filmHero ?? actHero.get(actId) ?? null);
    // A beat about a place with a crowd frames the set's things (the crowd stands behind them), not a person.
    const crowdAct = crowdLocations.has(v3LocOfBeat.get(b.id) ?? "");
    const aboutPlaceHere = !b.focus || b.focus.trim().toLowerCase() === "place";
    const fallbacks = crowdAct && aboutPlaceHere ? [actHero.get(actId), act.props[0]?.id, act.castPlacements[0]?.actorId] : [actHero.get(actId), act.castPlacements[0]?.actorId, act.props[0]?.id];
    const subject =
      crowdAct && aboutPlaceHere
        ? (fallbacks.find((id): id is string => Boolean(id && onSet(id))) ?? wanted)
        : onSet(wanted)
          ? wanted
          : (fallbacks.find((id): id is string => Boolean(id && onSet(id))) ?? wanted);
    focusByBeat[b.id] = subject;
    const alreadyShown = shownInAct.has(`${actId}:${subject}`);
    shownInAct.add(`${actId}:${subject}`);
    const at = { kind: "word" as const, beatId: b.id, wordIndex: 0, offsetSec: 0 };
    const speakerActor = b.speaker.startsWith("actor:") ? castMap.get(b.speaker.slice(6)) : undefined;
    if (b.speaker.startsWith("actor:") && !speakerActor) warnings.push(`${b.id}: no character "${b.speaker.slice(6)}"; the narrator reads it.`);
    const present = new Set(act.castPlacements.filter((c) => c.visible !== false).map((c) => c.actorId));
    const performers = cast.filter((c) => present.has(c.id) || c.embodiedPropId);
    const performer = speakerActor ?? performers.find((c) => !c.embodiedPropId)?.id ?? performers[0]?.id;
    // Performance phrase by phrase: the performer gestures through the narration and turns
    // between the subject and the other actor (or straight out, delivering); listeners
    // react, nod and follow whoever is speaking or what is shown.
    const phraseStarts = beatSeconds(b) >= 2.4 ? narrationPhraseStarts(b.narration) : [0];
    const beatIdx = intent.beats.indexOf(b);
    const actions: SceneBeat["actions"] = [];
    performers.forEach((c, ci) => {
      const isPerformer = c.id === performer;
      const other = performers.find((o) => o.id !== c.id)?.id;
      const together = b.function === "react" || b.function === "climax";
      phraseStarts.forEach((wordIndex, k) => {
        const pat = { ...at, wordIndex };
        const subjectLook = subject !== c.id && subject !== "place" ? subject : undefined;
        let look: string | undefined;
        let clip: string;
        if (isPerformer) {
          const phrases = PHRASES[b.function];
          clip = k === 0 ? CLIP[b.function] : phrases[(k + beatIdx) % phrases.length]!;
          const turns = [subjectLook, other ?? "forward", subjectLook ?? "forward"];
          look = k === 0 ? (subjectLook ?? (speakerActor && speakerActor !== c.id ? speakerActor : undefined)) : turns[k % turns.length];
        } else {
          clip = together
            ? k === 0
              ? CLIP[b.function]
              : PHRASES[b.function][(k + ci) % PHRASES[b.function].length]!
            : b.energy === "low" && k === 0
              ? "idle"
              : LISTEN[(k + ci + beatIdx) % LISTEN.length]!;
          look = k % 2 === 0 ? (subjectLook ?? performer) : (performer !== c.id ? performer : subjectLook);
        }
        const expression = k === 0 && (isPerformer || together) ? EXPRESSION[b.function] : undefined;
        const emote = k === 0 && isPerformer ? emoteForBeat(b, expression) : undefined;
        const lookAt = look && look !== "forward" ? bodyOf(look) : look;
        actions.push({
          at: pat,
          actorId: c.id,
          clip,
          ...(lookAt && lookAt !== bodyOf(c.id) ? { lookAtId: lookAt } : {}),
          ...(expression ? { expression } : {}),
          ...(emote ? { emote } : {}),
        });
      });
    });
    const propActions: SceneBeat["propActions"] = [];
    const subjectStaged = staged.find((p) => p.id === subject);
    const subjectName = subjectStaged ? `${(subjectStaged.intentId && namesById.get(subjectStaged.intentId)) ?? ""} ${subjectStaged.resolved.entry.id}` : null;
    const asked = subjectStaged ? physicsEventForBeat(b, subjectName) : undefined;
    const event = asked === "fall" && alreadyShown ? undefined : asked;
    const motion = event ? EVENT_MOTION[event] : PROP_MOTION[b.function];
    if (motion && subjectStaged) {
      const durationSec = event === "shatter" ? 3.2 : event ? 2.4 : motion === "tilt_reveal" ? 0.9 : 0.7;
      propActions.push({ at: { ...at, offsetSec: 0.2 }, propId: subject, motion, durationSec });
      if (event === "shatter") propActions.push({ at: { ...at, offsetSec: 0.27 }, propId: subject, vfx: "shatter_burst", durationSec: 3.2 });
      if (event === "fall" || event === "topple") {
        // Dust where it lands (a fall from 2.6 m lands after about 0.73 s).
        propActions.push({ at: { ...at, offsetSec: event === "fall" ? 0.93 : 0.6 }, propId: subject, vfx: "impact_dust", durationSec: 0.9 });
      }
    }
    for (const j of jointActionsForBeat(b, subject, staged, namesById, opened)) {
      propActions.push({ at: { ...at, offsetSec: 0.3 }, ...j, durationSec: 1.2 });
    }
    // Effects on the prop the beat is about (or, for a beat about a person or the place, the
    // act's hero prop).
    const fxProp = staged.find((p) => p.id === subject) ?? staged.find((p) => p.id === actHero.get(actId));
    if (fxProp) {
      const fxName = `${(fxProp.intentId && namesById.get(fxProp.intentId)) ?? ""} ${fxProp.resolved.entry.id}`;
      for (const fx of vfxForBeat(b, fxName)) {
        propActions.push({
          at: { ...at, offsetSec: 0.1 },
          propId: fxProp.id,
          vfx: fx.vfx,
          durationSec: +(fx.durationSec > 0 ? fx.durationSec : Math.max(1, beatSeconds(b))).toFixed(2),
        });
      }
    }
    const sfxCues: SceneBeat["sfxCues"] = [];
    const sfx = sfxFromText(b.sfx) ?? FUNCTION_SFX[b.function];
    if (sfx) sfxCues.push({ at: { ...at, offsetSec: 0.15 }, sfxId: sfx, gainDb: -6 });
    // Every transition has its sound: a whip whooshes, a flash hits, a time jump ticks.
    const prevB = intent.beats[bi - 1];
    const cut = transitionForBeat(b, prevB, Boolean(prevB && beatAct.get(prevB.id) !== actId));
    const cutSfx = TRANSITION_SFX[cut];
    if (cutSfx && cutSfx !== sfx) sfxCues.push({ at, sfxId: cutSfx, gainDb: -8 });
    if (b.id === intent.beats[0]!.id && (intent.world.weather === "rain" || intent.world.weather === "storm")) {
      sfxCues.push({ at, sfxId: "rain-drizzle", gainDb: -12 });
    }
    // A line that names a year, an hour, a route, a myth or a record gets its graphic even when
    // the intent asked for none (never two beats running, never over an explicit "none").
    const prevHud = hudTrack[hudTrack.length - 1];
    const auto = !b.hud && !(prevHud && prevHud.at.kind === "word" && prevHud.at.beatId === intent.beats[bi - 1]?.id) ? autoHudForBeat(b) : null;
    const hud = hudFor(b, intent.aspect, clock, b.hud ?? auto ?? undefined);
    if (hud) hudTrack.push(hud);
    clock += beatSeconds(b);
    return {
      id: b.id,
      sceneId: actId,
      speaker: speakerActor ? `actor:${speakerActor}` : "narrator",
      rawScript: b.narration,
      actions,
      hudOverlays: [],
      propActions,
      sfxCues,
    };
  });

  // Faces on objects: their acts' prop specs carry the face. A character that is an object
  // has no body to stand anywhere.
  for (const act of acts) {
    for (const id of embodied.keys()) {
      act.castPlacements.push({ actorId: id, placement: { mode: "ground", x: 0, z: 0, yawDeg: 0 }, visible: false });
    }
    for (const p of act.props) {
      const f = faceFor.get(p.id);
      if (f) p.face = { ...(f.speakerId ? { speakerId: f.speakerId } : {}), expression: "happy", heightFrac: 0.62 };
      const words = staged.find((x) => x.id === p.id)?.decals;
      if (words) p.decals = words;
    }
  }

  // Crowds, herds, flocks and swarms: in every act of their location, behind the action.
  const locationOfBeat = new Map<string, string>();
  let currentLoc = v3.locations[0]!.id;
  for (const b of v3.beats) {
    if (b.location) currentLoc = b.location;
    locationOfBeat.set(b.id, currentLoc);
  }
  const crowds: CrowdSpec[] = [];
  const perAct = new Map<string, number>();
  for (const c of v3.crowds) {
    const loc = c.location ?? v3.locations[0]!.id;
    const actIds = [...new Set(v3.beats.filter((b) => locationOfBeat.get(b.id) === loc).map((b) => beatAct.get(b.id)!))].filter(Boolean);
    if (actIds.length === 0) {
      warnings.push(`The crowd "${c.what}" is at "${loc}", where no scene takes place; left out.`);
      continue;
    }
    for (const actId of actIds) {
      const act = acts.find((a) => a.id === actId)!;
      const used = perAct.get(actId) ?? 0;
      const count = Math.min(c.count, 240 - used);
      if (count <= 0) {
        warnings.push(`${actId}: no room for more figures; "${c.what}" left out of this scene.`);
        continue;
      }
      perAct.set(actId, used + count);
      const plan = planCrowd({
        what: c.what,
        ...(c.species ? { species: c.species } : {}),
        ...(c.activity ? { activity: c.activity } : {}),
        ...(c.formation ? { formation: c.formation } : {}),
        builder: act.environment.builder,
      });
      const sa = stageArea(act.environment.builder, act.environment.worldKit?.interiorFinish);
      const where = crowdArea(plan, count, {
        anchorX: sa.anchorX,
        anchorZ: sa.anchorZ,
        minX: sa.minX,
        maxX: sa.maxX,
        minZ: sa.minZ,
        maxZ: sa.maxZ,
        indoor: getEnvironmentStageZones(act.environment.builder).isIndoor,
      });
      crowds.push({
        id: safeId(`${c.id}-${actId}`, taken, "crowd"),
        sceneId: actId,
        species: plan.species,
        count,
        formation: plan.formation,
        activity: plan.activity,
        ...where,
        facingDeg: plan.facingDeg,
        sizeScale: plan.sizeScale,
        ...(plan.palette ? { palette: plan.palette } : {}),
        ...(plan.accessory ? { accessory: plan.accessory } : {}),
        seed: hashString(`${c.id}:${actId}`) % 100000,
      });
    }
  }
  scene.crowds = crowds;

  scene.cast = cast;
  scene.props = [];
  scene.scenes = acts;
  scene.beats = beats;
  scene.hudTrack = hudTrack;
  const climax = intent.beats.find((b) => b.function === "climax") ?? intent.beats.find((b) => b.function === "reveal");
  if (scene.music && climax) scene.music.climaxAt = { kind: "word", beatId: climax.id, wordIndex: 0, offsetSec: 0 };
  scene.userLockedPaths = [];
  scene.cameraSolver = "fit";
  // Light from the intent's world (time, weather, indoor/outdoor), applied to every act.
  // Props that are light sources become motivated practicals (lit where they stand).
  const practicalIds = staged
    .filter((s) => isLightSourceName(`${(s.intentId && namesById.get(s.intentId)) ?? ""} ${s.resolved.entry.id}`))
    .map((s) => s.id)
    .slice(0, 4);
  const lightPlan = {
    ...resolveLightPlan(intent.world, scene.environment.builder),
    ...(practicalIds.length > 0 ? { practicalEntityIds: practicalIds } : {}),
  };
  scene.environment.lightPlan = lightPlan;
  scene.scenes.forEach((act, i) => {
    act.environment.lightPlan =
      i === 0
        ? lightPlan
        : {
            ...resolveLightPlan(actWorldOf(groups[i]!), act.environment.builder),
            ...(practicalIds.length > 0 ? { practicalEntityIds: practicalIds } : {}),
          };
  });

  // Shots: plan per beat, then keep the first candidate the framing gate accepts.
  const kindOf = (id: string): SubjectKind => {
    if (cast.some((c) => c.id === id)) return "actor";
    const p = staged.find((s) => s.id === id);
    return p && p.resolved.sizeClass === "small" ? "small" : "big";
  };
  const isStandIn = (id: string): boolean => {
    const p = staged.find((s) => s.id === id);
    return Boolean(p && !p.resolved.exact && p.importance !== "carrier");
  };
  const wide = intent.world.scale === "landscape" || intent.world.scale === "vast";
  // Every beat holds a placeholder from the start, so a moving shot is judged over the length it
  // will really have (the next beat's cut ends it), not to the end of the film.
  // Editing tempo: each beat is cut into shots of about 1.5–3 s (cuts on phrase starts).
  const cutsByBeat = new Map(intent.beats.map((b) => [b.id, shotCutsForBeat(b, narrationPhraseStarts(b.narration))]));
  const shotId = (beatId: string, k: number) => (k === 0 ? `cam-${beatId}` : `cam-${beatId}-s${k}`);
  scene.cameraTrack = intent.beats.flatMap((b) =>
    cutsByBeat.get(b.id)!.map((w, k) => ({
      id: shotId(b.id, k),
      at: { kind: "word" as const, beatId: b.id, wordIndex: w, offsetSec: 0 },
      framing: { kind: "preset" as const, shot: "establishing_wide" as const, subjectId: focusByBeat[b.id]!, orbitDeg: 0, fovDeg: 38 },
      shakePreset: "none" as const,
    })),
  );
  const putKeyframe = (kf: CameraKeyframe) => {
    scene.cameraTrack = scene.cameraTrack.map((k) => (k.id === kf.id ? kf : k));
  };
  const dropKeyframe = (id: string) => {
    scene.cameraTrack = scene.cameraTrack.filter((k) => k.id !== id);
  };
  const judge = (b: IntentBeat, kf: CameraKeyframe, window: { fromWord: number; toWord?: number } | undefined) => {
    putKeyframe(kf);
    // Voice timing is unknown until the narration exists: a shot must frame well at a fast and
    // a slow speaking pace (a moving shot is at a different point of its move in each).
    const mine = PACES.flatMap(
      (secPerWord) =>
        evaluateFraming(scene, {
          focusByBeat,
          beatIds: new Set([b.id]),
          wordMap: buildPacedWordMap(scene, secPerWord),
          ...(window ? { wordWindow: window } : {}),
        }).issues,
    ).filter((x) => x.beatId === b.id);
    return {
      fails: mine.filter((x) => x.severity === "fail").length,
      flaws: mine.filter((x) => x.code === "EDGE_CUT_PERSON" || x.code === "SUBJECT_TOO_SMALL" || x.code === "FOREGROUND_OCCLUDER").length,
    };
  };
  const recipeUse = new Map<string, number>();
  const onlookerFor = (b: IntentBeat, subject: string): string | undefined => {
    const act = acts.find((a) => a.id === beatAct.get(b.id));
    const visible = (act?.castPlacements ?? []).filter((c) => c.visible !== false && c.actorId !== subject).map((c) => c.actorId);
    const speaker = b.speaker.startsWith("actor:") ? castMap.get(b.speaker.slice(6)) : undefined;
    return speaker && visible.includes(speaker) ? speaker : visible[0];
  };
  let prevShot = "";
  let prevOpening = "";
  intent.beats.forEach((b, i) => {
    const subject = focusByBeat[b.id]!;
    const kind = kindOf(subject);
    const aboutPlace = !b.focus || b.focus.trim().toLowerCase() === "place";
    const cuts = cutsByBeat.get(b.id)!;
    const firstWindow = cuts.length > 1 ? { fromWord: 0, toWord: cuts[1]! } : undefined;
    const prevBeat = intent.beats[i - 1];
    const transition = transitionForBeat(b, prevBeat, Boolean(prevBeat && beatAct.get(prevBeat.id) !== beatAct.get(b.id)));
    const asked = b.shot ? recipeById(b.shot) : undefined;
    let shots = [...SHOTS[aboutPlace ? "establish" : b.function][kind]];
    // A crowd, herd or flock is part of the place: show it wide.
    if (aboutPlace && crowds.some((c) => c.sceneId === beatAct.get(b.id))) shots = ["establishing_wide", "crane_reveal", ...shots.filter((x) => x !== "establishing_wide" && x !== "crane_reveal")];
    if (wide && (b.function === "establish" || b.function === "outro") && kind !== "small") shots = ["crane_reveal", ...shots.filter((s) => s !== "crane_reveal")];
    if (i === 0 && kind === "small" && cast.length === 0) shots = ["isometric_telephoto", "establishing_wide", ...shots];
    // A subject that may render as a neutral stand-in (no exact model yet) is shown with its
    // context, never in a tight shot that would sell a crate as "a puddle".
    if (isStandIn(subject)) {
      const loose = shots.filter((s) => !TIGHT_SHOTS.has(s));
      shots = [...new Set<Shot>([...loose, "medium_two_shot", "establishing_wide", "crane_reveal"])];
    }
    const side = ((seed >>> i) & 1) === 0 ? 1 : -1;
    const candidates: { shot: Shot; orbit: number; subject: string }[] = [];
    for (const shot of shots) {
      const o = ORBIT[shot] ?? 18;
      candidates.push({ shot, orbit: side * o, subject }, { shot, orbit: -side * o, subject });
    }
    candidates.push({ shot: "establishing_wide", orbit: side * 8, subject }, { shot: "isometric_telephoto", orbit: -side * 30, subject });
    // Prefer a different shot from the previous beat (variety), whatever the subject.
    const fresh = candidates.filter((c) => c.shot !== prevShot && c.shot !== prevOpening);
    const ordered = [...fresh, ...candidates.filter((c) => !fresh.includes(c))];
    const onlooker = onlookerFor(b, subject);
    const recipeFrame = (r: ShotRecipe, orbit: number, focusOn = subject): Extract<CameraKeyframe["framing"], { kind: "preset" }> => {
      const rackFrom = r.rack ? (onlooker ?? staged.find((x) => x.actId === beatAct.get(b.id) && x.id !== focusOn)?.id) : undefined;
      return {
        kind: "preset",
        shot: r.shot,
        subjectId: focusOn,
        orbitDeg: orbit,
        // 38 is the schema default: the fitted solver then uses each shot's own lens.
        fovDeg: 38,
        move: r.move ?? MOVE[b.function],
        moveSpeed: MOVE_SPEED[b.energy],
        ...(r.mask ? { mask: r.mask } : {}),
        ...(r.dutchDeg ? { dutchDeg: orbit < 0 ? -r.dutchDeg : r.dutchDeg } : {}),
        ...(r.pov && onlooker ? { fromId: onlooker } : {}),
        ...(rackFrom ? { rackFromId: rackFrom } : {}),
      };
    };
    const primary: { framing: Extract<CameraKeyframe["framing"], { kind: "preset" }> }[] = [];
    if (asked && asked.kinds.includes(kind) && (!asked.pov || onlooker)) primary.push({ framing: recipeFrame(asked, side * (asked.orbitDeg ?? ORBIT[asked.shot] ?? 18)) });
    for (const c of ordered.slice(0, 10)) {
      primary.push({
        framing: { kind: "preset", shot: c.shot, subjectId: c.subject, orbitDeg: c.orbit, fovDeg: 38, move: MOVE[b.function], moveSpeed: MOVE_SPEED[b.energy] },
      });
    }

    let best: { kf: CameraKeyframe; fails: number; cost: number } | null = null;
    for (const c of primary) {
      const kf: CameraKeyframe = {
        id: shotId(b.id, 0),
        at: { kind: "word", beatId: b.id, wordIndex: 0, offsetSec: 0 },
        framing: c.framing,
        ...(subject !== "place" ? { focusTargetId: subject } : {}),
        shakePreset: shakeFor(b, c.framing.shot),
        ...(transition !== "cut" ? { transition } : {}),
      };
      const { fails, flaws } = judge(b, kf, firstWindow);
      // Hard defects first; then composition (a person sliced by the frame edge, a small subject).
      // Repeating the previous beat's shot costs more than a composition flaw, less than a defect.
      // Neither the shot just before nor the last beat's opening shot again.
      const cost = fails * 100 + (c.framing.shot === prevShot || c.framing.shot === prevOpening ? 20 : 0) + flaws;
      if (!best || cost < best.cost) best = { kf, fails, cost };
      // A shot the intent asked for wins as soon as it frames without a defect.
      if (cost === 0 || (asked && c === primary[0] && fails === 0)) {
        best = { kf, fails, cost };
        break;
      }
    }
    putKeyframe(best!.kf);
    if (best!.fails > 0) warnings.push(`${b.id}: no shot frames "${subject}" cleanly yet; kept the closest.`);
    const fr = best!.kf.framing as Extract<CameraKeyframe["framing"], { kind: "preset" }>;
    prevShot = fr.shot;
    prevOpening = fr.shot;

    // Coverage: the rest of the beat's shots, from the recipe book (cue words first, then the
    // beat's function, the least used recipes first). A shot the gate rejects is dropped: the
    // shot before it simply runs longer.
    const book = recipesForBeat(b, kind, Boolean(onlooker))
      .map((r, order) => ({ r, order }))
      .sort((x, y) => (x.r.cue?.test(`${b.visual} ${b.narration}`) ? 0 : 1) - (y.r.cue?.test(`${b.visual} ${b.narration}`) ? 0 : 1) || (recipeUse.get(x.r.id) ?? 0) - (recipeUse.get(y.r.id) ?? 0) || x.order - y.order)
      .map((x) => x.r);
    for (let k = 1; k < cuts.length; k += 1) {
      const window = { fromWord: cuts[k]!, ...(k + 1 < cuts.length ? { toWord: cuts[k + 1]! } : {}) };
      // Recipes first; then the beat's ordinary shots, so a cut is rarely given up.
      const plain: ShotRecipe[] = ordered
        .filter((c) => c.shot !== prevShot)
        .slice(0, 4)
        .map((c) => ({ id: `plain-${c.shot}`, label: c.shot, shot: c.shot, orbitDeg: Math.abs(c.orbit), kinds: [kind] }));
      const tried = [...book.filter((r) => r.shot !== prevShot).slice(0, 4), ...plain];
      let pick: { kf: CameraKeyframe; cost: number; recipe: ShotRecipe } | null = null;
      for (const [n, r] of tried.entries()) {
        const orbit = (k % 2 === 0 ? side : -side) * (n % 2 === 0 ? 1 : -1) * (r.orbitDeg ?? ORBIT[r.shot] ?? 22);
        const kf: CameraKeyframe = {
          id: shotId(b.id, k),
          at: { kind: "word", beatId: b.id, wordIndex: cuts[k]!, offsetSec: 0 },
          framing: recipeFrame(r, orbit),
          ...(subject !== "place" ? { focusTargetId: subject } : {}),
          shakePreset: r.pov || r.mask ? "handheld_subtle" : shakeFor(b, r.shot),
        };
        const { fails, flaws } = judge(b, kf, window);
        if (fails > 0) continue;
        if (!pick || flaws < pick.cost) pick = { kf, cost: flaws, recipe: r };
        if (flaws === 0) break;
      }
      if (pick) {
        putKeyframe(pick.kf);
        recipeUse.set(pick.recipe.id, (recipeUse.get(pick.recipe.id) ?? 0) + 1);
        prevShot = pick.recipe.shot;
      } else {
        // No shot holds here: the shot before runs on, so it must hold over the longer stretch.
        dropKeyframe(shotId(b.id, k));
        const before = [...scene.cameraTrack].reverse().find((x) => x.at.kind === "word" && x.at.beatId === b.id);
        if (before && before.at.kind === "word") {
          const nextCut = cuts.find((c) => c > cuts[k]!);
          const longer = { fromWord: before.at.wordIndex, ...(nextCut !== undefined ? { toWord: nextCut } : {}) };
          if (judge(b, before, longer).fails > 0) warnings.push(`${b.id}: the shot before word ${cuts[k]} does not hold to its end; kept it.`);
        }
      }
    }
  });

  // An act that opens on a whip, a flash, a match cut or a time jump needs no crossfade too.
  for (const act of acts) {
    const first = intent.beats.find((b) => beatAct.get(b.id) === act.id);
    const kf = first && scene.cameraTrack.find((k) => k.id === shotId(first.id, 0));
    if (kf?.transition && kf.transition !== "glide" && kf.transition !== "cut") act.transition = "cut";
  }
  scene.look = resolveFilmLook(intent.world);

  // Length: the narration is the film's length. Speak faster (up to 1.25×) when it runs over the
  // chosen duration; if it still does not fit, say how much to cut (lines are never dropped).
  const fit = fitNarrationToDuration(intent);
  if (fit.speechSpeed) scene.speechSpeed = fit.speechSpeed;
  if (fit.warning) warnings.push(fit.warning);

  const parsed = SceneDocumentV1Schema.safeParse(scene);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new FilmDirectionError(`The directed film is invalid at ${issue?.path.join(".") || "(root)"}: ${issue?.message ?? "unknown"}.`, warnings);
  }
  const bankIds = new Set((opts.extraLocalCatalogProps ?? []).map((e) => e.id));
  const props: StagedPropReport[] = staged.map((p) => {
    const src = p.resolved.source;
    const assetId = src.type === "catalog" ? src.assetId : src.type === "sand3d" ? src.query : src.type === "sculta" ? src.name : p.resolved.entry.id;
    const source: StagedPropReport["source"] =
      src.type === "sand3d" ? "sand3d" : src.type === "sculta" ? "sculta" : !p.resolved.exact ? "stand_in" : bankIds.has(p.resolved.entry.id) ? "library" : p.resolved.layer === "stand_in" ? "stand_in" : p.resolved.layer;
    const name = intent.props.find((ip) => ip.id === p.intentId)?.name ?? p.resolved.entry.titleEn ?? p.resolved.entry.id;
    return { id: p.id, intentId: p.intentId, name, importance: p.importance, source, assetId };
  });
  return {
    scene: parsed.data,
    storyBrief: base.storyBrief,
    worldKit: base.worldKit,
    warnings,
    focusByBeat,
    castIds: Object.fromEntries(castMap),
    props,
  };
}
