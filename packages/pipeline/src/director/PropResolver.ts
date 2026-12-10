import { type CatalogPropEntry, findCatalogProp, getAllAvailableCatalogProps } from "@mehan-studio/assets-core";
import type { PropSpec } from "@mehan-studio/schema";

/**
 * Resolve an intent prop ("Bowl of dough", "Rescue dog") to something the engine can draw.
 * A catalog entry is used only when it really matches; otherwise the prop asks the Sand3D
 * library for the noun, with a fallback that is at least the same kind of thing. Never a
 * random archetype: a bus in a battery film is worse than a plain box.
 */

export interface ResolvedProp {
  source: PropSpec["source"];
  /** Catalog entry whose size and sockets the layout uses (the match, or the fallback). */
  entry: CatalogPropEntry;
  exact: boolean;
  score: number;
  /** Real-world size class of the thing named (not of a stand-in shape). */
  sizeClass: "small" | "medium" | "tall";
}

const STOP = new Set(["a", "an", "the", "of", "with", "and", "on", "in", "for", "to", "small", "big", "large", "tiny", "old", "new", "single", "thin"]);

/** Generic shapes per size class, used when nothing in the catalog is the same kind of thing. */
const NEUTRAL_FALLBACK = { small: "parcel-box", medium: "wooden-crate", tall: "wooden-signpost" } as const;

function words(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/[\s-]+/)
    .filter((w) => w.length >= 2 && !STOP.has(w))
    .map((w) => (w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w));
}

export interface MatchContext {
  setting?: "indoor" | "outdoor" | "abstract";
  /** The world's place text; shared words nudge matching toward the right kind of set. */
  place?: string;
}

/**
 * Score how well a catalog entry names the same thing as the phrase (0 = unrelated).
 * English noun phrases: the head is the last noun ("maple leaf" → leaf), or X in "X of Y"
 * ("bag of flour" → bag, and flour must match too); "... with Z" is decoration.
 */
export function scoreCatalogMatch(entry: CatalogPropEntry, text: string, ctx: MatchContext = {}): number {
  const lower = text.toLowerCase().split(/\s+with\s+/)[0]!;
  const ofParts = lower.split(/\s+of\s+/);
  const headPhrase = words(ofParts[0]!);
  const complement = ofParts[1] ? words(ofParts[1]) : [];
  if (headPhrase.length === 0) return 0;
  const head = headPhrase[headPhrase.length - 1]!;
  const idParts = entry.id.split("-");
  const tags = (entry.tags ?? []).map((t) => t.toLowerCase());
  const titleWords = (entry.titleEn ?? "").toLowerCase().split(/[\s-]+/);
  const joined = headPhrase.join("");
  const hyphen = headPhrase.join("-");

  const exactName = entry.id === hyphen || tags.includes(joined) || tags.includes(hyphen);
  if (exactName && complement.length === 0) return 100;
  const named = (w: string) => idParts.includes(w) || titleWords.includes(w);
  let score = 0;
  if (exactName || named(head)) score += 40;
  else if (tags.includes(head)) score += 30;
  else if (head.length >= 4 && idParts.some((p) => p.length > head.length && p.endsWith(head))) score += 28; // workbench ⊃ bench
  for (const w of headPhrase.slice(0, -1)) if (named(w) || tags.includes(w)) score += 12;
  if (complement.length > 0) {
    const compHit = complement.some((w) => named(w) || tags.includes(w));
    score = compHit ? score + 18 : Math.min(score, 20);
  }
  if (score === 0) return 0;
  // Context: the right kind of object for the set.
  const outdoorKinds = entry.category === "street" || entry.category === "nature" || entry.category === "vehicle";
  if (ctx.setting === "indoor" && outdoorKinds && entry.category !== "nature") score -= 20;
  if (ctx.setting === "outdoor" && entry.category === "furniture" && !entry.sockets?.seat) score -= 10;
  if (ctx.place && words(ctx.place).some((w) => tags.includes(w))) score += 12;
  return Math.max(0, score);
}

