import { type CatalogPropEntry, registerCatalogEntryProvider } from "@mehan-studio/assets-core";
import { registerGlbProvider } from "@mehan-studio/engine";
import type { MaterialRole } from "@mehan-studio/schema";
import { compileDeclarativeFoundrySpecToBankRecord } from "../../foundry/CustomAssetFoundry.js";
import {
  BLACK, BLUE, BROWN, CREAM, GOLD, GREEN, GREY, type KitPart, type KitRecipe, type KitVariant, kitNodes, ORANGE, PINK, PURPLE, RED, STONE,
  WHITE, WOOD, YELLOW,
} from "./dsl.js";
import { EXTRA_RECIPES } from "./recipesExtra.js";
import { HOME_RECIPES } from "./recipesHome.js";
import { MORE_RECIPES } from "./recipesMore.js";
import { NATURE_RECIPES } from "./recipesNature.js";
import { SCIENCE_RECIPES } from "./recipesScience.js";
import { FLAG_DESIGNS, STREET_RECIPES } from "./recipesStreet.js";
import { TOOL_RECIPES } from "./recipesTools.js";
import { VEHICLE_RECIPES } from "./recipesVehicles.js";

/**
 * The Noun Kit: a few hundred everyday things written as Foundry recipes at real size, compiled
 * on demand into GLBs (asset id `kit-<slug>`, or `kit-<slug>--<variant>` for a colour, a material
 * or a flag's nation). It is the "AI recipe" layer of asset resolution: offline, instant, and
 * the same in the browser and on the node.
 */

export const NOUN_KIT_RECIPES: readonly KitRecipe[] = [
  ...HOME_RECIPES,
  ...SCIENCE_RECIPES,
  ...NATURE_RECIPES,
  ...VEHICLE_RECIPES,
  ...STREET_RECIPES,
  ...TOOL_RECIPES,
  ...EXTRA_RECIPES,
  ...MORE_RECIPES,
];

const BY_SLUG = new Map(NOUN_KIT_RECIPES.map((r) => [r.slug, r]));

interface Paint {
  main?: number;
  role?: MaterialRole;
}

/** Colour words (EN and ID) → the recipe's main colour. */
const COLOURS: Record<string, { hex: number; words: string[] }> = {
  red: { hex: RED, words: ["red", "crimson", "scarlet", "merah"] },
  orange: { hex: ORANGE, words: ["orange", "oranye", "jingga"] },
  yellow: { hex: YELLOW, words: ["yellow", "kuning"] },
  green: { hex: GREEN, words: ["green", "hijau"] },
  blue: { hex: BLUE, words: ["blue", "biru"] },
  navy: { hex: 0x223a66, words: ["navy", "dark blue", "biru tua"] },
  purple: { hex: PURPLE, words: ["purple", "violet", "ungu"] },
  pink: { hex: PINK, words: ["pink", "merah muda", "jambon"] },
  white: { hex: WHITE, words: ["white", "putih"] },
  black: { hex: BLACK, words: ["black", "hitam"] },
  grey: { hex: GREY, words: ["grey", "gray", "abu abu", "kelabu"] },
  brown: { hex: BROWN, words: ["brown", "cokelat", "coklat"] },
  cream: { hex: CREAM, words: ["cream", "beige", "krem"] },
};

/** Material words → a material role (and its usual colour). */
const MATERIALS: Record<string, { role: MaterialRole; hex?: number; words: string[] }> = {
  wood: { role: "wood", hex: WOOD, words: ["wooden", "wood", "timber", "kayu"] },
  stone: { role: "stone", hex: STONE, words: ["stone", "marble", "granite", "batu", "marmer"] },
  metal: { role: "metal", hex: 0x9aa3ad, words: ["metal", "iron", "steel", "tin", "logam", "besi", "baja", "kaleng"] },
  gold: { role: "metal", hex: GOLD, words: ["gold", "golden", "emas", "keemasan"] },
  silver: { role: "metal", hex: 0xc8ced6, words: ["silver", "perak"] },
  bronze: { role: "metal", hex: 0xb07a3e, words: ["bronze", "brass", "copper", "perunggu", "kuningan", "tembaga"] },
  glass: { role: "glass", words: ["glass", "crystal", "kaca", "beling"] },
  paper: { role: "paper", hex: 0xefe6cf, words: ["paper", "cardboard", "kertas", "kardus"] },
  cloth: { role: "fabric", words: ["cloth", "fabric", "plastic", "rubber", "kain", "plastik", "karet"] },
};

