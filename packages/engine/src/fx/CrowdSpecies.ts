import type { CastAccessory, CrowdSpecies } from "@mehan-studio/schema";
import * as THREE from "three";
import { accessoryKitParts, type KitPart } from "../rig/AccessoryKit.js";

/**
 * The species kit of the crowd system: a person and the animals, each built from a few rounded
 * primitives hung on a small pivot tree (body, head, limbs, wings, tail) so one instanced draw call
 * per part can animate hundreds of them. Figures face +z, stand on y = 0 and are in metres.
 */
export type PivotName =
  | "root"
  | "body"
  | "head"
  | "armL"
  | "armR"
  | "legL"
  | "legR"
  | "legFL"
  | "legFR"
  | "legBL"
  | "legBR"
  | "wingL"
  | "wingR"
  | "tail";

/** Per-figure colour slots (each figure picks its own from the species palettes). */
export type ColorSlot = "outfit" | "skin" | "hair" | "trousers" | "accent" | "fur" | "fur2";

interface FigurePart {
  kit: KitPart;
  pivot: PivotName;
  color: number | ColorSlot;
  /** Drawn with an ink outline (off for eyes and tiny pieces). */
  ink: boolean;
  glass?: boolean;
}

type SpeciesFamily = "biped" | "quad" | "bird" | "fish" | "insect" | "flyer";

export interface SpeciesDef {
  family: SpeciesFamily;
  pivots: Partial<Record<PivotName, { at: [number, number, number]; parent: PivotName }>>;
  parts: FigurePart[];
  /** Standing height and ground footprint radius (metres), for spacing. */
  height: number;
  footprint: number;
  /** Walking speed (m/s) and stride frequency (Hz). */
  speed: number;
  stepHz: number;
  palettes: Partial<Record<ColorSlot, readonly number[]>>;
  /** Moves in the air or water by default; its default height band. */
  airborne?: { altitude: [number, number] };
  hop?: boolean;
  waddle?: boolean;
}

type V3 = [number, number, number];
const INK_MIN = 0.05;

function ell(center: V3, size: V3, color: number | ColorSlot, pivot: PivotName, ink = true): FigurePart {
  return { kit: { shape: "sphere", size, pos: center, color: 0 }, pivot, color, ink: ink && Math.max(...size) > INK_MIN };
}

function hemi(center: V3, size: V3, color: number | ColorSlot, pivot: PivotName): FigurePart {
  return { kit: { shape: "hemisphere", size, pos: center, color: 0 }, pivot, color, ink: true };
}

function cone(base: V3, tip: V3, diam: number, color: number | ColorSlot, pivot: PivotName): FigurePart {
  const p = seg(base, tip, diam, color, pivot);
  p.kit.shape = "cone";
  p.kit.size = [0, p.kit.size[1], diam];
  return p;
}

/** A rod from `a` to `b` (a cylinder, slightly tapered). */
function seg(a: V3, b: V3, diam: number, color: number | ColorSlot, pivot: PivotName, taper = 0.85): FigurePart {
  const from = new THREE.Vector3(...a);
  const to = new THREE.Vector3(...b);
  const dir = to.clone().sub(from);
  const len = Math.max(1e-3, dir.length());
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const e = new THREE.Euler().setFromQuaternion(q);
  const mid = from.add(to).multiplyScalar(0.5);
  return {
    kit: { shape: "cylinder", size: [diam * taper, len, diam], pos: [mid.x, mid.y, mid.z], rot: [e.x, e.y, e.z], color: 0 },
    pivot,
    color,
    ink: diam > INK_MIN * 0.6,
  };
}

const EYE = 0x17171f;
const WHITE = 0xf7f4ee;

/** Kit pieces placed on a head (centre, radius) and hung on its pivot. */
function onHead(acc: CastAccessory | undefined, centre: V3, radius: number, pivot: PivotName): FigurePart[] {
  if (!acc || acc === "none" || acc === "tie") return [];
  return accessoryKitParts(acc).map((k) => ({
    kit: {
      ...k,
      size: [k.size[0] * radius, k.size[1] * radius, k.size[2] * radius] as V3,
      pos: [centre[0] + k.pos[0] * radius, centre[1] + k.pos[1] * radius, centre[2] + k.pos[2] * radius] as V3,
    },
    pivot,
    color: k.color === "accent" ? "accent" : k.color,
    ink: k.material !== "glass" && Math.max(...k.size) * radius > INK_MIN,
    ...(k.material === "glass" ? { glass: true } : {}),
  }));
}

