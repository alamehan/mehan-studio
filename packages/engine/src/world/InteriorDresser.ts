import type { WorldInteriorFinishSpec } from "@mehan-studio/schema";
import * as THREE from "three";
import { type DisposablePool, statelessRand01 } from "../math/DeterministicRng.js";

/**
 * Interior Set Dresser: fills a kit room with the furniture and clutter its kind of room has,
 * along the back and side walls, so every interior reads as a real place (dense foreground,
 * midground and background) instead of an empty box.
 *
 * One pure plan (`planInteriorDressing`) drives both the geometry and the camera obstacles, so
 * the solver, the framing gate and the renderer always agree on where furniture stands.
 */

export type InteriorRoomType = NonNullable<WorldInteriorFinishSpec["roomType"]>;

type Wall = "back" | "front" | "left" | "right" | "floor" | "ceiling";

export type DressingPieceKind =
  | "base_cabinets"
  | "upper_cabinets"
  | "fridge"
  | "lab_bench"
  | "fume_hood"
  | "bookcase"
  | "glass_cabinet"
  | "tall_cabinet"
  | "wall_shelf"
  | "window"
  | "picture"
  | "chalkboard"
  | "poster_chart"
  | "menu_board"
  | "pegboard"
  | "service_counter"
  | "wardrobe"
  | "low_cabinet"
  | "floor_plant"
  | "rug"
  | "pendant_lamp"
  | "sconce"
  | "door"
  | "baseboard";

export interface DressingPiece {
  kind: DressingPieceKind;
  wall: Wall;
  /** Centre of the piece's footprint on the floor (y = bottom). */
  x: number;
  y: number;
  z: number;
  /** Width along the wall, height, depth out of the wall. */
  w: number;
  h: number;
  d: number;
  /** Seed for per-piece variation (clutter, colours). */
  salt: number;
  /** Floor- or wall-standing pieces the camera must not enter or look through. */
  obstacle: boolean;
}

export interface InteriorDressingPlan {
  roomType: InteriorRoomType;
  pieces: DressingPiece[];
  /** How far floor-standing furniture reaches into the room from each wall (for staging). */
  inset: { back: number; left: number; right: number };
}

/** Wall thickness half and the wainscot reach (furniture stands in front of them). */
const WALL_FACE = 0.16;

interface RunItem {
  kind: DressingPieceKind;
  w: number;
  h: number;
  d: number;
  y?: number;
  obstacle?: boolean;
}

interface RoomRecipe {
  back: RunItem[];
  left: RunItem[];
  right: RunItem[];
  /** Flat things hung above the floor-standing run on the back wall. */
  backUpper: RunItem[];
  rug: boolean;
  pendants: number;
  sconces: boolean;
  plants: number;
}