function variantPaint(variant: string): Paint | null {
  const c = COLOURS[variant];
  if (c) return { main: c.hex };
  const m = MATERIALS[variant];
  if (m) return { role: m.role, ...(m.hex !== undefined ? { main: m.hex } : {}) };
  return null;
}

export interface KitIdParts {
  recipe: KitRecipe;
  variant?: string;
}

/** `kit-<slug>[--<variant>]` → its recipe (null for anything else, or an unknown variant). */
export function parseKitAssetId(assetId: string): KitIdParts | null {
  if (!assetId.startsWith("kit-")) return null;
  const [slug = "", variant] = assetId.slice(4).split("--");
  const recipe = BY_SLUG.get(slug);
  if (!recipe) return null;
  if (variant === undefined) return { recipe };
  if (variantPaint(variant) || (isFlag(recipe) && FLAG_DESIGNS[variant])) return { recipe, variant };
  return null;
}

const isFlag = (r: KitRecipe): boolean => r.slug === "flag" || r.slug === "hand-flag";

function kitAssetId(slug: string, variant?: string): string {
  return variant ? `kit-${slug}--${variant}` : `kit-${slug}`;
}

interface CompiledKit {
  entry: CatalogPropEntry;
  glbBytes: Uint8Array;
  triangleCount: number;
}

const compiled = new Map<string, CompiledKit>();

/** Compiles (once) the recipe an id names. */
/** The colours, material and parameter a kit id asks of its recipe. */
function variantOf({ recipe, variant }: KitIdParts): KitVariant {
  const paint = variant ? variantPaint(variant) : null;
  return {
    main: paint?.main ?? recipe.main,
    accent: recipe.accent ?? recipe.main,
    ...(paint?.role ? { role: paint.role } : {}),
    ...(variant && isFlag(recipe) && FLAG_DESIGNS[variant] ? { param: variant } : {}),
  };
}

/**
 * The hinges and slides of a kit model with the pose that opens each (the end of its range
 * farthest from rest): a door swings open, a barrier arm lifts, a ramp lowers.
 */
export function kitOpenJoints(assetId: string): { joint: string; target: number }[] {
  const parts = parseKitAssetId(assetId);
  if (!parts) return [];
  const out: { joint: string; target: number }[] = [];
  const walk = (list: KitPart[]): void => {
    for (const part of list) {
      const j = part.o.joint;
      if (j && /_(hinge|slide)$/.test(j.id)) {
        const target = Math.abs(j.max) >= Math.abs(j.min) ? j.max : j.min;
        if (target !== 0 && !out.some((o) => o.joint === j.id)) out.push({ joint: j.id, target });
      }
      if (part.o.kids) walk(part.o.kids);
    }
  };
  walk(parts.recipe.parts(variantOf(parts)));
  return out;
}

/** The face of a kit model that carries words (a sign's board, a screen), when it has one. */
export function kitTextPanel(assetId: string): KitRecipe["textPanel"] | undefined {
  return parseKitAssetId(assetId)?.recipe.textPanel;
}