function person(accessory: CastAccessory | undefined): SpeciesDef {
  const headC: V3 = [0, 1.55, 0];
  const parts: FigurePart[] = [
    seg([0.1, 0.8, 0], [0.1, 0.08, 0], 0.15, "trousers", "legL"),
    seg([-0.1, 0.8, 0], [-0.1, 0.08, 0], 0.15, "trousers", "legR"),
    ell([0.1, 0.06, 0.05], [0.16, 0.11, 0.27], 0x2a2522, "legL"),
    ell([-0.1, 0.06, 0.05], [0.16, 0.11, 0.27], 0x2a2522, "legR"),
    ell([0, 0.84, 0], [0.38, 0.24, 0.25], "trousers", "body"),
    ell([0, 1.08, 0], [0.46, 0.62, 0.31], "outfit", "body"),
    seg([0.26, 1.27, 0], [0.29, 0.8, 0.02], 0.13, "outfit", "armL"),
    seg([-0.26, 1.27, 0], [-0.29, 0.8, 0.02], 0.13, "outfit", "armR"),
    ell([0.29, 0.75, 0.02], [0.12, 0.13, 0.12], "skin", "armL"),
    ell([-0.29, 0.75, 0.02], [0.12, 0.13, 0.12], "skin", "armR"),
    seg([0, 1.34, 0], [0, 1.44, 0], 0.12, "skin", "head"),
    ell(headC, [0.38, 0.4, 0.36], "skin", "head"),
    hemi([0, 1.57, -0.015], [0.41, 0.38, 0.39], "hair", "head"),
    ell([0.075, 1.56, 0.17], [0.055, 0.08, 0.04], EYE, "head", false),
    ell([-0.075, 1.56, 0.17], [0.055, 0.08, 0.04], EYE, "head", false),
    ...onHead(accessory, headC, 0.19, "head"),
  ];
  return {
    family: "biped",
    pivots: {
      body: { at: [0, 0.8, 0], parent: "root" },
      head: { at: [0, 1.38, 0], parent: "body" },
      armL: { at: [0.26, 1.27, 0], parent: "body" },
      armR: { at: [-0.26, 1.27, 0], parent: "body" },
      legL: { at: [0.1, 0.8, 0], parent: "root" },
      legR: { at: [-0.1, 0.8, 0], parent: "root" },
    },
    parts,
    height: 1.75,
    footprint: 0.34,
    speed: 1.2,
    stepHz: 1.8,
    palettes: {
      outfit: [0x3f6fb5, 0xc2523c, 0x4f8a5b, 0xd9a441, 0x7b5aa6, 0x2f8f9d, 0xb85c8a, 0x8a6a4a],
      trousers: [0x2e3440, 0x4b3b2f, 0x34495e, 0x5b4a3a],
      skin: [0xf6d0b1, 0xe8b48f, 0xc98e66, 0x9c6644, 0x6e4630],
      hair: [0x2b1d14, 0x4a3020, 0x151515, 0x7a4b25, 0xc79a52, 0x8c8c8c],
      accent: [0xb91c1c, 0x1d4ed8, 0x15803d, 0xca8a04],
    },
  };
}

interface QuadOpts {
  len: number;
  w: number;
  h: number;
  leg: number;
  legW: number;
  neck: number;
  headD: number;
  snout: number;
  tail: number;
  tailUp: number;
  ears: "flop" | "point" | "round" | "long" | "big" | "side";
  fur: readonly number[];
  fur2: readonly number[];
  speed: number;
  stepHz: number;
  extras?: (g: QuadGeo) => FigurePart[];
  hop?: boolean;
  legColor?: number | ColorSlot;
}

interface QuadGeo {
  bodyY: number;
  headC: V3;
  headD: number;
  o: QuadOpts;
}

