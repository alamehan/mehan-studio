import { recipeById } from "../director/Cinematography.js";
import {
  FILM_INTENT_V3_SCHEMA_ID,
  type FilmIntentV2,
  type FilmIntentV3,
  FilmIntentV3Schema,
  IntentAccessorySchema,
  IntentAspectSchema,
  IntentBeatFunctionSchema,
  IntentCastLookV3Schema,
  IntentCrowdSchema,
  IntentCrowdSpeciesSchema,
  IntentDurationSchema,
  IntentEnergySchema,
  IntentGenreSchema,
  IntentHudKindSchema,
  IntentMoodSchema,
  IntentPropImportanceSchema,
  IntentScaleSchema,
  IntentSettingSchema,
  IntentTimeOfDaySchema,
  IntentWeatherSchema,
  StoryBriefV1Schema,
} from "@mehan-studio/schema";
import { storyBriefToIntent } from "./FilmIntentCompat.js";
import { buildIntentRepairPrompt } from "./FilmIntentPrompts.js";
import {
  normalizeSmartQuotesAndInnerQuotes,
  repairTrailingCommasAndTruncation,
  stripMarkdownAndProse,
} from "./JsonReplyRepair.js";

/**
 * Tolerant Film Intent intake: accepts what any chat AI, API model or agent actually returns
 * (a v3 intent with locations, a v2 intent with one world, or a v1 Story Brief) and turns it into
 * a valid `mehan.film_intent/v3`, reporting every automatic fix. A repair
 * prompt is produced only when meaning is missing (no spoken lines, no place), never for
 * formatting slips.
 */

export interface IntentIntakeFix {
  path: string;
  message: string;
}

export interface IntentIntakeResult {
  ok: boolean;
  intent: FilmIntentV3 | null;
  source: "film_intent_v3" | "film_intent_v2" | "story_brief_v1" | "unknown";
  fixes: IntentIntakeFix[];
  /** Meaning the AI left out; the intent is still usable when `ok`, but a repair is suggested. */
  ambiguities: string[];
  errors: string[];
  needsRepair: boolean;
  repairPrompt: string | null;
}

export interface IntentIntakeOptions {
  lang?: "en" | "id";
  aspect?: "16:9" | "9:16" | "1:1";
  duration?: FilmIntentV2["duration"];
  /** The user's original idea, used when the reply forgot a title or place. */
  idea?: string;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);