export function compileKitAsset(assetId: string): CompiledKit | null {
  const hit = compiled.get(assetId);
  if (hit) return hit;
  const parts = parseKitAssetId(assetId);
  if (!parts) return null;
  const { recipe, variant } = parts;
  const v = variantOf(parts);
  const role = recipe.role ?? "stone";
  const record = compileDeclarativeFoundrySpecToBankRecord({
    id: assetId,
    titleEn: variant ? `${recipe.titleEn} (${variant})` : recipe.titleEn,
    titleId: variant ? `${recipe.titleId} (${variant})` : recipe.titleId,
    category: recipe.cat,
    tags: ["noun-kit", ...(recipe.tags ?? [])],
    rootNodes: kitNodes(recipe.slug, recipe.parts(v), v, role),
  });
  const words = new Set<string>();
  for (const w of [...recipe.en, ...recipe.id]) words.add(w.replace(/\s+/g, "-"));
  const entry: CatalogPropEntry = {
    ...record.entry.catalogEntry,
    id: assetId,
    sourceOrigin: "noun_kit",
    license: "PROCEDURAL-CLEANROOM",
    tags: ["noun-kit", ...[...words].slice(0, 16)],
  };
  const made = { entry, glbBytes: record.glbBytes, triangleCount: record.entry.triangleCount };
  compiled.set(assetId, made);
  return made;
}

let installed = false;

/** Lets the engine and the catalog find `kit-*` assets (idempotent; compiles lazily). */
export function installNounKit(): void {
  if (installed) return;
  installed = true;
  registerGlbProvider({
    has: (id) => parseKitAssetId(id) !== null,
    bytes: (id) => compileKitAsset(id)?.glbBytes,
  });
  registerCatalogEntryProvider((id) => compileKitAsset(id)?.entry);
}

// ---------------------------------------------------------------------------------------------
// Lexicon: names (EN and ID) → a kit recipe or a catalog asset.