function quad(o: QuadOpts): SpeciesDef {
  const bodyY = o.leg + o.h * 0.42;
  const neckTop: V3 = [0, bodyY + o.h * 0.3 + o.neck * 0.85, o.len * 0.46 + o.neck * 0.25];
  const headC: V3 = [0, neckTop[1] + o.headD * 0.12, neckTop[2] + o.headD * 0.22];
  const parts: FigurePart[] = [];
  const legs: Array<[PivotName, number, number]> = [
    ["legFL", 1, 1],
    ["legFR", -1, 1],
    ["legBL", 1, -1],
    ["legBR", -1, -1],
  ];
  const legColor = o.legColor ?? "fur";
  for (const [pv, sx, sz] of legs) {
    const x = sx * o.w * 0.3;
    const z = sz * o.len * 0.3;
    parts.push(seg([x, o.leg + o.h * 0.15, z], [x, 0.04, z], o.legW, legColor, pv, 0.8));
    parts.push(ell([x, o.legW * 0.35, z + o.legW * 0.12], [o.legW * 1.05, o.legW * 0.7, o.legW * 1.3], "fur2", pv));
  }
  parts.push(ell([0, bodyY, 0], [o.w, o.h, o.len], "fur", "body"));
  if (o.neck > 0.05) {
    parts.push(seg([0, bodyY + o.h * 0.2, o.len * 0.38], neckTop, o.headD * 0.55, "fur", "head"));
  }
  parts.push(ell(headC, [o.headD * 0.88, o.headD, o.headD * 1.02], "fur", "head"));
  if (o.snout > 0.02) {
    parts.push(ell([0, headC[1] - o.headD * 0.16, headC[2] + o.headD * 0.38 + o.snout * 0.25], [o.headD * 0.56, o.headD * 0.5, o.snout + o.headD * 0.3], "fur2", "head"));
    parts.push(ell([0, headC[1] - o.headD * 0.06, headC[2] + o.headD * 0.52 + o.snout * 0.55], [o.headD * 0.2, o.headD * 0.14, o.headD * 0.12], EYE, "head", false));
  }
  for (const sx of [1, -1]) {
    parts.push(ell([sx * o.headD * 0.27, headC[1] + o.headD * 0.12, headC[2] + o.headD * 0.38], [o.headD * 0.17, o.headD * 0.21, o.headD * 0.1], EYE, "head", false));
    const ex = sx * o.headD * 0.3;
    const ey = headC[1] + o.headD * 0.4;
    const ez = headC[2] - o.headD * 0.05;
    switch (o.ears) {
      case "point":
        parts.push(cone([ex, ey - o.headD * 0.05, ez], [ex * 1.15, ey + o.headD * 0.38, ez - o.headD * 0.04], o.headD * 0.3, "fur", "head"));
        break;
      case "flop":
        parts.push(ell([sx * o.headD * 0.46, headC[1] + o.headD * 0.05, ez], [o.headD * 0.16, o.headD * 0.55, o.headD * 0.32], "fur2", "head"));
        break;
      case "round":
        parts.push(ell([ex * 1.1, ey, ez], [o.headD * 0.3, o.headD * 0.3, o.headD * 0.14], "fur", "head"));
        break;
      case "long":
        parts.push(ell([ex * 0.7, ey + o.headD * 0.55, ez - o.headD * 0.1], [o.headD * 0.22, o.headD * 1.05, o.headD * 0.12], "fur", "head"));
        break;
      case "big":
        parts.push(ell([sx * o.headD * 0.62, headC[1] - o.headD * 0.02, headC[2] - o.headD * 0.18], [o.headD * 0.1, o.headD * 1.0, o.headD * 0.85], "fur", "head"));
        break;
      case "side":
        parts.push(ell([sx * o.headD * 0.55, headC[1] + o.headD * 0.18, ez], [o.headD * 0.42, o.headD * 0.14, o.headD * 0.22], "fur", "head"));
        break;
    }
  }
  if (o.tail > 0.02) {
    const base: V3 = [0, bodyY + o.h * 0.22, -o.len * 0.47];
    const tip: V3 = [0, base[1] + Math.sin(o.tailUp) * o.tail, base[2] - Math.cos(o.tailUp) * o.tail];
    parts.push(seg(base, tip, Math.max(0.03, o.legW * 0.5), "fur", "tail", 0.6));
  }
  const g: QuadGeo = { bodyY, headC, headD: o.headD, o };
  if (o.extras) parts.push(...o.extras(g));
  const pivots: SpeciesDef["pivots"] = {
    body: { at: [0, bodyY, 0], parent: "root" },
    head: { at: [0, bodyY + o.h * 0.25, o.len * 0.4], parent: "body" },
    tail: { at: [0, bodyY + o.h * 0.22, -o.len * 0.47], parent: "body" },
  };
  for (const [pv, sx, sz] of legs) pivots[pv] = { at: [sx * o.w * 0.3, o.leg + o.h * 0.15, sz * o.len * 0.3], parent: "root" };
  return {
    family: "quad",
    pivots,
    parts,
    height: headC[1] + o.headD * 0.6,
    footprint: Math.max(o.len, o.w) * 0.55,
    speed: o.speed,
    stepHz: o.stepHz,
    palettes: { fur: o.fur, fur2: o.fur2 },
    ...(o.hop ? { hop: true } : {}),
  };
}

interface BirdOpts {
  body: V3;
  bodyY: number;
  head: number;
  neck: number;
  beak: number;
  wing: V3;
  legs: number;
  fur: readonly number[];
  fur2: readonly number[];
  beakColor: number;
  upright?: boolean;
  airborne?: [number, number];
  extras?: (headC: V3) => FigurePart[];
  speed: number;
  stepHz: number;
}

