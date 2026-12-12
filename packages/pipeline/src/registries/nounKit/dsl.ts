import type { MaterialRole } from "@mehan-studio/schema";
import type { DeclarativeFoundryNode, FoundryMech } from "../../foundry/CustomAssetFoundry.js";
import type { DeclarativeFoundryShape } from "../../foundry/FoundryShapes.js";

/**
 * A tiny authoring language for the Noun Kit: each recipe is a few lines of parts at real-world
 * size (metres, y up, the front looks along +z). A colour can be the recipe's `main` colour (a
 * "red bottle" repaints it) or its `accent`.
 */
export type V3 = [number, number, number];
type Tint = number | "main" | "accent";
export type KitCategory = "furniture" | "laboratory" | "nature" | "street" | "vehicle" | "artifact";

export interface PartOpts {
  at?: V3;
  /** Degrees. */
  rot?: V3;
  scale?: V3;
  role?: MaterialRole;
  c?: Tint;
  /** Opacity (glass, liquid, ghosts). */
  op?: number;
  /** Emissive strength (flames, screens, lamps). */
  glow?: number;
  mech?: FoundryMech;
  joint?: NonNullable<DeclarativeFoundryNode["joint"]>;
  light?: NonNullable<DeclarativeFoundryNode["light"]>;
  kids?: KitPart[];
  name?: string;
}

export interface KitPart {
  shape?: DeclarativeFoundryShape;
  o: PartOpts;
}

export const box = (size: V3, o: PartOpts = {}): KitPart => ({ shape: { kind: "box", size }, o });
export const rbox = (size: V3, o: PartOpts = {}, radius = Math.min(...size) * 0.18): KitPart => ({
  shape: { kind: "rounded_box", size, radius, segments: 2 },
  o,
});
export const cyl = (rTop: number, rBottom: number, height: number, o: PartOpts = {}, segs = 20): KitPart => ({
  shape: { kind: "cylinder", radiusTop: rTop, radiusBottom: rBottom, height, radialSegments: segs },
  o,
});
/** A rod of radius r and length h lying along x. */
export const rodX = (r: number, h: number, o: PartOpts = {}, segs = 14): KitPart => cyl(r, r, h, { ...o, rot: o.rot ?? [0, 0, 90] }, segs);
/** A rod of radius r and length h lying along z. */
export const rodZ = (r: number, h: number, o: PartOpts = {}, segs = 14): KitPart => cyl(r, r, h, { ...o, rot: o.rot ?? [90, 0, 0] }, segs);
export const cone = (r: number, h: number, o: PartOpts = {}, segs = 20): KitPart => cyl(0, r, h, o, segs);
export const ball = (r: number, o: PartOpts = {}, segs = 14): KitPart => ({ shape: { kind: "sphere", radius: r, segments: segs }, o });
export const ring = (radius: number, tube: number, o: PartOpts = {}, arcDeg = 360): KitPart => ({
  shape: { kind: "torus", radius, tube, arcDeg, tubeSegments: 8, ringSegments: Math.max(6, Math.round((24 * arcDeg) / 360)) },
  o,
});
/** Turns a (radius, height) profile around the vertical axis. */
export const lathe = (points: Array<[number, number]>, o: PartOpts = {}, segs = 24): KitPart => ({
  shape: { kind: "lathe", points, segments: segs },
  o,
});
export const capsule = (radius: number, length: number, o: PartOpts = {}): KitPart => ({
  shape: { kind: "capsule", radius, length, segments: 12 },
  o,
});
export const gem = (radius: number, o: PartOpts = {}, facets: "tetra" | "octa" | "dodeca" | "icosa" = "octa"): KitPart => ({
  shape: { kind: "gem", radius, facets },
  o,
});
export const panel = (size: V3, o: PartOpts = {}, segments: [number, number] = [16, 8]): KitPart => ({
  shape: { kind: "panel", size, segments },
  o,
});
/** A pivot with children (moves them together: a hinge, a spinning hub). */
export const group = (kids: KitPart[], o: PartOpts = {}): KitPart => ({ o: { ...o, kids } });

