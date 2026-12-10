import {
  type CatalogPropEntry,
  findCatalogProp,
  getAllAvailableCatalogProps,
  getCompatibleMotionClipsForAsset,
  matchUniversalCatalogArchetype,
} from "@mehan-studio/assets-core";
import {
  type AssetAssemblyPolicy,
  type CastAccessory,
  extractMechanismRoleSuffix,
  type ObjectActionMotion,
  type ObjectIdleMotion,
  type SceneDocumentV1,
  SceneDocumentV1Schema,
  type StorySceneAct,
} from "@mehan-studio/schema";

export interface BuildUniversalSceneOptions {
  episodeSlug: string;
  prompt: string;
  preferredStyleId?: string;
  /**
   * Asset assembly mode (`"local_only" | "smart_hybrid" | "custom_code"`):
   * - `"local_only"`: 100% offline Local Bank (75 built-ins + `custom-library/asset-bank/`), 0 external requests
   * - `"smart_hybrid"` (default): Local Bank first, queries 100K Sand3D Hub only for exotic nouns
   * - `"custom_code"`: Allows custom module scaffolding (discouraged for token efficiency)
   */
  assetPolicy?: AssetAssemblyPolicy;
  /**
   * Optional workspace-pinned `custom-library/asset-bank/` entries merged into Tier 1 lookup.
   */
  extraLocalCatalogProps?: readonly CatalogPropEntry[];
  /**
   * Controls narrative arc depth:
   * - `"short15s"` (default for 1-2 short sentences unless multi-scene keywords/sentences appear)
   * - `"standard"` (3-4 distinct StorySceneActs across changing locations, ~28-40s)
   * - `"full60s"` (5 distinct StorySceneActs with complete 1-minute story arc, ~55-65s)
   * - `"test8s"` (ultra-compact test clip)
   */
  durationTarget?: "test8s" | "short15s" | "standard" | "full60s";
  castMode?: "alamehan" | "stickman" | "mannequin" | "object_only";
  episodeLang?: "en" | "id";
  canvasFormat?: "9:16" | "16:9" | "1:1";
  lightMood?: SceneDocumentV1["environment"]["lightMood"];
  captionStyle?: SceneDocumentV1["captionStyle"];
  multiScene?: boolean;
  baseScene?: SceneDocumentV1;
}

const KNOWN_JOINT_DEFAULTS: Readonly<
  Record<string, { joint: string; target: number; durationSec: number }>
> = {
  "coastal-lighthouse": { joint: "beacon_spin", target: 3.14, durationSec: 2.2 },
  "wooden-sailboat": { joint: "sail_trim", target: 0.55, durationSec: 1.4 },
  "brass-telescope": { joint: "azimuth_joint", target: 0.48, durationSec: 1.35 },
  "modern-laptop": { joint: "lid_open", target: 0.22, durationSec: 0.9 },
  "ergonomic-chair": { joint: "seat_swivel", target: 0.65, durationSec: 1.2 },
  "treasure-chest": { joint: "lid_hinge", target: -0.95, durationSec: 1.1 },
  "world-globe": { joint: "globe_spin", target: 2.8, durationSec: 2.0 },
  "pendulum-clock": { joint: "pendulum_swing", target: -0.26, durationSec: 1.0 },
  "glass-display-case": { joint: "hood_lift", target: 0.36, durationSec: 1.1 },
  "aqua-regia-jar": { joint: "lid_lift", target: 0.14, durationSec: 0.8 },
  microscope: { joint: "focus_rack", target: 0.03, durationSec: 0.8 },
  "wooden-door": { joint: "door_hinge", target: 1.12, durationSec: 1.2 },
  "washing-machine": { joint: "drum_spin", target: 6.28, durationSec: 2.0 },
  "playground-swing": { joint: "swing_arc", target: 0.48, durationSec: 1.5 },
  "suspension-bridge": { joint: "deck_bounce", target: -0.05, durationSec: 1.0 },
  "vintage-bicycle": { joint: "handlebar_turn", target: 0.34, durationSec: 1.1 },
  "camera-tripod": { joint: "pan_head", target: 0.52, durationSec: 1.2 },
  "kitchen-stove": { joint: "oven_door", target: 0.88, durationSec: 1.1 },
  "desktop-monitor": { joint: "screen_tilt", target: 0.18, durationSec: 0.9 },
  "standing-mic": { joint: "boom_tilt", target: 0.25, durationSec: 0.8 },
  "first-aid-kit": { joint: "lid_hinge", target: 1.15, durationSec: 0.9 },
  "parcel-box": { joint: "flap_open", target: 1.55, durationSec: 1.0 },
  "steel-toolbox": { joint: "lid_open", target: -1.15, durationSec: 1.0 },
  "luggage-suitcase": { joint: "handle_extend", target: 0.2, durationSec: 0.9 },
};

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "into",
  "onto",
  "over",
  "under",
  "across",
  "through",
  "about",
  "how",
  "why",
  "what",
  "when",
  "where",
  "who",
  "that",
  "this",
  "these",
  "those",
  "their",
  "there",
  "every",
  "short",
  "film",
  "video",
  "animation",
  "story",
  "scene",
  "scenes",
  "stage",
  "make",
  "build",
  "create",
  "show",
  "watch",
  "explain",
  "explaining",
  "turns",
  "turning",
  "inside",
  "outside",
  "beside",
  "near",
  "lonely",
  "curious",
  "ancient",
  "modern",
  "glowing",
  "bright",
  "dark",
  "golden",
  "midnight",
  "stormy",
  "storm",
  "quiet",
  "fast",
  "slow",
  "small",
  "giant",
  "tiny",
  "young",
  "old",
  "keeper",
  "scientist",
  "astronaut",
  "developer",
  "creator",
  "person",
  "man",
  "woman",
  "child",
  "full",
  "minute",
  "minutes",
  "complete",
  "yang",
  "dan",
  "dengan",
  "dalam",
  "untuk",
  "dari",
  "pada",
  "tentang",
  "bagaimana",
  "kenapa",
  "mengapa",
  "ketika",
  "saat",
  "sebuah",
  "seorang",
  "bikin",
  "buat",
  "cerita",
  "animasi",
  "utuh",
  "lengkap",
  "menit",
  "adegan",
]);

/**
 * High-value physical 3D object nouns available in `Sandflow/sand3d-*` (100K `CC-BY-4.0` Hub)
 * when not already covered by our 75 bundled offline `Sand3D` + everyday `.glb` assets.
 */
const SAND3D_PHYSICAL_NOUN_HINTS = new Set([
  "motorcycle",
  "scooter",
  "truck",
  "train",
  "airplane",
  "aircraft",
  "helicopter",
  "drone",
  "submarine",
  "anchor",
  "compass",
  "projector",
  "microphone",
  "speaker",
  "radio",
  "television",
  "monitor",
  "keyboard",
  "printer",
  "piano",
  "violin",
  "drum",
  "trumpet",
  "saxophone",
  "vase",
  "teapot",
  "kettle",
  "bottle",
  "plate",
  "bowl",
  "pan",
  "stove",
  "fridge",
  "refrigerator",
  "sofa",
  "couch",
  "cabinet",
  "wardrobe",
  "bookshelf",
  "chandelier",
  "fan",
  "windmill",
  "turbine",
  "fountain",
  "statue",
  "fence",
  "ladder",
  "wheelbarrow",
  "hammer",
  "wrench",
  "anvil",
  "gear",
  "valve",
  "engine",
  "robot",
  "sword",
  "shield",
  "crown",
  "hourglass",
  "scale",
  "trophy",
  "backpack",
  "suitcase",
  "umbrella",
  "bell",
  "candle",
  "mushroom",
  "cactus",
  "pine",
  "palm",
  "coral",
]);

const COMPOUND_PHRASE_TO_ASSET: ReadonlyArray<[RegExp, string]> = [
  [/\btempat\s+tidur\b/gi, "cozy-bed"],
  [/\bmesin\s+cuci\b/gi, "washing-machine"],
  [/\bmeja\s+kafe\b/gi, "cafe-round-table"],
  [/\bbangku\s+taman\b/gi, "park-bench"],
  [/\blampu\s+jalan\b/gi, "street-lamp"],
  [/\bpapan\s+tulis\b/gi, "standing-whiteboard"],
  [/\bpapan\s+petunjuk\b/gi, "wooden-signpost"],
  [/\bapi\s+unggun\b/gi, "sand3d-campfire"],
  [/\bhalte\s+bus\b/gi, "bus-stop-shelter"],
  [/\bstreet\s+lamps?\b/gi, "street-lamp"],
  [/\bpark\s+bench(?:es)?\b/gi, "park-bench"],
  [/\bbus\s+stops?\b/gi, "bus-stop-shelter"],
  [/\bcafe\s+tables?\b/gi, "cafe-round-table"],
  [/\bwashing\s+machines?\b/gi, "washing-machine"],
  [/\bsand3d\s+chairs?\b/gi, "sand3d-chair"],
  [/\bsand3d\s+lamps?\b/gi, "sand3d-lamp"],
  [/\bwooden\s+doors?\b/gi, "wooden-door"],
  [/\bcozy\s+beds?\b/gi, "cozy-bed"],
  [/\brak\s+buku\b/gi, "tall-bookshelf"],
  [/\bmesin\s+kopi\b/gi, "espresso-machine"],
  [/\bkotak\s+p3k\b/gi, "first-aid-kit"],
  [/\bfirst\s+aid(?:\s+kit)?\b/gi, "first-aid-kit"],
  [/\bkotak\s+perkakas\b/gi, "steel-toolbox"],
  [/\bpeti\s+kayu\b/gi, "wooden-crate"],
  [/\bmeja\s+(?:sekolah|kelas)\b/gi, "classroom-desk"],
  [/\bperahu\s+dayung\b/gi, "wooden-rowboat"],
  [/\bshopping\s+carts?\b/gi, "shopping-cart"],
  [/\bcoffee\s+machines?\b/gi, "espresso-machine"],
  [/\btraffic\s+cones?\b/gi, "traffic-cone"],
  [/\bsoccer\s+balls?\b/gi, "soccer-ball"],
];

