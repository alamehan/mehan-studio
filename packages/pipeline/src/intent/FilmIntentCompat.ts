import {
  type FilmIntentV2,
  FilmIntentV2Schema,
  type IntentWorld,
  type SceneDocumentV1,
  type StoryBriefV1,
  StoryBriefV1Schema,
  type WorldKitV1,
  WorldKitV1Schema,
} from "@mehan-studio/schema";

type Builder = SceneDocumentV1["environment"]["builder"];
type LightMood = SceneDocumentV1["environment"]["lightMood"];
type WorldWeather = NonNullable<SceneDocumentV1["environment"]["weather"]>;

/** Look decisions derived deterministically from the intent's world (no AI numbers). */
export interface IntentLook {
  builder: Builder;
  lightMood: LightMood;
  weather: WorldWeather;
  timeOfDay01: number;
  keyFillRatio: number;
}

const PLACE_RULES: ReadonlyArray<[RegExp, Builder]> = [
  [/\b(rail(way)?|train track|locomotive|rel kereta|jalur kereta)\b/i, "railway_pass"],
  [/\b(coast|beach|sea|ocean|harbou?r|lighthouse|bay|lake|shore|pier|pantai|laut|pelabuhan|danau|mercusuar)\b/i, "coastal_water"],
  [/\b(planet|mars|moon|lunar|asteroid|alien world|bulan)\b/i, "planet_surface"],
  [/\b(trench|battlefield|front line|parit|medan perang)\b/i, "exterior_trench"],
  [/\b(valley|canyon|gorge|mountain pass|ravine|lembah|ngarai)\b/i, "valley_corridor"],
  [/\b(forest|woods?|jungle|meadow|field|orchard|park|grove|hutan|padang|kebun|taman|sawah)\b/i, "forest_clearing"],
  [/\b(street|city|town|road|alley|avenue|square|village|highway|jalan|kota|desa|gang|alun)\b/i, "exterior_road"],
  [/\b(island|diorama|miniature|pulau)\b/i, "diorama_island"],
];

/** Pick the set builder from setting, scale and place words. */
export function resolveIntentBuilder(world: IntentWorld): Builder {
  if (world.setting === "abstract") return world.mood === "clinical" ? "whitebox_arena" : "editorial_cyclorama";
  if (world.setting === "indoor") return "interior_room";
  const wide = world.scale === "landscape" || world.scale === "vast";
  const frozen = /\b(frozen|icy|ice sheet|ice field|glacier|beku|membeku|es)\b/i.test(world.place);
  for (const [rx, builder] of PLACE_RULES) {
    // "a mountain village" seen from afar is a landscape, not a street set.
    if (builder === "exterior_road" && wide) continue;
    // The water set renders liquid water; a frozen lake is a snowfield.
    if (builder === "coastal_water" && frozen) continue;
    if (rx.test(world.place)) return builder;
  }
  if (world.scale === "macro" || world.scale === "tabletop") return "diorama_island";
  if (world.scale === "street" || world.scale === "building") return "exterior_road";
  return "open_horizon";
}

const SNOW_WORDS = /\b(snow|ice|icy|blizzard|glacier|arctic|frozen|salju|es|beku)\b/i;

export function resolveIntentWeather(world: IntentWorld): WorldWeather {
  switch (world.weather) {
    case "rain":
      return "drizzle_rain";
    case "storm":
      return SNOW_WORDS.test(world.place) ? "snow" : "drizzle_rain";
    case "snow":
      return "snow";
    case "autumn_leaves":
      return "autumn_leaves";
    case "embers":
      return "embers";
    default:
      return "none";
  }
}