const RECIPES: Record<InteriorRoomType, RoomRecipe> = {
  kitchen: {
    back: [
      { kind: "base_cabinets", w: 4.2, h: 0.9, d: 0.62 },
      { kind: "fridge", w: 0.8, h: 1.92, d: 0.7 },
    ],
    backUpper: [{ kind: "upper_cabinets", w: 3.2, h: 0.72, d: 0.36, y: 1.52 }],
    left: [{ kind: "window", w: 1.7, h: 1.4, d: 0.08, y: 1.0, obstacle: false }],
    right: [
      { kind: "wall_shelf", w: 1.6, h: 0.9, d: 0.3, y: 1.3 },
      { kind: "picture", w: 0.6, h: 0.5, d: 0.04, y: 1.55, obstacle: false },
    ],
    rug: false,
    pendants: 2,
    sconces: false,
    plants: 1,
  },
  lab: {
    back: [
      { kind: "lab_bench", w: 4.4, h: 0.92, d: 0.74 },
      { kind: "fume_hood", w: 1.3, h: 2.3, d: 0.82 },
    ],
    backUpper: [
      { kind: "wall_shelf", w: 2.4, h: 0.8, d: 0.3, y: 1.45 },
      { kind: "poster_chart", w: 1.2, h: 0.8, d: 0.03, y: 1.6, obstacle: false },
    ],
    left: [
      { kind: "window", w: 1.6, h: 1.3, d: 0.08, y: 1.05, obstacle: false },
      { kind: "chalkboard", w: 1.6, h: 1.0, d: 0.05, y: 1.1, obstacle: false },
    ],
    right: [
      { kind: "glass_cabinet", w: 1.1, h: 2.0, d: 0.46 },
      { kind: "glass_cabinet", w: 1.1, h: 2.0, d: 0.46 },
    ],
    rug: false,
    pendants: 3,
    sconces: false,
    plants: 0,
  },
  study: {
    back: [
      { kind: "bookcase", w: 1.15, h: 2.2, d: 0.4 },
      { kind: "bookcase", w: 1.15, h: 2.2, d: 0.4 },
      { kind: "bookcase", w: 1.15, h: 2.2, d: 0.4 },
      { kind: "bookcase", w: 1.15, h: 2.2, d: 0.4 },
    ],
    backUpper: [],
    left: [{ kind: "window", w: 1.5, h: 1.6, d: 0.08, y: 0.95, obstacle: false }],
    right: [
      { kind: "picture", w: 0.9, h: 0.7, d: 0.05, y: 1.45, obstacle: false },
      { kind: "low_cabinet", w: 1.3, h: 0.85, d: 0.45 },
      { kind: "picture", w: 0.55, h: 0.7, d: 0.05, y: 1.5, obstacle: false },
    ],
    rug: true,
    pendants: 0,
    sconces: true,
    plants: 1,
  },
  classroom: {
    back: [{ kind: "low_cabinet", w: 4.6, h: 0.82, d: 0.45 }],
    backUpper: [
      { kind: "chalkboard", w: 3.4, h: 1.15, d: 0.05, y: 1.05, obstacle: false },
      { kind: "poster_chart", w: 0.9, h: 0.65, d: 0.03, y: 1.55, obstacle: false },
    ],
    left: [
      { kind: "window", w: 1.4, h: 1.4, d: 0.08, y: 1.0, obstacle: false },
      { kind: "window", w: 1.4, h: 1.4, d: 0.08, y: 1.0, obstacle: false },
    ],
    right: [
      { kind: "bookcase", w: 1.1, h: 1.9, d: 0.38 },
      { kind: "poster_chart", w: 0.8, h: 0.6, d: 0.03, y: 1.5, obstacle: false },
    ],
    rug: false,
    pendants: 3,
    sconces: false,
    plants: 1,
  },
  workshop: {
    back: [
      { kind: "base_cabinets", w: 3.8, h: 0.92, d: 0.7 },
      { kind: "tall_cabinet", w: 1.0, h: 2.0, d: 0.55 },
    ],
    backUpper: [{ kind: "pegboard", w: 2.8, h: 1.0, d: 0.05, y: 1.25, obstacle: false }],
    left: [{ kind: "window", w: 1.6, h: 1.2, d: 0.08, y: 1.15, obstacle: false }],
    right: [
      { kind: "wall_shelf", w: 2.0, h: 1.3, d: 0.42, y: 0.0 },
    ],
    rug: false,
    pendants: 2,
    sconces: false,
    plants: 0,
  },
  cafe: {
    back: [
      { kind: "service_counter", w: 3.6, h: 1.05, d: 0.7 },
      { kind: "glass_cabinet", w: 1.0, h: 1.9, d: 0.5 },
    ],
    backUpper: [
      { kind: "wall_shelf", w: 2.6, h: 0.75, d: 0.28, y: 1.55 },
      { kind: "menu_board", w: 1.3, h: 0.9, d: 0.04, y: 1.6, obstacle: false },
    ],
    left: [{ kind: "window", w: 2.0, h: 1.5, d: 0.08, y: 0.9, obstacle: false }],
    right: [
      { kind: "picture", w: 0.7, h: 0.55, d: 0.04, y: 1.55, obstacle: false },
      { kind: "picture", w: 0.5, h: 0.65, d: 0.04, y: 1.5, obstacle: false },
    ],
    rug: false,
    pendants: 3,
    sconces: false,
    plants: 2,
  },
  bedroom: {
    back: [
      { kind: "wardrobe", w: 1.4, h: 2.05, d: 0.6 },
      { kind: "low_cabinet", w: 1.2, h: 0.8, d: 0.45 },
      { kind: "bookcase", w: 0.9, h: 1.8, d: 0.36 },
    ],
    backUpper: [{ kind: "picture", w: 0.9, h: 0.6, d: 0.04, y: 1.45, obstacle: false }],
    left: [{ kind: "window", w: 1.5, h: 1.45, d: 0.08, y: 0.95, obstacle: false }],
    right: [
      { kind: "picture", w: 0.6, h: 0.75, d: 0.04, y: 1.45, obstacle: false },
      { kind: "wall_shelf", w: 1.2, h: 0.5, d: 0.26, y: 1.5 },
    ],
    rug: true,
    pendants: 1,
    sconces: true,
    plants: 1,
  },
  living: {
    back: [
      { kind: "bookcase", w: 1.1, h: 1.95, d: 0.38 },
      { kind: "low_cabinet", w: 2.0, h: 0.6, d: 0.45 },
      { kind: "bookcase", w: 1.1, h: 1.95, d: 0.38 },
    ],
    backUpper: [{ kind: "picture", w: 1.2, h: 0.75, d: 0.04, y: 1.3, obstacle: false }],
    left: [{ kind: "window", w: 1.9, h: 1.5, d: 0.08, y: 0.9, obstacle: false }],
    right: [
      { kind: "picture", w: 0.6, h: 0.45, d: 0.04, y: 1.65, obstacle: false },
      { kind: "picture", w: 0.6, h: 0.45, d: 0.04, y: 1.1, obstacle: false },
    ],
    rug: true,
    pendants: 1,
    sconces: true,
    plants: 2,
  },
  office: {
    back: [
      { kind: "tall_cabinet", w: 0.9, h: 1.9, d: 0.5 },
      { kind: "low_cabinet", w: 2.4, h: 0.75, d: 0.45 },
      { kind: "bookcase", w: 1.0, h: 1.9, d: 0.38 },
    ],
    backUpper: [{ kind: "chalkboard", w: 1.6, h: 0.9, d: 0.04, y: 1.25, obstacle: false }],
    left: [
      { kind: "window", w: 1.4, h: 1.4, d: 0.08, y: 1.0, obstacle: false },
      { kind: "window", w: 1.4, h: 1.4, d: 0.08, y: 1.0, obstacle: false },
    ],
    right: [
      { kind: "picture", w: 0.7, h: 0.5, d: 0.04, y: 1.55, obstacle: false },
      { kind: "wall_shelf", w: 1.4, h: 0.6, d: 0.28, y: 1.4 },
    ],
    rug: false,
    pendants: 2,
    sconces: false,
    plants: 2,
  },
  generic: {
    back: [
      { kind: "bookcase", w: 1.1, h: 1.9, d: 0.38 },
      { kind: "low_cabinet", w: 1.8, h: 0.8, d: 0.45 },
      { kind: "tall_cabinet", w: 0.9, h: 1.9, d: 0.5 },
    ],
    backUpper: [{ kind: "picture", w: 0.9, h: 0.6, d: 0.04, y: 1.4, obstacle: false }],
    left: [{ kind: "window", w: 1.6, h: 1.4, d: 0.08, y: 1.0, obstacle: false }],
    right: [
      { kind: "wall_shelf", w: 1.4, h: 0.6, d: 0.28, y: 1.4 },
      { kind: "picture", w: 0.6, h: 0.5, d: 0.04, y: 1.6, obstacle: false },
    ],
    rug: true,
    pendants: 1,
    sconces: false,
    plants: 1,
  },
};

