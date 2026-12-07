import { z } from "zod";

export const NormalizedPoint2DSchema = z.tuple([
  z.number().min(0).max(1),
  z.number().min(0).max(1),
]);

export const SketchStrokeAnnotationSchema = z.object({
  id: z.string().min(1),
  atSec: z.number().min(0).max(180),
  kind: z.enum(["box", "freehand"]),
  boundsNormalized: z.object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    width: z.number().min(0).max(1),
    height: z.number().min(0).max(1),
  }),
  points: z.array(NormalizedPoint2DSchema).default([]),
  hitObjectIds: z.array(z.string()).default([]),
  note: z.string().min(1).max(600),
});

export const SelectionDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  episodeSlug: z.string().regex(/^[a-z0-9-]+$/),
  updatedAtIso: z.string(),
  annotations: z.array(SketchStrokeAnnotationSchema).default([]),
});

export type SelectionDocument = z.infer<typeof SelectionDocumentSchema>;

export const ActiveContextSchema = z.object({
  schemaVersion: z.literal(1),
  episodeSlug: z.string().regex(/^[a-z0-9-]+$/),
  playheadSec: z.number().min(0).max(180),
  activeBeatId: z.string().optional(),
  selectedObjectId: z.string().optional(),
  activeStyleId: z.string().regex(/^[a-z0-9-]+$/),
});

export type ActiveContext = z.infer<typeof ActiveContextSchema>;