/** Names of catalog assets in both languages (the catalog's own tags are too loose to trust). */
const CATALOG_NAMES: Record<string, string[]> = {
  "wooden-workbench": ["workbench", "lab bench", "lab table", "laboratory table", "work table", "meja kerja", "meja laboratorium", "meja lab"],
  "lab-shelf": ["shelf", "reagent shelf", "lab shelf", "rak", "rak botol", "rak laboratorium"],
  "aqua-regia-jar": ["aqua regia", "acid jar", "jar of acid", "toples asam", "larutan asam"],
  "gold-medal": ["gold medal", "medal", "prize medal", "nobel medal", "medali", "medali emas"],
  microscope: ["microscope", "mikroskop"],
  "glass-display-case": ["display case", "glass case", "vitrine", "museum case", "etalase", "lemari kaca"],
  "oak-tree": ["tree", "oak", "oak tree", "big tree", "shade tree", "pohon", "pohon ek", "pohon besar", "pohon rindang", "pohon beringin", "beringin"],
  "coastal-lighthouse": ["lighthouse", "beacon tower", "mercusuar", "menara suar"],
  "wooden-sailboat": ["sailboat", "sailing boat", "boat", "paper boat", "yacht", "perahu", "perahu layar", "kapal layar", "perahu kertas", "kapal kertas"],
  "space-rocket": ["rocket", "space rocket", "rocket ship", "roket", "roket luar angkasa"],
  "brass-telescope": ["telescope", "teleskop", "teropong bintang"],
  "modern-laptop": ["laptop", "computer", "notebook computer", "pc", "komputer", "komputer jinjing"],
  "smartphone-stand": ["phone", "smartphone", "mobile phone", "cell phone", "cellphone", "telephone", "ponsel", "hp", "handphone", "telepon", "telepon genggam"],
  "studio-desk": ["desk", "table", "office desk", "study desk", "writing desk", "meja", "meja tulis", "meja kantor"],
  "ergonomic-chair": ["office chair", "swivel chair", "desk chair", "kursi kantor", "kursi putar"],
  "hardcover-books": ["book", "books", "stack of books", "pile of books", "library books", "buku", "tumpukan buku", "setumpuk buku"],
  "vintage-lantern": ["lantern", "storm lantern", "kerosene lamp", "camp lantern", "lentera", "lampion", "pelita", "petromaks"],
  "treasure-chest": ["chest", "treasure chest", "treasure", "peti", "peti harta", "peti harta karun", "harta karun"],
  "world-globe": ["globe", "world globe", "bola dunia", "globe dunia"],
  "pendulum-clock": ["clock", "grandfather clock", "pendulum clock", "jam", "jam dinding besar", "jam bandul", "jam kakek"],
  "ceramic-mug": ["mug", "cup", "coffee cup", "tea cup", "teacup", "coffee mug", "cangkir", "gelas kopi", "mug kopi", "cangkir teh"],
  "potted-monstera": ["plant", "potted plant", "houseplant", "house plant", "monstera", "tanaman", "tanaman hias", "tanaman pot", "pot tanaman hias"],
  "boulder-formation": ["boulder", "rock", "rocks", "big rock", "cliff rock", "batu besar", "bongkahan batu", "batu karang besar", "tebing batu"],
  "sand3d-chair": ["chair", "wooden chair", "dining chair", "kursi", "kursi kayu", "kursi makan"],
  "sand3d-lamp": ["lamp", "desk lamp", "table lamp", "reading lamp", "lampu", "lampu meja", "lampu belajar"],
  "sand3d-campfire": ["campfire", "bonfire", "fire", "fire pit", "hearth", "cooking fire", "api unggun", "tungku", "perapian", "kebakaran"],
  "cozy-bed": ["bed", "mattress", "kasur", "ranjang", "tempat tidur"],
  "wooden-door": ["door", "doorway", "front door", "pintu", "pintu kayu", "pintu rumah"],
  "washing-machine": ["washing machine", "washer", "laundry machine", "mesin cuci"],
  "cafe-round-table": ["round table", "cafe table", "bistro table", "dining table", "meja bundar", "meja kafe", "meja makan"],
  "park-bench": ["bench", "park bench", "wooden bench", "bangku", "bangku taman", "bangku kayu"],
  "playground-swing": ["swing", "swing set", "playground swing", "ayunan", "ayunan taman"],
  "street-lamp": ["street lamp", "streetlight", "street light", "lamppost", "lamp post", "lampu jalan", "tiang lampu"],
  "suspension-bridge": ["bridge", "suspension bridge", "jembatan", "jembatan gantung"],
  "vintage-bicycle": ["bicycle", "bike", "cycle", "sepeda", "sepeda onthel", "sepeda ontel", "sepeda kayuh"],
  "wooden-signpost": ["signpost", "sign", "road sign", "direction sign", "rule sign", "rambu", "rambu jalan", "papan arah", "plang petunjuk"],
  "standing-whiteboard": ["whiteboard", "blackboard", "chalkboard", "board", "papan tulis", "papan kapur"],
  "camera-tripod": ["camera", "video camera", "film camera", "tripod", "kamera", "kamera video"],
  "acoustic-guitar": ["guitar", "acoustic guitar", "gitar", "gitar akustik"],
  "house-cottage": ["house", "home", "cottage", "village house", "rumah", "rumah desa", "rumah kecil"],
  "bus-stop-shelter": ["bus stop", "bus shelter", "halte", "halte bus"],
  "living-sofa": ["sofa", "couch", "settee", "kursi tamu", "sofa tamu"],
  "dining-plate": ["plate", "dish", "meal", "food", "plate of food", "dinner", "lunch", "piring", "makanan", "hidangan", "sepiring nasi"],
  "kitchen-stove": ["stove", "oven", "cooker", "kitchen stove", "kompor", "oven dapur", "kompor gas"],
  "travel-backpack": ["backpack", "rucksack", "school bag", "schoolbag", "ransel", "tas ransel", "tas sekolah"],
  "desktop-monitor": ["monitor", "computer screen", "display", "screen", "layar", "layar komputer"],
  "tall-bookshelf": ["bookshelf", "bookcase", "library shelf", "rak buku", "lemari buku"],
  "standing-mic": ["microphone", "mic", "mikrofon", "mik"],
  "art-easel": ["easel", "canvas", "painting easel", "kanvas", "kuda kuda lukis", "penyangga kanvas"],
  "soccer-ball": ["ball", "soccer ball", "football", "bola", "bola sepak", "bola kaki"],
  "trophy-cup": ["trophy", "trophy cup", "cup trophy", "award", "piala", "trofi"],
  "potted-cactus": ["cactus", "succulent", "kaktus"],
  "wooden-crate": ["crate", "wooden crate", "cargo crate", "supply crate", "box", "wooden box", "peti kayu", "kotak kayu", "peti kemas kecil"],
  "camping-tent": ["tent", "camping tent", "tenda", "tenda kemah", "kemah"],
  "wooden-rowboat": ["rowboat", "row boat", "canoe", "kayak", "dinghy", "skiff", "sampan", "perahu dayung", "kano", "jukung"],
  "classroom-desk": ["school desk", "student desk", "classroom desk", "meja sekolah", "meja belajar", "bangku sekolah"],
  "espresso-machine": ["coffee machine", "espresso machine", "espresso maker", "mesin kopi"],
  "framed-picture": ["picture", "framed picture", "photo", "photograph", "painting", "portrait", "poster", "certificate", "frame", "foto", "bingkai", "lukisan", "potret", "sertifikat"],
  "parcel-box": ["parcel", "package", "cardboard box", "delivery box", "paket", "kardus", "kotak kardus", "kotak paket", "kotak"],
  "steel-toolbox": ["toolbox", "tool box", "tool kit", "toolkit", "kotak perkakas", "kotak alat", "perkakas"],
  "watering-can": ["watering can", "sprinkling can", "penyiram", "gembor", "penyiram tanaman"],
  "luggage-suitcase": ["suitcase", "luggage", "travel bag", "koper", "tas koper"],
  "sand-locomotive-blue": ["locomotive", "train", "railway engine", "engine train", "kereta", "kereta api", "lokomotif", "sepur"],
  "freight-boxcar": ["boxcar", "freight car", "train car", "railway wagon", "carriage car", "train carriage", "railway carriage", "passenger car", "coach car", "freight wagon", "gerbong", "gerbong kereta", "gerbong barang", "gerbong penumpang"],
  "depot-sand-tower": ["sand tower", "depot tower", "sand depot", "menara pasir"],
};

