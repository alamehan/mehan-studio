import { type CatalogPropEntry, getAllAvailableCatalogProps } from "@mehan-studio/assets-core";
import type { FilmIntentV2, FilmIntentV3, IntentWorld, SceneDocumentV1 } from "@mehan-studio/schema";
import type { MainCharacterRef } from "../director/DirectorBrain.js";
import { type IntentIntakeResult, intakeFilmIntent } from "../intent/FilmIntentIntake.js";
import { parseStoredFilmIntent } from "../intent/FilmIntentVersions.js";
import { type CompiledFilm, compileFilm } from "./FilmCompiler.js";

/**
 * The one film service both backends (local node and static web) and the CLI call. Every way of
 * making a film goes through the Film Compiler:
 * - a Film Intent (from an AI reply, pasted or by API key) is taken in and compiled;
 * - a plain idea with no AI becomes a draft intent (its sentences are the lines) and is compiled;
 * - re-building a film re-compiles its stored intent with the new options.
 */

export type FilmRequestDuration = FilmIntentV3["duration"];

export interface FilmRequest {
  slug: string;
  /** An AI reply or an intent object; taken in tolerantly. */
  intent?: unknown;
  /** The film's stored intent, when re-building it. */
  storedIntent?: unknown;
  /** A plain idea, when there is no intent. */
  idea?: string;
  lang?: "en" | "id";
  aspect?: FilmIntentV3["aspect"];
  duration?: FilmRequestDuration;
  styleId?: string;
  assetPolicy?: "local_only" | "smart_hybrid" | "custom_code";
  /** "object_only" stages no characters. */
  castMode?: "with_cast" | "object_only";
  captionStyle?: SceneDocumentV1["captionStyle"];
  extraLocalCatalogProps?: readonly CatalogPropEntry[];
  /** The film's previous scene, when re-building (its manual locks are reported). */
  baseScene?: SceneDocumentV1;
  /** The Owner's main character from the character library. */
  mainCharacter?: MainCharacterRef;
  /** The narrator's voice (e.g. `id-ID-ArdiNeural`); a re-build keeps the previous one. */
  narratorVoiceId?: string;
  /** A music pack id, or "none" for no music; omitted follows the story's mood. */
  musicPackId?: string;
  /** False turns the automatic sound effects off. */
  autoSfx?: boolean;
}

export type FilmRequestSource = "intent" | "stored_intent" | "idea";

export interface FilmResult {
  ok: true;
  source: FilmRequestSource;
  intake: IntentIntakeResult | null;
  film: CompiledFilm;
}

export interface FilmRefusal {
  ok: false;
  intake: IntentIntakeResult;
}

