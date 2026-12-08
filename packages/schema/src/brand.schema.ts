import { z } from "zod";
import { AssetAssemblyPolicySchema } from "./scene.schema.js";

export const BrandConfigSchema = z.object({
  brandId: z.string().regex(/^[a-z0-9-]+$/),
  displayName: z.string().min(2).max(64),
  npmScope: z.string().regex(/^@[a-z0-9-]+$/),
  cliBin: z.string().regex(/^[a-z0-9-]+$/),
  cliAlias: z.string().regex(/^[a-z0-9-]+$/).optional(),
  defaultPort: z.number().int().min(1024).max(65535).default(4321),
  defaultStyleId: z.string().regex(/^[a-z0-9-]+$/).default("cinema-3d"),
  defaultCanvasFormat: z.enum(["9:16", "16:9", "1:1"]).default("9:16"),
  federation: z.object({
    ecosystem: z.string(),
    pillar: z.number().int().positive(),
    upstreamDesignSystem: z.string(),
    upstreamSkills: z.string(),
    showcaseHub: z.string(),
  }),
});

export type BrandConfig = z.infer<typeof BrandConfigSchema>;

export const ChannelBrandSchema = z.object({
  schemaVersion: z.literal(1),
  channelName: z.string().min(1).max(80),
  defaultStyleId: z.string().regex(/^[a-z0-9-]+$/).default("cinema-3d"),
  defaultCanvasFormat: z.enum(["9:16", "16:9", "1:1"]).default("9:16"),
  defaultEpisodeLang: z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/).default("en"),
  defaultAssetPolicy: AssetAssemblyPolicySchema.optional(),
  narratorVoiceId: z.string().min(1).default("phonon-en-default"),
  accentHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  watermarkHandle: z.string().max(40).optional(),
  directorNotes: z.array(z.string().min(1).max(160)).max(5).default([]),
});

export type ChannelBrand = z.infer<typeof ChannelBrandSchema>;
