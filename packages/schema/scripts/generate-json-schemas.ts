import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import {
  ActiveContextSchema,
  BrandConfigSchema,
  ChannelBrandSchema,
  FilmIntentV2Schema,
  FilmIntentV3Schema,
  FilmIrV2Schema,
  EpisodeWordMapSchema,
  MotionLibraryV1BaseSchema,
  PhysicsBakeSpecV1Schema,
  SceneDocumentBaseSchema,
  SelectionDocumentSchema,
  StoryBriefV1Schema,
  StylePackManifestSchema,
  WorldKitV1Schema,
} from "../dist/index.js";

export function buildGeneratedJsonSchemas(): Record<string, unknown> {
  return {
    "brand-config.schema.json": z.toJSONSchema(BrandConfigSchema),
    "channel-brand.schema.json": z.toJSONSchema(ChannelBrandSchema),
    "scene-v1.schema.json": z.toJSONSchema(SceneDocumentBaseSchema),
    "story-brief-v1.schema.json": z.toJSONSchema(StoryBriefV1Schema),
    "film-intent-v2.schema.json": z.toJSONSchema(FilmIntentV2Schema),
    "film-intent-v3.schema.json": z.toJSONSchema(FilmIntentV3Schema, { io: "input" }),
    "film-ir-v2.schema.json": z.toJSONSchema(FilmIrV2Schema),
    "world-kit-v1.schema.json": z.toJSONSchema(WorldKitV1Schema),
    "motion-library-v1.schema.json": z.toJSONSchema(MotionLibraryV1BaseSchema),
    "physics-spec-v1.schema.json": z.toJSONSchema(PhysicsBakeSpecV1Schema),
    "word-map-v1.schema.json": z.toJSONSchema(EpisodeWordMapSchema),
    "style-pack.schema.json": z.toJSONSchema(StylePackManifestSchema),
    "selection-v1.schema.json": z.toJSONSchema(SelectionDocumentSchema),
    "active-context-v1.schema.json": z.toJSONSchema(ActiveContextSchema),
  };
}

const isDirectCli =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectCli) {
  const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const outDir = path.join(pkgRoot, "schemas");
  mkdirSync(outDir, { recursive: true });
  const schemas = buildGeneratedJsonSchemas();
  for (const [fileName, schemaObj] of Object.entries(schemas)) {
    writeFileSync(path.join(outDir, fileName), `${JSON.stringify(schemaObj, null, 2)}\n`, "utf8");
  }
  console.log(`[schema] Generated ${Object.keys(schemas).length} JSON Schemas in packages/schema/schemas/`);
}