const normKey = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, "");

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = dp[0]!;
    dp[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const tmp = dp[j]!;
      dp[j] = Math.min(dp[j]! + 1, dp[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length]!;
}

/** Synonyms per enum (normalised keys → canonical value). Both English and Indonesian. */
const SYNONYMS: Record<string, Record<string, string>> = {
  transition: {
    hardcut: "cut", straightcut: "cut", potong: "cut",
    whippan: "whip", swish: "whip", swishpan: "whip", sapuan: "whip",
    whiteflash: "flash", flashcut: "flash", kilat: "flash",
    matchcut: "match", cocok: "match",
    timejump: "time", timecut: "time", lompatwaktu: "time", waktu: "time",
  },
  setting: {
    interior: "indoor", inside: "indoor", indoors: "indoor", dalamruangan: "indoor", dalam: "indoor", ruangan: "indoor",
    exterior: "outdoor", outside: "outdoor", outdoors: "outdoor", luarruangan: "outdoor", luar: "outdoor", alamterbuka: "outdoor",
    studio: "abstract", void: "abstract", diagram: "abstract", abstrak: "abstract", infographic: "abstract", cyclorama: "abstract",
    underwater: "underwater", undersea: "underwater", seabed: "underwater", seafloor: "underwater", ocean: "underwater", bawahlaut: "underwater", bawahair: "underwater", dasarlaut: "underwater",
    space: "space", outerspace: "space", orbit: "space", cosmos: "space", luarangkasa: "space", angkasa: "space", antariksa: "space",
    micro: "micro", microscopic: "micro", insect: "micro", tiny: "micro", mikro: "micro", mikroskopis: "micro",
  },
  scale: {
    micro: "macro", microscopic: "macro", closeup: "macro", tiny: "macro", mikro: "macro", insect: "macro",
    table: "tabletop", desk: "tabletop", miniature: "tabletop", meja: "tabletop",
    house: "room", interior: "room", kamar: "room", ruangan: "room", small: "room",
    hall: "building", factory: "building", warehouse: "building", gedung: "building", pabrik: "building",
    city: "street", town: "street", jalan: "street", kota: "street", neighborhood: "street",
    village: "village", hamlet: "village", desa: "village", kampung: "village", dusun: "village",
    valley: "valley", canyon: "valley", lembah: "valley", ngarai: "valley",
    field: "landscape", countryside: "landscape", mountain: "landscape", outdoor: "landscape", large: "landscape", pemandangan: "landscape",
    huge: "vast", epic: "vast", sky: "vast", luas: "vast", enormous: "vast",
    planet: "planet", planetary: "planet", global: "planet", world: "planet", orbit: "planet", space: "planet", bumi: "planet",
  },
  timeOfDay: {
    sunrise: "dawn", fajar: "dawn", subuh: "dawn", earlymorning: "dawn",
    pagi: "morning", am: "morning",
    midday: "noon", siang: "noon", day: "noon", daytime: "noon", daylight: "noon",
    sore: "afternoon", pm: "afternoon",
    sunset: "golden_hour", golden: "golden_hour", goldenhour: "golden_hour", magichour: "golden_hour",
    twilight: "dusk", evening: "dusk", senja: "dusk", magrib: "dusk", maghrib: "dusk",
    malam: "night", midnight: "night", nighttime: "night", latenight: "night",
  },
  weather: {
    sunny: "clear", cerah: "clear", none: "clear", clearsky: "clear", fine: "clear",
    cloudy: "overcast", mendung: "overcast", grey: "overcast", gray: "overcast", berawan: "overcast",
    rainy: "rain", hujan: "rain", drizzle: "rain", gerimis: "rain", drizzlerain: "rain", wet: "rain",
    thunder: "storm", thunderstorm: "storm", badai: "storm", stormy: "storm", hurricane: "storm", lightning: "storm", petir: "storm",
    blizzard: "blizzard", whiteout: "blizzard", badaisalju: "blizzard", snowstorm: "blizzard",
    heat: "heat", hot: "heat", heatwave: "heat", scorching: "heat", panas: "heat", terik: "heat", gerah: "heat",
    wind: "autumn_leaves", windy: "autumn_leaves", angin: "autumn_leaves", berangin: "autumn_leaves",
    snowy: "snow", salju: "snow", snowfall: "snow",
    mist: "fog", misty: "fog", foggy: "fog", kabut: "fog", haze: "fog", hazy: "fog",
    leaves: "autumn_leaves", fall: "autumn_leaves", autumn: "autumn_leaves", gugur: "autumn_leaves", fallingleaves: "autumn_leaves",
    fire: "embers", sparks: "embers", ash: "embers", bara: "embers", ember: "embers",
  },
  mood: {
    cozy: "warm", hangat: "warm", friendly: "warm", homely: "warm", happy: "warm",
    peaceful: "calm", serene: "calm", tenang: "calm", relaxed: "calm", quiet: "calm",
    fun: "playful", funny: "playful", lucu: "playful", whimsical: "playful", comedic: "playful", cheerful: "playful", ceria: "playful",
    awe: "wonder", curious: "wonder", magical: "wonder", amazing: "wonder", kagum: "wonder", inspiring: "wonder",
    suspense: "tense", tegang: "tense", dramatic: "tense", urgent: "tense", danger: "tense", thriller: "tense",
    mystery: "mysterious", spooky: "mysterious", dark: "mysterious", misterius: "mysterious", eerie: "mysterious", moody: "mysterious",
    heroic: "epic", grand: "epic", majestic: "epic", cinematic: "epic", megah: "epic",
    sad: "melancholy", sedih: "melancholy", nostalgic: "melancholy", bittersweet: "melancholy",
    scientific: "clinical", technical: "clinical", neutral: "clinical", clean: "clinical", ilmiah: "clinical",
  },
  duration: {
    test: "test8s", "8s": "test8s", "8": "test8s",
    short: "short15s", "15s": "short15s", "15": "short15s", singkat: "short15s", pendek: "short15s",
    medium: "standard", "30s": "standard", "45s": "standard", normal: "standard", sedang: "standard",
    full: "full60s", long: "full60s", "60s": "full60s", "1minute": "full60s", oneminute: "full60s", panjang: "full60s", "1menit": "full60s",
  },
  aspect: {
    landscape: "16:9", horizontal: "16:9", "169": "16:9", "16x9": "16:9", youtube: "16:9", wide: "16:9", widescreen: "16:9",
    portrait: "9:16", vertical: "9:16", "916": "9:16", "9x16": "9:16", shorts: "9:16", tiktok: "9:16", reels: "9:16",
    square: "1:1", "11": "1:1", "1x1": "1:1", instagram: "1:1", persegi: "1:1",
  },
  lang: { english: "en", inggris: "en", enus: "en", engb: "en", indonesian: "id", indonesia: "id", bahasaindonesia: "id", idid: "id", bahasa: "id" },
  genre: {
    fact: "factual", explainer: "factual", education: "factual", educational: "factual", edukasi: "factual", documentary: "factual", science: "factual",
    story: "fiction", fiksi: "fiction", narrative: "fiction", cerita: "fiction",
    ad: "promo", advert: "promo", advertisement: "promo", marketing: "promo", iklan: "promo", commercial: "promo",
    simulation: "simulation_take", simulasi: "simulation_take",
  },
  function: {
    intro: "establish", opening: "establish", hook: "establish", setup: "establish", establishing: "establish", pembuka: "establish",
    meet: "introduce", character: "introduce", introduction: "introduce", perkenalan: "introduce",
    explanation: "explain", describe: "explain", teach: "explain", how: "explain", why: "explain", penjelasan: "explain",
    twist: "reveal", surprise: "reveal", payoff: "reveal", show: "reveal", answer: "reveal",
    closeup: "insert", detail: "insert", cutaway: "insert",
    xray: "xray", internal: "xray", inside: "xray", insideview: "xray", crosssection: "xray",
    versus: "compare", vs: "compare", comparison: "compare", perbandingan: "compare",
    chase: "action", move: "action", demonstrate: "action", demonstration: "action", montage: "action",
    reaction: "react", emotion: "react", respond: "react",
    peak: "climax", finale: "climax", bigmoment: "climax", puncak: "climax",
    ending: "outro", conclusion: "outro", cta: "outro", end: "outro", closing: "outro", penutup: "outro", summary: "outro",
  },
  energy: { calm: "low", slow: "low", rendah: "low", soft: "low", normal: "medium", mid: "medium", sedang: "medium", moderate: "medium", fast: "high", intense: "high", tinggi: "high", energetic: "high" },
  hud: {
    number: "counter", stat: "counter", count: "counter", statistic: "counter", angka: "counter",
    meter: "gauge", percentage: "gauge", percent: "gauge", progress: "gauge",
    vs: "versus", comparison: "versus", compare: "versus",
    text: "label", title: "label", caption: "label", callout: "label",
    map: "progress_map", race: "progress_map", route: "progress_map", journey: "progress_map",
    no: "none", off: "none",
  },
  look: {
    hero: "main", protagonist: "main", lead: "main", utama: "main", maincharacter: "main", alamehan_main: "main",
    npc: "alamehan_npc", side: "alamehan_npc", support: "alamehan_npc", supporting: "alamehan_npc", extra: "alamehan_npc", background: "alamehan_npc",
    custom: "custom_glb", glb: "custom_glb", model: "custom_glb",
  },
  accessory: {
    hat: "cap", baseballcap: "cap", spectacles: "glasses", eyeglasses: "glasses", necktie: "tie", bandana: "headband", kacamata: "glasses", topi: "cap", dasi: "tie",
    helmet: "helmet", hardhat: "hardhat", safetyhelmet: "hardhat", helm: "helmet", helmproyek: "hardhat",
    mustache: "moustache", kumis: "moustache", janggut: "beard", jenggot: "beard",
    tophat: "top_hat", topitinggi: "top_hat", strawhat: "straw_hat", topijerami: "straw_hat", caping: "straw_hat",
    tiara: "crown", mahkota: "crown", chefhat: "chef_hat", topikoki: "chef_hat", toque: "chef_hat",
    spacehelmet: "space_helmet", helmastronot: "space_helmet", syal: "scarf", muffler: "scarf",
  },
  species: {
    people: "person", persons: "person", human: "person", humans: "person", man: "person", woman: "person", men: "person", women: "person", orang: "person", manusia: "person",
    dogs: "dog", anjing: "dog", wolf: "dog", cats: "cat", kucing: "cat", horses: "horse", kuda: "horse", cows: "cow", cattle: "cow", sapi: "cow",
    sheep: "sheep", domba: "sheep", goat: "sheep", kambing: "sheep", pigs: "pig", babi: "pig", reindeer: "deer", rusa: "deer",
    elephants: "elephant", gajah: "elephant", mammoths: "mammoth", mamut: "mammoth", camels: "camel", unta: "camel", bears: "bear", beruang: "bear",
    rabbits: "rabbit", kelinci: "rabbit", hen: "chicken", chickens: "chicken", ayam: "chicken", birds: "bird", burung: "bird", eagles: "eagle", elang: "eagle",
    ducks: "duck", bebek: "duck", penguins: "penguin", pinguin: "penguin", fishes: "fish", ikan: "fish", sharks: "shark", hiu: "shark",
    ants: "ant", semut: "ant", bees: "bee", lebah: "bee", butterflies: "butterfly", kupukupu: "butterfly",
  },
  formation: { group: "cluster", crowd: "cluster", queue: "line", row: "rows", grid: "rows", circle: "ring", around: "ring", random: "scatter", spread: "scatter", marching: "march", flock: "swarm", school: "swarm", baris: "rows", lingkaran: "ring", acak: "scatter" },
  activity: {
    standing: "idle", stand: "idle", rest: "idle", watching: "idle", diam: "idle", berdiri: "idle",
    walking: "walk", marching: "walk", moving: "walk", migrating: "walk", berjalan: "walk",
    working: "work", building: "work", digging: "work", bekerja: "work",
    cheering: "cheer", celebrating: "cheer", bersorak: "cheer",
    grazing: "graze", eating: "graze", feeding: "graze", merumput: "graze",
    flying: "fly", terbang: "fly", swimming: "swim", berenang: "swim",
  },
  event: {
    falls: "fall", falling: "fall", drop: "fall", drops: "fall", jatuh: "fall",
    topples: "topple", tipover: "topple", knockover: "topple", roboh: "topple", terguling: "topple", tumbang: "topple",
    bounces: "bounce", bouncing: "bounce", memantul: "bounce",
    shatters: "shatter", smash: "shatter", breaks: "shatter", burst: "shatter", pecah: "shatter", hancur: "shatter",
  },
  importance: {
    main: "hero", key: "hero", primary: "hero", star: "hero", utama: "hero",
    secondary: "support", supporting: "support", pendukung: "support",
    background: "dressing", decor: "dressing", decoration: "dressing", set: "dressing", dekorasi: "dressing",
  },
};

const ENUMS: Record<string, readonly string[]> = {
  setting: IntentSettingSchema.options,
  scale: IntentScaleSchema.options,
  timeOfDay: IntentTimeOfDaySchema.options,
  weather: IntentWeatherSchema.options,
  mood: IntentMoodSchema.options,
  duration: IntentDurationSchema.options,
  aspect: IntentAspectSchema.options,
  lang: ["en", "id"],
  genre: IntentGenreSchema.options,
  function: IntentBeatFunctionSchema.options,
  energy: IntentEnergySchema.options,
  hud: IntentHudKindSchema.options,
  look: IntentCastLookV3Schema.options,
  accessory: IntentAccessorySchema.options,
  importance: IntentPropImportanceSchema.options,
  species: IntentCrowdSpeciesSchema.options,
  formation: IntentCrowdSchema.shape.formation.unwrap().options,
  activity: IntentCrowdSchema.shape.activity.unwrap().options,
  event: ["fall", "topple", "bounce", "shatter"],
  transition: ["cut", "whip", "flash", "match", "time"],
};

/** Match a free value to an enum: exact, synonym, prefix/contains, then edit distance ≤ 2. */
export function matchIntentEnum(kind: keyof typeof ENUMS | string, raw: unknown): string | null {
  const options = ENUMS[kind];
  if (!options || raw === undefined || raw === null) return null;
  if (typeof raw === "number" && kind === "duration") {
    return raw <= 10 ? "test8s" : raw <= 20 ? "short15s" : raw <= 45 ? "standard" : "full60s";
  }
  const text = String(raw).trim();
  if (!text) return null;
  if (options.includes(text)) return text;
  const n = normKey(text);
  const byNorm = options.find((o) => normKey(o) === n);
  if (byNorm) return byNorm;
  const syn = SYNONYMS[kind]?.[n];
  if (syn) return syn;
  if (kind === "duration") {
    const secs = /(\d+)\s*(s|sec|second|detik)?/i.exec(text);
    if (secs) return matchIntentEnum("duration", Number(secs[1]));
  }
  // Multi-word values: try each word ("light rain at night" -> rain).
  const words = text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  for (const w of words) {
    const hit = options.find((o) => normKey(o) === w) ?? SYNONYMS[kind]?.[w];
    if (hit) return hit;
  }
  let best: string | null = null;
  let bestD = 3;
  for (const o of options) {
    const d = levenshtein(n, normKey(o));
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  return n.length >= 4 && bestD <= 2 ? best : null;
}

/** Canonical key → accepted aliases (normalised). */
const ALIASES: Record<string, Record<string, string[]>> = {
  root: {
    title: ["name", "filmtitle", "judul", "episodetitle"],
    hook: ["opening", "openingline", "hookline", "kait"],
    logline: ["summary", "synopsis", "premise", "ringkasan", "description", "concept"],
    lang: ["language", "bahasa", "episodelang", "locale"],
    genre: ["storygenre", "type", "kind", "category"],
    aspect: ["aspectratio", "canvasformat", "format", "ratio", "orientation"],
    duration: ["length", "durationclass", "durationtarget", "runtime", "durasi"],
    world: ["location", "environment", "set", "dunia", "worldspec", "look", "scenery"],
    cast: ["characters", "actors", "castplan", "tokoh", "people"],
    props: ["objects", "items", "requiredprops", "properti", "assets"],
    crowds: ["crowd", "herds", "herd", "flocks", "flock", "swarms", "animals", "extras", "groups", "kerumunan", "hewan", "massa", "binatang"],
    beats: ["scenes", "shots", "script", "storyboard", "segments", "adegan", "storybeats"],
    sources: ["references", "citations", "sumber", "facts"],
  },
  world: {
    place: ["location", "description", "name", "tempat", "where", "lokasi", "settingdescription"],
    setting: ["type", "interiorexterior", "indooroutdoor", "space", "environmenttype"],
    scale: ["size", "skala"],
    era: ["period", "year", "zaman"],
    timeOfDay: ["time", "timeofday", "waktu", "hour", "daytime"],
    weather: ["cuaca", "climate", "conditions"],
    mood: ["tone", "feeling", "atmosphere", "suasana", "vibe", "emotion"],
    palette: ["colors", "colours", "colorpalette", "palet", "warna"],
    cutaway: ["crosssection", "cutawayview", "section", "penampang", "irisan", "potongan"],
  },
  cast: {
    id: ["castid", "characterid"],
    name: ["displayname", "nama", "charactername"],
    role: ["description", "peran", "job"],
    look: ["rigstyle", "style", "model", "rig"],
    accessory: ["accessories", "aksesori"],
    voice: ["voiceid", "suara", "gender", "kelamin", "jeniskelamin"],
    prop: ["object", "embodies", "isprop", "propid", "benda", "objek"],
  },
  crowds: {
    id: ["crowdid", "groupid"],
    what: ["name", "description", "who", "label", "nama", "apa", "kind"],
    species: ["animal", "creature", "jenis", "spesies", "type"],
    count: ["number", "size", "amount", "jumlah", "n", "total"],
    formation: ["arrangement", "layout", "formasi", "pattern"],
    activity: ["action", "doing", "behavior", "behaviour", "aktivitas", "kegiatan", "motion"],
    location: ["place", "scene", "lokasi", "where", "tempat"],
  },
  props: {
    id: ["propid"],
    name: ["nama", "label", "title"],
    importance: ["priority", "role", "method"],
    catalogId: ["assetid", "catalog", "catalogprop"],
    face: ["hasface", "eyes", "talking", "anthropomorphic", "alive", "wajah", "bermuka", "hidup"],
    sculpt: ["sculta", "scultapipe", "script", "model", "modelscript", "pipe"],
    location: ["area", "place", "lokasi", "where", "tempat", "zone"],
  },
  beats: {
    id: ["beatid"],
    narration: ["rawscript", "script", "line", "voiceover", "vo", "text", "dialogue", "narasi", "kalimat", "spoken", "audio"],
    speaker: ["voice", "character", "who", "pembicara"],
    visual: ["visualbeat", "action", "onscreen", "description", "visualdescription", "visualisasi", "visuals", "image"],
    function: ["purpose", "type", "beattype", "fungsi", "role"],
    focus: ["subject", "target", "fokus"],
    energy: ["intensity", "pace", "tempo"],
    location: ["scene", "scenelocation", "place", "setting", "lokasi"],
    hud: ["overlay", "infographic", "hudidea", "graphic"],
    sfx: ["sound", "soundeffect", "sfxidea", "soundfx", "suara"],
    event: ["physics", "physicsevent", "peristiwa", "kejadian"],
    shot: ["shotrecipe", "recipe", "camera", "camerashot", "kamera"],
    transition: ["cut", "cutin", "transisi", "arrival"],
  },
  hud: {
    kind: ["type", "widget"],
    label: ["text", "title", "caption"],
    value: ["number", "stat", "amount"],
    items: ["bars", "data", "values", "series"],
    from: ["start", "origin", "dari"],
    to: ["end", "destination", "ke"],
  },
  sources: { claim: ["fact", "statement", "klaim"], citation: ["source", "url", "reference", "urlorcitation", "title", "link"] },
};

class Fixer {
  fixes: IntentIntakeFix[] = [];
  ambiguities: string[] = [];
  add(path: string, message: string): void {
    this.fixes.push({ path, message });
  }
}

/** Rename aliased keys to canonical ones; drop unknown keys (reported). */
function canonicalize(obj: Obj, level: keyof typeof ALIASES, path: string, fx: Fixer, keep: string[] = []): Obj {
  const table = ALIASES[level]!;
  const out: Obj = {};
  const lookup = new Map<string, string>();
  for (const [canon, aliases] of Object.entries(table)) {
    lookup.set(normKey(canon), canon);
    for (const a of aliases) if (!lookup.has(a)) lookup.set(a, canon);
  }
  for (const [k, v] of Object.entries(obj)) {
    const canon = lookup.get(normKey(k));
    if (canon) {
      if (out[canon] !== undefined) continue;
      if (canon !== k) fx.add(`${path}${k}`, `renamed "${k}" to "${canon}"`);
      out[canon] = v;
    } else if (keep.includes(k)) {
      out[k] = v;
    } else if (k !== "schema" && k !== "$schema") {
      fx.add(`${path}${k}`, `ignored unknown field "${k}"`);
    }
  }
  return out;
}

/** A beat's `shot`: a recipe from the shot book, or (older replies) a description of the shot. */
function shotField(raw: unknown, path: string, fx: Fixer): { shot?: string } {
  const v = str(raw);
  if (!v) return {};
  const r = recipeById(v);
  if (r) return { shot: r.id };
  fx.add(path, `"${v.slice(0, 40)}" is not a shot recipe; the Director picks the shot`);
  return {};
}

function slug(text: string, fallback: string): string {
  const s = String(text)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return /^[a-z0-9]/.test(s) ? s : fallback;
}

function str(v: unknown): string | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return v.map(str).filter(Boolean).join(" ");
  return undefined;
}

function clip(v: string | undefined, max: number, path: string, fx: Fixer): string | undefined {
  if (v === undefined) return undefined;
  if (v.length <= max) return v;
  fx.add(path, `shortened from ${v.length} to ${max} characters`);
  return `${v.slice(0, max - 1).trimEnd()}…`;
}

/** A character's voice: an engine voice id, or male/female (also in Indonesian). */
function voiceOf(v: unknown): string | undefined {
  const t = str(v)?.trim();
  if (!t) return undefined;
  const k = t.toLowerCase();
  if (/^(male|man|boy|m|laki|laki-laki|pria|cowok|cowo)$/.test(k)) return "male";
  if (/^(female|woman|girl|f|perempuan|wanita|cewek|cewe)$/.test(k)) return "female";
  return /^[A-Za-z0-9_-]{2,60}$/.test(t) ? t : undefined;
}

function enumField(kind: string, v: unknown, path: string, fx: Fixer): string | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  const hit = matchIntentEnum(kind, v);
  if (hit === null) {
    fx.add(path, `"${String(v)}" is not a known ${kind}; the default is used`);
    return undefined;
  }
  if (hit !== v) fx.add(path, `"${String(v)}" read as "${hit}"`);
  return hit;
}

