import { z } from "zod";

export const MaterialRoleSchema = z.enum([
  "metal",
  "glass",
  "liquid",
  "wood",
  "fabric",
  "stone",
  "paper",
  "skin",
  "emissive",
]);

export type MaterialRole = z.infer<typeof MaterialRoleSchema>;

export const StylePackParamSchema = z.object({
  key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9]*$/),
  labelEn: z.string().min(1),
  labelId: z.string().min(1),
  type: z.enum(["boolean", "number", "enum"]),
  defaultValue: z.union([z.boolean(), z.number(), z.string()]),
  min: z.number().optional(),
  max: z.number().optional(),
  options: z.array(z.string()).optional(),
});

export const StylePackManifestSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  titleEn: z.string().min(1),
  titleId: z.string().min(1),
  taglineEn: z.string().min(1),
  taglineId: z.string().min(1),
  captionFontFamily: z.enum(["Bricolage Grotesque", "Figtree", "Fraunces", "Geist Mono"]),
  params: z.array(StylePackParamSchema).default([]),
});

export type StylePackManifest = z.infer<typeof StylePackManifestSchema>;