const INDONESIAN_NOUN_TO_ENGLISH: Readonly<Record<string, string>> = {
  mercusuar: "lighthouse",
  perahu: "sailboat",
  sampan: "wooden-rowboat",
  kapal: "sailboat",
  roket: "rocket",
  teleskop: "telescope",
  komputer: "desktop-monitor",
  monitor: "desktop-monitor",
  layar: "desktop-monitor",
  laptop: "laptop",
  ponsel: "smartphone",
  hp: "smartphone",
  meja: "desk",
  kursi: "sand3d-chair",
  sofa: "living-sofa",
  bangku: "park-bench",
  kasur: "cozy-bed",
  ranjang: "cozy-bed",
  pintu: "wooden-door",
  gerbang: "sand3d-gate",
  rak: "sand3d-rack",
  kolam: "sand3d-pond",
  kristal: "sand3d-crystals",
  ayunan: "playground-swing",
  jembatan: "suspension-bridge",
  rumah: "house-cottage",
  pondok: "house-cottage",
  halte: "bus-stop-shelter",
  papan: "standing-whiteboard",
  kanvas: "art-easel",
  lukisan: "art-easel",
  mikrofon: "standing-mic",
  piring: "dining-plate",
  kompor: "kitchen-stove",
  ransel: "travel-backpack",
  tas: "travel-backpack",
  koper: "luggage-suitcase",
  piala: "trophy-cup",
  bola: "soccer-ball",
  kaktus: "potted-cactus",
  tenda: "camping-tent",
  troli: "shopping-cart",
  paket: "parcel-box",
  kardus: "parcel-box",
  perkakas: "steel-toolbox",
  penyiram: "watering-can",
  bingkai: "framed-picture",
  foto: "framed-picture",
  kerucut: "traffic-cone",
  tripod: "camera-tripod",
  buku: "books",
  lentera: "lantern",
  lampu: "sand3d-lamp",
  peti: "chest",
  globe: "globe",
  bumi: "globe",
  jam: "clock",
  kopi: "mug",
  cangkir: "mug",
  tanaman: "plant",
  bunga: "flower",
  daun: "plant",
  pohon: "tree",
  batu: "sand3d-boulder",
  mobil: "car",
  sepeda: "vintage-bicycle",
  gitar: "acoustic-guitar",
  piano: "piano",
  kamera: "camera-tripod",
  payung: "umbrella",
  pedang: "sword",
  mahkota: "crown",
  robot: "robot",
};

interface ExtractedPropCandidate {
  id: string;
  label: string;
  isSurfaceCarrier: boolean;
  isSeatCarrier: boolean;
  canMountOnSurface: boolean;
  source:
    | { type: "catalog"; assetId: string }
    | {
        type: "sand3d";
        query: string;
        fallbackAssetId: string;
      };
  catalogFallback: CatalogPropEntry;
}

interface WorldClassification {
  builder: SceneDocumentV1["environment"]["builder"];
  lightMood: SceneDocumentV1["environment"]["lightMood"];
  timeOfDay01: number;
  costumeId: string;
  accessory: CastAccessory;
  stemPackId: string;
  storyGenre: SceneDocumentV1["storyGenre"];
  defaultDomainProps: string[];
  sceneTitleEn: string;
  sceneTitleId: string;
}

function hashPromptSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (Math.abs(h) % 8999) + 1000;
}

function detectLanguage(prompt: string): "en" | "id" {
  if (
    /\b(yang|dengan|dalam|untuk|kenapa|bagaimana|sebuah|seorang|cerita|adegan|menit|perahu|mercusuar|tanaman|roket|kamar|jalan|taman|pantai|rumah|sepeda|danau|senja|bangku)\b/i.test(
      prompt,
    )
  ) {
    return "id";
  }
  return /\bdan\b/.test(prompt) ? "id" : "en";
}

function classifyWorldAndMood(prompt: string, styleId: string): WorldClassification {
  const low = prompt.toLowerCase();
  const isNight = /\b(night|midnight|dark|stars|moonlight|campfire|malam|gelap|bintang|unggun)\b/.test(
    low,
  );
  const isStorm = /\b(storm|stormy|rain|thunder|fog|mist|badai|hujan|kabut)\b/.test(low);
  const isGolden = /\b(dawn|sunrise|sunset|golden|dusk|senja|fajar|pagi|sore)\b/.test(low);
  const isFactual =
    /\b(how|why|explain|science|history|formula|mechanism|whiteboard|bagaimana|kenapa|sejarah|cara)\b/.test(
      low,
    );

  if (
    /\b(sea|ocean|harbor|coast|beach|lighthouse|beacon|sailboat|sail|sailing|pier|dock|mast|anchor|reef|boat|ship|island|wave|laut|pantai|pelabuhan|mercusuar|perahu|layar|ombak|kapal|dermaga|jangkar|karang)\b/.test(
      low,
    )
  ) {
    return {
      builder: "coastal_water",
      lightMood: isStorm ? "overcast_storm" : isNight ? "practical_night" : "golden_hour",
      timeOfDay01: isNight ? 0.88 : 0.24,
      costumeId: "maritime-parka",
      accessory: "cap",
      stemPackId: isStorm ? "acoustic-tension-01" : "storybook-warm-01",
      storyGenre: "fiction",
      defaultDomainProps: ["coastal-lighthouse", "wooden-sailboat"],
      sceneTitleEn: "Coastal Horizon",
      sceneTitleId: "Tepi Pantai",
    };
  }

  if (
    /\b(mars|planet|space|astronaut|rocket|orbit|moon|cosmos|galaxy|alien|crater|antariksa|roket|planet|bulan)\b/.test(
      low,
    )
  ) {
    return {
      builder: "planet_surface",
      lightMood: isNight ? "practical_night" : "dusk",
      timeOfDay01: 0.72,
      costumeId: "astronaut-eva",
      accessory: "none",
      stemPackId: "acoustic-tension-01",
      storyGenre: "fiction",
      defaultDomainProps: ["space-rocket", "sand3d-crystals"],
      sceneTitleEn: "Outer World",
      sceneTitleId: "Permukaan Planet",
    };
  }

  if (
    /\b(forest|woods|jungle|tree|botany|photosynthesis|plant|leaf|garden|park|bench|swing|campfire|pond|bridge|nature|flora|hutan|pohon|tanaman|daun|taman|bangku|ayunan|kolam|jembatan)\b/.test(
      low,
    )
  ) {
    return {
      builder: "forest_clearing",
      lightMood: isNight ? "practical_night" : isGolden ? "golden_hour" : "daylight",
      timeOfDay01: isNight ? 0.86 : isGolden ? 0.28 : 0.42,
      costumeId: "casual-hoodie",
      accessory: "none",
      stemPackId: "storybook-warm-01",
      storyGenre: "fiction",
      defaultDomainProps: isNight
        ? ["sand3d-campfire", "park-bench", "oak-tree"]
        : ["park-bench", "oak-tree", "sand3d-pond"],
      sceneTitleEn: "Park & Woods",
      sceneTitleId: "Taman & Alam",
    };
  }

  if (
    /\b(car|sedan|drift|crash|highway|road|street|bus|commute|city|avenue|stunt|vehicle|telemetry|brake|mobil|jalan|kota|halte|tabrak|balap)\b/.test(
      low,
    )
  ) {
    const useWhitebox =
      styleId === "whitebox-lab" || /\b(whitebox|telemetry|test|arena)\b/.test(low);
    const isEverydayStreet =
      /\b(bicycle|bike|bus|street|commute|walk|city|avenue|halte|sepeda|kota|jalan)\b/.test(low) &&
      !/\b(car|sedan|drift|crash|stunt|mobil|tabrak|balap)\b/.test(low);
    return {
      builder: useWhitebox ? "whitebox_arena" : "exterior_road",
      lightMood: useWhitebox ? "studio_bright" : isNight ? "practical_night" : "daylight",
      timeOfDay01: isNight ? 0.85 : 0.46,
      costumeId: useWhitebox
        ? "crash-test-suit"
        : isEverydayStreet
          ? "casual-hoodie"
          : "street-driver",
      accessory: isEverydayStreet ? "cap" : "none",
      stemPackId: isEverydayStreet ? "storybook-warm-01" : "kinetic-pulse-01",
      storyGenre: "fiction",
      defaultDomainProps: isEverydayStreet
        ? ["bus-stop-shelter", "vintage-bicycle", "street-lamp"]
        : ["rage-sedan", "street-barrier"],
      sceneTitleEn: isEverydayStreet ? "City Street" : "Open Road",
      sceneTitleId: isEverydayStreet ? "Jalan Kota" : "Lintasan Jalan",
    };
  }

  if (
    /\b(chemistry|chemical|acid|nobel|reagent|microscope|laboratory|beaker|flask|kimia|laboratorium|mikroskop|asam)\b/.test(
      low,
    )
  ) {
    return {
      builder: "interior_room",
      lightMood: isNight ? "tense_lab" : "daylight",
      timeOfDay01: 0.4,
      costumeId: "lab-coat-1940",
      accessory: "glasses",
      stemPackId: "acoustic-tension-01",
      storyGenre: "fiction",
      defaultDomainProps: ["wooden-workbench", "microscope", "aqua-regia-jar"],
      sceneTitleEn: "Research Lab",
      sceneTitleId: "Ruang Riset",
    };
  }

  if (
    /\b(bedroom|wake|sleep|bed|door|morning|laundry|wash|home|house|kamar|tidur|bangun|kasur|pintu|cuci|rumah)\b/.test(
      low,
    )
  ) {
    return {
      builder: "interior_room",
      lightMood: isNight ? "practical_night" : "golden_hour",
      timeOfDay01: isNight ? 0.85 : 0.25,
      costumeId: "casual-hoodie",
      accessory: "none",
      stemPackId: "storybook-warm-01",
      storyGenre: "fiction",
      defaultDomainProps: ["cozy-bed", "wooden-door", "sand3d-lamp"],
      sceneTitleEn: "Morning Room",
      sceneTitleId: "Kamar Pagi",
    };
  }

  if (
    /\b(laptop|computer|code|coding|software|ai|app|phone|smartphone|desk|office|workspace|whiteboard|meeting|coffee|cafe|book|library|clock|chest|room|kantor|meja|papan|buku|kopi|kafe|jam|ruang)\b/.test(
      low,
    )
  ) {
    const isCafe = /\b(cafe|coffee|tea|kafe|kopi|cangkir)\b/.test(low) && !/\b(code|coding|office|kantor)\b/.test(low);
    return {
      builder: styleId === "whitebox-lab" ? "editorial_cyclorama" : "interior_room",
      lightMood: isNight ? "practical_night" : "daylight",
      timeOfDay01: isNight ? 0.84 : 0.38,
      costumeId: /\b(history|professor|clock|library|book)\b/.test(low)
        ? "scholar-suit"
        : "casual-hoodie",
      accessory: /\b(code|coding|office|professor|book|whiteboard|kantor|buku)\b/.test(low)
        ? "glasses"
        : "none",
      stemPackId: styleId === "whitebox-lab" ? "whitebox-telemetry-01" : "storybook-warm-01",
      storyGenre: "fiction",
      defaultDomainProps: isCafe
        ? ["cafe-round-table", "sand3d-chair", "ceramic-mug"]
        : ["studio-desk", "modern-laptop", "sand3d-chair"],
      sceneTitleEn: isCafe ? "Corner Cafe" : "Studio Room",
      sceneTitleId: isCafe ? "Sudut Kafe" : "Ruang Kerja",
    };
  }

  if (
    styleId === "whitebox-lab" ||
    (isFactual && /\b(metric|chart|system|architecture|product)\b/.test(low))
  ) {
    return {
      builder: "editorial_cyclorama",
      lightMood: "studio_bright",
      timeOfDay01: 0.45,
      costumeId: "casual-hoodie",
      accessory: "glasses",
      stemPackId: "whitebox-telemetry-01",
      storyGenre: "fiction",
      defaultDomainProps: ["standing-whiteboard", "studio-desk", "world-globe"],
      sceneTitleEn: "Explain Stage",
      sceneTitleId: "Panggung Penjelasan",
    };
  }

  return {
    builder: "open_horizon",
    lightMood: isNight ? "practical_night" : isStorm ? "overcast_storm" : "golden_hour",
    timeOfDay01: isNight ? 0.85 : 0.3,
    costumeId: "casual-hoodie",
    accessory: "none",
    stemPackId: "storybook-warm-01",
    storyGenre: "fiction",
    defaultDomainProps: ["house-cottage", "wooden-signpost", "sand3d-boulder"],
    sceneTitleEn: "Open Horizon",
    sceneTitleId: "Bentang Cakrawala",
  };
}

