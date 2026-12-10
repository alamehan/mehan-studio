import type { CatalogPropEntry } from "@mehan-studio/assets-core";
import { findCatalogProp, getAllAvailableCatalogProps, UPSTREAM_SFX_CUES } from "@mehan-studio/assets-core";
import { getEnvironmentStageZones } from "@mehan-studio/engine";
import {
  type CameraKeyframe,
  type CastMember,
  type FilmIntentV2,
  type InfographicHudWidget,
  type IntentBeat,
  type PropSpec,
  type SceneBeat,
  type SceneDocumentV1,
  SceneDocumentV1Schema,
  type StorySceneAct,
  type StoryBriefV1,
  type WorldKitV1,
} from "@mehan-studio/schema";
import { buildFilmFromIntent, type FilmFromIntentOptions } from "../intent/FilmIntentBridge.js";
import { buildPacedWordMap, evaluateFraming } from "../qa/FramingGate.js";
import { isLightSourceName, resolveLightPlan } from "./LookResolver.js";
import { type ResolvedProp, isCarrierEntry, resolveIntentProp } from "./PropResolver.js";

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
}

export type DirectFilmOptions = FilmFromIntentOptions;

type Shot = Extract<CameraKeyframe["framing"], { kind: "preset" }>["shot"];
type Scale = FilmIntentV2["world"]["scale"];

const SPREAD: Record<Scale, number> = { macro: 0.6, tabletop: 0.75, room: 1, building: 1.25, street: 1.2, landscape: 1.5, vast: 1.8 };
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

function beatSeconds(b: IntentBeat): number {
  const words = b.narration.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(2.4, words * SEC_PER_WORD + 0.6);
}

// ───────────────────────── Set Dresser ─────────────────────────

interface StagedProp {
  intentId: string | null;
  id: string;
  resolved: ResolvedProp;
  importance: "hero" | "support" | "dressing" | "carrier";
}

interface Footprint {
  x: number;
  z: number;
  r: number;
}

interface StageArea {
  anchorX: number;
  anchorZ: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  walkable: { minX: number; maxX: number; minZ: number; maxZ: number }[];
}

function stageArea(builder: SceneDocumentV1["environment"]["builder"]): StageArea {
  const zones = getEnvironmentStageZones(builder);
  const walkable = zones.zones.filter((z) => z.kind !== "open_water");
  const primary = [...walkable].sort((a, b) => (b.maxX - b.minX) * (b.maxZ - b.minZ) - (a.maxX - a.minX) * (a.maxZ - a.minZ))[0];
  const clampIn = (v: number, lo: number, hi: number) => (hi - lo < 2.4 ? (lo + hi) / 2 : Math.min(hi - 1.2, Math.max(lo + 1.2, v)));
  const minX = Math.max(zones.safeStageMinX, primary?.minX ?? -12);
  const maxX = Math.min(zones.safeStageMaxX, primary?.maxX ?? 12);
  const minZ = Math.max(zones.safeStageMinZ, primary?.minZ ?? -14);
  const maxZ = Math.min(zones.safeStageMaxZ, primary?.maxZ ?? 10);
  return {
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

/** Find a free, walkable spot near (x, z), pushing outward from the stage anchor. */
function placeFree(area: StageArea, occupied: Footprint[], x: number, z: number, r: number): { x: number; z: number } {
  const ok = (px: number, pz: number) =>
    px - r >= area.minX &&
    px + r <= area.maxX &&
    pz - r >= area.minZ &&
    pz + r <= area.maxZ &&
    area.walkable.some((w) => px >= w.minX && px <= w.maxX && pz >= w.minZ && pz <= w.maxZ) &&
    occupied.every((o) => Math.hypot(o.x - px, o.z - pz) >= o.r + r + 0.14);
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
      if (ok(px, pz)) return { x: +px.toFixed(2), z: +pz.toFixed(2) };
    }
  }
  return { x: +x.toFixed(2), z: +z.toFixed(2) };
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
  castPlacements: StorySceneAct["castPlacements"];
  /** Where each prop stands (for facing and HUD decisions). */
  heroId: string | null;
}