/** Lays the room's recipe out along its walls. Pure and deterministic. */
export function planInteriorDressing(finish: WorldInteriorFinishSpec): InteriorDressingPlan | null {
  if (!finish.enabled || !finish.roomType) return null;
  const roomType = finish.roomType;
  const recipe = RECIPES[roomType];
  const seed = finish.dressingSeed ?? 7;
  const [rw, rh, rd] = finish.roomSize;
  const backZ = -rd / 2 + WALL_FACE;
  const leftX = -rw / 2 + WALL_FACE;
  const rightX = rw / 2 - WALL_FACE;
  const pieces: DressingPiece[] = [];
  let salt = 0;
  const flip = statelessRand01(seed, "dress-flip", 0) < 0.5;
  /** Starts a run at a seed-chosen item (the same furniture, in another order). */
  const rotate = <T,>(items: readonly T[], tag: string): T[] => {
    if (items.length < 2) return [...items];
    const k = Math.floor(statelessRand01(seed, tag, 0) * items.length);
    return [...items.slice(k), ...items.slice(0, k)];
  };

  // Back wall: the run is centred, mirrored by seed; it leaves room at the corners.
  const backLen = rw - 2 * WALL_FACE - 0.3;
  const runGap = 0.08;
  const lay = (items: RunItem[], length: number): Array<{ item: RunItem; c: number; w: number }> => {
    const total = items.reduce((s, it) => s + it.w, 0) + runGap * Math.max(0, items.length - 1);
    const k = total > length ? length / total : 1;
    let cursor = -Math.min(total, length) / 2;
    const out: Array<{ item: RunItem; c: number; w: number }> = [];
    for (const it of items) {
      const w = it.w * k;
      out.push({ item: it, c: cursor + w / 2, w });
      cursor += w + runGap * k;
    }
    return out;
  };
  const backItems = rotate(recipe.back, "dress-back");
  const backRun = lay(flip ? backItems.reverse() : backItems, backLen);
  for (const { item, c, w } of backRun) {
    pieces.push({ kind: item.kind, wall: "back", x: c, y: item.y ?? 0, z: backZ + item.d / 2, w, h: item.h, d: item.d, salt: salt++, obstacle: item.obstacle ?? true });
  }
  // Hung above the run: centred over the run's first long piece, never over a tall one.
  const lowSpans = backRun.filter((r) => r.item.h < 1.3);
  const upper = lay(recipe.backUpper, Math.max(1.2, lowSpans.reduce((s, r) => s + r.w, 0)));
  const upperCentre = lowSpans.length > 0 ? lowSpans.reduce((s, r) => s + r.c * r.w, 0) / lowSpans.reduce((s, r) => s + r.w, 0) : 0;
  for (const { item, c, w } of upper) {
    pieces.push({ kind: item.kind, wall: "back", x: upperCentre + c, y: item.y ?? 1.5, z: backZ + item.d / 2, w, h: item.h, d: item.d, salt: salt++, obstacle: item.obstacle ?? true });
  }

  // Side walls run front-to-back from the back corner (z grows toward the camera side).
  const sideStart = backZ + 0.8 + statelessRand01(seed, "dress-side", 0) * 0.35;
  const sideLen = rd * 0.62;
  const side = (items: RunItem[], wall: "left" | "right") => {
    const placed = lay(items, sideLen);
    for (const { item, c, w } of placed) {
      const z = sideStart + sideLen / 2 + c;
      const x = wall === "left" ? leftX + item.d / 2 : rightX - item.d / 2;
      pieces.push({ kind: item.kind, wall, x, y: item.y ?? 0, z, w, h: item.h, d: item.d, salt: salt++, obstacle: item.obstacle ?? true });
    }
  };
  // The window goes on the left wall, where the sun enters (`windowSunbeam` comes from there).
  side(rotate(recipe.left, "dress-left"), "left");
  side(rotate(recipe.right, "dress-right"), "right");

  if (recipe.rug) {
    const rx = (statelessRand01(seed, "dress-rug", 0) - 0.5) * 0.8;
    pieces.push({ kind: "rug", wall: "floor", x: +rx.toFixed(3), y: 0, z: -0.4, w: 3.4, h: 0.02, d: 2.4, salt: salt++, obstacle: false });
  }
  for (let i = 0; i < recipe.pendants; i += 1) {
    const x = (i - (recipe.pendants - 1) / 2) * 1.7;
    pieces.push({ kind: "pendant_lamp", wall: "ceiling", x, y: rh - 1.25, z: backZ + 1.6, w: 0.42, h: 1.25, d: 0.42, salt: salt++, obstacle: true });
  }
  if (recipe.sconces) {
    for (const sx of [-1, 1]) {
      pieces.push({ kind: "sconce", wall: "back", x: sx * Math.min(rw * 0.32, 2.6), y: 1.75, z: backZ + 0.08, w: 0.16, h: 0.3, d: 0.16, salt: salt++, obstacle: false });
    }
  }
  // Plants fill the front corners near the side walls: foreground depth for wide shots.
  for (let i = 0; i < recipe.plants; i += 1) {
    const left = (i % 2 === 0) !== flip;
    const x = left ? leftX + 0.4 : rightX - 0.4;
    pieces.push({ kind: "floor_plant", wall: left ? "left" : "right", x, y: 0, z: sideStart + sideLen + 0.5, w: 0.6, h: 1.25, d: 0.6, salt: salt++, obstacle: true });
  }
  // The fourth wall, behind the camera: a door and a picture (it shows when the camera turns).
  const frontZ = rd / 2 - WALL_FACE;
  const doorX = (flip ? 1 : -1) * rw * 0.22;
  pieces.push({ kind: "door", wall: "front", x: doorX, y: 0, z: frontZ - 0.04, w: 1.0, h: 2.1, d: 0.08, salt: salt++, obstacle: false });
  pieces.push({ kind: "picture", wall: "front", x: -doorX * 1.1, y: 1.45, z: frontZ - 0.03, w: 0.8, h: 0.6, d: 0.04, salt: salt++, obstacle: false });
  // Skirting along every wall.
  pieces.push({ kind: "baseboard", wall: "floor", x: 0, y: 0, z: 0, w: rw, h: 0.12, d: rd, salt: salt++, obstacle: false });

  const reach = (wall: Wall) =>
    Math.max(0, ...pieces.filter((p) => p.wall === wall && p.obstacle && p.y < 0.6).map((p) => p.d + WALL_FACE));
  return { roomType, pieces, inset: { back: reach("back"), left: reach("left"), right: reach("right") } };
}

/** World-space box of a piece (side-wall pieces are rotated: width runs along z). */
export function dressingPieceBox(p: DressingPiece): THREE.Box3 {
  const alongZ = p.wall === "left" || p.wall === "right";
  const hx = (alongZ ? p.d : p.w) / 2;
  const hz = (alongZ ? p.w : p.d) / 2;
  return new THREE.Box3(new THREE.Vector3(p.x - hx, p.y, p.z - hz), new THREE.Vector3(p.x + hx, p.y + p.h, p.z + hz));
}

/** Boxes the camera must keep out of (furniture, with a small margin for the lens). */
export function interiorDressingObstacleBoxes(finish: WorldInteriorFinishSpec | undefined): THREE.Box3[] {
  if (!finish) return [];
  const plan = planInteriorDressing(finish);
  if (!plan) return [];
  return plan.pieces.filter((p) => p.obstacle).map((p) => dressingPieceBox(p).expandByScalar(0.12));
}

// ───────────────────────── Geometry ─────────────────────────

export interface InteriorDressingColors {
  wood: number;
  wall: number;
  accent: number;
  floor: number;
}

const ROOM_ACCENT: Record<InteriorRoomType, number> = {
  kitchen: 0xc8553d,
  lab: 0x2dd4bf,
  study: 0x8b5a2b,
  classroom: 0x3b82f6,
  workshop: 0xdc2626,
  cafe: 0xb45309,
  bedroom: 0x6d8fbf,
  living: 0xc2410c,
  office: 0x475569,
  generic: 0x64748b,
};

function shade(hex: number, f: number): number {
  const c = new THREE.Color(hex);
  c.multiplyScalar(f);
  return c.getHex();
}