type LexiconTarget = { kind: "kit"; slug: string } | { kind: "catalog"; assetId: string };

interface LexRow {
  target: LexiconTarget;
  lang: "en" | "id";
}

const STOP_EN = new Set(["a", "an", "the", "some", "small", "big", "large", "tiny", "huge", "giant", "old", "new", "little", "single", "thin", "tall", "short", "long", "pair", "piece", "one", "two", "three", "many", "few", "several", "its", "his", "her", "their", "my", "our", "your"]);
const STOP_ID = new Set(["sebuah", "seekor", "sebatang", "selembar", "sepasang", "beberapa", "banyak", "kecil", "besar", "raksasa", "tua", "baru", "panjang", "pendek", "tinggi", "si", "sang", "itu", "ini", "nya", "satu", "dua", "tiga", "para", "buah", "ekor", "batang", "lembar"]);
const CUT = /\s+(with|holding|carrying|that|which|dengan|berisi|yang|sedang|untuk|for|on|in|at|di|ke|dari|near|beside|dekat|atas|bawah)\s+.*/;

/** Lower case, letters and digits, hyphens as spaces, reduplication folded ("buku-buku" → "buku"). */
export function normalizeNounText(text: string): string {
  const toks = text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/'s\b/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/-/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const out: string[] = [];
  for (const t of toks) if (out[out.length - 1] !== t) out.push(t);
  return out.join(" ");
}