/** Build (or re-build) a film. A refusal carries the intake report and its repair prompt. */
export function buildFilm(req: FilmRequest): FilmResult | FilmRefusal {
  let intent: FilmIntentV3 | null = null;
  let intake: IntentIntakeResult | null = null;
  let source: FilmRequestSource;
  const intakeOpts = {
    ...(req.lang ? { lang: req.lang } : {}),
    ...(req.aspect && req.aspect !== "1:1" ? { aspect: req.aspect } : {}),
    ...(req.duration ? { duration: req.duration } : {}),
    ...(req.idea ? { idea: req.idea } : {}),
  };
  if (req.intent !== undefined && req.intent !== null && req.intent !== "") {
    source = "intent";
    intake = intakeFilmIntent(req.intent as string | object, intakeOpts);
    if (!intake.ok || !intake.intent) return { ok: false, intake };
    intent = intake.intent;
  } else if (parseStoredFilmIntent(req.storedIntent)) {
    source = "stored_intent";
    intent = parseStoredFilmIntent(req.storedIntent);
  } else {
    source = "idea";
    intake = draftIntentFromIdea(req.idea ?? "", { ...intakeOpts, ...(req.extraLocalCatalogProps?.length ? { catalog: req.extraLocalCatalogProps } : {}) });
    if (!intake.ok || !intake.intent) return { ok: false, intake };
    intent = intake.intent;
  }
  // An AI intent keeps its own aspect, length and language (the request only filled what it left
  // out, in the intake); a re-build or an idea draft takes the request's choices. Object-only is an
  // explicit choice and applies to every source.
  intent = applyRequestOptions(intent!, source === "intent" ? { castMode: req.castMode } : req);
  const film = compileFilm(intent, {
    slug: req.slug,
    ...(req.styleId ? { preferredStyleId: req.styleId } : {}),
    ...(req.assetPolicy ? { assetPolicy: req.assetPolicy } : {}),
    ...(req.extraLocalCatalogProps?.length ? { extraLocalCatalogProps: req.extraLocalCatalogProps } : {}),
    ...(req.baseScene ? { baseScene: req.baseScene } : {}),
    ...(req.mainCharacter ? { mainCharacter: req.mainCharacter } : {}),
  });
  if (req.captionStyle) film.scene.captionStyle = req.captionStyle;
  const narratorVoiceId = req.narratorVoiceId ?? req.baseScene?.narratorVoiceId;
  if (narratorVoiceId) film.scene.narratorVoiceId = narratorVoiceId;
  if (req.musicPackId) film.scene.music = { ...film.scene.music, stemPackId: req.musicPackId };
  if (req.autoSfx === false) film.scene.music = { ...film.scene.music, autoSfx: false };
  if (source === "idea") film.report.warnings.unshift(draftNotice(intent.lang));
  return { ok: true, source, intake, film };
}

function applyRequestOptions(intent: FilmIntentV3, req: Pick<FilmRequest, "aspect" | "duration" | "lang" | "castMode">): FilmIntentV3 {
  return {
    ...intent,
    ...(req.aspect && req.aspect !== "1:1" ? { aspect: req.aspect } : {}),
    ...(req.duration ? { duration: req.duration } : {}),
    ...(req.lang ? { lang: req.lang } : {}),
    ...(req.castMode === "object_only"
      ? {
          cast: [],
          beats: intent.beats.map((b) => ({
            ...b,
            speaker: "narrator",
            focus: b.focus && intent.cast.some((c) => c.id === b.focus) ? "place" : b.focus,
          })),
        }
      : {}),
  };
}

const draftNotice = (lang: "en" | "id") =>
  lang === "id"
    ? "Film ini draf dari ide saja (tanpa AI): narasinya kalimat idemu. Untuk film utuh, pakai prompt cerita dengan AI-mu."
    : "This film is a draft from the idea alone (no AI): its narration is your idea's sentences. For a full film, use the story prompt with your AI.";

// ───────────────────────── Draft intent from an idea ─────────────────────────

/** Whole words with their common endings (snowy, storms, raining, hujannya); never a word inside another. */
const has = (text: string, words: readonly string[]) =>
  words.some((w) => new RegExp(`\\b${w.trim()}(s|es|y|ing|ed|er|an|nya)?\\b`, "i").test(text));