export function findBestCatalogMatch(
  text: string,
  catalog: readonly CatalogPropEntry[] = getAllAvailableCatalogProps(),
  ctx: MatchContext = {},
): { entry: CatalogPropEntry; score: number } | null {
  let best: { entry: CatalogPropEntry; score: number } | null = null;
  for (const e of catalog) {
    if (e.stageRole === "vignette") continue;
    if (e.id.startsWith("alamehan")) continue; // characters are cast, never props
    const s = scoreCatalogMatch(e, text, ctx);
    if (s > (best?.score ?? 0)) best = { entry: e, score: s };
  }
  return best;
}

const STRONG = 40;
const SAME_KIND = 25;

export function resolveIntentProp(
  name: string,
  catalogId?: string,
  opts: { assetPolicy?: "local_only" | "smart_hybrid" | "custom_code"; catalog?: readonly CatalogPropEntry[]; context?: MatchContext } = {},
): ResolvedProp {
  if (catalogId) {
    const direct = findCatalogProp(catalogId);
    if (direct) return { source: { type: "catalog", assetId: direct.id }, entry: direct, exact: true, score: 100, sizeClass: entrySizeClass(direct) };
  }
  const best = findBestCatalogMatch(name, opts.catalog, opts.context);
  if (best && best.score >= STRONG) {
    return { source: { type: "catalog", assetId: best.entry.id }, entry: best.entry, exact: true, score: best.score, sizeClass: entrySizeClass(best.entry) };
  }
  // Same kind of thing (weaker match) or a neutral shape; the noun itself goes to Sand3D.
  const sizeClass = guessSizeClass(name);
  const fallbackId = best && best.score >= SAME_KIND ? best.entry.id : NEUTRAL_FALLBACK[sizeClass];
  const fallback = findCatalogProp(fallbackId) ?? findCatalogProp(NEUTRAL_FALLBACK.medium)!;
  // Search phrase with the head noun last ("Bowl of dough" → "dough bowl"), so asset search
  // and its relevance check agree on what the thing is; "... with Z" is decoration.
  const [headPart = name, complement = ""] = name.toLowerCase().split(/\s+with\s+/)[0]!.split(/\s+of\s+/);
  const query = [...words(complement), ...words(headPart)].join(" ") || name.toLowerCase();
  if (opts.assetPolicy === "local_only") {
    return { source: { type: "catalog", assetId: fallback.id }, entry: fallback, exact: false, score: best?.score ?? 0, sizeClass };
  }
  // The fetched model is scaled to the stand-in the shots were planned with.
  const fitMaxDimM = Math.round(Math.max(...fallback.dimensions) * 100) / 100;
  return { source: { type: "sand3d", query, fallbackAssetId: fallback.id, fitMaxDimM }, entry: fallback, exact: false, score: best?.score ?? 0, sizeClass };
}

const TALL_WORDS = /\b(tower|pole|post|tree|lighthouse|statue|column|mast|antenna|lamp ?post|streetlight)\b/i;
const SMALL_WORDS = /\b(stick|vial|cell|ion|leaf|coin|key|pen|cup|bottle|jar|phone|candle|book|card|ball|egg|seed|chip|battery|lens|molecule|atom|bubble|crystal|ring|feather|shell|stone|bowl|mug|plate|mirror|glass|watch|bag|toy|bulb|flask|beaker)\b/i;

export function guessSizeClass(name: string): "small" | "medium" | "tall" {
  if (TALL_WORDS.test(name)) return "tall";
  if (SMALL_WORDS.test(name)) return "small";
  return "medium";
}

export function entrySizeClass(e: CatalogPropEntry): "small" | "medium" | "tall" {
  if (e.dimensions[1] >= 2.2) return "tall";
  return isSmallEntry(e) ? "small" : "medium";
}

export function isSmallEntry(e: CatalogPropEntry): boolean {
  const [w, h, d] = e.dimensions;
  return w <= 0.6 && h <= 0.6 && d <= 0.6;
}

export function isCarrierEntry(e: CatalogPropEntry): boolean {
  return Boolean(e.sockets?.top_surface) && e.dimensions[1] >= 0.6 && e.dimensions[1] <= 1.1 && e.dimensions[0] >= 0.7;
}
