import { z } from "zod";

export const Vec3TupleSchema = z.tuple([z.number(), z.number(), z.number()]);

export const PhysicsBodySpecSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  kind: z.enum(["prop", "glass_pane", "vehicle", "ragdoll"]),
  archetypeId: z.string().min(1),
  mass: z.number().min(0), // 0 = static collider
  dimensions: Vec3TupleSchema.default([1, 1, 1]),
  colorHex: z.number().int().min(0).max(0xffffff).optional(),
  initialTransform: z.object({
    position: Vec3TupleSchema,
    rotationDeg: Vec3TupleSchema.default([0, 0, 0]),
  }),
});

export const PhysicsImpulseSpecSchema = z.object({
  atSec: z.number().min(0).max(180),
  targetId: z.string().regex(/^[a-z0-9-]+$/),
  impulseVec3: Vec3TupleSchema,
  pointVec3: Vec3TupleSchema.optional(),
});

export const PhysicsBakeSpecV1Schema = z.object({
  schemaVersion: z.literal(1),
  trackId: z.string().regex(/^[a-z0-9-]+$/),
  seed: z.number().int(),
  fps: z.number().int().min(24).max(120).default(60),
  durationSec: z.number().positive().max(180),
  bodies: z.array(PhysicsBodySpecSchema).min(1),
  impulses: z.array(PhysicsImpulseSpecSchema).default([]),
});

export type PhysicsBakeSpecV1 = z.infer<typeof PhysicsBakeSpecV1Schema>;