/** Read a world from the idea's words (English and Indonesian); defaults are a calm, clear day. */
export function inferWorldFromIdea(idea: string): IntentWorld {
  const t = idea.toLowerCase();
  const weather: IntentWorld["weather"] = has(t, ["blizzard", "snow", "salju", "winter", "musim dingin", "glacier"])
    ? "snow"
    : has(t, ["storm", "thunder", "lightning", "badai", "petir", "hurricane", "topan"])
      ? "storm"
      : has(t, ["rain", "hujan", "monsoon", "flood", "banjir"])
        ? "rain"
        : has(t, ["fog", "mist", "kabut"])
          ? "fog"
          : has(t, ["autumn", "fall leaves", "musim gugur"])
            ? "autumn_leaves"
            : has(t, ["volcano", "gunung api", "lava", "fire", "forge", "kebakaran"])
              ? "embers"
              : has(t, ["cloudy", "overcast", "mendung"])
                ? "overcast"
                : "clear";
  const timeOfDay: IntentWorld["timeOfDay"] = has(t, ["night", "malam", "midnight", "tengah malam", "stars", "bintang"])
    ? "night"
    : has(t, ["dusk", "senja", "twilight"])
      ? "dusk"
      : has(t, ["sunset", "golden hour", "matahari terbenam"])
        ? "golden_hour"
        : has(t, ["dawn", "sunrise", "fajar", "subuh"])
          ? "dawn"
          : has(t, ["noon", "siang", "midday"])
            ? "noon"
            : has(t, ["morning", "pagi", "breakfast", "sarapan"])
              ? "morning"
              : "afternoon";
  const abstract = has(t, ["atom", "molecule", "molekul", "cell", "dna", "virus", "bacteria", "bakteri", "inside the", "di dalam tubuh", "quantum"]);
  const indoor = has(t, [
    "kitchen", "dapur", "room", "kamar", "ruang", "lab", "office", "kantor", "classroom", "kelas", "factory", "pabrik",
    "museum", "library", "perpustakaan", "house", "rumah", "bakery", "workshop", "bengkel", "studio", "inside",
  ]);
  const setting: IntentWorld["setting"] = abstract ? "abstract" : indoor ? "indoor" : "outdoor";
  const scale: IntentWorld["scale"] = abstract
    ? "macro"
    : has(t, ["planet", "earth", "bumi", "space", "luar angkasa", "orbit", "galaxy", "galaksi", "ocean", "samudra"])
      ? "vast"
      : has(t, ["mountain", "gunung", "valley", "lembah", "field", "ladang", "sawah", "forest", "hutan", "desert", "gurun", "coast", "pantai", "river", "sungai", "railway", "rel"])
        ? "landscape"
        : has(t, ["city", "kota", "street", "jalan", "village", "desa", "market", "pasar", "station", "stasiun", "harbour", "harbor", "pelabuhan"])
          ? "street"
          : has(t, ["table", "meja", "desk", "toy", "mainan", "tabletop"])
            ? "tabletop"
            : setting === "indoor"
              ? "room"
              : "landscape";
  const mood: IntentWorld["mood"] =
    weather === "storm" || has(t, ["war", "perang", "danger", "bahaya", "disaster", "bencana", "crash"])
      ? "tense"
      : has(t, ["mystery", "misteri", "secret", "rahasia", "ghost", "hantu"])
        ? "mysterious"
        : has(t, ["epic", "giant", "raksasa", "fastest", "tercepat", "biggest", "terbesar", "rocket", "roket"])
          ? "epic"
          : has(t, ["sad", "sedih", "lost", "hilang", "farewell"])
            ? "melancholy"
            : has(t, ["fun", "lucu", "funny", "game", "toy", "mainan"])
              ? "playful"
              : has(t, ["why", "how", "kenapa", "mengapa", "bagaimana", "wonder", "amazing"])
                ? "wonder"
                : "warm";
  const firstClause = idea.split(/[.?!\n]/)[0]!.trim().slice(0, 120) || "a place from the idea";
  return { place: firstClause, setting, scale, timeOfDay, weather, mood };
}