export function resolveIntentLightMood(world: IntentWorld): LightMood {
  const { setting, timeOfDay, weather, mood } = world;
  if (setting === "abstract") return mood === "tense" || mood === "mysterious" ? "tense_lab" : "studio_bright";
  if (weather === "embers") return "ember";
  if (timeOfDay === "night") {
    if (setting === "indoor") {
      if (mood === "tense" || mood === "clinical" || mood === "mysterious") return "tense_lab";
      return "ember";
    }
    return "practical_night";
  }
  if (weather === "fog") return "foggy_blue";
  if (setting === "outdoor") {
    if (weather === "storm") return "overcast_storm";
    if (weather === "snow" && (mood === "tense" || mood === "epic" || mood === "melancholy")) return "overcast_storm";
    if (weather === "overcast" || weather === "rain") return mood === "tense" ? "overcast_storm" : "foggy_blue";
  }
  if (timeOfDay === "dusk") return "dusk";
  if (timeOfDay === "golden_hour" || timeOfDay === "dawn") return "golden_hour";
  if (setting === "indoor" && mood === "clinical") return "studio_bright";
  return "daylight";
}

const TIME_01: Record<IntentWorld["timeOfDay"], number> = {
  dawn: 0.22,
  morning: 0.32,
  noon: 0.5,
  afternoon: 0.62,
  golden_hour: 0.74,
  dusk: 0.82,
  night: 0.95,
};

const KEY_FILL: Record<IntentWorld["mood"], number> = {
  warm: 2.8,
  calm: 2.4,
  playful: 2.4,
  wonder: 3.2,
  tense: 5.2,
  mysterious: 5.5,
  epic: 4.6,
  melancholy: 3.8,
  clinical: 2.2,
};

export function resolveIntentLook(world: IntentWorld): IntentLook {
  return {
    builder: resolveIntentBuilder(world),
    lightMood: resolveIntentLightMood(world),
    weather: resolveIntentWeather(world),
    timeOfDay01: TIME_01[world.timeOfDay],
    keyFillRatio: KEY_FILL[world.mood],
  };
}

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "film"
  );
}

function hasSunbeam(world: FilmIntentV2["world"]): boolean {
  const sunUp = ["morning", "noon", "afternoon", "golden_hour"].includes(world.timeOfDay);
  return sunUp && (world.weather === "clear" || world.weather === "autumn_leaves");
}

type RoomType = NonNullable<NonNullable<WorldKitV1["interiorFinish"]>["roomType"]>;

/** What kind of room the place is (English and Indonesian words). The place text decides first. */
export function resolveIntentRoomType(world: FilmIntentV2["world"], logline = ""): RoomType {
  const tests: Array<[RoomType, RegExp]> = [
    ["kitchen", /\b(kitchen|bakery|bake house|pantry|dapur)\b/],
    ["lab", /\b(lab|labs|laborator\w*|chemistry|science room)\b/],
    ["classroom", /\b(classroom|class room|school|lecture hall|kelas|sekolah)\b/],
    ["workshop", /\b(workshop|garage|forge|machine shop|repair shop|bengkel|gudang)\b/],
    ["cafe", /\b(cafe|café|coffee shop|coffee house|restaurant|diner|bistro|bar|shop|store|market stall|toko|warung|kafe|kedai)\b/],
    ["study", /\b(study|library|archive|bookshelves|bookshelf|scriptorium|perpustakaan|ruang baca)\b/],
    ["bedroom", /\b(bedroom|dorm|kamar tidur|kamar)\b/],
    ["office", /\b(office|newsroom|control room|kantor)\b/],
    ["living", /\b(living room|lounge|parlou?r|home|house|apartment|flat|ruang tamu|ruang keluarga|rumah)\b/],
  ];
  for (const text of [world.place.toLowerCase(), logline.toLowerCase()]) {
    for (const [type, re] of tests) if (re.test(text)) return type;
  }
  return "generic";
}

interface RoomFinish {
  floorPattern: "checkered" | "timber_planks" | "stone_tile";
  floorPrimaryHex: number;
  floorSecondaryHex: number;
  wallPattern: "striped_wallpaper" | "plaster" | "wood_panel";
  wallPrimaryHex: number;
  wallSecondaryHex: number;
  wainscotHex: number;
}

