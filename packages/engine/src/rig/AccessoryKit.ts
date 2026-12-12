import type { CastAccessory } from "@mehan-studio/schema";
import type { StylePackDefinition } from "@mehan-studio/styles";
import * as THREE from "three";
import type { DisposablePool } from "../math/DeterministicRng.js";

/**
 * The Character Kit's head and neck pieces, described once in "head units" (the head's centre is
 * the origin, its radius is 1, the face looks along +z) so the hero rigs and the instanced crowd
 * figures wear exactly the same hats, helmets, crowns and moustaches.
 */

/** A head's fit from its meshes (in the head pivot's space), skipping some (a face overlay). */
export function measureHeadFit(head: THREE.Object3D, skull: { centre: [number, number, number]; radius: number }, skip: ReadonlySet<THREE.Object3D> = new Set()): HeadFit {
  head.updateWorldMatrix(true, true);
  const inv = head.matrixWorld.clone().invert();
  const box = new THREE.Box3();
  const tmp = new THREE.Box3();
  const rel = new THREE.Matrix4();
  head.traverse((o) => {
    if (skip.has(o)) return;
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    for (let p = o.parent; p && p !== head; p = p.parent) if (skip.has(p)) return;
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    tmp.copy(m.geometry.boundingBox!).applyMatrix4(rel.multiplyMatrices(inv, m.matrixWorld));
    box.union(tmp);
  });
  if (box.isEmpty()) return { ...skull, topY: skull.centre[1] + skull.radius, hairRadius: skull.radius };
  // The hair's half-width around the skull's centre line, and its top (never below the skull's).
  const halfW = Math.max(Math.abs(box.max.x - skull.centre[0]), Math.abs(box.min.x - skull.centre[0]));
  return {
    centre: skull.centre,
    radius: skull.radius,
    topY: Math.max(skull.centre[1] + skull.radius, box.max.y),
    hairRadius: Math.min(skull.radius * 1.45, Math.max(skull.radius, halfW)),
  };
}
type KitShape = "box" | "sphere" | "cylinder" | "cone" | "torus" | "hemisphere";
type KitMaterial = "fabric" | "metal" | "glass" | "skin";
/**
 * What a piece is placed against: `top` sits on the top of the head (hair included; y = 1 is
 * the top), `face` on the face, `head` around the whole head, `neck` below it.
 */
type KitAnchor = "top" | "face" | "head" | "neck";

export interface KitPart {
  shape: KitShape;
  /** Box: full size. Sphere: diameters. Cylinder/cone: [top diameter, height, bottom diameter]. Torus: [ring diameter, tube diameter, 0]. */
  size: [number, number, number];
  pos: [number, number, number];
  rot?: [number, number, number];
  /** A colour, or `accent` for the wearer's accent colour. */
  color: number | "accent";
  material?: KitMaterial;
  anchor?: KitAnchor;
}

const GOLD = 0xf2b632;
const DARK = 0x1f2430;
const HAIR_BROWN = 0x4a2f1d;