function bird(o: BirdOpts): SpeciesDef {
  const [bw, bh, bl] = o.body;
  const headC: V3 = o.upright ? [0, o.bodyY + bh * 0.5 + o.head * 0.35, 0.02] : [0, o.bodyY + bh * 0.35 + o.neck, bl * 0.42];
  const parts: FigurePart[] = [
    ell([0, o.bodyY, 0], [bw, bh, bl], "fur", "body"),
    ell([0, o.bodyY - bh * 0.06, bl * 0.14], [bw * 0.8, bh * 0.78, bl * 0.72], "fur2", "body"),
    ell(headC, [o.head * 0.92, o.head, o.head], "fur", "head"),
    cone([0, headC[1] - o.head * 0.08, headC[2] + o.head * 0.4], [0, headC[1] - o.head * 0.14, headC[2] + o.head * 0.42 + o.beak], o.head * 0.34, o.beakColor, "head"),
    ell([o.head * 0.3, headC[1] + o.head * 0.1, headC[2] + o.head * 0.3], [o.head * 0.18, o.head * 0.2, o.head * 0.1], EYE, "head", false),
    ell([-o.head * 0.3, headC[1] + o.head * 0.1, headC[2] + o.head * 0.3], [o.head * 0.18, o.head * 0.2, o.head * 0.1], EYE, "head", false),
    ell([bw * 0.5 + o.wing[0] * 0.45, o.bodyY + bh * 0.1, 0], o.wing, "fur", "wingL"),
    ell([-bw * 0.5 - o.wing[0] * 0.45, o.bodyY + bh * 0.1, 0], o.wing, "fur", "wingR"),
    cone([0, o.bodyY + bh * 0.05, -bl * 0.4], [0, o.bodyY + bh * 0.2, -bl * 0.4 - bl * 0.42], bw * 0.6, "fur", "tail"),
  ];
  if (o.legs > 0) {
    for (const [pv, sx] of [["legL", 1], ["legR", -1]] as const) {
      parts.push(seg([sx * bw * 0.2, o.bodyY - bh * 0.3, 0], [sx * bw * 0.2, 0.02, 0.02], Math.max(0.025, bw * 0.08), o.beakColor, pv));
      parts.push(ell([sx * bw * 0.2, 0.015, bw * 0.12], [bw * 0.3, 0.03, bw * 0.4], o.beakColor, pv));
    }
  }
  if (o.extras) parts.push(...o.extras(headC));
  return {
    family: o.airborne ? "flyer" : "bird",
    pivots: {
      body: { at: [0, o.bodyY, 0], parent: "root" },
      head: { at: [0, headC[1] - o.head * 0.4, headC[2] - o.head * 0.2], parent: "body" },
      wingL: { at: [bw * 0.45, o.bodyY + bh * 0.1, 0], parent: "body" },
      wingR: { at: [-bw * 0.45, o.bodyY + bh * 0.1, 0], parent: "body" },
      tail: { at: [0, o.bodyY, -bl * 0.4], parent: "body" },
      legL: { at: [bw * 0.2, o.bodyY - bh * 0.3, 0], parent: "root" },
      legR: { at: [-bw * 0.2, o.bodyY - bh * 0.3, 0], parent: "root" },
    },
    parts,
    height: headC[1] + o.head * 0.6,
    footprint: Math.max(bl, o.wing[0] * 2 + bw) * 0.5,
    speed: o.speed,
    stepHz: o.stepHz,
    palettes: { fur: o.fur, fur2: o.fur2 },
    ...(o.airborne ? { airborne: { altitude: o.airborne } } : {}),
    ...(o.upright ? { waddle: true } : {}),
  };
}

function fish(o: { len: number; h: number; w: number; fur: readonly number[]; fur2: readonly number[]; fin: number; altitude: [number, number]; speed: number; stripes?: boolean }): SpeciesDef {
  const y = 0;
  const parts: FigurePart[] = [
    ell([0, y, 0], [o.w, o.h, o.len], "fur", "body"),
    ell([0, y - o.h * 0.12, o.len * 0.05], [o.w * 0.85, o.h * 0.7, o.len * 0.8], "fur2", "body"),
    { ...ell([0, y, -o.len * 0.5 - o.fin * 0.4], [o.w * 0.18, o.fin * 1.5, o.fin], "fur", "tail") },
    cone([0, y + o.h * 0.38, o.len * 0.02], [0, y + o.h * 0.38 + o.fin * 0.85, -o.len * 0.12], o.len * 0.24, "fur", "body"),
    ell([o.w * 0.36, y + o.h * 0.12, o.len * 0.32], [o.w * 0.2, o.h * 0.2, o.w * 0.14], EYE, "body", false),
    ell([-o.w * 0.36, y + o.h * 0.12, o.len * 0.32], [o.w * 0.2, o.h * 0.2, o.w * 0.14], EYE, "body", false),
    ell([o.w * 0.55, y - o.h * 0.15, o.len * 0.1], [o.fin * 0.6, o.w * 0.08, o.fin * 0.5], "fur", "wingL"),
    ell([-o.w * 0.55, y - o.h * 0.15, o.len * 0.1], [o.fin * 0.6, o.w * 0.08, o.fin * 0.5], "fur", "wingR"),
  ];
  if (o.stripes) {
    parts.push(ell([0, y, o.len * 0.16], [o.w * 1.04, o.h * 1.02, o.len * 0.1], WHITE, "body"));
    parts.push(ell([0, y, -o.len * 0.16], [o.w * 1.04, o.h * 0.9, o.len * 0.1], WHITE, "body"));
  }
  return {
    family: "fish",
    pivots: {
      body: { at: [0, 0, 0], parent: "root" },
      tail: { at: [0, 0, -o.len * 0.45], parent: "body" },
      wingL: { at: [o.w * 0.45, -o.h * 0.15, o.len * 0.1], parent: "body" },
      wingR: { at: [-o.w * 0.45, -o.h * 0.15, o.len * 0.1], parent: "body" },
    },
    parts,
    height: o.h,
    footprint: o.len * 0.6,
    speed: o.speed,
    stepHz: 2.2,
    palettes: { fur: o.fur, fur2: o.fur2 },
    airborne: { altitude: o.altitude },
  };
}