function singular(w: string): string[] {
  const out = [w];
  if (w.length > 4 && w.endsWith("ies")) out.push(`${w.slice(0, -3)}y`);
  if (w.length > 4 && w.endsWith("ves")) out.push(`${w.slice(0, -3)}f`, `${w.slice(0, -3)}fe`);
  if (w.length > 3 && /(ses|xes|zes|ches|shes|oes)$/.test(w)) out.push(w.slice(0, -2));
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us") && !w.endsWith("is")) out.push(w.slice(0, -1));
  if (w === "people") out.push("person");
  if (w === "mice") out.push("mouse");
  if (w === "geese") out.push("goose");
  if (w === "teeth") out.push("tooth");
  if (w === "children") out.push("child");
  return out;
}

let LEXICON: Map<string, LexRow> | null = null;

function lexicon(): Map<string, LexRow> {
  if (LEXICON) return LEXICON;
  const m = new Map<string, LexRow>();
  for (const r of NOUN_KIT_RECIPES) {
    for (const w of r.en) {
      const key = normalizeNounText(w);
      if (!m.has(key)) m.set(key, { target: { kind: "kit", slug: r.slug }, lang: "en" });
    }
    for (const w of r.id) {
      const key = normalizeNounText(w);
      if (!m.has(key)) m.set(key, { target: { kind: "kit", slug: r.slug }, lang: "id" });
    }
  }
  // Curated catalog names win over a kit recipe that shares a word.
  for (const [assetId, names] of Object.entries(CATALOG_NAMES)) {
    for (const w of names) {
      const key = normalizeNounText(w);
      const lang = /\b(meja|kursi|buku|pohon|perahu|kapal|roket|teleskop|komputer|ponsel|telepon|lentera|peti|bola|jam|cangkir|tanaman|batu|lampu|api|tungku|kasur|ranjang|tempat|pintu|mesin|bangku|ayunan|jembatan|sepeda|rambu|papan|kamera|gitar|rumah|halte|sofa|piring|makanan|hidangan|kompor|tas|ransel|layar|rak|mikrofon|kanvas|piala|kaktus|kotak|tenda|kemah|sampan|foto|bingkai|lukisan|paket|kardus|penyiram|gembor|koper|kereta|lokomotif|gerbong|menara|medali|mikroskop|etalase|mercusuar|bingkai|perkakas|sepur|kano|jukung|trofi|potret|sertifikat|hp|handphone|lampion|pelita|petromaks|perapian|kebakaran|harta|tebing|bongkahan|beringin)\b/.test(key)
        ? "id"
        : "en";
      m.set(key, { target: { kind: "catalog", assetId }, lang });
    }
  }
  LEXICON = m;
  return m;
}

export interface NounMatch {
  target: LexiconTarget;
  /** The asset to stage (a kit id with its variant, or a catalog id). */
  assetId: string;
  /** "phrase": the whole noun phrase is a known name; "head": a known name inside it. */
  how: "phrase" | "head";
  matched: string;
  variant?: string;
}

function findVariant(rest: string, recipe: KitRecipe | undefined, full: string): string | undefined {
  if (!recipe) return undefined;
  if (isFlag(recipe)) {
    for (const [nation, d] of Object.entries(FLAG_DESIGNS)) {
      if (d.words.some((w) => ` ${full} `.includes(` ${normalizeNounText(w)} `))) return nation;
    }
  }
  const padded = ` ${rest} `;
  for (const [key, m] of Object.entries(MATERIALS)) if (m.words.some((w) => padded.includes(` ${normalizeNounText(w)} `))) return key;
  for (const [key, c] of Object.entries(COLOURS)) if (c.words.some((w) => padded.includes(` ${normalizeNounText(w)} `))) return key;
  return undefined;
}