function extractPropsFromText(
  text: string,
  defaultDomainAssetIds: readonly string[],
  propPrefix = "prop",
  environmentBuilder?: SceneDocumentV1["environment"]["builder"],
  assetPolicy: AssetAssemblyPolicy = "smart_hybrid",
  availableLocalProps: readonly CatalogPropEntry[] = getAllAvailableCatalogProps(),
): ExtractedPropCandidate[] {
  let preprocessed = text.toLowerCase();
  for (const [pattern, replacement] of COMPOUND_PHRASE_TO_ASSET) {
    preprocessed = preprocessed.replace(pattern, replacement);
  }

  const rawTokens = preprocessed
    .split(/[^a-z0-9-]+/)
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));

  const normalizedTokens = rawTokens.map((t) => INDONESIAN_NOUN_TO_ENGLISH[t] ?? t);
  const chosen: ExtractedPropCandidate[] = [];
  const usedCatalogIds = new Set<string>();
  const usedQueries = new Set<string>();

  const makeCatalogCandidate = (entry: CatalogPropEntry, idx: number): ExtractedPropCandidate => {
    const isCarrier =
      entry.id === "studio-desk" ||
      entry.id === "wooden-workbench" ||
      entry.id === "cafe-round-table" ||
      entry.id === "classroom-desk" ||
      entry.id === "kitchen-stove" ||
      entry.id === "sand3d-rack" ||
      entry.id === "glass-display-case";
    const isSeat =
      Boolean(entry.sockets?.seat) ||
      entry.id === "sand3d-chair" ||
      entry.id === "ergonomic-chair" ||
      entry.id === "living-sofa" ||
      entry.id === "park-bench" ||
      entry.id === "park-bench-lamp" ||
      entry.id === "playground-swing";
    const isSmall =
      entry.dimensions[0] <= 0.6 && entry.dimensions[1] <= 0.6 && entry.dimensions[2] <= 0.45;
    return {
      id: `${entry.id.split("-")[0]}-${idx + 1}`,
      label: entry.titleEn,
      isSurfaceCarrier: isCarrier,
      isSeatCarrier: isSeat,
      canMountOnSurface: isSmall && !isCarrier && !isSeat,
      source: { type: "catalog", assetId: entry.id },
      catalogFallback: entry,
    };
  };

  const MATERIAL_MODIFIERS = new Set([
    "stone",
    "wooden",
    "wood",
    "brass",
    "glass",
    "iron",
    "steel",
    "gold",
    "golden",
    "ceramic",
    "paper",
    "metal",
    "vintage",
    "modern",
    "cozy",
    "acoustic",
  ]);

  const stageableLocalProps = availableLocalProps.filter((p) => p.stageRole !== "vignette");

  const findDirectCatalogProp = (word: string, nextWord?: string): CatalogPropEntry | undefined => {
    const singular = word.endsWith("s") && word.length > 3 ? word.slice(0, -1) : word;
    if (nextWord && nextWord.length >= 3 && !STOPWORDS.has(nextWord)) {
      const nextSing = nextWord.endsWith("s") && nextWord.length > 3 ? nextWord.slice(0, -1) : nextWord;
      const bigram = `${singular} ${nextSing}`;
      const bigramHits = stageableLocalProps.filter((p) => {
        const tLow = p.titleEn.toLowerCase();
        return tLow.includes(bigram) || p.id.includes(`${singular}-${nextSing}`);
      });
      if (bigramHits.length > 0) {
        bigramHits.sort(
          (a, b) =>
            ((b.nJoints ?? b.joints?.length ?? 0) > 0 ? 10 : 0) +
            (b.isBaked !== false ? 4 : 0) -
            (((a.nJoints ?? a.joints?.length ?? 0) > 0 ? 10 : 0) + (a.isBaked !== false ? 4 : 0)),
        );
        return bigramHits[0];
      }
    }
    const exactBuiltIn =
      stageableLocalProps.find(
        (p) =>
          p.id === `bank-${word}` ||
          p.id === `bank-${singular}` ||
          p.id === word ||
          p.id === singular,
      ) ??
      stageableLocalProps.find(
        (p) =>
          p.id.startsWith("bank-") &&
          (p.tags.includes(word) || p.tags.includes(singular)),
      ) ??
      stageableLocalProps.find(
        (p) =>
          p.sourceOrigin !== "sand3d_shard" &&
          (p.tags.includes(word) || p.tags.includes(singular)),
      );
    if (exactBuiltIn) return exactBuiltIn;

    const wordRx = new RegExp(`\\b(${word}|${singular})\\b`, "i");
    const vaultHits = stageableLocalProps.filter(
      (p) => p.tags.includes(word) || p.tags.includes(singular) || wordRx.test(p.titleEn),
    );
    if (vaultHits.length > 0) {
      vaultHits.sort(
        (a, b) =>
          ((b.nJoints ?? b.joints?.length ?? 0) > 0 ? 10 : 0) +
          (b.isBaked !== false ? 4 : 0) -
          (((a.nJoints ?? a.joints?.length ?? 0) > 0 ? 10 : 0) + (a.isBaked !== false ? 4 : 0)),
      );
      return vaultHits[0];
    }
    return undefined;
  };

  for (let ti = 0; ti < normalizedTokens.length; ti += 1) {
    if (chosen.length >= 4) break;
    const tok = normalizedTokens[ti]!;
    const nextTok = normalizedTokens[ti + 1];
    if (
      MATERIAL_MODIFIERS.has(tok) &&
      nextTok &&
      (findDirectCatalogProp(nextTok) || SAND3D_PHYSICAL_NOUN_HINTS.has(nextTok))
    ) {
      continue;
    }

    // Tier 1 (Asset-First): Local offline 75 cleanroom/Sand3D `.glb`s + pinned `LocalAssetBank` + Sovereign Sand3D Vault
    const INDOOR_ONLY_OUTDOOR_BLOCK = new Set([
      "washing-machine",
      "kitchen-stove",
      "cozy-bed",
      "wooden-door",
      "tall-bookshelf",
      "desktop-monitor",
    ]);
    const isOutdoorWorld =
      Boolean(environmentBuilder) &&
      environmentBuilder !== "interior_room" &&
      environmentBuilder !== "editorial_cyclorama" &&
      environmentBuilder !== "whitebox_arena";
    const directProp = findDirectCatalogProp(tok, nextTok);
    if (
      directProp &&
      !usedCatalogIds.has(directProp.id) &&
      !(isOutdoorWorld && INDOOR_ONLY_OUTDOOR_BLOCK.has(directProp.id))
    ) {
      usedCatalogIds.add(directProp.id);
      chosen.push(makeCatalogCandidate(directProp, chosen.length));
      if (
        nextTok &&
        directProp.titleEn.toLowerCase().includes(`${tok.replace(/s$/, "")} ${nextTok.replace(/s$/, "")}`)
      ) {
        ti += 1;
      }
      continue;
    }

    // Tier 2: Under `local_only`, resolve strictly to the closest offline Local Bank archetype (0 network calls).
    // Under `smart_hybrid` or `custom_code`, query 100K `Sandflow/sand3d-*` HuggingFace Hub with offline fallback.
    const singular =
      tok.endsWith("s") && !tok.endsWith("ss") && !tok.endsWith("us") && tok.length > 4
        ? tok.slice(0, -1)
        : tok;
    if (
      (SAND3D_PHYSICAL_NOUN_HINTS.has(tok) || SAND3D_PHYSICAL_NOUN_HINTS.has(singular)) &&
      !usedQueries.has(singular)
    ) {
      usedQueries.add(singular);
      const fallback = matchUniversalCatalogArchetype(singular);
      if (assetPolicy === "local_only") {
        if (!usedCatalogIds.has(fallback.id)) {
          usedCatalogIds.add(fallback.id);
          chosen.push(makeCatalogCandidate(fallback, chosen.length));
        }
        continue;
      }
      const isSmall =
        fallback.dimensions[0] <= 0.45 &&
        fallback.dimensions[1] <= 0.55 &&
        fallback.dimensions[2] <= 0.45;
      chosen.push({
        id: `${singular.replace(/[^a-z0-9]/g, "")}-${chosen.length + 1}`,
        label: singular,
        isSurfaceCarrier: false,
        isSeatCarrier: false,
        canMountOnSurface: isSmall,
        source: {
          type: "sand3d",
          query: singular,
          fallbackAssetId: fallback.id,
        },
        catalogFallback: fallback,
      });
    }
  }

  const isIndoorOrEditorial =
    !environmentBuilder ||
    environmentBuilder === "interior_room" ||
    environmentBuilder === "editorial_cyclorama";
  const hasSmallItem = chosen.some((c) => c.canMountOnSurface);
  const hasCarrier = chosen.some((c) => c.isSurfaceCarrier);
  if (isIndoorOrEditorial && hasSmallItem && !hasCarrier) {
    const carrierId = /\b(chemistry|acid|reagent|nobel|beaker)\b/i.test(text)
      ? "wooden-workbench"
      : /\b(cafe|coffee|tea|kafe|kopi)\b/i.test(text)
        ? "cafe-round-table"
        : /\b(cook|stove|kitchen|masak|kompor|dapur)\b/i.test(text)
          ? "kitchen-stove"
          : "studio-desk";
    const carrierEntry =
      availableLocalProps.find((p) => p.id === carrierId) ?? findCatalogProp(carrierId);
    if (carrierEntry && !usedCatalogIds.has(carrierEntry.id)) {
      usedCatalogIds.add(carrierEntry.id);
      chosen.unshift(makeCatalogCandidate(carrierEntry, 0));
    }
  }

  if (chosen.length === 0) {
    for (const assetId of defaultDomainAssetIds) {
      const entry =
        availableLocalProps.find((p) => p.id === assetId) ?? findCatalogProp(assetId);
      if (entry && !usedCatalogIds.has(entry.id)) {
        usedCatalogIds.add(entry.id);
        chosen.push(makeCatalogCandidate(entry, chosen.length));
      }
    }
  }

  return chosen.slice(0, 4).map((item, idx) => ({
    ...item,
    id: `${propPrefix}-${idx + 1}-${item.id.replace(/[^a-z0-9-]+/g, "").slice(0, 14) || "item"}`,
  }));
}