function ant(): SpeciesDef {
  const c = 0x4a2216;
  const parts: FigurePart[] = [
    ell([0, 0.12, 0.17], [0.13, 0.12, 0.13], "fur", "head"),
    ell([0, 0.11, 0.03], [0.09, 0.09, 0.15], "fur", "body"),
    ell([0, 0.13, -0.15], [0.17, 0.15, 0.23], "fur", "body"),
    ell([0.04, 0.14, 0.23], [0.03, 0.035, 0.02], EYE, "head", false),
    ell([-0.04, 0.14, 0.23], [0.03, 0.035, 0.02], EYE, "head", false),
    seg([0.03, 0.17, 0.2], [0.08, 0.27, 0.3], 0.015, "fur", "head"),
    seg([-0.03, 0.17, 0.2], [-0.08, 0.27, 0.3], 0.015, "fur", "head"),
  ];
  // Tripod gait: L1, R2, L3 swing together (legL), R1, L2, R3 (legR).
  const legsDef: Array<[number, number, PivotName]> = [
    [1, 0.09, "legL"],
    [-1, 0.03, "legL"],
    [1, -0.03, "legL"],
    [-1, 0.09, "legR"],
    [1, 0.03, "legR"],
    [-1, -0.03, "legR"],
  ];
  for (const [sx, z, pv] of legsDef) {
    const knee: V3 = [sx * 0.11, 0.15, z + (z > 0.05 ? 0.04 : z < 0 ? -0.04 : 0)];
    parts.push(seg([sx * 0.03, 0.1, z], knee, 0.018, "fur", pv));
    parts.push(seg(knee, [sx * 0.17, 0.0, z + (z > 0.05 ? 0.08 : z < 0 ? -0.08 : 0)], 0.016, "fur", pv));
  }
  return {
    family: "insect",
    pivots: {
      body: { at: [0, 0.11, 0], parent: "root" },
      head: { at: [0, 0.12, 0.1], parent: "body" },
      legL: { at: [0, 0.1, 0.03], parent: "root" },
      legR: { at: [0, 0.1, 0.03], parent: "root" },
    },
    parts,
    height: 0.3,
    footprint: 0.22,
    speed: 0.32,
    stepHz: 5,
    palettes: { fur: [c, 0x2b1510, 0x6b2a17], fur2: [c] },
  };
}

function bee(): SpeciesDef {
  const parts: FigurePart[] = [
    ell([0, 0, -0.02], [0.17, 0.17, 0.26], "fur", "body"),
    { kit: { shape: "torus", size: [0.16, 0.04, 0], pos: [0, 0, -0.04], color: 0 }, pivot: "body", color: 0x1d1a17, ink: false },
    { kit: { shape: "torus", size: [0.15, 0.04, 0], pos: [0, 0, -0.1], color: 0 }, pivot: "body", color: 0x1d1a17, ink: false },
    ell([0, 0.01, 0.14], [0.13, 0.13, 0.12], 0x1d1a17, "body"),
    ell([0.04, 0.03, 0.19], [0.045, 0.055, 0.03], EYE, "body", false),
    ell([-0.04, 0.03, 0.19], [0.045, 0.055, 0.03], EYE, "body", false),
    cone([0, -0.01, -0.15], [0, -0.02, -0.2], 0.035, 0x1d1a17, "body"),
    { ...ell([0.14, 0.08, 0], [0.24, 0.02, 0.13], 0xeaf4ff, "wingL", false), glass: true },
    { ...ell([-0.14, 0.08, 0], [0.24, 0.02, 0.13], 0xeaf4ff, "wingR", false), glass: true },
  ];
  return {
    family: "flyer",
    pivots: {
      body: { at: [0, 0, 0], parent: "root" },
      wingL: { at: [0.04, 0.07, 0], parent: "body" },
      wingR: { at: [-0.04, 0.07, 0], parent: "body" },
    },
    parts,
    height: 0.2,
    footprint: 0.2,
    speed: 1.6,
    stepHz: 22,
    palettes: { fur: [0xf5bf2e, 0xf0a91f] },
    airborne: { altitude: [0.6, 2.2] },
  };
}