const variantWords = (): Set<string> => {
  const s = new Set<string>();
  for (const c of Object.values(COLOURS)) for (const w of c.words) for (const t of normalizeNounText(w).split(" ")) s.add(t);
  for (const c of Object.values(MATERIALS)) for (const w of c.words) for (const t of normalizeNounText(w).split(" ")) s.add(t);
  return s;
};
let VARIANT_WORDS: Set<string> | null = null;

/**
 * Finds the thing a noun phrase names ("a red bottle", "botol kaca", "bendera Indonesia",
 * "rescue dogs", "bag of flour"). English puts the head noun last, Indonesian first; "X of Y"
 * names X (with Y as its contents). Null when no name is known.
 */
export function matchNoun(phrase: string): NounMatch | null {
  const lex = lexicon();
  VARIANT_WORDS ??= variantWords();
  const full = normalizeNounText(phrase);
  const cut = full.replace(CUT, "").trim();
  const ofSplit = cut.split(/\s+(?:of|from)\s+/);
  const head = ofSplit[0] ?? cut;
  const complement = ofSplit[1] ?? "";
  const clean = (s: string): string[] => s.split(" ").filter((t) => t && !STOP_EN.has(t) && !STOP_ID.has(t));
  const headToks = clean(head);
  const compToks = clean(complement);
  if (headToks.length === 0) return null;
  const variantFree = headToks.filter((t) => !VARIANT_WORDS!.has(t));

  const target = (row: LexRow, matched: string, how: NounMatch["how"]): NounMatch => {
    if (row.target.kind === "catalog") return { target: row.target, assetId: row.target.assetId, how, matched };
    const recipe = BY_SLUG.get(row.target.slug);
    const variant = findVariant(headToks.join(" "), recipe, full);
    return { target: row.target, assetId: kitAssetId(row.target.slug, variant), how, matched, ...(variant ? { variant } : {}) };
  };
  const lookup = (toks: string[]): LexRow | undefined => {
    const key = toks.join(" ");
    const hit = lex.get(key);
    if (hit) return hit;
    // Plural forms: try the singular of the last word (EN) and of the first (ID never inflects).
    const last = toks[toks.length - 1]!;
    for (const s of singular(last).slice(1)) {
      const h = lex.get([...toks.slice(0, -1), s].join(" "));
      if (h) return h;
    }
    return undefined;
  };

  // 1) The whole phrase: "X of Y" as "Y X" ("bag of flour" → "flour bag"), then as written.
  const candidates: string[][] = [];
  if (compToks.length > 0) candidates.push([...compToks, ...headToks], [...headToks, "of", ...compToks]);
  candidates.push(headToks);
  if (variantFree.length > 0 && variantFree.length !== headToks.length) candidates.push(variantFree);
  for (const c of candidates) {
    const row = lookup(c);
    if (row) return target(row, c.join(" "), "phrase");
  }

  // 2) A known name inside the phrase, longest first; English heads sit on the right,
  //    Indonesian heads on the left.
  const toks = headToks;
  for (let n = Math.min(4, toks.length); n >= 1; n--) {
    let best: { row: LexRow; at: number; matched: string } | null = null;
    let bestScore = -Infinity;
    for (let i = 0; i + n <= toks.length; i++) {
      const slice = toks.slice(i, i + n);
      if (n === 1 && VARIANT_WORDS.has(slice[0]!)) continue;
      const row = lookup(slice);
      if (!row) continue;
      const score = row.lang === "en" ? i : -i;
      if (score > bestScore) {
        bestScore = score;
        best = { row, at: i, matched: slice.join(" ") };
      }
    }
    if (best) return target(best.row, best.matched, "head");
  }
  // 3) The complement alone ("glass of water" → water) when the head is unknown.
  for (let n = Math.min(3, compToks.length); n >= 1; n--) {
    for (let i = 0; i + n <= compToks.length; i++) {
      const row = lookup(compToks.slice(i, i + n));
      if (row) return target(row, compToks.slice(i, i + n).join(" "), "head");
    }
  }
  return null;
}