/** Places a line can move the film to (English and Indonesian), in priority order. */
const PLACES: ReadonlyArray<{ key: string; words: readonly string[]; setting: IntentWorld["setting"]; scale: IntentWorld["scale"] }> = [
  { key: "space", words: ["space", "orbit", "planet", "luar angkasa", "galaxy", "galaksi", "moon", "bulan"], setting: "outdoor", scale: "vast" },
  { key: "bedroom", words: ["bedroom", "kamar", "kamar tidur"], setting: "indoor", scale: "room" },
  { key: "kitchen", words: ["kitchen", "dapur", "bakery", "toko roti"], setting: "indoor", scale: "room" },
  { key: "office", words: ["office", "kantor", "studio"], setting: "indoor", scale: "room" },
  { key: "classroom", words: ["classroom", "kelas", "school", "sekolah"], setting: "indoor", scale: "room" },
  { key: "lab", words: ["lab", "laboratory", "laboratorium"], setting: "indoor", scale: "room" },
  { key: "factory", words: ["factory", "pabrik", "workshop", "bengkel", "museum", "station hall"], setting: "indoor", scale: "building" },
  { key: "coast", words: ["coast", "beach", "pantai", "harbor", "harbour", "pelabuhan", "lighthouse", "mercusuar", "sea", "laut", "ocean", "samudra"], setting: "outdoor", scale: "landscape" },
  { key: "park", words: ["park", "taman", "garden", "kebun"], setting: "outdoor", scale: "landscape" },
  { key: "lake", words: ["lake", "danau", "river", "sungai"], setting: "outdoor", scale: "landscape" },
  { key: "forest", words: ["forest", "hutan", "woods", "jungle", "rimba"], setting: "outdoor", scale: "landscape" },
  { key: "mountain", words: ["mountain", "gunung", "valley", "lembah", "hill", "bukit"], setting: "outdoor", scale: "landscape" },
  { key: "desert", words: ["desert", "gurun"], setting: "outdoor", scale: "landscape" },
  { key: "field", words: ["field", "ladang", "sawah", "farm", "pertanian"], setting: "outdoor", scale: "landscape" },
  { key: "railway", words: ["railway", "railroad", "rel kereta", "train track"], setting: "outdoor", scale: "landscape" },
  { key: "street", words: ["street", "road", "jalan", "halte", "bus stop", "city", "kota", "town", "market", "pasar", "station", "stasiun", "village", "desa"], setting: "outdoor", scale: "street" },
];

function placeOf(text: string): (typeof PLACES)[number] | null {
  return PLACES.find((p) => has(text, p.words)) ?? null;
}

const LINE_STOP = new Set(["the", "and", "with", "from", "into", "onto", "over", "under", "near", "dekat", "yang", "dengan", "untuk", "dari", "pada", "saat", "lalu", "then"]);

/**
 * Catalog models the idea names (by the head noun of their title, in English or Indonesian), the
 * Owner's own library first. The Director resolves each one exactly by its catalog id.
 */