function parseReply(raw: string, fx: Fixer): unknown {
  const l1 = stripMarkdownAndProse(raw);
  if (l1.didStrip) fx.add("$", "removed text around the JSON");
  const l2 = normalizeSmartQuotesAndInnerQuotes(l1.extracted);
  if (l2.didNormalize) fx.add("$", "fixed quotes or comments");
  const l3 = repairTrailingCommasAndTruncation(l2.normalized);
  if (l3.didRepair) fx.add("$", "fixed trailing commas or closed a reply that was cut off");
  try {
    return JSON.parse(l3.repaired);
  } catch {
    // A bare top-level array (beats only) is stripped differently; try the original slice.
    const firstBracket = raw.indexOf("[");
    const lastBracket = raw.lastIndexOf("]");
    if (firstBracket >= 0 && lastBracket > firstBracket) {
      const arr = repairTrailingCommasAndTruncation(
        normalizeSmartQuotesAndInnerQuotes(raw.slice(firstBracket, lastBracket + 1)).normalized,
      ).repaired;
      return JSON.parse(arr);
    }
    throw new Error("The reply does not contain readable JSON.");
  }
}

function normalizeWorld(raw: Obj, prefix: string, fx: Fixer): Obj {
  const w = canonicalize(raw, "world", prefix, fx);
  return {
    place: clip(str(w.place), 200, `${prefix}place`, fx),
    setting: enumField("setting", w.setting, `${prefix}setting`, fx),
    scale: enumField("scale", w.scale, `${prefix}scale`, fx),
    era: clip(str(w.era), 80, `${prefix}era`, fx),
    timeOfDay: enumField("timeOfDay", w.timeOfDay, `${prefix}timeOfDay`, fx),
    weather: enumField("weather", w.weather, `${prefix}weather`, fx),
    mood: enumField("mood", w.mood, `${prefix}mood`, fx),
    palette: clip(str(w.palette), 120, `${prefix}palette`, fx),
    cutaway: flag(w.cutaway),
  };
}