const KIT: Partial<Record<CastAccessory, KitPart[]>> = {
  moustache: [
    { shape: "sphere", size: [0.5, 0.17, 0.22], pos: [-0.2, -0.34, 0.92], rot: [0, 0, 0.32], color: HAIR_BROWN },
    { shape: "sphere", size: [0.5, 0.17, 0.22], pos: [0.2, -0.34, 0.92], rot: [0, 0, -0.32], color: HAIR_BROWN },
  ],
  beard: [
    { shape: "sphere", size: [0.95, 0.62, 0.62], pos: [0, -0.86, 0.42], color: HAIR_BROWN },
    { shape: "sphere", size: [0.42, 0.14, 0.2], pos: [-0.17, -0.36, 0.93], rot: [0, 0, 0.22], color: HAIR_BROWN },
    { shape: "sphere", size: [0.42, 0.14, 0.2], pos: [0.17, -0.36, 0.93], rot: [0, 0, -0.22], color: HAIR_BROWN },
  ],
  top_hat: [
    { shape: "cylinder", size: [2.5, 0.08, 2.5], pos: [0, 0.78, 0], color: DARK },
    { shape: "cylinder", size: [1.55, 1.25, 1.6], pos: [0, 1.42, 0], color: DARK },
    { shape: "cylinder", size: [1.62, 0.24, 1.64], pos: [0, 0.96, 0], color: "accent" },
  ],
  straw_hat: [
    { shape: "cylinder", size: [3.3, 0.07, 3.3], pos: [0, 0.68, 0], color: 0xe6c26e },
    { shape: "cylinder", size: [1.55, 0.55, 1.8], pos: [0, 0.98, 0], color: 0xe6c26e },
    { shape: "cylinder", size: [1.82, 0.16, 1.84], pos: [0, 0.8, 0], color: 0x8a3b2a },
  ],
  crown: [
    { shape: "cylinder", size: [1.7, 0.42, 1.62], pos: [0, 0.98, 0], color: GOLD, material: "metal" },
    ...[0, 1, 2, 3, 4].map((k): KitPart => {
      const a = (k / 5) * Math.PI * 2;
      return { shape: "cone", size: [0, 0.42, 0.26], pos: [Math.sin(a) * 0.78, 1.38, Math.cos(a) * 0.78], color: GOLD, material: "metal" };
    }),
    { shape: "sphere", size: [0.2, 0.2, 0.12], pos: [0, 0.98, 0.84], color: 0xd92b3a },
  ],
  chef_hat: [
    { shape: "cylinder", size: [1.62, 0.62, 1.66], pos: [0, 1.0, 0], color: 0xf7f7f2 },
    { shape: "sphere", size: [2.1, 1.1, 2.0], pos: [0, 1.52, 0], color: 0xfbfbf7 },
  ],
  helmet: [
    { shape: "hemisphere", size: [2.3, 2.1, 2.3], pos: [0, 0.12, -0.02], color: 0x7f8794, material: "metal" },
    { shape: "cylinder", size: [2.6, 0.08, 2.6], pos: [0, 0.16, 0], color: 0x6b7280, material: "metal" },
  ],
  space_helmet: [
    { shape: "sphere", size: [3.2, 3.1, 3.2], pos: [0, -0.05, 0.05], color: 0xdff3ff, material: "glass" },
    { shape: "torus", size: [2.5, 0.5, 0], pos: [0, -1.45, 0], rot: [Math.PI / 2, 0, 0], color: 0xe8ecf2 },
  ],
  scarf: [
    { shape: "torus", size: [1.55, 0.5, 0], pos: [0, -1.18, 0.02], rot: [Math.PI / 2, 0, 0], color: "accent" },
    { shape: "box", size: [0.36, 0.9, 0.16], pos: [0.36, -1.62, 0.68], rot: [0.2, 0, 0.12], color: "accent" },
  ],
  hardhat: [
    { shape: "hemisphere", size: [2.1, 2.0, 2.1], pos: [0, 0.18, 0], color: 0xf5a30b },
    { shape: "cylinder", size: [2.25, 0.1, 2.3], pos: [0, 0.2, 0.08], color: 0xf5a30b },
  ],
  cap: [
    { shape: "hemisphere", size: [2.05, 1.6, 2.05], pos: [0, 0.22, 0], color: "accent" },
    { shape: "box", size: [1.2, 0.08, 0.8], pos: [0, 0.26, 1.08], rot: [0.12, 0, 0], color: "accent" },
  ],
  headband: [{ shape: "torus", size: [2.0, 0.2, 0], pos: [0, 0.45, 0], rot: [Math.PI / 2, 0, 0], color: "accent" }],
  glasses: [
    { shape: "torus", size: [0.52, 0.08, 0], pos: [-0.33, -0.08, 0.98], color: DARK },
    { shape: "torus", size: [0.52, 0.08, 0], pos: [0.33, -0.08, 0.98], color: DARK },
  ],
};

const ANCHOR: Partial<Record<CastAccessory, KitAnchor>> = {
  top_hat: "top",
  straw_hat: "top",
  crown: "top",
  chef_hat: "top",
  helmet: "top",
  hardhat: "top",
  cap: "top",
  headband: "top",
  moustache: "face",
  beard: "face",
  glasses: "face",
  scarf: "neck",
};

/** The kit pieces of an accessory, in head units (empty for none and for the torso tie). */
export function accessoryKitParts(accessory: CastAccessory): readonly KitPart[] {
  const parts = KIT[accessory] ?? [];
  if (accessory === "space_helmet") return parts.map((p) => ({ ...p, anchor: p.shape === "torus" ? "neck" : "head" }));
  const anchor = ANCHOR[accessory] ?? "face";
  return parts.map((p) => ({ ...p, anchor: p.anchor ?? anchor }));
}

