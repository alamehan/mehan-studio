import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { z } from "zod";

const vec3 = z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]);

/**
 * The Foundry's shapes. Besides boxes, cylinders (cones when one radius is 0), spheres and tori:
 * `lathe` turns a profile of (radius, height) points around the vertical axis (bottles, vases,
 * bulbs, bells), `capsule` is a rounded rod, `gem` a faceted solid (crystals, rocks), and `panel`
 * a box with a grid of segments (a flag's cloth that waves).
 */
export const DeclarativeFoundryShapeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("box"), size: vec3 }),
  z.object({
    kind: z.literal("rounded_box"),
    size: vec3,
    radius: z.number().nonnegative().default(0.015),
    segments: z.number().int().min(1).max(6).default(2),
  }),
  z.object({
    kind: z.literal("cylinder"),
    radiusTop: z.number().nonnegative(),
    radiusBottom: z.number().nonnegative(),
    height: z.number().positive(),
    radialSegments: z.number().int().min(3).max(64).default(20),
  }),
  z.object({
    kind: z.literal("sphere"),
    radius: z.number().positive(),
    segments: z.number().int().min(8).max(48).default(20),
  }),
  z.object({
    kind: z.literal("torus"),
    radius: z.number().positive(),
    tube: z.number().positive(),
    arcDeg: z.number().positive().max(360).default(360),
    /** Around the tube and along the ring (defaults 14 × 28; small rings need fewer). */
    tubeSegments: z.number().int().min(3).max(32).optional(),
    ringSegments: z.number().int().min(3).max(64).optional(),
  }),
  z.object({
    kind: z.literal("lathe"),
    /** (radius, height) from the bottom up; heights rise. */
    points: z.array(z.tuple([z.number().nonnegative(), z.number()])).min(2).max(48),
    segments: z.number().int().min(6).max(48).default(24),
  }),
  z.object({
    kind: z.literal("capsule"),
    radius: z.number().positive(),
    /** Length of the straight middle (the whole is length + 2 * radius tall). */
    length: z.number().nonnegative(),
    segments: z.number().int().min(6).max(32).default(14),
  }),
  z.object({
    kind: z.literal("gem"),
    radius: z.number().positive(),
    facets: z.enum(["tetra", "octa", "dodeca", "icosa"]).default("octa"),
  }),
  z.object({
    kind: z.literal("panel"),
    size: vec3,
    /** Segments along width and height. */
    segments: z.tuple([z.number().int().min(1).max(48), z.number().int().min(1).max(32)]).default([16, 8]),
  }),
]);

export type DeclarativeFoundryShape = z.infer<typeof DeclarativeFoundryShapeSchema>;

/** The shape's geometry, centred on its origin (a lathe and a capsule stand on their axis). */
export function buildFoundryShapeGeometry(shape: DeclarativeFoundryShape): THREE.BufferGeometry {
  switch (shape.kind) {
    case "box":
      return new THREE.BoxGeometry(shape.size[0], shape.size[1], shape.size[2]);
    case "rounded_box":
      return new RoundedBoxGeometry(shape.size[0], shape.size[1], shape.size[2], shape.segments ?? 2, shape.radius ?? 0.015);
    case "cylinder":
      return new THREE.CylinderGeometry(shape.radiusTop, shape.radiusBottom, shape.height, shape.radialSegments ?? 20);
    case "sphere":
      return new THREE.SphereGeometry(shape.radius, shape.segments ?? 20, shape.segments ?? 20);
    case "torus":
      return new THREE.TorusGeometry(shape.radius, shape.tube, shape.tubeSegments ?? 14, shape.ringSegments ?? 28, ((shape.arcDeg ?? 360) * Math.PI) / 180);
    case "lathe": {
      const pts = shape.points.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-4), y));
      const g = new THREE.LatheGeometry(pts, shape.segments ?? 24);
      g.computeVertexNormals();
      return g;
    }
    case "capsule":
      return new THREE.CapsuleGeometry(shape.radius, shape.length, 4, shape.segments ?? 14);
    case "gem": {
      const r = shape.radius;
      const g =
        shape.facets === "tetra"
          ? new THREE.TetrahedronGeometry(r)
          : shape.facets === "dodeca"
            ? new THREE.DodecahedronGeometry(r)
            : shape.facets === "icosa"
              ? new THREE.IcosahedronGeometry(r)
              : new THREE.OctahedronGeometry(r);
      return g;
    }
    case "panel": {
      const [sw, sh] = shape.segments ?? [16, 8];
      return new THREE.BoxGeometry(shape.size[0], shape.size[1], shape.size[2], sw, sh, 1);
    }
  }
}

/** Triangles the shape compiles to. */
export function foundryShapeTriangles(shape: DeclarativeFoundryShape): number {
  const g = buildFoundryShapeGeometry(shape);
  const n = g.index ? g.index.count / 3 : g.getAttribute("position").count / 3;
  g.dispose();
  return Math.round(n);
}