/** What a recipe's parts are drawn with when a phrase asks for a colour or a material. */
export interface KitVariant {
  /** The `main` colour. */
  main: number;
  accent: number;
  /** A material the phrase asked for (stone, wood, metal, glass, gold, paper). */
  role?: MaterialRole;
  /** Free parameter (a flag's nation). */
  param?: string;
}

export interface KitRecipe {
  /** Slug; the asset id is `kit-<slug>`. */
  slug: string;
  titleEn: string;
  titleId: string;
  cat: KitCategory;
  /** English and Indonesian names and synonyms (lower case; multi-word allowed). */
  en: string[];
  id: string[];
  main: number;
  accent?: number;
  /** The role parts take when they name none. */
  role?: MaterialRole;
  parts: (v: KitVariant) => KitPart[];
  tags?: string[];
  /** A flat face that carries words (a sign's board, a screen): centre of its front, size in metres. */
  textPanel?: { at: [number, number, number]; size: [number, number]; /** Text colour (default dark ink). */ ink?: number };
}


/** The parts as Foundry nodes, every node named, colours resolved. */
export function kitNodes(slug: string, parts: KitPart[], v: KitVariant, defaultRole: MaterialRole): DeclarativeFoundryNode[] {
  let n = 0;
  const conv = (p: KitPart): DeclarativeFoundryNode => {
    const o = p.o;
    const name = o.name ?? `${slug.replace(/-/g, "_")}_${n++}`;
    const tint = o.c === "main" || o.c === undefined ? v.main : o.c === "accent" ? v.accent : o.c;
    const role: MaterialRole = o.c === "main" || o.c === undefined ? (v.role ?? o.role ?? defaultRole) : (o.role ?? defaultRole);
    return {
      name,
      ...(o.at ? { translation: o.at } : {}),
      ...(o.rot ? { rotationDeg: o.rot } : {}),
      ...(o.scale ? { scale: o.scale } : {}),
      ...(p.shape
        ? {
            shape: p.shape,
            material: {
              role,
              tintHex: tint,
              ...(o.op !== undefined ? { opacity: o.op } : {}),
              ...(o.glow !== undefined ? { emissiveIntensity: o.glow } : {}),
            },
          }
        : {}),
      ...(o.mech ? { mech: o.mech } : {}),
      ...(o.joint ? { joint: o.joint } : {}),
      ...(o.light ? { light: o.light } : {}),
      ...(o.kids ? { children: o.kids.map(conv) } : {}),
    };
  };
  return parts.map(conv);
}

// Shared colours.
export const WOOD = 0x9a6a3f;
export const DARK_WOOD = 0x6b4426;
export const METAL = 0x9aa3ad;
export const DARK_METAL = 0x4a5058;
export const STEEL = 0x7d8790;
export const GOLD = 0xd4a937;
export const BRASS = 0xb8913a;
export const COPPER = 0xb86b3a;
export const GLASS = 0xbfe3f0;
export const RED = 0xd23a32;
export const ORANGE = 0xe9822e;
export const YELLOW = 0xf2c230;
export const GREEN = 0x4f9a3c;
export const LEAF = 0x5c9e3a;
export const DARK_GREEN = 0x2f6b2c;
export const BLUE = 0x3a6fd0;
export const PURPLE = 0x7c4bc0;
export const PINK = 0xe88aa8;
export const WHITE = 0xf2efe8;
export const CREAM = 0xefe2c4;
export const BLACK = 0x2a2a2e;
export const GREY = 0x8d9096;
export const PAPER = 0xefe6cf;
export const STONE = 0x9b958c;
export const SAND = 0xd9bf8c;
export const BROWN = 0x7a5232;
export const FLAME = 0xffa53a;
export const WATER = 0x5fb6e0;
export const RUBBER = 0x2b2b2b;
export const OLIVE = 0x5f6b3a;