/** Materials each kind of room is usually finished in. */
const ROOM_FINISH: Record<RoomType, RoomFinish> = {
  kitchen: { floorPattern: "stone_tile", floorPrimaryHex: 0xd9cfbf, floorSecondaryHex: 0x9c8f7c, wallPattern: "plaster", wallPrimaryHex: 0xf1e6cc, wallSecondaryHex: 0xe2d4b6, wainscotHex: 0xb07d4f },
  lab: { floorPattern: "stone_tile", floorPrimaryHex: 0xb8c1c4, floorSecondaryHex: 0x7f8a90, wallPattern: "plaster", wallPrimaryHex: 0xd3dcdf, wallSecondaryHex: 0xc2ccd0, wainscotHex: 0x5c6a72 },
  classroom: { floorPattern: "timber_planks", floorPrimaryHex: 0xb38b5d, floorSecondaryHex: 0x6e5134, wallPattern: "plaster", wallPrimaryHex: 0xe9e4d3, wallSecondaryHex: 0xd8d2bf, wainscotHex: 0x6f8a6a },
  workshop: { floorPattern: "stone_tile", floorPrimaryHex: 0x9b9a93, floorSecondaryHex: 0x75746e, wallPattern: "plaster", wallPrimaryHex: 0xc9c3b6, wallSecondaryHex: 0xb5ae9f, wainscotHex: 0x6b5236 },
  cafe: { floorPattern: "timber_planks", floorPrimaryHex: 0x8d5d38, floorSecondaryHex: 0x4a2f1b, wallPattern: "wood_panel", wallPrimaryHex: 0xb08356, wallSecondaryHex: 0x6e4a2c, wainscotHex: 0x5b3a24 },
  study: { floorPattern: "timber_planks", floorPrimaryHex: 0x7b5333, floorSecondaryHex: 0x3b2615, wallPattern: "plaster", wallPrimaryHex: 0xd8c8a2, wallSecondaryHex: 0xc6b48b, wainscotHex: 0x5b3a24 },
  bedroom: { floorPattern: "timber_planks", floorPrimaryHex: 0xa47b52, floorSecondaryHex: 0x5f4329, wallPattern: "striped_wallpaper", wallPrimaryHex: 0xd9d4e4, wallSecondaryHex: 0xcdc6da, wainscotHex: 0xefeae0 },
  office: { floorPattern: "stone_tile", floorPrimaryHex: 0xc9c8c2, floorSecondaryHex: 0x9d9c95, wallPattern: "plaster", wallPrimaryHex: 0xe4e6e7, wallSecondaryHex: 0xd2d5d7, wainscotHex: 0x56616c },
  living: { floorPattern: "timber_planks", floorPrimaryHex: 0x9b6c43, floorSecondaryHex: 0x553820, wallPattern: "plaster", wallPrimaryHex: 0xe7dcc8, wallSecondaryHex: 0xd6c9b0, wainscotHex: 0x6b4a2e },
  generic: { floorPattern: "timber_planks", floorPrimaryHex: 0xa07850, floorSecondaryHex: 0x5d4229, wallPattern: "plaster", wallPrimaryHex: 0xe3dccd, wallSecondaryHex: 0xd2c9b6, wainscotHex: 0x6b4a2e },
};

