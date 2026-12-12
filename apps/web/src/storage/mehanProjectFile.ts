/**
 * `.mehan` project file — one portable file per film.
 *
 * Moves a film between devices (laptop → phone → desktop) or into a private GitHub repo
 * without any server. The file is gzip-compressed JSON written with the browser's native
 * `CompressionStream`, so no extra dependency ships. Plain (uncompressed) JSON is accepted
 * on import as well, so a hand-edited or AI-written envelope still loads.
 */

export const MEHAN_PROJECT_FORMAT = "mehan-project";
export const MEHAN_PROJECT_VERSION = 1;
export const MEHAN_PROJECT_EXTENSION = ".mehan";
/** Hard ceiling against accidental or hostile oversized imports (decompressed bytes). */
export const MEHAN_PROJECT_MAX_BYTES = 512 * 1024 * 1024;

export interface MehanProjectAsset {
  id: string;
  entry: unknown;
  glbBase64: string;
  authoringSpec?: Record<string, unknown>;
}

export interface MehanProjectEpisode {
  slug: string;
  /** Undo history; the scene at `cursor - 1` is the current one. */
  history: unknown[];
  cursor: number;
  storyBrief?: unknown;
  worldKit?: unknown;
  /** The Film Intent the film was built from (`mehan.film_intent/v2`), when there is one. */
  filmIntent?: unknown;
}

export interface MehanProjectFileV1 {
  format: typeof MEHAN_PROJECT_FORMAT;
  version: typeof MEHAN_PROJECT_VERSION;
  exportedAt: string;
  episode: MehanProjectEpisode;
  /** Custom assets (from the local asset bank) that this film references. */
  assets: MehanProjectAsset[];
  /** Custom motion libraries available when the film was exported. */
  motionLibraries: unknown[];
  /** The film's made voices (sent to the PC for a Final render, so it speaks exactly as previewed). */
  voices?: MehanProjectVoice[];
}

interface MehanProjectVoice {
  beatId: string;
  rawScript: string;
  voiceId: string;
  wavBase64: string;
  words: { text: string; startSec: number; endSec: number }[];
}

export class MehanProjectFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MehanProjectFileError";
  }
}

async function pipeThrough(bytes: Uint8Array, stream: GenericTransformStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream as unknown as TransformStream<Uint8Array, Uint8Array>);
  const reader = out.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MEHAN_PROJECT_MAX_BYTES) {
      await reader.cancel();
      throw new MehanProjectFileError("Project file is larger than the 512 MB limit.");
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return merged;
}

/** Collect the ids of custom assets that appear anywhere in the film's documents. */
export function collectReferencedAssetIds(episode: MehanProjectEpisode, knownAssetIds: Iterable<string>): string[] {
  const haystack = JSON.stringify([episode.history[episode.cursor - 1], episode.storyBrief, episode.worldKit]);
  const out: string[] = [];
  for (const id of knownAssetIds) {
    if (id && haystack.includes(JSON.stringify(id))) out.push(id);
  }
  return out;
}

export async function encodeMehanProject(project: MehanProjectFileV1): Promise<Uint8Array> {
  const json = new TextEncoder().encode(JSON.stringify(project));
  if (typeof CompressionStream === "undefined") return json;
  return pipeThrough(json, new CompressionStream("gzip"));
}

/** Parse and structurally validate a `.mehan` file. Content schemas are checked by the importer. */
export async function decodeMehanProject(bytes: Uint8Array): Promise<MehanProjectFileV1> {
  const isGzip = bytes.byteLength >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  let raw: Uint8Array = bytes;
  if (isGzip) {
    if (typeof DecompressionStream === "undefined") {
      throw new MehanProjectFileError("This browser cannot decompress project files. Update the browser and retry.");
    }
    try {
      raw = await pipeThrough(bytes, new DecompressionStream("gzip"));
    } catch (err) {
      if (err instanceof MehanProjectFileError) throw err;
      throw new MehanProjectFileError("Project file is damaged (decompression failed).");
    }
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    throw new MehanProjectFileError("Not a Mehan project file (content is not valid JSON).");
  }
  const p = parsed as Partial<MehanProjectFileV1> | null;
  if (!p || p.format !== MEHAN_PROJECT_FORMAT) {
    throw new MehanProjectFileError("Not a Mehan project file (missing format marker).");
  }
  if (typeof p.version !== "number" || p.version > MEHAN_PROJECT_VERSION) {
    throw new MehanProjectFileError(
      `Project file version ${String(p.version)} is newer than this Studio supports (${MEHAN_PROJECT_VERSION}). Reload to update Studio.`,
    );
  }
  const ep = p.episode;
  if (!ep || typeof ep.slug !== "string" || !Array.isArray(ep.history) || ep.history.length === 0) {
    throw new MehanProjectFileError("Project file has no film inside.");
  }
  const cursor = Number.isInteger(ep.cursor) && ep.cursor >= 1 && ep.cursor <= ep.history.length ? ep.cursor : ep.history.length;
  const assets = Array.isArray(p.assets)
    ? p.assets.filter((a): a is MehanProjectAsset => Boolean(a && typeof a.id === "string" && typeof a.glbBase64 === "string"))
    : [];
  return {
    format: MEHAN_PROJECT_FORMAT,
    version: MEHAN_PROJECT_VERSION,
    exportedAt: typeof p.exportedAt === "string" ? p.exportedAt : new Date().toISOString(),
    episode: { slug: ep.slug, history: ep.history, cursor, storyBrief: ep.storyBrief, worldKit: ep.worldKit, filmIntent: ep.filmIntent },
    assets,
    motionLibraries: Array.isArray(p.motionLibraries) ? p.motionLibraries : [],
  };
}

/** Pick a free slug: `name`, `name-2`, `name-3`, … */
export function uniqueSlug(desired: string, taken: (slug: string) => boolean): string {
  const base =
    desired
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "imported-film";
  if (!taken(base)) return base;
  for (let i = 2; ; i += 1) {
    const candidate = `${base}-${i}`;
    if (!taken(candidate)) return candidate;
  }
}