function butterfly(): SpeciesDef {
  const parts: FigurePart[] = [
    seg([0, 0, -0.1], [0, 0, 0.1], 0.035, 0x2a2420, "body"),
    ell([0, 0.01, 0.11], [0.05, 0.05, 0.05], 0x2a2420, "body"),
    ell([0.15, 0, 0.05], [0.26, 0.012, 0.2], "fur", "wingL"),
    ell([0.12, 0, -0.09], [0.19, 0.012, 0.15], "fur2", "wingL"),
    ell([-0.15, 0, 0.05], [0.26, 0.012, 0.2], "fur", "wingR"),
    ell([-0.12, 0, -0.09], [0.19, 0.012, 0.15], "fur2", "wingR"),
  ];
  return {
    family: "flyer",
    pivots: {
      body: { at: [0, 0, 0], parent: "root" },
      wingL: { at: [0.02, 0, 0], parent: "body" },
      wingR: { at: [-0.02, 0, 0], parent: "body" },
    },
    parts,
    height: 0.1,
    footprint: 0.25,
    speed: 0.9,
    stepHz: 6,
    palettes: { fur: [0xf28c28, 0x3b82f6, 0xf472b6, 0xfacc15, 0x8b5cf6], fur2: [0x1f2937, 0xfde68a, 0xffffff] },
    airborne: { altitude: [0.5, 2.4] },
  };
}

