import type { CatalogPropEntry } from "@mehan-studio/assets-core";
import type { FilmIntentV2, FilmIntentV3, IntentWorld, SceneDocumentV1 } from "@mehan-studio/schema";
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
    intake = draftIntentFromIdea(req.idea ?? "", intakeOpts);
    if (!intake.ok || !intake.intent) return { ok: false, intake };
    intent = intake.intent;
  }
  intent = applyRequestOptions(intent!, req);
  const film = compileFilm(intent, {
    slug: req.slug,
    ...(req.styleId ? { preferredStyleId: req.styleId } : {}),
    ...(req.assetPolicy ? { assetPolicy: req.assetPolicy } : {}),
    ...(req.extraLocalCatalogProps?.length ? { extraLocalCatalogProps: req.extraLocalCatalogProps } : {}),
    ...(req.baseScene ? { baseScene: req.baseScene } : {}),
  });
  if (req.captionStyle) film.scene.captionStyle = req.captionStyle;
  if (source === "idea") film.report.warnings.unshift(draftNotice(intent.lang));
  return { ok: true, source, intake, film };
}

function applyRequestOptions(intent: FilmIntentV3, req: FilmRequest): FilmIntentV3 {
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

/** A complete intent from an idea alone: its sentences become the lines; the world is read from its words. */
export function draftIntentFromIdea(
  idea: string,
  opts: { lang?: "en" | "id"; aspect?: "16:9" | "9:16"; duration?: FilmIntentV2["duration"] } = {},
): IntentIntakeResult {
  const text = idea.trim() || "A surprising idea worth a short film.";
  const lines = text
    .split(/(?<=[.?!])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 14);
  const lang = opts.lang ?? (/\b(yang|dan|ini|itu|kenapa|bagaimana|dengan|untuk|adalah)\b/i.test(text) ? "id" : "en");
  const functions = ["establish", "explain", "reveal", "outro"] as const;
  const draft = {
    title: lines[0]!.slice(0, 140),
    lang,
    ...(opts.aspect ? { aspect: opts.aspect } : {}),
    ...(opts.duration ? { duration: opts.duration } : {}),
    world: inferWorldFromIdea(text),
    cast: [{ id: "guide", name: lang === "id" ? "Pemandu" : "Guide", look: "main" }],
    beats: lines.map((line, i) => ({
      narration: line,
      visual: line,
      function: lines.length === 1 ? "establish" : i === 0 ? "establish" : i === lines.length - 1 ? "outro" : functions[Math.min(2, i)],
      focus: i === 0 ? "guide" : "place",
    })),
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
  };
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
