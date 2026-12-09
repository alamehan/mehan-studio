import {
  type MotionClipSpec,
  MotionClipSpecSchema,
  type MotionLibraryV1,
  MotionLibraryV1Schema,
} from "@mehan-studio/schema";
import { z } from "zod";
import { extractJsonFromAiReply } from "../foundry/AuthoringCompiler.js";

export const MotionBankManifestSchema = z.object({
  schemaVersion: z.literal(1),
  libraries: z
    .array(
      z.object({
        id: z.string().min(1),
        titleEn: z.string().min(1),
        titleId: z.string().min(1),
        fileName: z.string().regex(/^libraries\/[a-z0-9-]+\.json$/),
        clipCount: z.number().int().positive(),
        savedAtIso: z.string().min(1),
      }),
    )
    .default([]),
});

export type MotionBankManifestEntry = z.infer<typeof MotionBankManifestSchema>["libraries"][number];
export type MotionBankManifest = z.infer<typeof MotionBankManifestSchema>;

export function sanitizeMotionLibraryId(raw: string): string {
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56);
  return clean || "custom-motion-library";
}

/**
 * Parses either a raw `mehan.motion-library/v1` JSON object, an array of `MotionLibraryV1`,
 * a single `MotionClipSpec` (auto-wrapped into a 1-clip library), or a full AI Markdown reply
 * containing a fenced ```` ```json ```` block into validated `MotionLibraryV1[]`.
 */
export function parseMotionLibraryPayload(rawInput: string | unknown): MotionLibraryV1[] {
  const parsed = typeof rawInput === "string" ? extractJsonFromAiReply(rawInput) : rawInput;
  const items = Array.isArray(parsed) ? parsed : [parsed];
  const out: MotionLibraryV1[] = [];

  for (const item of items) {
    if (!item || typeof item !== "object") {
      throw new Error("Expected a mehan.motion-library/v1 JSON object.");
    }
    const obj = item as Record<string, unknown>;
    if (obj.kind === "mehan.motion-library/v1") {
      const lib = MotionLibraryV1Schema.parse(obj);
      out.push({
        ...lib,
        id: sanitizeMotionLibraryId(lib.id),
      });
    } else if (Array.isArray(obj.tracks) && typeof obj.id === "string") {
      const clip: MotionClipSpec = MotionClipSpecSchema.parse(obj);
      const libId = sanitizeMotionLibraryId(`${clip.id}-library`);
      out.push(
        MotionLibraryV1Schema.parse({
          kind: "mehan.motion-library/v1",
          id: libId,
          titleEn: clip.titleEn,
          titleId: clip.titleId,
          clips: [clip],
        }),
      );
    } else {
      throw new Error('Expected kind: "mehan.motion-library/v1" with a non-empty clips array.');
    }
  }
  if (out.length === 0) {
    throw new Error("Expected at least one motion library.");
  }
  return out;
}

/**
 * Inspects a parsed JSON object (from `+ Import AI Asset`) to classify whether it is:
 * - `"motion_library"`: `kind === "mehan.motion-library/v1"` (or single clip with `tracks` + `scope`)
 * - `"foundry_patch"`: `kind === "mehan.foundry-patch/v1"`
 * - `"foundry_asset"`: Authoring JSON (`humanoidRig` / `rootNodes`) or Strict `DeclarativeFoundrySpec`
 */
export function classifyExternalAiJsonPayload(
  rawParsed: unknown,
): "motion_library" | "foundry_patch" | "foundry_asset" {
  const first = Array.isArray(rawParsed) ? rawParsed[0] : rawParsed;
  if (first && typeof first === "object") {
    const rec = first as Record<string, unknown>;
    if (rec.kind === "mehan.motion-library/v1") return "motion_library";
    if (rec.kind === "mehan.foundry-patch/v1") return "foundry_patch";
    if (Array.isArray(rec.tracks) && typeof rec.scope === "string") return "motion_library";
  }
  return "foundry_asset";
}