/** A yes/no field as the AI may write it ("yes", "ya", 1); anything else is left out. */
function flag(v: unknown): boolean | undefined {
  if (typeof v === "boolean") return v || undefined;
  if (typeof v === "number") return v === 1 || undefined;
  if (typeof v === "string") return /^(true|yes|ya|y|1|on)$/i.test(v.trim()) || undefined;
  return undefined;
}

function normalizeIntentObject(root: Obj, opts: IntentIntakeOptions, fx: Fixer): Obj {
  const r = canonicalize(root, "root", "", fx, ["place", "setting", "scale", "era", "timeOfDay", "weather", "mood", "palette"]);

  // World: accept an object, a plain string, or world fields at the top level.
  let worldRaw: Obj = {};
  if (isObj(r.world)) worldRaw = r.world;
  else if (typeof r.world === "string") {
    worldRaw = { place: r.world };
    fx.add("world", "turned a text world into { place }");
  }
  for (const k of ["place", "setting", "scale", "era", "timeOfDay", "weather", "mood", "palette"]) {
    if (r[k] !== undefined && worldRaw[k] === undefined) {
      worldRaw[k] = r[k];
      fx.add(k, `moved "${k}" into world`);
    }
    delete r[k];
  }
  const world = normalizeWorld(worldRaw, "world.", fx);

  // Cast.
  const castIn = Array.isArray(r.cast) ? r.cast : isObj(r.cast) ? Object.values(r.cast) : [];
  const usedIds = new Set<string>();
  const uniq = (base: string) => {
    let id = base;
    for (let i = 2; usedIds.has(id); i += 1) id = `${base}-${i}`;
    usedIds.add(id);
    return id;
  };
  const cast: Obj[] = [];
  castIn.slice(0, 12).forEach((c, i) => {
    const m = isObj(c) ? canonicalize(c, "cast", `cast.${i}.`, fx) : { name: str(c) };
    const name = clip(str(m.name) ?? str(m.id), 60, `cast.${i}.name`, fx) ?? `Character ${i + 1}`;
    const id = uniq(slug(str(m.id) ?? name, `cast-${i + 1}`));
    if (str(m.id) && str(m.id) !== id) fx.add(`cast.${i}.id`, `id "${str(m.id)}" normalised to "${id}"`);
    cast.push({
      id,
      name,
      role: clip(str(m.role), 140, `cast.${i}.role`, fx) ?? "",
      look: enumField("look", m.look, `cast.${i}.look`, fx) ?? (i === 0 ? "main" : "alamehan_npc"),
      accessory: enumField("accessory", m.accessory, `cast.${i}.accessory`, fx),
      ...(voiceOf(m.voice) ? { voice: voiceOf(m.voice) } : {}),
      ...(str(m.prop) ? { prop: str(m.prop) } : {}),
    });
  });
  if (castIn.length > 12) fx.add("cast", `kept the first 12 of ${castIn.length} characters`);

  // Props.
  const propsIn = Array.isArray(r.props) ? r.props : [];
  // A Sculta-Pipe script: a string, or lines; a fenced block loses its fence.
  const sculptScript = (v: unknown, at: string, fixes: Fixer): string | undefined => {
    const raw = Array.isArray(v) ? v.filter((l) => typeof l === "string").join("\n") : str(v);
    if (!raw) return undefined;
    const text = raw.replace(/^\s*```[a-z-]*\s*\n?/i, "").replace(/\n?\s*```\s*$/, "").trim();
    if (!text) return undefined;
    return clip(text, 6000, at, fixes);
  };
  const props: Obj[] = [];
  propsIn.slice(0, 40).forEach((p, i) => {
    const m = isObj(p) ? canonicalize(p, "props", `props.${i}.`, fx) : { name: str(p) };
    const name = clip(str(m.name) ?? str(m.id), 100, `props.${i}.name`, fx) ?? `Prop ${i + 1}`;
    const id = uniq(slug(str(m.id) ?? name, `prop-${i + 1}`));
    props.push({
      id,
      name,
      importance: enumField("importance", m.importance, `props.${i}.importance`, fx),
      catalogId: clip(str(m.catalogId), 80, `props.${i}.catalogId`, fx),
      face: flag(m.face),
      sculpt: sculptScript(m.sculpt, `props.${i}.sculpt`, fx),
      location: clip(str(m.location), 80, `props.${i}.location`, fx),
    });
  });
  if (propsIn.length > 40) fx.add("props", `kept the first 40 of ${propsIn.length} props`);

  const castByName = new Map<string, string>();
  for (const c of cast) {
    castByName.set(normKey(String(c.id)), String(c.id));
    castByName.set(normKey(String(c.name)), String(c.id));
  }
  const propByName = new Map<string, string>();
  for (const p of props) {
    propByName.set(normKey(String(p.id)), String(p.id));
    propByName.set(normKey(String(p.name)), String(p.id));
  }
  // A character that is an object: point it at the prop (by id or name), adding the prop if needed.
  cast.forEach((c, i) => {
    if (typeof c.prop !== "string") return;
    let pid = propByName.get(normKey(c.prop));
    if (!pid && props.length < 40) {
      pid = uniq(slug(c.prop, `prop-${props.length + 1}`));
      props.push({ id: pid, name: c.prop.slice(0, 100), importance: "hero" });
      propByName.set(normKey(c.prop), pid);
      fx.add(`cast.${i}.prop`, `added the prop "${c.prop}" that ${String(c.name)} is`);
    }
    if (pid) c.prop = pid;
    else delete c.prop;
  });

  // Crowds.
  const crowdsIn = Array.isArray(r.crowds) ? r.crowds : isObj(r.crowds) ? [r.crowds] : [];
  const crowds: Obj[] = [];
  crowdsIn.slice(0, 8).forEach((c, i) => {
    const m = isObj(c) ? canonicalize(c, "crowds", `crowds.${i}.`, fx) : { what: str(c) };
    const what = clip(str(m.what) ?? str(m.species) ?? str(m.id), 100, `crowds.${i}.what`, fx);
    if (!what) return;
    const countRaw = typeof m.count === "number" ? m.count : Number.parseInt(String(m.count ?? ""), 10);
    const count = Number.isFinite(countRaw) ? Math.max(1, Math.min(200, Math.round(countRaw))) : undefined;
    if (Number.isFinite(countRaw) && count !== countRaw) fx.add(`crowds.${i}.count`, `count ${String(m.count)} kept within 1..200`);
    crowds.push({
      id: uniq(slug(str(m.id) ?? what, `crowd-${i + 1}`)),
      what,
      species: enumField("species", m.species, `crowds.${i}.species`, fx),
      count,
      formation: enumField("formation", m.formation, `crowds.${i}.formation`, fx),
      activity: enumField("activity", m.activity, `crowds.${i}.activity`, fx),
      location: str(m.location),
    });
  });
  if (crowdsIn.length > 8) fx.add("crowds", `kept the first 8 of ${crowdsIn.length} crowds`);

  // Beats.
  const beatsIn = Array.isArray(r.beats) ? r.beats : isObj(r.beats) ? Object.values(r.beats) : [];
  const beats: Obj[] = [];
  const missingNarration: number[] = [];
  beatsIn.slice(0, 60).forEach((b, i) => {
    const path = `beats.${i}.`;
    const m = isObj(b) ? canonicalize(b, "beats", path, fx) : { narration: str(b) };
    const id = `b${String(beats.length + 1).padStart(2, "0")}`;
    if (str(m.id) && str(m.id) !== id) fx.add(`${path}id`, `renumbered "${str(m.id)}" to "${id}"`);
    let narration = clip(str(m.narration), 400, `${path}narration`, fx);
    // Older replies used "shot" for what is seen: it stands in for a missing visual.
    const shotText = str(m.shot);
    let visual = clip(str(m.visual) ?? (shotText && !recipeById(shotText) ? shotText : undefined), 320, `${path}visual`, fx);
    if (!narration && !visual) return;
    if (!narration) {
      missingNarration.push(i);
      narration = visual;
    }
    if (!visual) {
      visual = narration;
      fx.add(`${path}visual`, "no visual given; the spoken line is used as the visual cue");
    }
    // Speaker: narrator, a cast member (by id or name), or a new character.
    let speaker = "narrator";
    const sp = str(m.speaker);
    if (sp && !/^(narrator|narasi|narator|vo|voiceover|voice over|n)$/i.test(sp)) {
      const bare = sp.replace(/^actor:/i, "");
      let castId = castByName.get(normKey(bare));
      if (!castId && cast.length < 8) {
        castId = uniq(slug(bare, `cast-${cast.length + 1}`));
        cast.push({ id: castId, name: bare.slice(0, 60), role: "", look: cast.length === 0 ? "main" : "alamehan_npc" });
        castByName.set(normKey(bare), castId);
        fx.add(`${path}speaker`, `added "${bare}" to the cast`);
      }
      if (castId) speaker = `actor:${castId}`;
    }
    // Focus: a cast or prop id, otherwise the place.
    let focus = "place";
    const fo = str(m.focus);
    if (fo) {
      const hit = castByName.get(normKey(fo)) ?? propByName.get(normKey(fo));
      if (hit) focus = hit;
      else if (normKey(fo) !== "place") fx.add(`${path}focus`, `"${fo}" is not a cast member or prop; the shot focuses on the place`);
    }
    let hud: Obj | undefined;
    if (isObj(m.hud)) {
      const h = canonicalize(m.hud, "hud", `${path}hud.`, fx);
      const kind = enumField("hud", h.kind, `${path}hud.kind`, fx) ?? (str(h.value) ? "counter" : "label");
      const items = Array.isArray(h.items)
        ? h.items
            .filter(isObj)
            .map((it) => ({ label: String(it.label ?? "").slice(0, 16), value: Number(it.value) }))
            .filter((it) => it.label && Number.isFinite(it.value) && it.value >= 0)
            .slice(0, 6)
        : [];
      hud = {
        kind,
        label: clip(str(h.label), 48, `${path}hud.label`, fx),
        value: clip(str(h.value), 24, `${path}hud.value`, fx),
        ...(items.length > 0 ? { items } : {}),
        ...(str(h.from) ? { from: str(h.from)!.slice(0, 32) } : {}),
        ...(str(h.to) ? { to: str(h.to)!.slice(0, 32) } : {}),
      };
    } else if (typeof m.hud === "string" && m.hud.trim()) {
      hud = { kind: matchIntentEnum("hud", m.hud) ?? "label", label: m.hud.trim().slice(0, 48) };
      fx.add(`${path}hud`, "turned a text overlay into a label");
    }
    beats.push({
      id,
      narration,
      speaker,
      visual,
      function: enumField("function", m.function, `${path}function`, fx),
      focus,
      energy: enumField("energy", m.energy, `${path}energy`, fx),
      location: clip(str(m.location), 120, `${path}location`, fx),
      ...(hud && hud.kind !== "none" ? { hud } : {}),
      sfx: clip(str(m.sfx), 120, `${path}sfx`, fx),
      event: enumField("event", m.event, `${path}event`, fx),
      ...shotField(m.shot, `${path}shot`, fx),
      transition: enumField("transition", m.transition, `${path}transition`, fx),
    });
  });
  if (beatsIn.length > 40) fx.add("beats", `kept the first 40 of ${beatsIn.length} beats`);
  if (missingNarration.length > 0) {
    fx.ambiguities.push(`beats ${missingNarration.map((i) => i + 1).join(", ")} have no spoken line (the visual text is read aloud instead)`);
  }

  // Top-level text with sensible fallbacks.
  const firstLine = beats[0] ? String(beats[0].narration) : undefined;
  let title = clip(str(r.title), 140, "title", fx);
  if (!title) {
    title = (opts.idea?.trim() || firstLine || "Untitled film").slice(0, 140);
    fx.add("title", "no title given; derived from the idea");
  }
  let hook = clip(str(r.hook), 240, "hook", fx);
  if (!hook) {
    hook = (firstLine ?? title).slice(0, 240);
    fx.add("hook", "no hook given; the first spoken line is used");
  }
  let logline = clip(str(r.logline), 500, "logline", fx);
  if (!logline) {
    logline = (opts.idea?.trim() || hook).slice(0, 500);
    fx.add("logline", "no logline given; derived from the idea");
  }
  if (!world.place) {
    world.place = (opts.idea?.trim() || title).slice(0, 200);
    fx.ambiguities.push("the place is not described (the idea is used as the place)");
    fx.add("world.place", "no place given; derived from the idea");
  }
  if (!world.setting) {
    const indoorWords = /\b(room|kitchen|lab|office|study|library|house|home|interior|inside|indoor|classroom|factory|shop|kamar|dapur|kantor|rumah|ruang|laboratorium|kelas|toko)\b/i;
    const abstractWords = /\b(inside a|molecule|atom|cell|battery|circuit|diagram|abstract|microscopic|molekul|sel)\b/i;
    const placeText = String(world.place);
    world.setting = abstractWords.test(placeText) ? "abstract" : indoorWords.test(placeText) ? "indoor" : "outdoor";
    fx.add("world.setting", `no setting given; "${String(world.place)}" reads as ${String(world.setting)}`);
  }

  const lang = enumField("lang", r.lang, "lang", fx) ?? opts.lang;
  const aspect = enumField("aspect", r.aspect, "aspect", fx) ?? opts.aspect;
  const duration = enumField("duration", r.duration, "duration", fx) ?? opts.duration;
  const genre = enumField("genre", r.genre, "genre", fx);
  const sourcesIn = Array.isArray(r.sources) ? r.sources : [];
  const sources = sourcesIn
    .map((s, i) => {
      if (typeof s === "string") return { claim: s.slice(0, 300), citation: s.slice(0, 300) };
      if (!isObj(s)) return null;
      const m = canonicalize(s, "sources", `sources.${i}.`, fx);
      const claim = str(m.claim) ?? str(m.citation);
      const citation = str(m.citation) ?? str(m.claim);
      return claim && citation ? { claim: claim.slice(0, 300), citation: citation.slice(0, 300) } : null;
    })
    .filter(Boolean)
    .slice(0, 20);
  if ((genre ?? "factual") === "factual" && sources.length < 2) {
    fx.ambiguities.push(
      `a factual film needs at least 2 sources for its claims (found ${sources.length}); ask the AI for real ones, never invented`,
    );
  }

  const stripUndef = (o: Obj): Obj => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
  return {
    title,
    hook,
    logline,
    ...(lang ? { lang } : {}),
    ...(genre ? { genre } : {}),
    ...(aspect ? { aspect } : {}),
    ...(duration ? { duration } : {}),
    world: stripUndef(world),
    cast: cast.map(stripUndef),
    props: props.map(stripUndef),
    crowds: crowds.map(stripUndef),
    beats: beats.map(stripUndef),
    sources,
  };
}