/** Colour words of the intent's palette (English and Indonesian), in the order they appear. */
const COLOR_WORDS: Array<[RegExp, number]> = [
  [/\b(neon green|lime)\b/, 0x4ade80],
  [/\b(teal|cyan|toska)\b/, 0x14b8a6],
  [/\b(amber|honey)\b/, 0xd97706],
  [/\b(terracotta|rust)\b/, 0xc8553d],
  [/\b(butter yellow|yellow|kuning)\b/, 0xe9c46a],
  [/\b(walnut|mahogany)\b/, 0x5b3a24],
  [/\b(parchment|cream|ivory|krem)\b/, 0xe8dcc0],
  [/\b(crimson|red|merah)\b/, 0xb91c1c],
  [/\b(orange|oranye|jingga)\b/, 0xea580c],
  [/\b(magenta|pink|merah muda)\b/, 0xdb2777],
  [/\b(purple|violet|ungu)\b/, 0x7c3aed],
  [/\b(navy|deep blue|steel blue|blue|biru)\b/, 0x2f5d9b],
  [/\b(moss|olive|green|hijau)\b/, 0x4d7c0f],
  [/\b(copper|bronze|tembaga)\b/, 0xb87333],
  [/\b(gold|golden|emas)\b/, 0xc9a227],
  [/\b(graphite|grey|gray|abu)\b/, 0x6b7280],
];

export function paletteColors(palette: string | undefined): number[] {
  if (!palette) return [];
  const text = palette.toLowerCase();
  const hits: Array<{ at: number; hex: number }> = [];
  for (const [re, hex] of COLOR_WORDS) {
    const m = re.exec(text);
    if (m) hits.push({ at: m.index, hex });
  }
  return hits.sort((a, b) => a.at - b.at).map((h) => h.hex);
}

function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** The furnished room for an indoor intent: kind of room, its materials and its accent. */
export function resolveIntentInteriorFinish(intent: FilmIntentV2): NonNullable<WorldKitV1["interiorFinish"]> {
  const roomType = resolveIntentRoomType(intent.world, intent.logline);
  const finish = ROOM_FINISH[roomType];
  const colors = paletteColors(intent.world.palette);
  // A wood word in the palette (walnut, mahogany) sets the furniture wood; the first other colour
  // is the accent for textiles and details.
  const woodWord = /\b(walnut|mahogany|oak|teak|kayu)\b/.test((intent.world.palette ?? "").toLowerCase());
  const accent = colors.find((c) => c !== 0x5b3a24 && c !== 0xe8dcc0);
  return {
    enabled: true,
    roomSize: [9, 4.2, 8],
    ...finish,
    ...(woodWord ? { wainscotHex: 0x5b3a24 } : {}),
    windowSunbeam: hasSunbeam(intent.world),
    doorwayOpen: true,
    roomType,
    ...(accent !== undefined ? { accentHex: accent } : {}),
    dressingSeed: hashString(`${intent.title}|${intent.world.place}`) % 100000,
  };
}

/**
 * Natural scatter for an outdoor place: how many trees, bushes and rocks, in which season's
 * colours, and how wide a clearing the action keeps. Built places (streets) and abstract or
 * off-world sets bring their own scenery and get none.
 */