function stageExtractedPropsForAct(
  extracted: readonly ExtractedPropCandidate[],
  hasCompanion: boolean,
  isObjectOnly = false,
  envBuilder: SceneDocumentV1["environment"]["builder"] = "interior_room",
): {
  stagedProps: SceneDocumentV1["props"];
  focalProp: ExtractedPropCandidate | undefined;
  seatProp: ExtractedPropCandidate | undefined;
} {
  const carrier = extracted.find((p) => p.isSurfaceCarrier);
  const alignSlots: Array<"center" | "right" | "left"> = ["center", "right", "left"];
  let surfaceSlotIdx = 0;

  const groundAnchorAngles: readonly number[] = isObjectOnly
    ? [16, -18, 12, -22]
    : [-16, 14, -24, 10];
  let groundSlotIdx = 0;
  const placedGroundBoxes: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> =
    isObjectOnly
      ? []
      : [
          // Reserve lead footprint at (-0.78, -0.24)
          { minX: -1.15, maxX: -0.38, minZ: -0.62, maxZ: 0.22 },
        ];
  if (!isObjectOnly && hasCompanion) {
    // Reserve companion footprint at (0.84, -0.26)
    placedGroundBoxes.push({ minX: 0.44, maxX: 1.22, minZ: -0.64, maxZ: 0.2 });
  }

  const allocateSafeGroundXZ = (
    dims: [number, number, number],
    preferCenter: boolean,
    isVehicle = false,
  ): [number, number] => {
    const hw = dims[0] * 0.5 + 0.24;
    const hd = dims[2] * 0.5 + 0.24;
    // Zone-aware slots: on `exterior_road`, non-vehicles snap cleanly onto sidewalks (`|x| >= 5.6`)!
    const candidates: Array<[number, number]> =
      envBuilder === "exterior_road" && !isVehicle
        ? [
            [-5.85, -1.85],
            [5.85, -1.95],
            [-5.95, -4.4],
            [5.95, -4.6],
            [-6.1, 0.8],
            [6.1, 0.9],
          ]
        : isObjectOnly
          ? [
              [-0.62, -0.68],
              [0.92, -1.92],
              [-1.88, -1.58],
              [1.72, -0.92],
              [-2.08, 0.22],
              [1.98, 0.24],
            ]
          : preferCenter
            ? [
                [0.05, -1.42],
                [0.82, -1.35],
                [-1.45, -1.68],
              ]
            : [
                [0.88, -1.58],
                [-1.52, -1.92],
                [0.0, -2.25],
                [2.15, -2.35],
                [-2.25, -2.65],
                [1.45, -3.15],
              ];
    for (const [cx, cz] of candidates) {
      const overlaps = placedGroundBoxes.some(
        (b) => cx - hw < b.maxX && cx + hw > b.minX && cz - hd < b.maxZ && cz + hd > b.minZ,
      );
      if (!overlaps) {
        placedGroundBoxes.push({ minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd });
        return [cx, cz];
      }
    }
    const maxRightX =
      placedGroundBoxes.length > 0 ? Math.max(...placedGroundBoxes.map((b) => b.maxX)) : 0;
    const fallbackX = maxRightX + hw + 0.35;
    const fallbackZ = -2.3 - placedGroundBoxes.length * 0.35;
    placedGroundBoxes.push({
      minX: fallbackX - hw,
      maxX: fallbackX + hw,
      minZ: fallbackZ - hd,
      maxZ: fallbackZ + hd,
    });
    return [Number(fallbackX.toFixed(2)), Number(fallbackZ.toFixed(2))];
  };

  const stagedProps: SceneDocumentV1["props"] = extracted.map((cand) => {
    const idleMotion = inferContextualIdleMotion(cand);
    const idleClip = inferContextualIdleClip(cand);
    if (carrier && cand.id !== carrier.id && cand.canMountOnSurface && surfaceSlotIdx < 3) {
      const align = alignSlots[surfaceSlotIdx] ?? "center";
      surfaceSlotIdx += 1;
      return {
        id: cand.id,
        source: cand.source,
        placement: {
          mode: "surface",
          targetId: carrier.id,
          align,
          offsetXZ: [0, 0],
        },
        scale: 1,
        ...(idleMotion !== "none" ? { idleMotion } : {}),
        ...(idleClip ? { idleClip } : {}),
        explode01: 0,
      };
    }

    const isVehicle =
      cand.catalogFallback.category === "vehicle" ||
      /(sedan|car|bicycle|bike|boat|sailboat|train|locomotive|tank)/i.test(cand.catalogFallback.id);
    const [gx, gz] = allocateSafeGroundXZ(
      cand.catalogFallback.dimensions,
      cand.isSurfaceCarrier || cand.isSeatCarrier,
      isVehicle,
    );
    const desiredWorldFacingDeg = cand.isSeatCarrier
      ? 8
      : cand.isSurfaceCarrier
        ? -14
        : (groundAnchorAngles[groundSlotIdx++] ?? -14);
    const frontOffset = cand.catalogFallback.frontYawOffsetDeg ?? 0;
    const gyaw = desiredWorldFacingDeg - frontOffset;
    return {
      id: cand.id,
      source: cand.source,
      placement: {
        mode: "ground",
        x: gx,
        z: gz,
        yawDeg: gyaw,
      },
      scale: 1,
      ...(idleMotion !== "none" ? { idleMotion } : {}),
      ...(idleClip ? { idleClip } : {}),
      explode01: 0,
    };
  });

  const focalProp =
    extracted.find((p) => !p.isSurfaceCarrier && p.catalogFallback.id.startsWith("bank-")) ??
    extracted.find((p) => !p.isSurfaceCarrier) ??
    extracted[0];
  const seatProp = !carrier ? extracted.find((p) => p.isSeatCarrier) : undefined;
  return { stagedProps, focalProp, seatProp };
}

interface PlannedChapterSpec {
  title: string;
  transition: StorySceneAct["transition"];
  world: WorldClassification;
  propContextText: string;
  beatLines: string[];
  enableLeadWalk?: boolean;
}