export function buildInteriorDressing(
  finish: WorldInteriorFinishSpec,
  pool: DisposablePool,
  options: { quality: "draft" | "ultra"; daylight: boolean },
): { group: THREE.Group; plan: InteriorDressingPlan } | null {
  const plan = planInteriorDressing(finish);
  if (!plan) return null;
  const seed = finish.dressingSeed ?? 7;
  const rnd = (salt: number, tag: string, i = 0) => statelessRand01(seed + salt * 131, tag, i);
  const colors: InteriorDressingColors = {
    wood: finish.wainscotHex,
    wall: finish.wallPrimaryHex,
    accent: finish.accentHex ?? ROOM_ACCENT[plan.roomType],
    floor: finish.floorPrimaryHex,
  };
  const draft = options.quality === "draft";
  const group = new THREE.Group();
  group.name = `interior-dressing-${plan.roomType}`;

  const geoCache = new Map<string, THREE.BufferGeometry>();
  const geo = (key: string, make: () => THREE.BufferGeometry) => {
    let g = geoCache.get(key);
    if (!g) geoCache.set(key, (g = pool.track(make())));
    return g;
  };
  const unitBox = () => geo("box", () => new THREE.BoxGeometry(1, 1, 1));
  const unitCyl = () => geo("cyl", () => new THREE.CylinderGeometry(0.5, 0.5, 1, draft ? 10 : 18));
  const matCache = new Map<string, THREE.Material>();
  const mat = (hex: number, rough = 0.7, metal = 0.02, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => {
    const key = `${hex}|${rough}|${metal}|${JSON.stringify(extra)}`;
    let m = matCache.get(key);
    if (!m) matCache.set(key, (m = pool.track(new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal, ...extra }))));
    return m;
  };
  const texMat = (tex: THREE.Texture | null, fallbackHex: number, rough = 0.8, emissive = 0) => {
    if (!tex) return mat(fallbackHex, rough);
    const m = pool.track(
      new THREE.MeshStandardMaterial({ map: tex, roughness: rough, metalness: 0.02, ...(emissive > 0 ? { emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: emissive } : {}) }),
    );
    return m;
  };

  // A box in piece-local space: x along the wall, y up, z out of the wall (front face at +d/2).
  const box = (parent: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, shadow = false) => {
    const mesh = new THREE.Mesh(unitBox(), m);
    mesh.scale.set(Math.max(0.005, w), Math.max(0.005, h), Math.max(0.005, d));
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const cyl = (parent: THREE.Object3D, r: number, h: number, x: number, y: number, z: number, m: THREE.Material) => {
    const mesh = new THREE.Mesh(unitCyl(), m);
    mesh.scale.set(r * 2, h, r * 2);
    mesh.position.set(x, y + h / 2, z);
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const wood = mat(colors.wood, 0.62);
  const woodDark = mat(shade(colors.wood, 0.7), 0.6);
  const woodLight = mat(shade(colors.wood, 1.35), 0.6);
  const metal = mat(0x9ca3af, 0.35, 0.7);
  const darkMetal = mat(0x374151, 0.45, 0.55);
  const white = mat(0xf1efe8, 0.55);
  const accent = mat(colors.accent, 0.55);
  const glass = mat(0xcfe8f2, 0.08, 0.0, { transparent: true, opacity: 0.32, depthWrite: false });
  const counterTop = plan.roomType === "lab" ? mat(0x1f2937, 0.3, 0.05) : mat(0xe7e2d6, 0.35, 0.02);
  const bookHexes = [0x7c2d12, 0x1e3a8a, 0x166534, 0x92400e, 0x581c87, 0x9f1239, 0x334155, 0xa16207, 0x0f766e, colors.accent];
  const jarHexes = [0xd97706, 0x65a30d, 0xdc2626, 0xf5f5f4, 0x92400e, 0x0891b2];

  /** Books standing on a shelf board, instanced (cheap even for a library wall). */
  const books = (parent: THREE.Object3D, width: number, y: number, z: number, maxH: number, salt: number, tag: string) => {
    const count = Math.floor(width / (draft ? 0.07 : 0.045));
    const mesh = new THREE.InstancedMesh(unitBox(), mat(0xffffff, 0.75), count);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const c = new THREE.Color();
    let cursor = -width / 2 + 0.03;
    let n = 0;
    for (let i = 0; i < count && cursor < width / 2 - 0.04; i += 1) {
      const r = rnd(salt, tag, i);
      if (r < 0.08) {
        cursor += 0.08; // a gap
        continue;
      }
      const t = 0.028 + r * 0.03;
      const h = maxH * (0.62 + rnd(salt, `${tag}h`, i) * 0.36);
      const lean = rnd(salt, `${tag}l`, i) < 0.06 ? 0.22 : 0;
      q.setFromEuler(new THREE.Euler(0, 0, lean));
      m4.compose(new THREE.Vector3(cursor + t / 2, y + h / 2, z), q, new THREE.Vector3(t, h, 0.16 + r * 0.06));
      mesh.setMatrixAt(n, m4);
      mesh.setColorAt(n, c.setHex(bookHexes[Math.floor(rnd(salt, `${tag}c`, i) * bookHexes.length)]!));
      cursor += t + 0.003;
      n += 1;
    }
    mesh.count = n;
    // Instances spread along the shelf, far from the unit box at the origin.
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    parent.add(mesh);
  };
  /** Jars, bottles, mugs and boxes standing on a surface. */
  const clutter = (parent: THREE.Object3D, width: number, y: number, z: number, salt: number, tag: string, style: "kitchen" | "lab" | "shop" | "mixed") => {
    const n = Math.max(2, Math.floor((width / 0.32) * (draft ? 0.6 : 1)));
    for (let i = 0; i < n; i += 1) {
      const r = rnd(salt, tag, i);
      if (r < 0.18) continue;
      const x = -width / 2 + ((i + 0.5) / n) * width + (rnd(salt, `${tag}x`, i) - 0.5) * 0.08;
      const zz = z + (rnd(salt, `${tag}z`, i) - 0.5) * 0.08;
      const pick = rnd(salt, `${tag}k`, i);
      const hex = jarHexes[Math.floor(rnd(salt, `${tag}c`, i) * jarHexes.length)]!;
      if (style === "lab") {
        // Flasks and bottles with coloured liquid that catches the light.
        const liquid = mat(pick < 0.5 ? colors.accent : hex, 0.2, 0, { emissive: pick < 0.5 ? colors.accent : hex, emissiveIntensity: 0.35 });
        if (pick < 0.4) {
          const cone = new THREE.Mesh(geo("flask", () => new THREE.ConeGeometry(0.07, 0.16, draft ? 10 : 16)), liquid);
          cone.position.set(x, y + 0.08, zz);
          parent.add(cone);
          cyl(parent, 0.018, 0.1, x, y + 0.16, zz, glass);
        } else {
          cyl(parent, 0.04, 0.16 + pick * 0.1, x, y, zz, pick < 0.75 ? liquid : mat(0x78350f, 0.25));
          cyl(parent, 0.045, 0.02, x, y + 0.2 + pick * 0.1, zz, darkMetal);
        }
      } else if (style === "kitchen" || style === "shop") {
        if (pick < 0.45) {
          cyl(parent, 0.06, 0.14 + pick * 0.12, x, y, zz, mat(hex, 0.4));
          cyl(parent, 0.064, 0.025, x, y + 0.14 + pick * 0.12, zz, woodLight);
        } else if (pick < 0.7) {
          cyl(parent, 0.045, 0.09, x, y, zz, white);
        } else {
          box(parent, 0.16, 0.2 + pick * 0.1, 0.12, x, y, zz, mat(hex, 0.7));
        }
      } else {
        if (pick < 0.5) box(parent, 0.18, 0.12 + pick * 0.2, 0.18, x, y, zz, mat(hex, 0.75));
        else cyl(parent, 0.05, 0.12 + pick * 0.15, x, y, zz, mat(hex, 0.45));
      }
    }
  };

  const canvasTex = (w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture | null => {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    if (!g) return null;
    draw(g, w, h);
    const t = pool.track(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const hexCss = (hex: number) => `#${hex.toString(16).padStart(6, "0")}`;

  const build: Record<DressingPieceKind, (p: DressingPiece, g: THREE.Group) => void> = {
    base_cabinets: (p, g) => {
      box(g, p.w, 0.1, p.d - 0.06, 0, 0, -0.03, woodDark);
      box(g, p.w, p.h - 0.14, p.d - 0.04, 0, 0.1, -0.02, wood, true);
      const doors = Math.max(2, Math.round(p.w / 0.6));
      for (let i = 0; i < doors; i += 1) {
        const x = -p.w / 2 + (i + 0.5) * (p.w / doors);
        box(g, p.w / doors - 0.03, p.h - 0.24, 0.02, x, 0.15, p.d / 2 - 0.03, woodLight);
        box(g, 0.012, 0.12, 0.025, x + (i % 2 ? -1 : 1) * (p.w / doors / 2 - 0.07), p.h - 0.42, p.d / 2 - 0.005, metal);
      }
      box(g, p.w + 0.02, 0.04, p.d + 0.02, 0, p.h - 0.04, 0, counterTop);
      if (plan.roomType === "kitchen") {
        const tiles = canvasTex(256, 128, (c, w, h) => {
          c.fillStyle = "#efeae0";
          c.fillRect(0, 0, w, h);
          c.strokeStyle = "rgba(90,80,70,0.35)";
          c.lineWidth = 2;
          for (let x = 0; x <= w; x += 32) c.strokeRect(x, 0, 0, h);
          for (let y = 0; y <= h; y += 16) {
            c.beginPath();
            c.moveTo(0, y);
            c.lineTo(w, y);
            c.stroke();
          }
        });
        if (tiles) tiles.repeat.set(Math.max(1, p.w / 1.2), 1);
        if (tiles) tiles.wrapS = THREE.RepeatWrapping;
        box(g, p.w, 0.6, 0.02, 0, p.h, -p.d / 2 + 0.01, texMat(tiles, 0xefeae0, 0.4));
        // A sink and a hob set into the worktop.
        box(g, 0.5, 0.02, 0.36, -p.w * 0.22, p.h, 0, metal);
        cyl(g, 0.015, 0.28, -p.w * 0.22, p.h, -p.d / 2 + 0.08, metal);
        for (const [hx, hz] of [[0.18, -0.1], [0.42, -0.1], [0.18, 0.12], [0.42, 0.12]] as const) {
          cyl(g, 0.08, 0.012, p.w * 0.18 + hx - 0.3, p.h, hz, darkMetal);
        }
        clutter(g, p.w * 0.35, p.h, -p.d / 2 + 0.14, p.salt, "kc", "kitchen");
        // A cutting board leaning on the backsplash and a fruit bowl.
        box(g, 0.32, 0.4, 0.025, p.w * 0.38, p.h, -p.d / 2 + 0.06, woodLight);
        const bowl = new THREE.Mesh(geo("bowl", () => new THREE.SphereGeometry(0.15, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)), white);
        bowl.rotation.x = Math.PI;
        bowl.position.set(p.w * 0.05, p.h + 0.12, 0.05);
        g.add(bowl);
        for (let i = 0; i < 4; i += 1) {
          const f = new THREE.Mesh(geo("fruit", () => new THREE.SphereGeometry(0.055, 12, 8)), mat(i % 2 ? 0xd97706 : 0xb91c1c, 0.5));
          f.position.set(p.w * 0.05 + (i - 1.5) * 0.06, p.h + 0.08 + (i % 2) * 0.03, 0.05 + (i % 3 - 1) * 0.04);
          g.add(f);
        }
      } else {
        clutter(g, p.w * 0.8, p.h, 0, p.salt, "wc", "mixed");
        // Tools on the bench: a vice and a lamp.
        box(g, 0.16, 0.14, 0.14, -p.w * 0.36, p.h, 0.1, darkMetal);
      }
    },
    upper_cabinets: (p, g) => {
      const doors = Math.max(2, Math.round(p.w / 0.55));
      box(g, p.w, p.h, p.d, 0, 0, 0, wood, true);
      for (let i = 0; i < doors; i += 1) {
        const x = -p.w / 2 + (i + 0.5) * (p.w / doors);
        box(g, p.w / doors - 0.03, p.h - 0.06, 0.02, x, 0.03, p.d / 2, woodLight);
        box(g, 0.012, 0.1, 0.025, x + (i % 2 ? -1 : 1) * (p.w / doors / 2 - 0.06), 0.06, p.d / 2 + 0.01, metal);
      }
      // Under-cabinet light strip.
      box(g, p.w * 0.9, 0.015, 0.04, 0, -0.016, p.d / 2 - 0.06, mat(0xfff4d6, 0.4, 0, { emissive: 0xfff1c9, emissiveIntensity: 1.4 }));
    },
    fridge: (p, g) => {
      const body = mat(0xe8eaec, 0.32, 0.25);
      box(g, p.w, p.h, p.d, 0, 0, 0, body, true);
      box(g, p.w - 0.02, 0.012, 0.02, 0, p.h * 0.62, p.d / 2, darkMetal);
      box(g, 0.025, 0.45, 0.04, p.w / 2 - 0.08, p.h * 0.66, p.d / 2 + 0.02, metal);
      box(g, 0.025, 0.4, 0.04, p.w / 2 - 0.08, p.h * 0.3, p.d / 2 + 0.02, metal);
      // Magnets and a note.
      box(g, 0.12, 0.16, 0.005, -0.12, p.h * 0.75, p.d / 2 + 0.003, mat(0xfef3c7, 0.9));
      box(g, 0.04, 0.04, 0.01, -0.1, p.h * 0.83, p.d / 2 + 0.006, accent);
    },
    lab_bench: (p, g) => {
      box(g, p.w, p.h - 0.05, p.d - 0.04, 0, 0, -0.02, mat(shade(colors.wall, 0.75), 0.6), true);
      const drawers = Math.max(3, Math.round(p.w / 0.5));
      for (let i = 0; i < drawers; i += 1) {
        const x = -p.w / 2 + (i + 0.5) * (p.w / drawers);
        for (let r = 0; r < 3; r += 1) {
          box(g, p.w / drawers - 0.03, (p.h - 0.2) / 3 - 0.03, 0.02, x, 0.1 + r * ((p.h - 0.2) / 3), p.d / 2 - 0.03, mat(shade(colors.wall, 0.9), 0.55));
          box(g, 0.1, 0.012, 0.02, x, 0.1 + r * ((p.h - 0.2) / 3) + (p.h - 0.2) / 6, p.d / 2 - 0.01, metal);
        }
      }
      box(g, p.w + 0.03, 0.05, p.d + 0.03, 0, p.h - 0.05, 0, counterTop);
      // Reagent rack and glassware on the bench top.
      box(g, p.w * 0.9, 0.025, 0.2, 0, p.h + 0.32, -p.d / 2 + 0.14, mat(shade(colors.wall, 0.75), 0.6));
      clutter(g, p.w * 0.85, p.h + 0.345, -p.d / 2 + 0.14, p.salt, "rack", "lab");
      clutter(g, p.w * 0.8, p.h, 0.08, p.salt, "bench", "lab");
      // A microscope-like stand and a sink tap.
      box(g, 0.14, 0.3, 0.18, p.w * 0.3, p.h, 0.1, darkMetal);
      cyl(g, 0.015, 0.32, -p.w * 0.38, p.h, -p.d / 2 + 0.08, metal);
    },
    fume_hood: (p, g) => {
      const shell = mat(0xd9dde2, 0.45, 0.15);
      box(g, p.w, 0.9, p.d, 0, 0, 0, shell, true);
      box(g, p.w, 0.45, p.d, 0, p.h - 0.45, 0, shell, true);
      box(g, 0.06, p.h - 1.35, p.d, -p.w / 2 + 0.03, 0.9, 0, shell);
      box(g, 0.06, p.h - 1.35, p.d, p.w / 2 - 0.03, 0.9, 0, shell);
      box(g, p.w - 0.12, 0.02, p.d - 0.1, 0, 0.9, -0.03, counterTop);
      box(g, p.w - 0.12, p.h - 1.35, 0.01, 0, 0.9, p.d / 2 - 0.02, glass);
      // Lit interior.
      box(g, p.w - 0.16, 0.02, 0.06, 0, p.h - 0.47, -p.d / 2 + 0.2, mat(0xffffff, 0.3, 0, { emissive: 0xe0f2fe, emissiveIntensity: 1.6 }));
      clutter(g, p.w * 0.7, 0.92, -0.05, p.salt, "hood", "lab");
    },
    bookcase: (p, g) => {
      const shelves = Math.max(3, Math.floor((p.h - 0.15) / 0.36));
      box(g, p.w, p.h, 0.02, 0, 0, -p.d / 2 + 0.01, woodDark);
      box(g, 0.035, p.h, p.d, -p.w / 2 + 0.0175, 0, 0, wood, true);
      box(g, 0.035, p.h, p.d, p.w / 2 - 0.0175, 0, 0, wood, true);
      box(g, p.w + 0.04, 0.05, p.d + 0.03, 0, p.h - 0.05, 0, wood);
      for (let i = 0; i < shelves; i += 1) {
        const y = 0.08 + i * ((p.h - 0.15) / shelves);
        box(g, p.w - 0.07, 0.025, p.d - 0.03, 0, y, 0, wood);
        books(g, p.w - 0.1, y + 0.025, 0.02, (p.h - 0.15) / shelves - 0.05, p.salt * 10 + i, "bk");
      }
    },
    glass_cabinet: (p, g) => {
      // An open carcass (back, sides, top, base) so what stands on the shelves shows through the glass.
      const body = mat(shade(colors.wall, 0.8), 0.55);
      const inside = mat(shade(colors.wall, 0.62), 0.7);
      box(g, p.w, p.h, 0.02, 0, 0, -p.d / 2 + 0.01, inside);
      box(g, 0.04, p.h, p.d, -p.w / 2 + 0.02, 0, 0, body, true);
      box(g, 0.04, p.h, p.d, p.w / 2 - 0.02, 0, 0, body, true);
      box(g, p.w, 0.05, p.d, 0, p.h - 0.05, 0, body);
      box(g, p.w - 0.08, p.h - 0.5, 0.01, 0, 0.42, p.d / 2 + 0.006, glass);
      box(g, 0.02, p.h - 0.5, 0.02, 0, 0.42, p.d / 2 + 0.01, body);
      for (let i = 0; i < 3; i += 1) {
        const y = 0.45 + i * 0.45;
        box(g, p.w - 0.1, 0.015, p.d - 0.06, 0, y, 0, glass);
        clutter(g, p.w - 0.15, y + 0.015, 0, p.salt * 10 + i, "gc", plan.roomType === "lab" ? "lab" : "shop");
      }
      box(g, p.w - 0.06, 0.36, 0.02, 0, 0.03, p.d / 2, mat(shade(colors.wall, 0.95), 0.5));
    },
    tall_cabinet: (p, g) => {
      const body = plan.roomType === "workshop" ? mat(0xb91c1c, 0.45, 0.2) : wood;
      box(g, p.w, p.h, p.d, 0, 0, 0, body, true);
      box(g, 0.01, p.h - 0.1, 0.02, 0, 0.05, p.d / 2, darkMetal);
      box(g, 0.02, 0.18, 0.03, -0.05, p.h * 0.52, p.d / 2 + 0.01, metal);
      box(g, 0.02, 0.18, 0.03, 0.05, p.h * 0.52, p.d / 2 + 0.01, metal);
      clutter(g, p.w * 0.8, p.h, 0, p.salt, "top", "mixed");
    },
    low_cabinet: (p, g) => {
      box(g, p.w, p.h, p.d, 0, 0, 0, wood, true);
      const doors = Math.max(2, Math.round(p.w / 0.5));
      for (let i = 0; i < doors; i += 1) {
        const x = -p.w / 2 + (i + 0.5) * (p.w / doors);
        box(g, p.w / doors - 0.03, p.h - 0.1, 0.02, x, 0.05, p.d / 2, woodLight);
        cyl(g, 0.018, 0.02, x, p.h * 0.6, p.d / 2 + 0.01, metal);
      }
      box(g, p.w + 0.03, 0.03, p.d + 0.03, 0, p.h, 0, woodDark);
      clutter(g, p.w * 0.85, p.h + 0.03, 0, p.salt, "lc", plan.roomType === "classroom" ? "mixed" : "shop");
      books(g, Math.min(0.5, p.w * 0.3), p.h + 0.03, 0.0, 0.26, p.salt, "lcb");
    },
    wall_shelf: (p, g) => {
      const boards = p.h > 1 ? 3 : 2;
      for (let i = 0; i < boards; i += 1) {
        const y = (i * p.h) / boards;
        box(g, p.w, 0.03, p.d, 0, y, 0, wood);
        box(g, 0.03, 0.14, 0.03, -p.w / 2 + 0.12, y - 0.14, -p.d / 2 + 0.02, darkMetal);
        box(g, 0.03, 0.14, 0.03, p.w / 2 - 0.12, y - 0.14, -p.d / 2 + 0.02, darkMetal);
        const style = plan.roomType === "lab" ? "lab" : plan.roomType === "kitchen" || plan.roomType === "cafe" ? "kitchen" : "mixed";
        if (i % 2 === 1 && style === "mixed") books(g, p.w * 0.6, y + 0.03, 0, p.h / boards - 0.06, p.salt * 10 + i, "wsb");
        else clutter(g, p.w * 0.9, y + 0.03, 0, p.salt * 10 + i, "ws", style);
      }
    },
    window: (p, g) => {
      const frame = mat(0xf4f1ea, 0.55);
      const skyHex = options.daylight ? 0xcfe6f5 : 0x1e2a44;
      const sky = canvasTex(64, 128, (c, w, h) => {
        const grd = c.createLinearGradient(0, 0, 0, h);
        grd.addColorStop(0, options.daylight ? "#9ccbea" : "#0b1224");
        grd.addColorStop(0.75, options.daylight ? "#e6f2f8" : "#243456");
        grd.addColorStop(1, options.daylight ? "#c7d9b8" : "#1a2236");
        c.fillStyle = grd;
        c.fillRect(0, 0, w, h);
      });
      box(g, p.w, p.h, 0.01, 0, 0, 0, texMat(sky, skyHex, 1, options.daylight ? 1.15 : 0.35));
      box(g, p.w + 0.12, 0.07, 0.1, 0, -0.04, 0.02, frame);
      box(g, p.w + 0.12, 0.07, 0.08, 0, p.h - 0.03, 0.02, frame);
      box(g, 0.07, p.h, 0.08, -p.w / 2, 0, 0.02, frame);
      box(g, 0.07, p.h, 0.08, p.w / 2, 0, 0.02, frame);
      box(g, 0.04, p.h, 0.05, 0, 0, 0.02, frame);
      box(g, p.w, 0.04, 0.05, 0, p.h * 0.55, 0.02, frame);
      // Sill with a small pot, and curtains gathered at both sides.
      box(g, p.w + 0.24, 0.04, 0.2, 0, -0.06, 0.08, frame);
      cyl(g, 0.06, 0.1, p.w * 0.3, -0.02, 0.1, mat(0xb45309, 0.7));
      const leaf = mat(0x3f7d3a, 0.7);
      const pl = new THREE.Mesh(geo("leafball", () => new THREE.IcosahedronGeometry(0.09, 0)), leaf);
      pl.position.set(p.w * 0.3, 0.14, 0.1);
      g.add(pl);
      const curtain = mat(colors.accent, 0.95);
      for (const s of [-1, 1]) {
        for (let f = 0; f < 3; f += 1) {
          cyl(g, 0.06, p.h + 0.35, s * (p.w / 2 + 0.1 + f * 0.07), -0.2, 0.12, curtain);
        }
      }
      box(g, p.w + 0.6, 0.03, 0.03, 0, p.h + 0.18, 0.12, darkMetal);
    },
    picture: (p, g) => {
      const art = canvasTex(128, 96, (c, w, h) => {
        const r = (i: number) => rnd(p.salt, "art", i);
        c.fillStyle = r(0) < 0.5 ? "#e8dcc4" : "#2b3a4a";
        c.fillRect(0, 0, w, h);
        for (let i = 0; i < 6; i += 1) {
          c.fillStyle = hexCss(bookHexes[Math.floor(r(i + 1) * bookHexes.length)]!);
          c.globalAlpha = 0.75;
          c.beginPath();
          c.ellipse(r(i + 10) * w, r(i + 20) * h, 10 + r(i + 30) * 34, 8 + r(i + 40) * 22, r(i + 50) * 3, 0, Math.PI * 2);
          c.fill();
        }
        c.globalAlpha = 1;
        c.fillStyle = "#3f6212";
        c.fillRect(0, h * 0.72, w, h * 0.28);
      });
      box(g, p.w + 0.08, p.h + 0.08, 0.035, 0, -0.04, 0, woodDark);
      box(g, p.w, p.h, 0.01, 0, 0, 0.02, texMat(art, 0xd6c7a8, 0.85));
    },
    chalkboard: (p, g) => {
      const tex = canvasTex(256, 128, (c, w, h) => {
        c.fillStyle = plan.roomType === "office" ? "#f8fafc" : "#1f3b2d";
        c.fillRect(0, 0, w, h);
        c.strokeStyle = plan.roomType === "office" ? "rgba(30,64,175,0.7)" : "rgba(240,240,230,0.75)";
        c.lineWidth = 2;
        for (let i = 0; i < 7; i += 1) {
          const y = 18 + i * 15;
          c.beginPath();
          c.moveTo(14, y);
          for (let x = 14; x < w * (0.45 + rnd(p.salt, "cl", i) * 0.45); x += 9) c.lineTo(x, y + (rnd(p.salt, "cj", x) - 0.5) * 4);
          c.stroke();
        }
        c.beginPath();
        c.arc(w * 0.78, h * 0.55, 22, 0, Math.PI * 2);
        c.stroke();
      });
      box(g, p.w + 0.1, p.h + 0.1, 0.03, 0, -0.05, 0, woodDark);
      box(g, p.w, p.h, 0.01, 0, 0, 0.02, texMat(tex, 0x1f3b2d, 0.9));
      box(g, p.w, 0.03, 0.07, 0, -0.06, 0.04, woodDark);
    },
    poster_chart: (p, g) => {
      const tex = canvasTex(180, 120, (c, w, h) => {
        c.fillStyle = "#f8f5ec";
        c.fillRect(0, 0, w, h);
        for (let row = 0; row < 7; row += 1) {
          for (let col = 0; col < 18; col += 1) {
            if (row < 3 && col > 1 && col < 12) continue;
            const r = rnd(p.salt, "pc", row * 18 + col);
            c.fillStyle = hexCss([0x60a5fa, 0xf87171, 0xfbbf24, 0x34d399, 0xa78bfa, 0xf472b6][Math.floor(r * 6)]!);
            c.fillRect(4 + col * 9.6, 6 + row * 15, 8.6, 13);
          }
        }
      });
      box(g, p.w, p.h, 0.01, 0, 0, 0, texMat(tex, 0xf8f5ec, 0.9));
    },
    menu_board: (p, g) => {
      const tex = canvasTex(160, 112, (c, w, h) => {
        c.fillStyle = "#1c1917";
        c.fillRect(0, 0, w, h);
        c.fillStyle = "rgba(250,245,230,0.85)";
        for (let i = 0; i < 6; i += 1) {
          c.fillRect(12, 14 + i * 15, 60 + rnd(p.salt, "mb", i) * 50, 4);
          c.fillRect(w - 30, 14 + i * 15, 18, 4);
        }
      });
      box(g, p.w + 0.06, p.h + 0.06, 0.03, 0, -0.03, 0, woodDark);
      box(g, p.w, p.h, 0.01, 0, 0, 0.02, texMat(tex, 0x1c1917, 0.9, 0.15));
    },
    pegboard: (p, g) => {
      const tex = canvasTex(256, 96, (c, w, h) => {
        c.fillStyle = "#c8a97e";
        c.fillRect(0, 0, w, h);
        c.fillStyle = "rgba(60,40,20,0.55)";
        for (let x = 6; x < w; x += 12) for (let y = 6; y < h; y += 12) c.fillRect(x, y, 2, 2);
      });
      box(g, p.w, p.h, 0.02, 0, 0, 0, texMat(tex, 0xc8a97e, 0.9));
      // Hanging tools: wrenches, a saw, hammers.
      const n = Math.floor(p.w / 0.22);
      for (let i = 0; i < n; i += 1) {
        const x = -p.w / 2 + 0.15 + i * (p.w - 0.3) / Math.max(1, n - 1);
        const r = rnd(p.salt, "tool", i);
        const m = r < 0.5 ? metal : mat(0xb91c1c, 0.5);
        box(g, 0.03, 0.22 + r * 0.25, 0.02, x, p.h * 0.3 + r * 0.2, 0.03, m);
        if (r > 0.6) box(g, 0.12, 0.05, 0.03, x, p.h * 0.3 + r * 0.2 + 0.2 + r * 0.25, 0.03, darkMetal);
      }
    },
    service_counter: (p, g) => {
      box(g, p.w, p.h, p.d, 0, 0, 0, wood, true);
      const slats = Math.floor(p.w / 0.12);
      for (let i = 0; i < slats; i += 1) box(g, 0.05, p.h - 0.12, 0.02, -p.w / 2 + 0.06 + i * (p.w / slats), 0.06, p.d / 2 + 0.005, woodLight);
      box(g, p.w + 0.06, 0.05, p.d + 0.1, 0, p.h, 0.03, counterTop);
      // Glass display with pastries, a till and a machine.
      box(g, p.w * 0.4, 0.32, p.d * 0.7, -p.w * 0.22, p.h + 0.05, 0.05, glass);
      for (let i = 0; i < 6; i += 1) {
        const bun = new THREE.Mesh(geo("bun", () => new THREE.SphereGeometry(0.06, 12, 8)), mat(0xc2803a, 0.65));
        bun.scale.y = 0.6;
        bun.position.set(-p.w * 0.22 + (i - 2.5) * 0.12, p.h + 0.11, 0.05 + (i % 2) * 0.1);
        g.add(bun);
      }
      box(g, 0.28, 0.22, 0.24, p.w * 0.12, p.h + 0.05, -0.05, darkMetal);
      box(g, 0.34, 0.4, 0.34, p.w * 0.34, p.h + 0.05, -0.1, metal);
      clutter(g, p.w * 0.25, p.h + 0.05, 0.12, p.salt, "cups", "kitchen");
    },
    wardrobe: (p, g) => {
      box(g, p.w, p.h, p.d, 0, 0, 0, wood, true);
      box(g, p.w / 2 - 0.02, p.h - 0.15, 0.02, -p.w / 4, 0.1, p.d / 2, woodLight);
      box(g, p.w / 2 - 0.02, p.h - 0.15, 0.02, p.w / 4, 0.1, p.d / 2, woodLight);
      box(g, 0.02, 0.3, 0.03, -0.04, p.h * 0.5, p.d / 2 + 0.015, metal);
      box(g, 0.02, 0.3, 0.03, 0.04, p.h * 0.5, p.d / 2 + 0.015, metal);
      box(g, 0.4, 0.25, 0.3, -p.w * 0.2, p.h, 0, mat(colors.accent, 0.8));
    },
    floor_plant: (p, g) => {
      cyl(g, 0.2, 0.36, 0, 0, 0, mat(0xb45309, 0.7));
      const leaf = mat(0x3f7d3a, 0.75);
      const leafDark = mat(0x2f5f2c, 0.75);
      const n = draft ? 6 : 11;
      for (let i = 0; i < n; i += 1) {
        const a = (i / n) * Math.PI * 2 + rnd(p.salt, "pa", i);
        const r = 0.12 + rnd(p.salt, "pr", i) * 0.18;
        const blob = new THREE.Mesh(geo("leafball", () => new THREE.IcosahedronGeometry(0.09, 0)), i % 2 ? leaf : leafDark);
        const s = 1.2 + rnd(p.salt, "ps", i) * 1.2;
        blob.scale.set(s, s * 1.4, s);
        blob.position.set(Math.cos(a) * r, 0.5 + rnd(p.salt, "ph", i) * 0.65, Math.sin(a) * r);
        blob.castShadow = true;
        g.add(blob);
      }
    },
    rug: (p, g) => {
      const tex = canvasTex(256, 180, (c, w, h) => {
        c.fillStyle = hexCss(shade(colors.accent, 0.75));
        c.fillRect(0, 0, w, h);
        c.strokeStyle = hexCss(shade(colors.accent, 1.25));
        c.lineWidth = 8;
        c.strokeRect(14, 14, w - 28, h - 28);
        c.lineWidth = 3;
        c.strokeRect(30, 30, w - 60, h - 60);
        c.fillStyle = hexCss(shade(colors.accent, 1.15));
        c.beginPath();
        c.ellipse(w / 2, h / 2, w * 0.2, h * 0.18, 0, 0, Math.PI * 2);
        c.fill();
      });
      const rug = new THREE.Mesh(geo("plane", () => new THREE.PlaneGeometry(1, 1)), texMat(tex, colors.accent, 0.95));
      rug.rotation.x = -Math.PI / 2;
      rug.scale.set(p.w, p.d, 1);
      rug.position.set(0, 0.006, 0);
      rug.receiveShadow = true;
      g.add(rug);
    },
    pendant_lamp: (p, g) => {
      cyl(g, 0.006, p.h - 0.2, 0, 0.2, 0, darkMetal);
      const shadeMesh = new THREE.Mesh(geo("shade", () => new THREE.ConeGeometry(0.2, 0.22, 20, 1, true)), mat(plan.roomType === "lab" ? 0xe5e7eb : colors.accent, 0.5, 0.2, { side: THREE.DoubleSide }));
      shadeMesh.position.set(0, 0.13, 0);
      g.add(shadeMesh);
      const bulb = new THREE.Mesh(geo("bulb", () => new THREE.SphereGeometry(0.05, 12, 8)), mat(0xfff7e0, 0.3, 0, { emissive: 0xffe6b0, emissiveIntensity: 2.2 }));
      bulb.position.set(0, 0.04, 0);
      g.add(bulb);
    },
    sconce: (p, g) => {
      box(g, 0.1, 0.16, 0.03, 0, 0, -p.d / 2 + 0.015, mat(0xb08d57, 0.4, 0.6));
      cyl(g, 0.025, 0.12, 0, 0.12, 0.02, mat(0xf5f0e1, 0.8));
      const flame = new THREE.Mesh(geo("flame", () => new THREE.ConeGeometry(0.02, 0.06, 10)), mat(0xffc56b, 0.3, 0, { emissive: 0xffa53a, emissiveIntensity: 3 }));
      flame.position.set(0, 0.27, 0.02);
      g.add(flame);
    },
    door: (p, g) => {
      const frame = woodDark;
      box(g, p.w + 0.16, 0.08, 0.08, 0, p.h, 0, frame);
      box(g, 0.08, p.h, 0.08, -p.w / 2 - 0.04, 0, 0, frame);
      box(g, 0.08, p.h, 0.08, p.w / 2 + 0.04, 0, 0, frame);
      box(g, p.w, p.h, 0.04, 0, 0, 0, wood);
      for (const [py, ph] of [[0.25, 0.75], [1.15, 0.75]] as const) {
        box(g, p.w * 0.7, ph, 0.02, 0, py, 0.025, woodLight);
      }
      cyl(g, 0.03, 0.04, p.w * 0.38, 1.0, 0.04, metal);
    },
    baseboard: (p, g) => {
      const [rw, , rd] = finish.roomSize;
      const m = woodDark;
      box(g, rw - 0.3, p.h, 0.03, 0, 0, -rd / 2 + 0.165, m);
      const side = new THREE.Group();
      g.add(side);
      box(side, 0.03, p.h, rd * 0.9, -rw / 2 + 0.165, 0, 0, m);
      box(side, 0.03, p.h, rd * 0.9, rw / 2 - 0.165, 0, 0, m);
    },
  };

  for (const p of plan.pieces) {
    const g = new THREE.Group();
    g.name = `dress-${p.kind}`;
    if (p.kind === "baseboard") {
      build.baseboard(p, g);
      group.add(g);
      continue;
    }
    build[p.kind](p, g);
    // Local +z is "out of the wall"; turn side-wall pieces to face into the room.
    g.position.set(p.x, p.y, p.z);
    if (p.wall === "left") g.rotation.y = Math.PI / 2;
    if (p.wall === "right") g.rotation.y = -Math.PI / 2;
    if (p.wall === "front") g.rotation.y = Math.PI;
    group.add(g);
  }
  return { group, plan };
}