function stageAct(
  intent: FilmIntentV2,
  area: StageArea,
  props: readonly StagedProp[],
  castIds: readonly string[],
  heroId: string | null,
  seed: number,
): ActStaging {
  const spread = SPREAD[intent.world.scale];
  const abstract = intent.world.setting === "abstract";
  const occupied: Footprint[] = [];
  const out: PropSpec[] = [];
  const byId = new Map(props.map((p) => [p.id, p]));
  const hero = heroId ? byId.get(heroId) : undefined;
  const carrier = props.find((p) => p.importance === "carrier") ?? props.find((p) => p.importance !== "hero" && isCarrierEntry(p.resolved.entry));

  const scaleFor = (p: StagedProp): number => {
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
  if (centre) {
    const sc = scaleFor(centre);
    centreR = footprintRadius(centre.resolved.entry, sc);
    occupied.push({ x: ax, z: az, r: centreR });
    out.push({
      id: centre.id,
      source: centre.resolved.source,
      placement: { mode: "ground", x: +ax.toFixed(2), z: +az.toFixed(2), yawDeg: jitter(1) },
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
    const pos = placeFree(area, occupied, ax + sx * Math.max(1, spread * 0.85), az + sz, 0.3);
    occupied.push({ x: pos.x, z: pos.z, r: 0.3 });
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
  rest
    .sort((a, b) => (a.importance === "support" ? 0 : 1) - (b.importance === "support" ? 0 : 1))
    .forEach((p, i) => {
      const sc = scaleFor(p);
      const r = footprintRadius(p.resolved.entry, sc);
      const [rx, rz] = p === carrier ? ([-(centreR + 1.6) / spread, 0.2] as const) : ring[i % ring.length]!;
      const grow = p.resolved.sizeClass === "tall" ? 1.35 : 1;
      const pos = placeFree(area, occupied, ax + rx * spread * grow + Math.sign(rx) * r, az + rz * spread * grow - r * 0.5, r);
      occupied.push({ x: pos.x, z: pos.z, r });
      out.push({
        id: p.id,
        source: p.resolved.source,
        placement: { mode: "ground", x: pos.x, z: pos.z, yawDeg: +(yawToward(pos.x, pos.z, ax, az + 5) * 0.5 + jitter(i + 3)).toFixed(1) },
        scale: sc,
        explode01: 0,
        ...(abstract ? { idleMotion: "float_hover" as const } : {}),
      });
    });

  if (carrier && out.some((p) => p.id === carrier.id)) placeOnCarrier();
  return { props: out, castPlacements, heroId: centre?.id ?? null };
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

const EXPRESSION: Partial<Record<IntentBeat["function"], SceneBeat["actions"][number]["expression"]>> = {
  explain: "focused",
  xray: "focused",
  reveal: "idea",
  react: "shock",
  climax: "happy",
  outro: "happy",
  introduce: "happy",
};

const PROP_MOTION: Partial<Record<IntentBeat["function"], NonNullable<SceneBeat["propActions"][number]["motion"]>>> = {
  reveal: "tilt_reveal",
  insert: "spin_once",
  react: "wobble_alert",
  climax: "hop_attention",
  action: "shake_impact",
};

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

function hudFor(b: IntentBeat, aspect: FilmIntentV2["aspect"], startSec: number): InfographicHudWidget | null {
  const hud = b.hud;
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
      return null;
  }
}

// ───────────────────────── Compiler ─────────────────────────

export function directFilm(intent: FilmIntentV2, opts: DirectFilmOptions): DirectedFilm {
  const base = buildFilmFromIntent(intent, opts);
  const warnings = [...base.warnings.filter((w) => !/builder|combined|on-screen character/i.test(w))];
  const scene = structuredClone(base.scene) as SceneDocumentV1;
  const seed = hashString(`${base.storyBrief.episodeSlug}:${intent.title}`);
  const taken = new Set<string>();

  // Cast: every intent member gets a performer.
  const baseActor = scene.cast[0];
  const castMap = new Map<string, string>();
  const cast: CastMember[] = intent.cast.map((c, i) => {
    const id = safeId(c.id, taken, "actor");
    castMap.set(c.id, id);
    const npc = c.look === "alamehan_npc";
    return {
      id,
      displayName: c.name.slice(0, 60),
      rigStyle: npc ? "alamehan_npc" : "alamehan",
      assetId: npc ? "alamehan-npc" : "alamehan-character",
      accentColor: ACCENTS[i % ACCENTS.length]!,
      accessory: c.accessory,
      costumeId: baseActor?.costumeId ?? "casual-hoodie",
      bodyBuild: (["regular", "slim", "stocky"] as const)[i % 3]!,
      initialPlacement: { mode: "ground", x: 0, z: 0, yawDeg: 0 },
    };
  });
  if (intent.cast.some((c) => c.look === "custom_glb")) warnings.push("Custom models are staged with the house character until the model is imported.");

  // Props: resolve every intent prop by meaning, never by keyword luck.
  const context = { setting: intent.world.setting, place: intent.world.place };
  const catalog = opts.extraLocalCatalogProps?.length ? [...getAllAvailableCatalogProps(), ...opts.extraLocalCatalogProps] : undefined;
  if (opts.baseScene?.userLockedPaths?.length) {
    warnings.push("The film was re-directed from the new intent; earlier manual locks were not carried over.");
  }
  const staged: StagedProp[] = intent.props.map((p) => {
    const resolved = resolveIntentProp(p.name, p.catalogId, {
      ...(opts.assetPolicy ? { assetPolicy: opts.assetPolicy } : {}),
      ...(catalog ? { catalog } : {}),
      context,
    });
    if (!resolved.exact) {
      warnings.push(
        resolved.source.type === "sand3d"
          ? `"${p.name}" is fetched from the Sand3D library (stand-in: ${resolved.entry.id}).`
          : `"${p.name}" has no catalog model; a ${resolved.entry.id} stands in.`,
      );
    }
    return { intentId: p.id, id: safeId(p.id, taken, "prop"), resolved, importance: p.importance };
  });
  const propMap = new Map(staged.filter((p) => p.intentId).map((p) => [p.intentId!, p.id]));
  const needsCarrier =
    intent.world.setting !== "abstract" &&
    staged.some((p) => p.importance !== "dressing" && p.resolved.sizeClass === "small") &&
    !staged.some((p) => isCarrierEntry(p.resolved.entry));
  if (needsCarrier) {
    const entry = findCatalogProp(carrierForPlace(intent))!;
    staged.push({
      intentId: null,
      id: safeId("set-table", taken, "set"),
      resolved: { source: { type: "catalog", assetId: entry.id }, entry, exact: true, score: 100, sizeClass: "medium" },
      importance: "carrier",
    });
  }

  const resolveFocus = (focus: string | undefined, fallbackHero: string | null): string => {
    const f = (focus ?? "place").trim();
    if (castMap.has(f)) return castMap.get(f)!;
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
  const baseAct = scene.scenes[0]!;
  const area = stageArea(baseAct.environment.builder);
  const acts: StorySceneAct[] = [];
  const beatAct = new Map<string, string>();
  const actHero = new Map<string, string | null>();
  groups.forEach((g, i) => {
    const actId = `s${String(i + 1).padStart(2, "0")}`;
    const focusProp = g.map((b) => resolveFocus(b.focus, null)).find((id) => staged.some((p) => p.id === id));
    const heroId = i === 0 ? (filmHero ?? focusProp ?? null) : (focusProp ?? filmHero ?? null);
    const st = stageAct(intent, area, staged, cast.map((c) => c.id), heroId, seed + i * 7919);
    actHero.set(actId, st.heroId);
    acts.push({
      id: actId,
      title: (g[0]!.location ? `${g[0]!.location}` : i === 0 ? intent.world.place : `Scene ${i + 1}`).slice(0, 120),
      transition: i === 0 ? "cut" : "crossfade",
      environment: structuredClone(baseAct.environment),
      splines: [],
      castPlacements: st.castPlacements,
      props: st.props,
    });
    for (const b of g) beatAct.set(b.id, actId);
  });
  for (const c of cast) {
    const first = acts[0]!.castPlacements.find((p) => p.actorId === c.id);
    if (first) c.initialPlacement = first.placement;
  }

  // Beats: one scene beat per intent beat, with performance, prop motion, sound and HUD.
  const focusByBeat: Record<string, string> = {};
  const hudTrack: InfographicHudWidget[] = [];
  let clock = 0;
  const beats: SceneBeat[] = intent.beats.map((b) => {
    const actId = beatAct.get(b.id)!;
    // "place" is about the set: frame it wide around the film's hero, not around a table.
    const subject = resolveFocus(b.focus, filmHero ?? actHero.get(actId) ?? null);
    focusByBeat[b.id] = subject;
    const at = { kind: "word" as const, beatId: b.id, wordIndex: 0, offsetSec: 0 };
    const speakerActor = b.speaker.startsWith("actor:") ? castMap.get(b.speaker.slice(6)) : undefined;
    if (b.speaker.startsWith("actor:") && !speakerActor) warnings.push(`${b.id}: no character "${b.speaker.slice(6)}"; the narrator reads it.`);
    const performer = speakerActor ?? cast[0]?.id;
    const actions: SceneBeat["actions"] = cast.map((c) => {
      const isPerformer = c.id === performer;
      const look = subject !== c.id ? subject : speakerActor && speakerActor !== c.id ? speakerActor : undefined;
      const clip = isPerformer ? CLIP[b.function] : b.function === "react" || b.function === "climax" ? CLIP[b.function] : b.energy === "low" ? "idle" : "think";
      const expression = isPerformer || b.function === "react" || b.function === "climax" ? EXPRESSION[b.function] : undefined;
      return { at, actorId: c.id, clip, ...(look && look !== "place" ? { lookAtId: look } : {}), ...(expression ? { expression } : {}) };
    });
    const propActions: SceneBeat["propActions"] = [];
    const motion = PROP_MOTION[b.function];
    if (motion && staged.some((p) => p.id === subject)) {
      propActions.push({ at: { ...at, offsetSec: 0.2 }, propId: subject, motion, durationSec: motion === "tilt_reveal" ? 0.9 : 0.7 });
    }
    const sfxCues: SceneBeat["sfxCues"] = [];
    const sfx = sfxFromText(b.sfx) ?? FUNCTION_SFX[b.function];
    if (sfx) sfxCues.push({ at: { ...at, offsetSec: 0.15 }, sfxId: sfx, gainDb: -6 });
    if (b.id === intent.beats[0]!.id && (intent.world.weather === "rain" || intent.world.weather === "storm")) {
      sfxCues.push({ at, sfxId: "rain-drizzle", gainDb: -12 });
    }
    const hud = hudFor(b, intent.aspect, clock);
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
  const namesById = new Map(intent.props.map((p) => [p.id, p.name]));
  const practicalIds = staged
    .filter((s) => isLightSourceName(`${(s.intentId && namesById.get(s.intentId)) ?? ""} ${s.resolved.entry.id}`))
    .map((s) => s.id)
    .slice(0, 4);
  const lightPlan = {
    ...resolveLightPlan(intent.world, scene.environment.builder),
    ...(practicalIds.length > 0 ? { practicalEntityIds: practicalIds } : {}),
  };
  scene.environment.lightPlan = lightPlan;
  for (const act of scene.scenes) act.environment.lightPlan = lightPlan;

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
  scene.cameraTrack = intent.beats.map((b) => ({
    id: `cam-${b.id}`,
    at: { kind: "word" as const, beatId: b.id, wordIndex: 0, offsetSec: 0 },
    framing: { kind: "preset" as const, shot: "establishing_wide" as const, subjectId: focusByBeat[b.id]!, orbitDeg: 0, fovDeg: 38 },
    shakePreset: "none" as const,
  }));
  const putKeyframe = (kf: CameraKeyframe) => {
    scene.cameraTrack = scene.cameraTrack.map((k) => (k.id === kf.id ? kf : k));
  };
  let prevShot = "";
  intent.beats.forEach((b, i) => {
    const subject = focusByBeat[b.id]!;
    const kind = kindOf(subject);
    const aboutPlace = !b.focus || b.focus.trim().toLowerCase() === "place";
    let shots = [...SHOTS[aboutPlace ? "establish" : b.function][kind]];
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
    const fresh = candidates.filter((c) => c.shot !== prevShot);
    const ordered = [...fresh, ...candidates.filter((c) => !fresh.includes(c))];

    let best: { kf: CameraKeyframe; fails: number; cost: number } | null = null;
    for (const c of ordered.slice(0, 8)) {
      const kf: CameraKeyframe = {
        id: `cam-${b.id}`,
        at: { kind: "word", beatId: b.id, wordIndex: 0, offsetSec: 0 },
        // 38 is the schema default: the fitted solver then uses each shot's own lens.
        framing: { kind: "preset", shot: c.shot, subjectId: c.subject, orbitDeg: c.orbit, fovDeg: 38 },
        ...(subject !== "place" ? { focusTargetId: subject } : {}),
        shakePreset: shakeFor(b, c.shot),
      };
      putKeyframe(kf);
      // Voice timing is unknown until the narration exists: a shot must frame well at a fast and
      // a slow speaking pace (a moving shot is at a different point of its move in each).
      const mine = PACES.flatMap(
        (secPerWord) =>
          evaluateFraming(scene, { focusByBeat, beatIds: new Set([b.id]), wordMap: buildPacedWordMap(scene, secPerWord) }).issues,
      ).filter((x) => x.beatId === b.id);
      const fails = mine.filter((x) => x.severity === "fail").length;
      // Hard defects first; then composition (a person sliced by the frame edge, a small subject).
      const cost = fails * 100 + mine.filter((x) => x.code === "EDGE_CUT_PERSON" || x.code === "SUBJECT_TOO_SMALL").length;
      if (!best || cost < best.cost) best = { kf, fails, cost };
      if (cost === 0) break;
    }
    putKeyframe(best!.kf);
    if (best!.fails > 0) warnings.push(`${b.id}: no shot frames "${subject}" cleanly yet; kept the closest.`);
    const fr = best!.kf.framing as Extract<CameraKeyframe["framing"], { kind: "preset" }>;
    prevShot = fr.shot;
  });

  const parsed = SceneDocumentV1Schema.safeParse(scene);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    warnings.push(`Director output was invalid (${issue?.path.join(".")}: ${issue?.message}); kept the basic film.`);
    return { scene: base.scene, storyBrief: base.storyBrief, worldKit: base.worldKit, warnings, focusByBeat: {} };
  }
  return { scene: parsed.data, storyBrief: base.storyBrief, worldKit: base.worldKit, warnings, focusByBeat };
}