/** Accessories the kit draws (the hero rigs keep their own cap, hardhat, glasses, headband and tie). */
export const KIT_ONLY_ACCESSORIES: readonly CastAccessory[] = [
  "moustache",
  "beard",
  "top_hat",
  "straw_hat",
  "crown",
  "chef_hat",
  "helmet",
  "space_helmet",
  "scarf",
];

/** Geometry of one kit part, its size baked in, placed and turned in head units. */
export function kitPartGeometry(part: KitPart): THREE.BufferGeometry {
  const [a, b, c] = part.size;
  let geo: THREE.BufferGeometry;
  switch (part.shape) {
    case "box":
      geo = new THREE.BoxGeometry(a, b, c);
      break;
    case "sphere":
      geo = new THREE.SphereGeometry(0.5, 16, 12);
      geo.scale(a, b, c);
      break;
    case "hemisphere":
      geo = new THREE.SphereGeometry(0.5, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2);
      geo.scale(a, b, c);
      break;
    case "cylinder":
      geo = new THREE.CylinderGeometry(a / 2, c / 2, b, 18);
      break;
    case "cone":
      geo = new THREE.ConeGeometry(c / 2, b, 10);
      break;
    case "torus":
      geo = new THREE.TorusGeometry(a / 2, b / 2, 8, 22);
      break;
  }
  if (part.rot) geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...part.rot)));
  geo.translate(...part.pos);
  return geo;
}

/** Where a head's pieces go, in the head pivot's space. */
export interface HeadFit {
  /** Centre and radius of the skull (face pieces, the neck). */
  centre: [number, number, number];
  radius: number;
  /** Top of the head with its hair, and the hair's half-width (hats). */
  topY: number;
  hairRadius: number;
}

/**
 * A hero rig's accessory as meshes placed on its head: hats on the top of the hair, moustaches
 * and glasses on the face, a space helmet around everything, a scarf below.
 */
export function buildAccessoryGroup(
  accessory: CastAccessory,
  opts: { pool: DisposablePool; stylePack: StylePackDefinition; styleParams?: Record<string, string | number | boolean>; accentHex: number; fit?: HeadFit },
): THREE.Group | null {
  const parts = accessoryKitParts(accessory);
  if (parts.length === 0) return null;
  const fit: HeadFit = opts.fit ?? { centre: [0, 0, 0], radius: 1, topY: 1, hairRadius: 1 };
  const group = new THREE.Group();
  group.name = `actor_accessory_${accessory}`;
  const anchors = new Map<KitAnchor, THREE.Group>();
  const anchorGroup = (a: KitAnchor): THREE.Group => {
    let g = anchors.get(a);
    if (!g) {
      g = new THREE.Group();
      const [cx, cy, cz] = fit.centre;
      if (a === "top") {
        const r = Math.max(fit.radius, fit.hairRadius);
        g.position.set(cx, fit.topY - r, cz);
        g.scale.setScalar(r);
      } else if (a === "head") {
        g.position.set(cx, cy, cz);
        g.scale.setScalar(Math.max(fit.radius, fit.hairRadius) * 1.04);
      } else {
        g.position.set(cx, cy, cz);
        g.scale.setScalar(fit.radius);
      }
      anchors.set(a, g);
      group.add(g);
    }
    return g;
  };
  const mats = new Map<string, THREE.Material>();
  for (const part of parts) {
    const hex = part.color === "accent" ? opts.accentHex : part.color;
    const role = part.material ?? "fabric";
    const key = `${role}|${hex}`;
    let mat = mats.get(key);
    if (!mat) {
      mat = opts.pool.track(
        role === "glass"
          ? new THREE.MeshPhysicalMaterial({ color: hex, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0, depthWrite: false })
          : opts.stylePack.createMaterial(role, { tintHex: hex }, opts.styleParams),
      );
      mats.set(key, mat);
    }
    const mesh = new THREE.Mesh(opts.pool.track(kitPartGeometry(part)), mat);
    mesh.castShadow = role !== "glass";
    anchorGroup(part.anchor ?? "face").add(mesh);
  }
  return group;
}
