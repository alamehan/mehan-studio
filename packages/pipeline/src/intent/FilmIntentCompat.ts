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
    ...(intent.world.setting === "indoor"
      ? { interiorFinish: { enabled: true, windowSunbeam: hasSunbeam(intent.world) } }
      : {}),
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