export function resolveIntentFoliage(intent: FilmIntentV2, builder: Builder): WorldKitV1["foliage"] | undefined {
  if (intent.world.setting !== "outdoor") return undefined;
  if (builder === "planet_surface" || builder === "editorial_cyclorama" || builder === "whitebox_arena" || builder === "exterior_road") {
    return undefined;
  }
  const text = `${intent.world.place} ${intent.logline}`.toLowerCase();
  const w = intent.world;
  const snow = w.weather === "snow" || /\b(snow\w*|alpine|glacier|avalanche|salju|bersalju)\b/.test(text);
  const autumn = w.weather === "autumn_leaves" || /\b(autumn|fall foliage|maple|musim gugur)\b/.test(text);
  const desert = /\b(desert|dunes?|sahara|gurun)\b/.test(text);
  const coast = builder === "coastal_water" || /\b(coast\w*|beach|sea|harbou?r|lighthouse|cliff|pantai|laut|tebing)\b/.test(text);
  const forest = /\b(forest|woods?|woodland|jungle|grove|orchard|hutan|kebun)\b/.test(text);
  const scaleK = w.scale === "vast" ? 1.2 : w.scale === "landscape" ? 1 : 0.6;
  let counts = { treeCount: 70, bushCount: 60, rockCount: 20 };
  if (forest) counts = { treeCount: 140, bushCount: 80, rockCount: 24 };
  if (coast) counts = { treeCount: 14, bushCount: 36, rockCount: 44 };
  if (snow) counts = { treeCount: 70, bushCount: 16, rockCount: 46 };
  if (desert) counts = { treeCount: 0, bushCount: 14, rockCount: 40 };
  const palette = snow ? "alpine_pine" : autumn ? "autumn_amber" : coast ? "coastal_sage" : "meadow_olive";
  const clearRadiusM = w.scale === "vast" ? 13 : w.scale === "landscape" ? 11 : w.scale === "street" ? 9 : 8;
  return {
    enabled: true,
    treeCount: Math.round(counts.treeCount * scaleK),
    bushCount: Math.round(counts.bushCount * scaleK),
    rockCount: Math.round(counts.rockCount * scaleK),
    seed: hashString(`${intent.title}|${w.place}|foliage`) % 100000,
    minClearanceFromSplineM: 3.6,
    palette,
    clearRadiusM,
    snowCover: snow,
  };
}

/** Derive the World Kit the existing engine reads from the intent's world. */
export function intentToWorldKit(intent: FilmIntentV2, slug: string): WorldKitV1 {
  const look = resolveIntentLook(intent.world);
  return WorldKitV1Schema.parse({
    worldId: `${slugify(slug)}-world`,
    title: intent.world.place.slice(0, 80),
    baseBuilder: look.builder,
    lightMood: look.lightMood,
    timeOfDay01: look.timeOfDay01,
    keyFillRatio: look.keyFillRatio,
    weather: look.weather,
    // A window sunbeam needs a sun: daytime and a sky clear enough to cast one.
    ...(intent.world.setting === "indoor" ? { interiorFinish: resolveIntentInteriorFinish(intent) } : {}),
    ...(() => {
      const foliage = resolveIntentFoliage(intent, look.builder);
      return foliage ? { foliage } : {};
    })(),
  });
}

/** Convert an intent to the v1 Story Brief that existing stages and agents read. */
export function intentToStoryBrief(intent: FilmIntentV2, slug: string): StoryBriefV1 {
  const w = intent.world;
  let sceneIndex = 1;
  let lastLocation = "";
  const beats = intent.beats.map((b, i) => {
    if (b.location && b.location !== lastLocation && i > 0) sceneIndex += 1;
    if (b.location) lastLocation = b.location;
    const hud = b.hud && b.hud.kind !== "none" ? `${b.hud.kind}${b.hud.label ? `: ${b.hud.label}` : ""}${b.hud.value ? ` ${b.hud.value}` : ""}` : undefined;
    return {
      id: b.id,
      sceneId: `s${String(sceneIndex).padStart(2, "0")}`,
      speaker: b.speaker,
      rawScript: b.narration,
      visualBeat: b.visual,
      cameraIdea: `${b.function}, ${b.energy} energy, focus ${b.focus}`,
      ...(hud ? { hudIdea: hud.slice(0, 180) } : {}),
      ...(b.sfx ? { sfxIdea: b.sfx } : {}),
    };
  });
  const direction = [w.place, w.era, `${w.timeOfDay.replace("_", " ")}`, w.weather !== "clear" ? w.weather.replace("_", " ") : "", `${w.mood} mood`, w.palette]
    .filter(Boolean)
    .join(", ");
  return StoryBriefV1Schema.parse({
    episodeSlug: slugify(slug),
    title: intent.title,
    episodeLang: intent.lang,
    storyGenre: intent.genre,
    canvasFormat: intent.aspect,
    hook: intent.hook,
    logline: intent.logline,
    visualDirection: direction.slice(0, 500),
    castPlan: intent.cast.map((c) => ({
      id: c.id,
      displayName: c.name,
      rigStyle: c.look,
      accessory: c.accessory,
      role: c.role.slice(0, 140),
    })),
    requiredProps: intent.props.map((p) => ({
      id: p.id,
      name: p.name,
      method: "builtin_catalog",
      ...(p.catalogId ? { notes: `catalog: ${p.catalogId}` } : {}),
    })),
    beats,
    sources: intent.sources.map((s) => ({ claim: s.claim, title: s.citation.slice(0, 140), urlOrCitation: s.citation })),
  });
}