function buildComplementaryArcSteps(
  cleanPrompt: string,
  lang: "en" | "id",
  styleId: string,
  targetSceneCount: 3 | 4 | 5,
): PlannedChapterSpec[] {
  const openingClause =
    cleanPrompt
      .split(/,|\b(?:lalu|kemudian|hingga|sampai|menuju|then|until|towards|to\s+the)\b/i)[0]
      ?.trim() || cleanPrompt;
  const closingClause = cleanPrompt.includes(openingClause) && cleanPrompt.length > openingClause.length + 6
    ? cleanPrompt.slice(openingClause.length).trim()
    : "";
  const baseWorld = classifyWorldAndMood(openingClause, styleId);
  const firstSentence =
    cleanPrompt.endsWith(".") || cleanPrompt.endsWith("!") || cleanPrompt.endsWith("?")
      ? cleanPrompt
      : `${cleanPrompt}.`;

  const journeyTemplates: ReadonlyArray<{
    titleEn: string;
    titleId: string;
    contextHint: string;
    transition: StorySceneAct["transition"];
    walk: boolean;
    linesEn: [string, string];
    linesId: [string, string];
  }> = [
    {
      titleEn: "Scene 1 · The Spark",
      titleId: "Adegan 1 · Titik Awal",
      contextHint: openingClause,
      transition: "cut",
      walk: false,
      linesEn: [
        firstSentence,
        "Everything starts quietly right here, before one small question changes the plan for the whole day.",
      ],
      linesId: [
        firstSentence,
        "Semuanya berawal tenang di sini, sebelum satu rasa penasaran kecil mengubah rencana sepanjang hari.",
      ],
    },
    {
      titleEn: "Scene 2 · Stepping Outside",
      titleId: "Adegan 2 · Melangkah Keluar",
      contextHint: "city street bicycle bus stop signpost",
      transition: "whip_pan",
      walk: true,
      linesEn: [
        "Out along the open street, every familiar corner suddenly points toward a bigger journey ahead.",
        "Instead of rushing past, slowing down reveals the exact clue hidden in plain sight.",
      ],
      linesId: [
        "Begitu melangkah ke jalan terbuka, setiap sudut yang biasa dilewati mendadak memberi petunjuk baru.",
        "Alih-alih terburu-buru, melambat sejenak justru memperlihatkan arah yang selama ini terlewat.",
      ],
    },
    {
      titleEn: "Scene 3 · Quiet Turning Point",
      titleId: "Adegan 3 · Jeda di Taman",
      contextHint: "forest park bench pond acoustic guitar oak tree",
      transition: "crossfade",
      walk: false,
      linesEn: [
        "Under the calm shade of the park trees, sitting still brings the puzzle pieces together.",
        "Sometimes the smartest breakthrough happens the moment we stop forcing the first idea.",
      ],
      linesId: [
        "Di bawah teduhnya pepohonan taman, duduk tenang menyatukan potongan cerita yang sempat terasa rumit.",
        "Kadang terobosan paling jernih muncul tepat ketika kita berhenti memaksakan cara pertama.",
      ],
    },
    {
      titleEn: "Scene 4 · Crossing the Dusk",
      titleId: "Adegan 4 · Menyeberang Senja",
      contextHint: "dawn open horizon signpost boulder lantern",
      transition: "whip_pan",
      walk: true,
      linesEn: [
        "As golden dusk stretches across the horizon, one bold step forward turns doubt into momentum.",
        "Each stride proves that consistent action beats waiting for a perfect moment.",
      ],
      linesId: [
        "Saat cahaya senja membentang di cakrawala, satu langkah berani mengubah keraguan menjadi gerak nyata.",
        "Setiap pijakan membuktikan bahwa keberanian mencoba selalu mengalahkan menunggu waktu sempurna.",
      ],
    },
    {
      titleEn: "Scene 5 · New Horizon",
      titleId: "Adegan 5 · Cakrawala Baru",
      contextHint: closingClause || "coastal harbor lighthouse sailboat sea golden sunset",
      transition: "crossfade",
      walk: false,
      linesEn: [
        "At the water's edge, the beacon sweeps clear across the waves as the full picture finally clicks.",
        "What began as a tiny spark now sails forward into a story worth remembering.",
      ],
      linesId: [
        "Di tepi pantai, sorot mercusuar menyapu ombak saat seluruh perjalanan ini menemukan jawabannya.",
        "Apa yang dimulai dari langkah sederhana kini berlayar jauh menjadi cerita yang utuh dan bermakna.",
      ],
    },
  ];

  const distinctWorldFallbacks = [
    "morning bedroom bed door",
    "city street bus stop bicycle",
    "forest park bench pond tree",
    "dawn open horizon signpost boulder lantern",
    "coastal harbor lighthouse sailboat sea",
    "whiteboard system architecture metric",
  ] as const;

  const selectedIndices =
    targetSceneCount === 3
      ? [0, 2, 4]
      : targetSceneCount === 4
        ? [0, 1, 2, 4]
        : [0, 1, 2, 3, 4];

  const usedBuilders = new Set<string>();
  return selectedIndices.map((tplIdx, orderIdx) => {
    const tpl = journeyTemplates[tplIdx]!;
    let world = orderIdx === 0 ? baseWorld : classifyWorldAndMood(tpl.contextHint, styleId);
    if (orderIdx > 0 && usedBuilders.has(world.builder)) {
      for (const altHint of distinctWorldFallbacks) {
        const candidate = classifyWorldAndMood(altHint, styleId);
        if (!usedBuilders.has(candidate.builder)) {
          world = candidate;
          break;
        }
      }
    }
    usedBuilders.add(world.builder);

    return {
      title: lang === "id" ? tpl.titleId : tpl.titleEn,
      transition: orderIdx === 0 ? "cut" : tpl.transition,
      world,
      propContextText: orderIdx === 0 ? openingClause : tpl.contextHint,
      beatLines: lang === "id" ? [...tpl.linesId] : [...tpl.linesEn],
      enableLeadWalk: tpl.walk,
    };
  });
}

function planChaptersFromPrompt(
  cleanPrompt: string,
  lang: "en" | "id",
  styleId: string,
  durationTarget: NonNullable<BuildUniversalSceneOptions["durationTarget"]>,
  forceMultiScene: boolean | undefined,
  assetPolicy: AssetAssemblyPolicy = "smart_hybrid",
  availableLocalProps: readonly CatalogPropEntry[] = getAllAvailableCatalogProps(),
): PlannedChapterSpec[] {
  const sentences = cleanPrompt
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 3)
    .slice(0, 16)
    .map((s) => (/[.!?]$/.test(s) ? s : `${s}.`));

  const asksForFullStory =
    /\b(full\s+story|1\s*minute|one\s*minute|60\s*sec|multi[-\s]?scene|cerita\s+utuh|cerita\s+lengkap|1\s*menit|satu\s*menit|beberapa\s+adegan)\b/i.test(
      cleanPrompt,
    );

  if (sentences.length <= 1) {
    if (
      durationTarget === "full60s" ||
      asksForFullStory
    ) {
      return buildComplementaryArcSteps(cleanPrompt, lang, styleId, 5);
    }
    if (durationTarget === "standard" || forceMultiScene) {
      return buildComplementaryArcSteps(cleanPrompt, lang, styleId, 3);
    }

    // Quick `short15s` / `test8s` single-act composition
    const world = classifyWorldAndMood(cleanPrompt, styleId);
    const extracted = extractPropsFromText(
      cleanPrompt,
      world.defaultDomainProps,
      "p1",
      world.builder,
      assetPolicy,
      availableLocalProps,
    );
    const heroLabel = (extracted.find((p) => !p.isSurfaceCarrier) ?? extracted[0])?.label ?? "stage";
    const firstLine =
      sentences[0] ??
      (lang === "id"
        ? "Setiap perubahan besar dimulai dari satu momen yang tampak sederhana."
        : "Every memorable story turns on a single clear physical moment.");
    const secondLine =
      lang === "id"
        ? `Perhatikan bagaimana ${heroLabel.toLowerCase()} menjadi titik balik yang mengubah arah cerita.`
        : `Look closely at the ${heroLabel.toLowerCase()} as the key detail shifts into focus right on cue.`;

    return [
      {
        title: lang === "id" ? `Adegan 1 · ${world.sceneTitleId}` : `Scene 1 · ${world.sceneTitleEn}`,
        transition: "cut",
        world,
        propContextText: cleanPrompt,
        beatLines: durationTarget === "test8s" ? [firstLine] : [firstLine, secondLine],
        enableLeadWalk: false,
      },
    ];
  }

  // Multi-sentence prompt (`2..16` sentences): preserve ALL sentences (no `.slice(0, 4)` cap!)
  const sentenceWorlds = sentences.map((s) => classifyWorldAndMood(s, styleId));
  const secondSentenceExplicitlyRequestsOpenHorizon =
    sentences.length === 2 &&
    /\b(horizon|field|meadow|valley|mountain|hill|countryside|cottage|cakrawala|lembah|gunung|padang|bukit)\b/i.test(
      sentences[1]!,
    );
  const secondSentenceContinuesFirstScene =
    sentences.length === 2 &&
    (sentenceWorlds[0]!.builder === sentenceWorlds[1]!.builder ||
      (sentenceWorlds[1]!.builder === "open_horizon" &&
        !secondSentenceExplicitlyRequestsOpenHorizon));
  if (
    sentences.length === 2 &&
    !forceMultiScene &&
    durationTarget !== "standard" &&
    durationTarget !== "full60s" &&
    secondSentenceContinuesFirstScene
  ) {
    const w0 = sentenceWorlds[0]!;
    return [
      {
        title: lang === "id" ? `Adegan 1 · ${w0.sceneTitleId}` : `Scene 1 · ${w0.sceneTitleEn}`,
        transition: "cut",
        world: w0,
        propContextText: cleanPrompt,
        beatLines: sentences,
        enableLeadWalk: false,
      },
    ];
  }

  // Group multi-sentence script into distinct StorySceneActs (`2..6` chapters)
  const fallbackRotation: ReadonlyArray<string> = [
    "morning bedroom bed door lamp",
    "city street bicycle bus stop signpost",
    "forest park bench oak tree pond",
    "open horizon bridge cottage boulder",
    "coastal harbor lighthouse sailboat sea",
  ];
  const chapters: PlannedChapterSpec[] = [];
  let cursor = 0;
  while (cursor < sentences.length) {
    const chapterIndex = chapters.length;
    const remaining = sentences.length - cursor;
    const takeCount =
      remaining <= 2 && chapters.length >= 5
        ? remaining
        : sentences.length >= 6 && remaining >= 2
          ? 2
          : 1;
    const slice = sentences.slice(cursor, cursor + takeCount);
    const joinedText = slice.join(" ");
    let world = classifyWorldAndMood(joinedText, styleId);

    // Ensure consecutive scenes genuinely travel across distinct sets when script doesn't name an indoor/outdoor keyword
    const prevWorld = chapters[chapters.length - 1]?.world;
    if (prevWorld && world.builder === prevWorld.builder && world.builder === "open_horizon") {
      const rotatedHint = fallbackRotation[chapterIndex % fallbackRotation.length]!;
      world = classifyWorldAndMood(rotatedHint, styleId);
    }

    const transitions: ReadonlyArray<StorySceneAct["transition"]> = [
      "cut",
      "whip_pan",
      "crossfade",
      "cut",
      "crossfade",
    ];
    const numLabel = chapterIndex + 1;
    chapters.push({
      title:
        lang === "id"
          ? `Adegan ${numLabel} · ${world.sceneTitleId}`
          : `Scene ${numLabel} · ${world.sceneTitleEn}`,
      transition: chapterIndex === 0 ? "cut" : transitions[chapterIndex % transitions.length]!,
      world,
      propContextText: `${joinedText} ${world.defaultDomainProps.join(" ")}`,
      beatLines: slice,
      enableLeadWalk: chapterIndex % 2 === 1 && !/\b(sit|bench|chair|duduk|bangku|kursi)\b/i.test(joinedText),
    });
    cursor += takeCount;
  }

  return chapters;
}