const BUILDERS: Record<Exclude<CrowdSpecies, "person">, () => SpeciesDef> = {
  dog: () => quad({ len: 0.62, w: 0.26, h: 0.3, leg: 0.3, legW: 0.08, neck: 0.12, headD: 0.25, snout: 0.14, tail: 0.28, tailUp: 0.9, ears: "flop", fur: [0xb07a45, 0xe0b878, 0x3a2b22, 0xf2efe8], fur2: [0xf1dcc0, 0x2b2420], speed: 1.4, stepHz: 2.6 }),
  cat: () => quad({ len: 0.45, w: 0.18, h: 0.2, leg: 0.2, legW: 0.055, neck: 0.05, headD: 0.21, snout: 0.04, tail: 0.4, tailUp: 1.25, ears: "point", fur: [0x8c8c8c, 0xe9a35a, 0x2b2b2b, 0xf2efe8], fur2: [0xf2efe8], speed: 0.9, stepHz: 2.4 }),
  horse: () =>
    quad({
      len: 1.5, w: 0.5, h: 0.62, leg: 0.9, legW: 0.13, neck: 0.55, headD: 0.32, snout: 0.32, tail: 0.6, tailUp: -0.9, ears: "point",
      fur: [0x7a4a2a, 0x3b2a1e, 0xd9c7a7, 0x9c6b3e], fur2: [0x2a1d14], speed: 1.8, stepHz: 1.6,
      extras: (g) => [seg([0, g.bodyY + g.o.h * 0.42, g.o.len * 0.36], [0, g.headC[1] + 0.12, g.headC[2] - 0.12], 0.12, "fur2", "head")],
    }),
  cow: () =>
    quad({
      len: 1.5, w: 0.62, h: 0.7, leg: 0.7, legW: 0.15, neck: 0.15, headD: 0.4, snout: 0.2, tail: 0.7, tailUp: -1.2, ears: "side",
      fur: [0xf4f1ea, 0x8a5a3b], fur2: [0xe8b4a8], speed: 0.8, stepHz: 1.3,
      extras: (g) => [
        ell([0.2, g.bodyY + 0.12, 0.2], [0.34, 0.3, 0.44], 0x2b2b2b, "body"),
        ell([-0.18, g.bodyY + 0.05, -0.3], [0.4, 0.34, 0.36], 0x2b2b2b, "body"),
        cone([0.12, g.headC[1] + 0.16, g.headC[2] - 0.04], [0.24, g.headC[1] + 0.3, g.headC[2] - 0.04], 0.07, 0xe9e2cf, "head"),
        cone([-0.12, g.headC[1] + 0.16, g.headC[2] - 0.04], [-0.24, g.headC[1] + 0.3, g.headC[2] - 0.04], 0.07, 0xe9e2cf, "head"),
      ],
    }),
  sheep: () =>
    quad({
      len: 0.9, w: 0.55, h: 0.55, leg: 0.42, legW: 0.08, neck: 0.12, headD: 0.27, snout: 0.08, tail: 0.08, tailUp: 0.2, ears: "side",
      fur: [0xf3efe4, 0xe6dfcf], fur2: [0x2b2522], legColor: 0x2b2522, speed: 0.7, stepHz: 1.7,
      extras: (g) =>
        [[-0.18, 0.15, 0.25], [0.18, 0.15, 0.2], [0, 0.24, 0], [-0.2, 0.12, -0.25], [0.2, 0.1, -0.22], [0, 0.18, -0.3]].map((d) =>
          ell([d[0]!, g.bodyY + d[1]!, d[2]!], [0.34, 0.3, 0.34], "fur", "body"),
        ),
    }),
  pig: () => quad({ len: 0.9, w: 0.5, h: 0.45, leg: 0.28, legW: 0.1, neck: 0, headD: 0.34, snout: 0.1, tail: 0.12, tailUp: 0.6, ears: "point", fur: [0xf2a7b0, 0xe89aa5], fur2: [0xe58a97], speed: 0.8, stepHz: 2 }),
  deer: () =>
    quad({
      len: 1.0, w: 0.32, h: 0.42, leg: 0.75, legW: 0.07, neck: 0.42, headD: 0.24, snout: 0.16, tail: 0.12, tailUp: 1.2, ears: "point",
      fur: [0xa8693a, 0x8c5a32], fur2: [0xf2e6d2], speed: 1.6, stepHz: 1.9,
      extras: (g) =>
        [1, -1].flatMap((sx) => {
          const b: V3 = [sx * 0.07, g.headC[1] + 0.1, g.headC[2] - 0.04];
          const m: V3 = [sx * 0.2, g.headC[1] + 0.38, g.headC[2] - 0.1];
          return [seg(b, m, 0.03, 0xd8c3a0, "head"), seg(m, [sx * 0.3, g.headC[1] + 0.55, g.headC[2] - 0.02], 0.025, 0xd8c3a0, "head"), seg(m, [sx * 0.14, g.headC[1] + 0.6, g.headC[2] - 0.16], 0.022, 0xd8c3a0, "head")];
        }),
    }),
  elephant: () => trunked({ fur: [0x8f939b, 0x9da1a8], tusk: 0.35, hair: false }),
  mammoth: () => trunked({ fur: [0x6b4528, 0x5a3a22, 0x7c5130], tusk: 1.0, hair: true }),
  camel: () =>
    quad({
      len: 1.6, w: 0.55, h: 0.6, leg: 1.2, legW: 0.12, neck: 0.8, headD: 0.3, snout: 0.26, tail: 0.4, tailUp: -1.1, ears: "round",
      fur: [0xc9a066, 0xb88f58], fur2: [0xa57d48], speed: 1.1, stepHz: 1.2,
      extras: (g) => [ell([0, g.bodyY + 0.38, 0.2], [0.4, 0.4, 0.44], "fur", "body"), ell([0, g.bodyY + 0.36, -0.28], [0.38, 0.38, 0.42], "fur", "body")],
    }),
  bear: () => quad({ len: 1.3, w: 0.75, h: 0.75, leg: 0.52, legW: 0.24, neck: 0.1, headD: 0.48, snout: 0.18, tail: 0.08, tailUp: 0.4, ears: "round", fur: [0x5b3a22, 0x3a2618, 0xf2efe8], fur2: [0xa9805a], speed: 1, stepHz: 1.5 }),
  rabbit: () =>
    quad({
      len: 0.36, w: 0.24, h: 0.26, leg: 0.08, legW: 0.07, neck: 0.02, headD: 0.2, snout: 0.04, tail: 0, tailUp: 0, ears: "long",
      fur: [0xf2efe8, 0x9c8065, 0x8c8c8c], fur2: [0xf2efe8], speed: 1.2, stepHz: 2.2, hop: true,
      extras: (g) => [ell([0, g.bodyY + 0.04, -0.2], [0.1, 0.1, 0.1], WHITE, "body")],
    }),
  chicken: () =>
    bird({
      body: [0.3, 0.32, 0.38], bodyY: 0.36, head: 0.16, neck: 0.12, beak: 0.06, wing: [0.06, 0.18, 0.26], legs: 1,
      fur: [0xf2efe8, 0xb5652c, 0x3b2a1e], fur2: [0xf2efe8], beakColor: 0xf2a521, speed: 0.6, stepHz: 2.6,
      extras: (h) => [ell([0, h[1] + 0.09, h[2]], [0.04, 0.1, 0.12], 0xd92b2b, "head"), ell([0, h[1] - 0.1, h[2] + 0.06], [0.04, 0.07, 0.04], 0xd92b2b, "head")],
    }),
  duck: () =>
    bird({
      body: [0.3, 0.24, 0.44], bodyY: 0.26, head: 0.16, neck: 0.12, beak: 0.08, wing: [0.05, 0.14, 0.3], legs: 1,
      fur: [0x8a6a4a, 0xf2efe8], fur2: [0xd8c7a7], beakColor: 0xf29a1f, speed: 0.5, stepHz: 2.4,
      extras: (h) => [ell(h, [0.17, 0.17, 0.17], 0x1f6e43, "head")],
    }),
  penguin: () =>
    bird({
      body: [0.4, 0.66, 0.36], bodyY: 0.42, head: 0.26, neck: 0, beak: 0.08, wing: [0.05, 0.36, 0.16], legs: 1, upright: true,
      fur: [0x1f2430], fur2: [0xf7f4ee], beakColor: 0xf29a1f, speed: 0.45, stepHz: 2.4,
    }),
  bird: () =>
    bird({
      body: [0.1, 0.1, 0.17], bodyY: 0, head: 0.08, neck: 0.02, beak: 0.03, wing: [0.22, 0.02, 0.1], legs: 0,
      fur: [0x8a6a4a, 0x5d6d7e, 0x3b2a1e], fur2: [0xe8d8bf], beakColor: 0xe0a030, airborne: [3, 7], speed: 4, stepHz: 7,
    }),
  eagle: () =>
    bird({
      body: [0.3, 0.3, 0.62], bodyY: 0, head: 0.2, neck: 0.05, beak: 0.08, wing: [1.0, 0.04, 0.38], legs: 0,
      fur: [0x4a3222, 0x5a3c26], fur2: [0x4a3222], beakColor: 0xf2c12e, airborne: [6, 12], speed: 5, stepHz: 1.2,
      extras: (h) => [ell(h, [0.21, 0.21, 0.21], WHITE, "head")],
    }),
  fish: () => fish({ len: 0.42, h: 0.26, w: 0.12, fin: 0.16, fur: [0xf28c28, 0xf2c12e, 0x3b82f6, 0x22c1a4], fur2: [0xfde68a, 0xf7f4ee], altitude: [0.7, 4], speed: 1.1, stripes: true }),
  shark: () => fish({ len: 2.4, h: 0.6, w: 0.55, fin: 0.6, fur: [0x7d8b99], fur2: [0xe6ebef], altitude: [1.6, 5], speed: 2 }),
  ant,
  bee,
  butterfly,
};