const looksLikeV1Brief = (o: Obj) =>
  o.schema === "mehan.story_brief/v1" ||
  (Array.isArray(o.beats) && o.beats.some((b) => isObj(b) && "rawScript" in b && "visualBeat" in b) && "castPlan" in o);

/** Turn any AI reply (text or already-parsed JSON) into a Film Intent. */
/**
 * The normalised reply (v2 shape: one world, free-text beat locations) as a v3 intent: the given
 * locations (or the world) become `locations[]`, and each beat's location resolves to a location
 * id by id or place text; an unknown place becomes a new location on the first one's world.
 */
function toV3Shape(n: Obj, locationsIn: unknown[] | null, fx: Fixer): Obj {
  const world = n.world as Obj;
  const taken = new Set<string>();
  const uniqLoc = (base: string) => {
    let id = base;
    for (let i = 2; taken.has(id); i += 1) id = `${base.slice(0, 44)}-${i}`;
    taken.add(id);
    return id;
  };
  const locations: Obj[] = [];
  const byKey = new Map<string, string>();
  const addLocation = (loc: Obj, rawId: string | undefined) => {
    const id = uniqLoc(slug(rawId ?? String(loc.place ?? ""), `place-${locations.length + 1}`));
    locations.push({ ...loc, id });
    byKey.set(normKey(id), id);
    if (rawId) byKey.set(normKey(rawId), id);
    if (typeof loc.place === "string") byKey.set(normKey(loc.place), id);
    return id;
  };
  if (locationsIn) {
    locationsIn.slice(0, 12).forEach((raw, i) => {
      if (i === 0) {
        addLocation(world, isObj(raw) ? str(raw.id) : undefined);
        return;
      }
      const { id: _id, ...worldRaw } = isObj(raw) ? raw : { place: str(raw) };
      const lw = normalizeWorld(worldRaw, `locations.${i}.`, fx);
      // A location that leaves a field out inherits it from the first location.
      for (const k of Object.keys(world)) if (lw[k] === undefined) lw[k] = world[k];
      if (!lw.place) lw.place = `Place ${i + 1}`;
      addLocation(lw, isObj(raw) ? str(raw.id) : undefined);
    });
    if (locationsIn.length > 12) fx.add("locations", `kept the first 12 of ${locationsIn.length} locations`);
  } else {
    addLocation(world, undefined);
  }
  const beats = (n.beats as Obj[]).map((b, i) => {
    const text = typeof b.location === "string" ? b.location.trim() : "";
    if (!text) {
      const { location: _drop, ...rest } = b;
      return rest;
    }
    let id = byKey.get(normKey(text));
    if (!id) {
      if (locations.length < 12) {
        id = addLocation({ ...world, place: text.slice(0, 200) }, undefined);
        if (locationsIn) fx.add(`beats.${i}.location`, `"${text}" is not a listed location; added it on the first location's world`);
      } else {
        id = locations[locations.length - 1]!.id as string;
      }
    }
    return { ...b, location: id };
  });
  const crowds = ((n.crowds as Obj[] | undefined) ?? []).map((c, i) => {
    const text = typeof c.location === "string" ? c.location.trim() : "";
    if (!text) return c;
    const id = byKey.get(normKey(text));
    if (id) return { ...c, location: id };
    const { location: _drop, ...rest } = c;
    fx.add(`crowds.${i}.location`, `"${text}" is not a location; the crowd stands in the first one`);
    return rest;
  });
  const propsWithAreas = ((n.props as Obj[] | undefined) ?? []).map((p, i) => {
    const text = typeof p.location === "string" ? p.location.trim() : "";
    if (!text) return p;
    const id = byKey.get(normKey(text));
    if (id) return { ...p, location: id };
    const { location: _drop, ...rest } = p;
    fx.add(`props.${i}.location`, `"${text}" is not a location; the thing stands where the beats name it`);
    return rest;
  });
  const { world: _world, schema: _schema, ...rest } = n;
  return { ...rest, schema: FILM_INTENT_V3_SCHEMA_ID, locations, beats, crowds, props: propsWithAreas };
}