/**
 * Universal, Asset-First, Multi-Scene Prompt-to-Film Director:
 * - Defaults cast to the stylized `~3.7 HH` 3D Stickman (`rigStyle: "stickman"`) with optional 2-character dialogue
 * - Prioritizes assembling scenes from the 75 bundled offline `Sand3D` + everyday `.glb` assets (`Tier 1`)
 *   and the 100,000+ `Sandflow/sand3d-*` (`CC-BY-4.0`) Hub (`Tier 2`) with zero build-from-scratch waste
 * - Composes multi-scene `scenes: StorySceneAct[]` (`Adegan 1..N`) traveling across changing environments,
 *   times of day, seated/walking blocking, articulated joints, and automatic `sound_kit` hit-points.
 */
function inferBeatCharacterClipFromText(
  line: string,
  options: {
    isSeated: boolean;
    isVeryFirst: boolean;
    isFilmLast: boolean;
    chapterCount: number;
    beatLocalIdx: number;
  },
): string {
  const low = line.toLowerCase();
  if (/\b(type|typing|code|coding|keyboard|laptop|ketik|mengetik|ngoding)\b/.test(low)) {
    return "sit_work";
  }
  if (/\b(drink|sip|coffee|tea|minum|ngopi|menyeruput)\b/.test(low)) {
    return "drink_sip";
  }
  if (/\b(eat|bite|lunch|dinner|breakfast|makan|sarapan)\b/.test(low)) {
    return "eat_bite";
  }
  if (/\b(cook|stir|stove|chef|masak|memasak|mengaduk)\b/.test(low)) {
    return "cook_stir";
  }
  if (/\b(read|book|study|baca|membaca)\b/.test(low)) {
    return "read_book";
  }
  if (/\b(write|sketch|note|journal|tulis|menulis|mencatat)\b/.test(low)) {
    return "write_notes";
  }
  if (/\b(phone|scroll|texting|smartphone|lihat\s+hp|main\s+hp)\b/.test(low)) {
    return "phone_scroll";
  }
  if (/\b(call|calling|telepon|menelepon)\b/.test(low)) {
    return "phone_call";
  }
  if (/\b(guitar|strum|gitar)\b/.test(low)) {
    return "play_guitar";
  }
  if (/\b(stretch|wake\s+up|morning\s+stretch|bangun|peregangan)\b/.test(low)) {
    return "stretch_wake";
  }
  if (/\b(shock|surprise|gasp|suddenly|kaget|terkejut|mendadak)\b/.test(low)) {
    return "react_shock";
  }
  if (/\b(laugh|funny|chuckle|smile|tertawa|ketawa)\b/.test(low)) {
    return "laugh_chuckle";
  }
  if (/\b(clap|applaud|bravo|tepuk\s+tangan)\b/.test(low)) {
    return "clap_applaud";
  }
  if (/\b(confused|puzzle|strange|weird|bingung|heran)\b/.test(low)) {
    return "confused_scratch";
  }
  if (/\b(idea|eureka|breakthrough|click|aha|terobosan|solusi|ide)\b/.test(low)) {
    return "point_up_idea";
  }
  if (/\b(wave|hello|goodbye|welcome|lambai|menyapa|halo)\b/.test(low)) {
    return "wave";
  }
  if (/\b(whiteboard|teach|present|chart|mengajar|presentasi)\b/.test(low)) {
    return "present_board";
  }
  if (!options.isSeated && /\b(run|sprint|chase|rush|lari|berlari)\b/.test(low)) {
    return "run_jog";
  }
  if (!options.isSeated && /\b(jump|leap|hop|lompat|melompat)\b/.test(low)) {
    return "jump_hop";
  }

  if (options.isSeated) {
    return options.beatLocalIdx === 0 ? "sit" : "explain";
  }
  if (options.isVeryFirst) {
    return "point_camera";
  }
  if (options.isFilmLast) {
    return options.chapterCount >= 3 ? "celebrate" : "dramatic_turn";
  }
  return options.beatLocalIdx % 2 === 1 ? "explain" : "think";
}

function inferContextualIdleClip(prop: ExtractedPropCandidate): string | null {
  const compat = getCompatibleMotionClipsForAsset(prop.catalogFallback).filter(
    (c) => c.loop && c.intent === "idle_loop" && c.scope !== "universal",
  );
  if (compat.length === 0) return null;
  const assetIdle = compat.find((c) => c.scope === "asset");
  if (assetIdle) return assetIdle.id;
  const humanoidIdle = compat.find((c) => c.id === "humanoid-idle-breathe-loop");
  if (humanoidIdle) return humanoidIdle.id;
  const roleIdle = compat.find((c) => c.scope === "role");
  return roleIdle ? roleIdle.id : null;
}

function inferContextualMotionBankClipForBeat(
  prop: ExtractedPropCandidate,
  lineText: string,
): { id: string; durationSec: number } | null {
  const compat = getCompatibleMotionClipsForAsset(prop.catalogFallback).filter(
    (c) =>
      !c.loop &&
      c.scope !== "universal" &&
      (c.intent === "action" || c.intent === "gesture" || c.intent === "reaction"),
  );
  if (compat.length === 0) return null;
  const low = lineText.toLowerCase();
  const scored = compat
    .map((clip) => {
      let score = clip.scope === "asset" ? 30 : clip.scope === "humanoid" ? 15 : 10;
      for (const tag of clip.tags) {
        if (low.includes(tag.toLowerCase())) score += 25;
      }
      if (low.includes(clip.id.replace(/-/g, " "))) score += 35;
      return { clip, score };
    })
    .sort((a, b) => b.score - a.score);
  const best = scored[0]?.clip;
  return best ? { id: best.id, durationSec: best.durationSec } : null;
}

function inferContextualIdleMotion(prop: ExtractedPropCandidate): ObjectIdleMotion {
  const key = `${prop.catalogFallback.id} ${prop.label} ${prop.catalogFallback.tags.join(" ")}`.toLowerCase();
  if (/\b(sailboat|rowboat|boat|ship|canoe|kayak|buoy)\b/.test(key)) {
    return "gentle_bob";
  }
  if (
    /\b(oak-tree|tree|monstera|fern|moss|plant|flower|palm|foliage)\b/.test(key) &&
    !/\b(cactus|boulder|rock|pond)\b/.test(key)
  ) {
    return "pendulum_sway";
  }
  if (/\b(lantern|campfire|crystals|candle|flame)\b/.test(key)) {
    return "breathe_pulse";
  }
  if (/\b(drone|hologram|orb|prize-medal)\b/.test(key)) {
    return "float_hover";
  }
  return "none";
}

function inferContextualEntranceMotion(
  prop: ExtractedPropCandidate,
  options: {
    isMountedOnSurface: boolean;
    isOccupiedSeat: boolean;
    isCarrierWithMountedChildren: boolean;
  },
): ObjectActionMotion | null {
  if (options.isOccupiedSeat || options.isCarrierWithMountedChildren) return null;
  const key = `${prop.catalogFallback.id} ${prop.label}`.toLowerCase();
  if (
    /\b(lighthouse|cottage|shelter|bridge|pond|oak-tree|tree|door|gate|whiteboard|bookshelf|cozy-bed)\b/.test(
      key,
    ) ||
    prop.catalogFallback.dimensions[1] > 1.85
  ) {
    return null;
  }
  if (options.isMountedOnSurface) {
    return "pop_in";
  }
  if (
    prop.catalogFallback.category === "vehicle" ||
    /\b(bicycle|bike|sedan|car|cart|scooter|sailboat|rowboat)\b/.test(key)
  ) {
    return "slide_in";
  }
  return "drop_bounce";
}