const BUILDER_TO_WORLD: Partial<Record<Builder, Pick<IntentWorld, "setting" | "scale">>> = {
  interior_room: { setting: "indoor", scale: "room" },
  editorial_cyclorama: { setting: "abstract", scale: "tabletop" },
  whitebox_arena: { setting: "abstract", scale: "room" },
  diorama_island: { setting: "outdoor", scale: "tabletop" },
  exterior_road: { setting: "outdoor", scale: "street" },
};

const MOOD_TO_TIME: Partial<Record<LightMood, Pick<IntentWorld, "timeOfDay" | "mood" | "weather">>> = {
  golden_hour: { timeOfDay: "golden_hour", mood: "warm", weather: "clear" },
  dusk: { timeOfDay: "dusk", mood: "calm", weather: "clear" },
  overcast_storm: { timeOfDay: "afternoon", mood: "tense", weather: "storm" },
  tense_lab: { timeOfDay: "night", mood: "tense", weather: "clear" },
  practical_night: { timeOfDay: "night", mood: "mysterious", weather: "clear" },
  foggy_blue: { timeOfDay: "morning", mood: "calm", weather: "fog" },
  ember: { timeOfDay: "night", mood: "warm", weather: "clear" },
  studio_bright: { timeOfDay: "noon", mood: "clinical", weather: "clear" },
};

/** Upgrade a v1 Story Brief (plus optional World Kit) to a Film Intent. */
export function storyBriefToIntent(brief: StoryBriefV1, worldKit?: WorldKitV1 | null): FilmIntentV2 {
  const builder = worldKit?.baseBuilder;
  const fromBuilder = (builder && BUILDER_TO_WORLD[builder]) || { setting: "outdoor" as const, scale: "landscape" as const };
  const fromMood = (worldKit && MOOD_TO_TIME[worldKit.lightMood]) || { timeOfDay: "afternoon" as const, mood: "warm" as const, weather: "clear" as const };
  const weatherMap: Record<string, IntentWorld["weather"]> = {
    drizzle_rain: "rain",
    snow: "snow",
    autumn_leaves: "autumn_leaves",
    embers: "embers",
  };
  const weather = (worldKit?.weather && weatherMap[worldKit.weather]) || fromMood.weather;
  return FilmIntentV2Schema.parse({
    title: brief.title,
    hook: brief.hook,
    logline: brief.logline,
    lang: brief.episodeLang.startsWith("id") ? "id" : "en",
    genre: brief.storyGenre,
    aspect: brief.canvasFormat,
    world: {
      place: (worldKit?.title || brief.visualDirection || brief.title).slice(0, 200),
      ...fromBuilder,
      timeOfDay: fromMood.timeOfDay,
      weather,
      mood: fromMood.mood,
    },
    cast: brief.castPlan.map((c) => ({ id: c.id, name: c.displayName, role: c.role, look: c.rigStyle, accessory: c.accessory })),
    props: brief.requiredProps.map((p) => ({ id: p.id, name: p.name })),
    beats: brief.beats.map((b) => ({
      id: b.id,
      narration: b.rawScript,
      speaker: b.speaker,
      visual: b.visualBeat,
      ...(b.sfxIdea ? { sfx: b.sfxIdea } : {}),
    })),
    sources: brief.sources.map((s) => ({ claim: s.claim, citation: s.urlOrCitation })),
  });
}