function trunked(o: { fur: readonly number[]; tusk: number; hair: boolean }): SpeciesDef {
  return quad({
    len: 2.4, w: 1.4, h: 1.6, leg: 1.3, legW: 0.42, neck: 0, headD: 1.0, snout: 0, tail: 0.7, tailUp: -1.2, ears: "big",
    fur: o.fur, fur2: [0x5f6269], speed: 1.1, stepHz: 1.0,
    extras: (g) => {
      const h = g.headC;
      const parts: FigurePart[] = [
        seg([0, h[1] - 0.2, h[2] + 0.4], [0, h[1] - 0.9, h[2] + 0.62], 0.3, "fur", "head", 0.75),
        seg([0, h[1] - 0.9, h[2] + 0.62], [0, h[1] - 1.45, h[2] + 0.5], 0.22, "fur", "head", 0.8),
      ];
      for (const sx of [1, -1]) {
        const base: V3 = [sx * 0.22, h[1] - 0.35, h[2] + 0.35];
        const mid: V3 = [sx * 0.3, h[1] - 0.35 - o.tusk * 0.55, h[2] + 0.35 + o.tusk * 0.5];
        parts.push(seg(base, mid, 0.13, 0xf2ead8, "head", 0.8));
        if (o.tusk > 0.6) parts.push(cone(mid, [sx * 0.2, mid[1] + o.tusk * 0.3, mid[2] + o.tusk * 0.45], 0.1, 0xf2ead8, "head"));
      }
      if (o.hair) {
        parts.push(ell([0, g.bodyY + 0.75, 0.45], [0.9, 0.7, 0.9], "fur", "body"));
        for (const sx of [1, -1]) parts.push(ell([sx * 0.55, g.bodyY - 0.45, 0], [0.3, 0.7, 2.0], "fur", "body"));
      }
      return parts;
    },
  });
}

const CACHE = new Map<string, SpeciesDef>();

/** The species' figure (people wear the crowd's accessory). */
export function speciesDef(species: CrowdSpecies, accessory?: CastAccessory): SpeciesDef {
  const key = `${species}|${accessory ?? "none"}`;
  let def = CACHE.get(key);
  if (!def) {
    def = species === "person" ? person(accessory) : BUILDERS[species as Exclude<CrowdSpecies, "person">]();
    CACHE.set(key, def);
  }
  return def;
}