function inferJointActionPlanForProp(
  prop: ExtractedPropCandidate,
): Array<{ joint: string; target: number; durationSec: number }> {
  const assetKey =
    prop.source.type === "catalog" ? prop.source.assetId : prop.catalogFallback.id;
  const known = KNOWN_JOINT_DEFAULTS[assetKey];
  const rawJoints = prop.catalogFallback.joints ?? [];

  if (known) {
    const plan = [{ ...known }];
    const secondJoint = rawJoints.find(
      (j) =>
        j !== known.joint &&
        /(altitude|tilt|pitch|wheel|drum|steam|head|nod|elbow)/i.test(j),
    );
    if (secondJoint) {
      plan.push({
        joint: secondJoint,
        target: /wheel|drum/i.test(secondJoint) ? 4.8 : -0.26,
        durationSec: /wheel|drum/i.test(secondJoint) ? 1.8 : 1.15,
      });
    }
    return plan;
  }

  if (rawJoints.length === 0) return [];
  const sorted = [...rawJoints].sort((a, b) => {
    const score = (s: string) =>
      /(azimuth|altitude|pan|tilt|door|lid|gate|hood|drawer|slide|wheel|drum|elbow|head_turn|shoulder)/i.test(
        s,
      )
        ? 0
        : 1;
    return score(a) - score(b);
  });

  return sorted.slice(0, 2).map((jointName, idx) => {
    const roleSuffix = extractMechanismRoleSuffix(jointName);
    if (roleSuffix) {
      if (roleSuffix === "slide") return { joint: jointName, target: 0.06, durationSec: 0.9 };
      if (roleSuffix === "press") return { joint: jointName, target: 0.015, durationSec: 0.35 };
      if (roleSuffix === "hinge") return { joint: jointName, target: 1.05, durationSec: 1.15 };
      if (roleSuffix === "spin") return { joint: jointName, target: 6.28, durationSec: 1.9 };
      return {
        joint: jointName,
        target: idx === 0 ? 0.45 : -0.35,
        durationSec: 1.1,
      };
    }
    const isSlide = /(slide|drawer|rail|push|lift|extend|tray|focus)/i.test(jointName);
    const isDoor = /(door|lid|gate|hood|flap|cover)/i.test(jointName);
    const isSpin = /(wheel|drum|rotor|spin|beacon)/i.test(jointName);
    const isPositiveBend = /(_bend)$/i.test(jointName);
    const isNegativePitch = !isPositiveBend && /(altitude|elbow|knee)/i.test(jointName);
    return {
      joint: jointName,
      target: isSlide
        ? 0.18
        : isSpin
          ? 4.71
          : isDoor
            ? 1.18
            : isPositiveBend
              ? 0.65
              : isNegativePitch
                ? -0.32
                : idx === 0
                  ? 0.52
                  : -0.28,
      durationSec: isSpin ? 1.85 : isDoor ? 1.25 : 1.05,
    };
  });
}

function chooseDefaultObjectFormula(prop: ExtractedPropCandidate): ObjectActionMotion {
  const recommended = prop.catalogFallback.recommendedMotions?.[0];
  if (
    recommended === "pop_in" ||
    recommended === "drop_bounce" ||
    recommended === "slide_in" ||
    recommended === "wobble_alert" ||
    recommended === "shake_impact" ||
    recommended === "tilt_reveal" ||
    recommended === "hop_attention" ||
    recommended === "spin_once" ||
    recommended === "tip_over" ||
    recommended === "rise_up"
  ) {
    return recommended;
  }
  if (prop.catalogFallback.category === "vehicle") return "slide_in";
  if (prop.canMountOnSurface) return "hop_attention";
  return "tilt_reveal";
}