export function catalogPropsInIdea(idea: string, catalog: readonly CatalogPropEntry[], max = 8): Array<{ id: string; name: string; catalogId: string }> {
  const text = idea.toLowerCase();
  const tokens = new Set(text.match(/[a-z\u00c0-\u024f]+/g) ?? []);
  const found = new Map<string, { id: string; name: string; catalogId: string; full: boolean; bank: boolean; at: number }>();
  for (const e of catalog) {
    const en = e.titleEn.toLowerCase().replace(/#\d+/g, "").trim();
    const idt = e.titleId.toLowerCase().replace(/#\d+/g, "").trim();
    const heads = [en.split(/\s+/).at(-1)!, idt.split(/\s+/)[0]!].filter((w) => w.length >= 3 && !LINE_STOP.has(w));
    for (const head of heads) {
      const hit = tokens.has(head) || tokens.has(`${head}s`) || tokens.has(`${head}es`);
      if (!hit) continue;
      const full = text.includes(en) || text.includes(idt);
      const bank = e.sourceOrigin === "local_bank";
      const prev = found.get(head);
      const better = !prev || (full && !prev.full) || (full === prev.full && bank && !prev.bank);
      if (better) found.set(head, { id: head.replace(/[^a-z0-9]+/g, "-"), name: head, catalogId: e.id, full, bank, at: text.search(new RegExp(`\\b${head}`)) });
    }
  }
  return [...found.values()]
    .sort((a, b) => a.at - b.at)
    .slice(0, max)
    .map(({ id, name, catalogId }) => ({ id, name, catalogId }));
}

/** Lines of an idea: its sentences, and a long sentence's clauses when they move to new places. */
function ideaLines(text: string): string[] {
  const sentences = text
    .split(/(?<=[.?!])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const s of sentences) {
    const clauses = s
      .split(/,\s*(?:lalu|kemudian|then|and then|dan)?\s*|;\s*|\s+(?:lalu|kemudian|then)\s+/i)
      .map((c) => c.trim())
      .filter((c) => c.length > 3);
    const places = new Set(clauses.map((c) => placeOf(c)?.key).filter(Boolean));
    if (clauses.length > 1 && places.size > 1) out.push(...clauses.map((c, i) => (i === clauses.length - 1 && /[.?!]$/.test(s) && !/[.?!]$/.test(c) ? `${c}${s.at(-1)}` : c)));
    else out.push(s);
  }
  return out.slice(0, 14);
}

/** A complete intent from an idea alone: its lines, the places they move through and the models they name. */
export function draftIntentFromIdea(
  idea: string,
  opts: {
    lang?: "en" | "id";
    aspect?: "16:9" | "9:16";
    duration?: FilmIntentV2["duration"];
    /** The Owner's library and other extra models, searched before the built-in catalog. */
    catalog?: readonly CatalogPropEntry[];
  } = {},
): IntentIntakeResult {
  const text = idea.trim() || "A surprising idea worth a short film.";
  const lines = ideaLines(text);
  const lang = opts.lang ?? (/\b(yang|dan|ini|itu|kenapa|bagaimana|dengan|untuk|adalah|seorang|lalu|di)\b/i.test(text) ? "id" : "en");
  // A question or an explainer is factual; anything else is a story (no sources to verify).
  const genre = /\?|\b(why|how|what|kenapa|mengapa|bagaimana|apa itu|fakta|facts?|history|sejarah)\b/i.test(text) ? "factual" : "fiction";

  // Locations: the idea's world first; a line naming a different place opens a new one.
  const global = inferWorldFromIdea(text);
  const locations: Array<IntentWorld & { id: string }> = [];
  const lineLocation: string[] = [];
  let currentKey: string | null = null;
  lines.forEach((line, i) => {
    const place = placeOf(line);
    if (i === 0 || (place && place.key !== currentKey && locations.length < 12)) {
      const w = inferWorldFromIdea(line);
      locations.push({
        id: `${place?.key ?? "place"}-${locations.length + 1}`,
        place: line.replace(/[.?!]+$/, "").slice(0, 120),
        setting: place?.setting ?? global.setting,
        scale: place?.scale ?? global.scale,
        timeOfDay: w.timeOfDay !== "afternoon" ? w.timeOfDay : global.timeOfDay,
        weather: w.weather !== "clear" ? w.weather : global.weather,
        mood: w.mood !== "warm" ? w.mood : global.mood,
      });
      currentKey = place?.key ?? null;
    }
    lineLocation.push(locations.at(-1)!.id);
  });

  const props = catalogPropsInIdea(text, [...(opts.catalog ?? []), ...getAllAvailableCatalogProps()]);
  const functions = ["establish", "explain", "reveal", "outro"] as const;
  const draft = {
    schema: "mehan.film_intent/v3",
    title: lines[0]!.replace(/[,;]+$/, "").slice(0, 140),
    lang,
    genre,
    ...(opts.aspect ? { aspect: opts.aspect } : {}),
    ...(opts.duration ? { duration: opts.duration } : {}),
    locations,
    cast: [{ id: "guide", name: lang === "id" ? "Pemandu" : "Guide", look: "main" }],
    props: props.map((p, i) => ({ ...p, importance: i === 0 ? "hero" : "support" })),
    beats: lines.map((line, i) => {
      const named = props.find((p) => has(line, [p.name]));
      return {
        narration: line,
        visual: line,
        function: lines.length === 1 ? "establish" : i === 0 ? "establish" : i === lines.length - 1 ? "outro" : functions[Math.min(2, i)],
        focus: named ? named.id : i === 0 ? "guide" : "place",
        ...(i === 0 || lineLocation[i] !== lineLocation[i - 1] ? { location: lineLocation[i] } : {}),
      };
    }),
  };
  return intakeFilmIntent(draft, { lang, ...(opts.aspect ? { aspect: opts.aspect } : {}), ...(opts.duration ? { duration: opts.duration } : {}), idea: text });
}

// ───────────────────────── Request bodies (both backends) ─────────────────────────

const pick = <V extends string>(v: unknown, allowed: readonly V[]): V | undefined =>
  typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as V) : undefined;

/**
 * Film options from an RPC body. Reads the intent names (lang, aspect, duration) and the older
 * Studio names (episodeLang, canvasFormat, durationTarget) alike.
 */
export function filmOptionsFromBody(body: Record<string, unknown>): Omit<FilmRequest, "slug" | "intent" | "storedIntent" | "idea"> {
  const lang = pick(body.lang ?? body.episodeLang, ["en", "id"] as const);
  const aspect = pick(body.aspect ?? body.canvasFormat, ["16:9", "9:16", "1:1"] as const);
  const duration = pick(body.duration ?? body.durationTarget, ["test8s", "short15s", "standard", "full60s"] as const);
  const assetPolicy = pick(body.assetPolicy, ["local_only", "smart_hybrid", "custom_code"] as const);
  const captionStyle = pick(body.captionStyle, ["auto", "cinema_clean", "karaoke_pill", "none"] as const);
  const styleId = typeof body.styleId === "string" && /^[a-z0-9-]+$/.test(body.styleId) ? body.styleId : undefined;
  return {
    ...(lang ? { lang } : {}),
    ...(aspect ? { aspect } : {}),
    ...(duration ? { duration } : {}),
    ...(assetPolicy ? { assetPolicy } : {}),
    ...(captionStyle ? { captionStyle } : {}),
    ...(styleId ? { styleId } : {}),
    ...(body.castMode === "object_only" ? { castMode: "object_only" as const } : {}),
    ...(mainCharacterFromBody(body.mainCharacter) ?? {}),
    ...(typeof body.musicPackId === "string" && /^[a-z0-9-]{2,60}$/.test(body.musicPackId) ? { musicPackId: body.musicPackId } : {}),
    ...(body.autoSfx === false ? { autoSfx: false } : {}),
    ...(typeof body.narratorVoiceId === "string" && /^[A-Za-z0-9_-]{2,60}$/.test(body.narratorVoiceId) ? { narratorVoiceId: body.narratorVoiceId } : {}),
  };
}

/** A main-character choice from the UI, validated (ids only; anything else is dropped). */
function mainCharacterFromBody(raw: unknown): { mainCharacter: MainCharacterRef } | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const characterId = typeof r.characterId === "string" && /^[a-z0-9-]{1,80}$/.test(r.characterId) ? r.characterId : undefined;
  const version = typeof r.version === "string" && /^[A-Za-z0-9._-]{1,40}$/.test(r.version) ? r.version : undefined;
  if (!characterId || !version) return undefined;
  const assetId = typeof r.assetId === "string" && /^[A-Za-z0-9._-]{1,120}$/.test(r.assetId) ? r.assetId : undefined;
  return { mainCharacter: { characterId, version, ...(assetId ? { assetId } : {}) } };
}

/** What the UI shows about an intake (no intent body). */
export function intakeReportOf(intake: IntentIntakeResult | null) {
  if (!intake) return null;
  return {
    source: intake.source,
    fixes: intake.fixes,
    ambiguities: intake.ambiguities,
    errors: intake.errors,
    needsRepair: intake.needsRepair,
    repairPrompt: intake.repairPrompt,
  };
}

/** A URL-safe slug from a film title. */
export function slugFromTitle(title: string): string {
  return (
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "film"
  );
}