export function intakeFilmIntent(reply: string | unknown, opts: IntentIntakeOptions = {}): IntentIntakeResult {
  const fx = new Fixer();
  const fail = (errors: string[], partial?: unknown): IntentIntakeResult => ({
    ok: false,
    intent: null,
    source: "unknown",
    fixes: fx.fixes,
    ambiguities: fx.ambiguities,
    errors,
    needsRepair: true,
    repairPrompt: buildIntentRepairPrompt({
      problems: errors,
      previousReply: typeof reply === "string" ? reply : JSON.stringify(partial ?? reply, null, 2),
      lang: opts.lang ?? "en",
    }),
  });

  let parsed: unknown;
  if (typeof reply === "string") {
    if (!reply.trim()) return fail(["The reply is empty."]);
    try {
      parsed = parseReply(reply, fx);
    } catch (err) {
      return fail([err instanceof Error ? err.message : String(err)]);
    }
  } else {
    parsed = reply;
  }

  let root: Obj;
  if (Array.isArray(parsed)) {
    root = { beats: parsed };
    fx.add("$", "the reply was a bare list; it is read as the beats");
  } else if (isObj(parsed)) {
    root = parsed;
  } else {
    return fail(["The reply is not a JSON object."]);
  }
  // Unwrap { "filmIntent": { ... } } style envelopes.
  for (const wrapper of ["filmIntent", "film_intent", "intent", "data", "result", "output", "film"]) {
    if (isObj(root[wrapper]) && Object.keys(root).length <= 2) {
      root = root[wrapper] as Obj;
      fx.add("$", `unwrapped "${wrapper}"`);
      break;
    }
  }

  let source: IntentIntakeResult["source"] = "film_intent_v2";
  if (looksLikeV1Brief(root)) {
    const v1 = StoryBriefV1Schema.safeParse({ episodeSlug: "imported-film", ...root });
    if (v1.success) {
      fx.add("$", "upgraded a v1 Story Brief to a Film Intent");
      root = storyBriefToIntent(v1.data) as unknown as Obj;
      source = "story_brief_v1";
    }
  }

  // v3: several locations. Each is normalised like a world; the first one also stands in as the
  // world while the rest of the reply is normalised.
  let locationsIn: unknown[] | null = null;
  for (const key of ["locations", "lokasi", "places", "sets"]) {
    if (Array.isArray(root[key]) && (root[key] as unknown[]).length > 0) {
      locationsIn = root[key] as unknown[];
      root = { ...root };
      delete root[key];
      break;
    }
  }
  if (locationsIn) {
    source = "film_intent_v3";
    const firstRaw = locationsIn[0];
    if (root.world === undefined) {
      // The first location stands in as the world; its id is kept for the location itself.
      const { id: _id, ...firstWorld } = isObj(firstRaw) ? firstRaw : { place: str(firstRaw) };
      root = { ...root, world: firstWorld };
    }
  }

  // Score mood (v3): "musicMood", "music_mood" or { music: { mood } }.
  const musicRaw = root.musicMood ?? root.music_mood ?? (isObj(root.music) ? (root.music as Obj).mood : root.music);
  const musicMood = musicRaw === undefined ? undefined : enumField("mood", musicRaw, "musicMood", fx);
  const normalized = normalizeIntentObject(root, opts, fx);
  if (musicMood) normalized.musicMood = musicMood;
  if (!Array.isArray(normalized.beats) || normalized.beats.length === 0) {
    return fail(["The reply has no beats with a spoken line or a visual."], normalized);
  }
  const v3Raw = toV3Shape(normalized, locationsIn, fx);
  const res = FilmIntentV3Schema.safeParse(v3Raw);
  if (!res.success) {
    return fail(
      res.error.issues.map((i) => `${i.path.join(".") || "$"}: ${i.message}`),
      v3Raw,
    );
  }
  const needsRepair = fx.ambiguities.length > 0;
  return {
    ok: true,
    intent: res.data,
    source,
    fixes: fx.fixes,
    ambiguities: fx.ambiguities,
    errors: [],
    needsRepair,
    repairPrompt: needsRepair
      ? buildIntentRepairPrompt({
          problems: fx.ambiguities,
          previousReply: JSON.stringify(res.data, null, 2),
          lang: opts.lang ?? res.data.lang,
        })
      : null,
  };
}