export function buildUniversalSceneFromPrompt(
  options: BuildUniversalSceneOptions,
): SceneDocumentV1 {
  const cleanPrompt = options.prompt.trim();
  const low = cleanPrompt.toLowerCase();
  const effectiveAssetPolicy: AssetAssemblyPolicy =
    options.assetPolicy ?? options.baseScene?.assetPolicy ?? "smart_hybrid";

  const mergedLocalCatalogProps: CatalogPropEntry[] = (() => {
    const map = new Map<string, CatalogPropEntry>();
    for (const p of getAllAvailableCatalogProps()) {
      map.set(p.id, p);
    }
    for (const extra of options.extraLocalCatalogProps ?? []) {
      map.set(extra.id, extra);
    }
    return [...map.values()];
  })();

  const styleId =
    options.preferredStyleId ??
    (/\b(pixel|retro|8-bit|diorama|voxel)\b/.test(low)
      ? "pixel-diorama"
      : /\b(whitebox|telemetry|clean|cad|minimal)\b/.test(low)
        ? "whitebox-lab"
        : /\b(2d|illustrated|cutout|flat|multi-plane|ilustrasi)\b/.test(low)
          ? "illustrated-2d"
          : /\b(ink|storybook|sketch|paper|watercolor|gouache|lukis|buku cerita)\b/.test(low)
            ? "ink-storybook"
            : options.baseScene?.styleId ?? "cinema-3d");

  const lang = options.episodeLang ?? detectLanguage(cleanPrompt);
  const effectiveTarget =
    options.durationTarget ??
    (options.baseScene?.durationMode === "test8s" ? "test8s" : "short15s");

  const inferredObjectOnly =
    /\b(no\s+characters?|without\s+characters?|object\s+only|scenery\s+only|tanpa\s+karakter|objek\s+saja|pemandangan\s+saja)\b/i.test(
      cleanPrompt,
    );
  const baseCastRig = options.baseScene?.cast[0]?.rigStyle;
  const effectiveCastMode: "alamehan" | "stickman" | "mannequin" | "object_only" =
    options.castMode ??
    (inferredObjectOnly
      ? "object_only"
      : options.baseScene && options.baseScene.cast.length === 0
        ? "object_only"
        : baseCastRig === "mannequin"
          ? "mannequin"
          : baseCastRig === "stickman"
            ? "stickman"
            : "alamehan");
  const isObjectOnly = effectiveCastMode === "object_only";
  const resolvedRigStyle =
    effectiveCastMode === "mannequin"
      ? "mannequin"
      : effectiveCastMode === "stickman"
        ? "stickman"
        : "alamehan";

  const hasTwoActors =
    !isObjectOnly &&
    /\b(two\s+friends|friend|companion|partner|teacher|student|conversation|dialogue|together|teman|sahabat|berdua|percakapan|dialog|guru)\b/i.test(
      cleanPrompt,
    );

  const plannedChapters = planChaptersFromPrompt(
    cleanPrompt,
    lang,
    styleId,
    effectiveTarget,
    options.multiScene,
    effectiveAssetPolicy,
    mergedLocalCatalogProps,
  );
  const primaryWorld = plannedChapters[0]!.world;

  const cast: SceneDocumentV1["cast"] = isObjectOnly
    ? []
    : [
        {
          id: "lead",
          displayName: resolvedRigStyle === "alamehan" ? "Alamehan" : lang === "id" ? "Raka" : "Milo",
          rigStyle: resolvedRigStyle,
          ...(resolvedRigStyle === "alamehan" ? { assetId: "bank-alamehan-character" } : {}),
          accentColor: "#2563eb",
          accessory: resolvedRigStyle === "alamehan" ? "none" : primaryWorld.accessory,
          costumeId: resolvedRigStyle === "alamehan" ? "casual-hoodie" : primaryWorld.costumeId,
          bodyBuild: "regular",
          initialPlacement: { mode: "ground", x: -0.78, z: -0.24, yawDeg: 22 },
        },
      ];
  if (hasTwoActors) {
    const companionRig =
      resolvedRigStyle === "mannequin"
        ? "mannequin"
        : resolvedRigStyle === "stickman"
          ? "stickman"
          : "alamehan_npc";
    cast.push({
      id: "companion",
      displayName: lang === "id" ? "Sora" : "Nora",
      rigStyle: companionRig,
      ...(companionRig === "alamehan_npc" ? { assetId: "bank-alamehan-npc" } : {}),
      accentColor: "#dc2626",
      accessory: primaryWorld.accessory === "glasses" ? "none" : "glasses",
      costumeId: "casual-hoodie",
      bodyBuild: "regular",
      initialPlacement: { mode: "ground", x: 0.84, z: -0.26, yawDeg: -24 },
    });
  }

  const scenes: StorySceneAct[] = [];
  const beats: SceneDocumentV1["beats"] = [];
  const cameraTrack: SceneDocumentV1["cameraTrack"] = [];

  let globalBeatCounter = 0;
  let globalCamCounter = 0;

  for (let cIdx = 0; cIdx < plannedChapters.length; cIdx += 1) {
    const chap = plannedChapters[cIdx]!;
    const sceneId = `s${String(cIdx + 1).padStart(2, "0")}`;
    const extracted = extractPropsFromText(
      chap.propContextText,
      chap.world.defaultDomainProps,
      `${sceneId}p`,
      chap.world.builder,
      effectiveAssetPolicy,
      mergedLocalCatalogProps,
    );
    const { stagedProps, focalProp, seatProp } = stageExtractedPropsForAct(
      extracted,
      hasTwoActors,
      isObjectOnly,
      chap.world.builder,
    );

    const shouldSitLead =
      !isObjectOnly &&
      Boolean(seatProp) &&
      !chap.enableLeadWalk &&
      (cIdx > 0 || /\b(sit|bench|chair|swing|duduk|bangku|kursi|ayunan)\b/i.test(chap.propContextText));

    const castPlacements: StorySceneAct["castPlacements"] = isObjectOnly
      ? []
      : [
          shouldSitLead && seatProp
            ? {
                actorId: "lead",
                placement: {
                  mode: "surface",
                  targetId: seatProp.id,
                  socket: "seat",
                  align: "center",
                  offsetXZ: [0, 0],
                },
                visible: true,
              }
            : chap.enableLeadWalk
              ? {
                  actorId: "lead",
                  placement: { mode: "ground", x: -1.42, z: -0.32, yawDeg: 28 },
                  walkTo: { x: -0.58, z: -0.18, yawDeg: 18, delaySec: 0.1, durationSec: 2.3 },
                  visible: true,
                }
              : {
                  actorId: "lead",
                  placement: {
                    mode: "ground",
                    x: cIdx % 2 === 0 ? -0.78 : -0.68,
                    z: -0.24,
                    yawDeg: 22,
                  },
                  visible: true,
                },
        ];

    if (!isObjectOnly && hasTwoActors) {
      castPlacements.push({
        actorId: "companion",
        placement: { mode: "ground", x: 0.84, z: -0.26, yawDeg: -24 },
        visible: true,
      });
    }

    const actLightMood = cIdx === 0 && options.lightMood ? options.lightMood : chap.world.lightMood;
    const actTimeOfDay =
      actLightMood === "golden_hour"
        ? 0.78
        : actLightMood === "dusk"
          ? 0.86
          : actLightMood === "practical_night"
            ? 0.08
            : chap.world.timeOfDay01;

    scenes.push({
      id: sceneId,
      title: chap.title,
      transition: chap.transition,
      environment: {
        builder: chap.world.builder,
        params: {},
        lightMood: actLightMood,
        timeOfDay01: actTimeOfDay,
      },
      castPlacements,
      props: stagedProps,
      splines: [],
    });

    const firstBeatIdOfChapter = `b${String(globalBeatCounter + 1).padStart(2, "0")}`;
    const secondBeatIdOfChapter = `b${String(globalBeatCounter + 2).padStart(2, "0")}`;

    for (let bLocal = 0; bLocal < chap.beatLines.length; bLocal += 1) {
      globalBeatCounter += 1;
      const beatId = `b${String(globalBeatCounter).padStart(2, "0")}`;
      const line = chap.beatLines[bLocal]!;
      const isVeryFirst = cIdx === 0 && bLocal === 0;
      const isChapterLast = bLocal === chap.beatLines.length - 1;
      const isFilmLast = cIdx === plannedChapters.length - 1 && isChapterLast;

      const clip = inferBeatCharacterClipFromText(line, {
        isSeated: shouldSitLead,
        isVeryFirst,
        isFilmLast,
        chapterCount: plannedChapters.length,
        beatLocalIdx: bLocal,
      });

      const speaker = isObjectOnly
        ? "narrator"
        : hasTwoActors && globalBeatCounter % 2 === 0
          ? "actor:companion"
          : globalBeatCounter % 3 === 2 && !hasTwoActors
            ? "narrator"
            : "actor:lead";

      const actingActorId = speaker === "actor:companion" ? "companion" : "lead";
      const lookTargetId =
        hasTwoActors && actingActorId === "companion"
          ? "lead"
          : focalProp?.id ?? (hasTwoActors ? "companion" : undefined);

      const propActions: SceneDocumentV1["beats"][number]["propActions"] = [];

      // Seamless Staggered Physical Entrance Choreography on Scene Opening Beat (`bLocal === 0`)
      if (bLocal === 0) {
        const carrierIdsWithChildren = new Set(
          stagedProps
            .map((sp) => (sp.placement.mode === "surface" ? sp.placement.targetId : null))
            .filter((x): x is string => Boolean(x)),
        );
        let entranceCount = 0;
        for (const sp of stagedProps) {
          if (entranceCount >= 3) break;
          const cand = extracted.find((e) => e.id === sp.id);
          if (!cand) continue;
          const entranceMotion = inferContextualEntranceMotion(cand, {
            isMountedOnSurface: sp.placement.mode === "surface",
            isOccupiedSeat: Boolean(shouldSitLead && seatProp && seatProp.id === sp.id),
            isCarrierWithMountedChildren: carrierIdsWithChildren.has(sp.id),
          });
          if (!entranceMotion) continue;
          const staggerOffsetSec = Number((entranceCount * 0.14).toFixed(2));
          propActions.push({
            at:
              isVeryFirst && staggerOffsetSec === 0
                ? { kind: "sec", sec: 0 }
                : { kind: "word", beatId, wordIndex: 0, offsetSec: staggerOffsetSec },
            propId: sp.id,
            motion: entranceMotion,
            durationSec: entranceMotion === "drop_bounce" ? 0.76 : 0.68,
          });
          entranceCount += 1;
        }
      }

      // Universal Multi-Joint, Motion-Bank Clip & Focal Reaction Choreography (`catalog`, `local_bank`, and `sand3d` Vault)
      if (focalProp) {
        const matchedBankClip = inferContextualMotionBankClipForBeat(
          focalProp,
          `${line} ${chap.propContextText}`,
        );
        const jointPlan = inferJointActionPlanForProp(focalProp);
        if (isChapterLast && matchedBankClip) {
          propActions.push({
            at: { kind: "word", beatId, wordIndex: 0, offsetSec: 0 },
            propId: focalProp.id,
            clip: matchedBankClip.id,
            durationSec: matchedBankClip.durationSec,
          });
        } else {
          if (bLocal === 0 && jointPlan.length >= 2) {
            const primary = jointPlan[0]!;
            propActions.push({
              at: { kind: "word", beatId, wordIndex: 0, offsetSec: 0.35 },
              propId: focalProp.id,
              joint: primary.joint,
              target: primary.target,
              durationSec: primary.durationSec,
            });
          }
          if (isChapterLast) {
            if (jointPlan.length > 0) {
              const activeJoint =
                chap.beatLines.length >= 2 && jointPlan.length >= 2 ? jointPlan[1]! : jointPlan[0]!;
              propActions.push({
                at: { kind: "word", beatId, wordIndex: 0, offsetSec: 0 },
                propId: focalProp.id,
                joint: activeJoint.joint,
                target: activeJoint.target,
                durationSec: activeJoint.durationSec,
              });
            } else if (!focalProp.isSurfaceCarrier && !focalProp.isSeatCarrier) {
              propActions.push({
                at: { kind: "word", beatId, wordIndex: 0, offsetSec: 0 },
                propId: focalProp.id,
                motion: chooseDefaultObjectFormula(focalProp),
                durationSec: 0.68,
              });
            }
          }
        }
      }

      beats.push({
        id: beatId,
        sceneId,
        speaker,
        rawScript: line,
        actions: isObjectOnly
          ? []
          : [
              {
                at: isVeryFirst
                  ? { kind: "sec", sec: 0 }
                  : { kind: "word", beatId, wordIndex: 0, offsetSec: 0 },
                actorId: actingActorId,
                clip,
                ...(lookTargetId && lookTargetId !== actingActorId
                  ? { lookAtId: lookTargetId }
                  : {}),
              },
            ],
        hudOverlays: [],
        propActions,
        sfxCues: [],
      });
    }

    const chapterHeroSubjectId = isObjectOnly
      ? (focalProp?.id ?? stagedProps[0]?.id ?? "hero")
      : "lead";

    // Per-chapter camera choreography (establishing shot on entry + closer cut on second beat / payoff)
    globalCamCounter += 1;
    cameraTrack.push({
      id: `cam-${String(globalCamCounter).padStart(2, "0")}`,
      at:
        cIdx === 0
          ? { kind: "sec", sec: 0 }
          : { kind: "word", beatId: firstBeatIdOfChapter, wordIndex: 0, offsetSec: 0 },
      framing: {
        kind: "preset",
        shot: "establishing_wide",
        subjectId: chapterHeroSubjectId,
        orbitDeg: cIdx % 2 === 0 ? 10 : -10,
        fovDeg: 35,
      },
      shakePreset: "handheld_subtle",
    });

    if (chap.beatLines.length >= 2) {
      const secondBeatId = secondBeatIdOfChapter;
      globalCamCounter += 1;
      const canMacroFocal =
        (isObjectOnly || plannedChapters.length === 1) &&
        focalProp !== undefined &&
        focalProp.catalogFallback.dimensions[1] <= 1.35;
      cameraTrack.push({
        id: `cam-${String(globalCamCounter).padStart(2, "0")}`,
        at: { kind: "word", beatId: secondBeatId, wordIndex: 0, offsetSec: 0 },
        framing: {
          kind: "preset",
          shot: canMacroFocal
            ? "macro_prop"
            : cIdx === plannedChapters.length - 1
              ? "low_angle_close_up"
              : "medium_two_shot",
          subjectId: isObjectOnly
            ? chapterHeroSubjectId
            : canMacroFocal && focalProp
              ? focalProp.id
              : hasTwoActors && cIdx % 2 === 1
                ? "companion"
                : "lead",
          orbitDeg: cIdx % 2 === 0 ? -14 : 14,
          fovDeg: 34,
        },
        shakePreset: "handheld_subtle",
      });
    }
  }

  // Ensure single-beat short scenes still have at least 2 camera shots for visual depth & motion cues
  if (cameraTrack.length === 1) {
    const fallbackSubj = cameraTrack[0]!.framing.kind === "preset" ? cameraTrack[0]!.framing.subjectId : "lead";
    cameraTrack.push({
      id: "cam-02",
      at: { kind: "sec", sec: 1.4 },
      framing: {
        kind: "preset",
        shot: "medium_two_shot",
        subjectId: fallbackSubj,
        orbitDeg: -10,
        fovDeg: 34,
      },
      shakePreset: "handheld_subtle",
    });
  }

  const lastBeatId = beats[beats.length - 1]?.id ?? "b01";
  const isExtendedMultiScene = scenes.length >= 2;
  const durationMode: SceneDocumentV1["durationMode"] =
    effectiveTarget === "test8s"
      ? "test8s"
      : isExtendedMultiScene || effectiveTarget === "full60s" || effectiveTarget === "standard"
        ? "standard"
        : (options.baseScene?.durationMode ?? "short15s");
  const maxDurationSec =
    durationMode === "test8s"
      ? 12
      : scenes.length >= 4
        ? 120
        : isExtendedMultiScene
          ? 90
          : 30;

  const sceneTitle =
    cleanPrompt.length > 0
      ? cleanPrompt.split(/[.!?\n]/)[0]!.trim().slice(0, 72)
      : options.episodeSlug;

  return SceneDocumentV1Schema.parse({
    schemaVersion: 1,
    episodeSlug: options.episodeSlug,
    title: sceneTitle,
    episodeLang: lang,
    storyGenre: primaryWorld.storyGenre,
    canvasFormat: options.canvasFormat ?? options.baseScene?.canvasFormat ?? "16:9",
    durationMode,
    maxDurationSec,
    assetPolicy: effectiveAssetPolicy,
    captionStyle: options.captionStyle ?? options.baseScene?.captionStyle ?? "auto",
    styleId,
    styleParams: options.baseScene?.styleId === styleId ? options.baseScene.styleParams : {},
    seed: hashPromptSeed(cleanPrompt || options.episodeSlug),
    introTransition: styleId === "pixel-diorama" ? "clay_drop" : "none",
    loopBridge: "whip_pan",
    environment: scenes[0]!.environment,
    cast,
    props: isExtendedMultiScene ? [] : scenes[0]!.props,
    scenes: isExtendedMultiScene ? scenes : [],
    beats,
    cameraTrack,
    music: {
      stemPackId: primaryWorld.stemPackId,
      climaxAt: { kind: "word", beatId: lastBeatId, wordIndex: 0 },
      autoSfx: true,
      ambientTone: "auto",
    },
    userLockedPaths: options.baseScene?.userLockedPaths ?? [],
  });
}
