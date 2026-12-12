import type { IntentWorld, LightPlan, SceneDocumentV1, WorldKitV1 } from "@mehan-studio/schema";

type Builder = SceneDocumentV1["environment"]["builder"];
type Structure = WorldKitV1["structures"][number];
type Planet = NonNullable<NonNullable<LightPlan["sky"]>["planet"]>;

/**
 * World Recipe registry: which set a place becomes, and what that set brings with it. Data, not
 * code: the first recipe whose `match` holds wins, so a new kind of place only needs a row here
 * (and, for a new set, a builder in the engine). The AI's prompt lists the settings, scales and
 * weathers; the place words below only refine an outdoor place.
 */
export interface WorldRecipe {
  id: string;
  builder: Builder;
  match: (world: IntentWorld, ctx: { wide: boolean; frozen: boolean }) => boolean;
  /** Natural scatter (trees, bushes, rocks) from the intent's season; false for sets that bring their own. */
  foliage: boolean;
  /** Buildings and set pieces placed around the stage (kept out of the action's ground). */
  structures?: (world: IntentWorld) => Structure[];
}

const words = (rx: RegExp) => (w: IntentWorld) => rx.test(w.place);
const outdoorish = (w: IntentWorld) => w.setting === "outdoor" || w.setting === "underwater" || w.setting === "space" || w.setting === "micro";

const CUTAWAY_WORDS = /\b(cross[- ]?sections?|cut[- ]?away|cut open|underground layers|soil layers|layers of (the )?(earth|soil|ground)|penampang|lapisan tanah|irisan)\b/i;
const UNDERWATER_WORDS = /\b(underwater|under the sea|undersea|sea ?bed|sea ?floor|ocean floor|coral reefs?|reef|deep sea|bawah laut|bawah air|dasar laut|terumbu)\b/i;
const SURFACE_WORDS = /\b(surface|craters?|regolith|on (the )?(moon|mars)|lunar|martian|permukaan|kawah)\b/i;
const OFFWORLD_GROUND = /\b(planet|mars|moon|lunar|asteroid|alien world|bulan)\b/i;
const SPACE_WORDS = /\b(outer space|in space|orbit(ing)?|galaxy|solar system|space station|luar angkasa|antariksa|tata surya|orbit)\b/i;
const MICRO_WORDS = /\b(microscopic|insect'?s?[- ]eye|ant'?s?[- ]eye|bug'?s?[- ]eye|tiny world|shrunk(en)?|dunia mikro|seukuran semut|mata serangga)\b/i;
const VILLAGE_WORDS = /\b(village|hamlet|desa|kampung|dusun)\b/i;

/** Cottages, fences, a water tank and lamps around a village green (outside the stage ground). */
function villageStructures(world: IntentWorld): Structure[] {
  const walls = [0xc9b28f, 0xb98b5e, 0xd8c7a6, 0x9c7a5a, 0xe0cfae];
  const roofs = [0x8b3a2b, 0x5b4636, 0x3b444f, 0x7a2e22];
  const snowRoof = world.weather === "snow" || world.weather === "blizzard";
  const cottage = (i: number, x: number, z: number, yawDeg: number): Structure => ({
    id: `cottage-${i}`,
    kind: "stone_cottage",
    position: [x, 0, z],
    yawDeg,
    scale: 1 + (i % 3) * 0.12,
    primaryHex: walls[i % walls.length]!,
    roofHex: snowRoof ? 0xeef3f8 : roofs[i % roofs.length]!,
  });
  return [
    cottage(1, -15, -6, 70),
    cottage(2, 15.5, -8, -65),
    cottage(3, -18.5, 3, 95),
    cottage(4, 18.5, 1.5, -95),
    cottage(5, -13.5, -12.5, 25),
    cottage(6, 13.5, -12.8, -20),
    { id: "village-tank", kind: "water_tank", position: [-21, 0, -2], yawDeg: 0, scale: 1 },
    { id: "fence-west", kind: "wooden_fence", position: [-4.6, 0, -12.9], yawDeg: 0, scale: 1 },
    { id: "fence-east", kind: "wooden_fence", position: [4.6, 0, -12.9], yawDeg: 0, scale: 1 },
    { id: "lamp-west", kind: "lamp_post", position: [-12.6, 0, 4], yawDeg: 0, scale: 1 },
    { id: "lamp-east", kind: "lamp_post", position: [12.6, 0, 4], yawDeg: 0, scale: 1 },
  ];
}

const WORLD_RECIPES: readonly WorldRecipe[] = [
  {
    id: "cross-section",
    builder: "cross_section",
    match: (w) => outdoorish(w) && w.setting !== "space" && (w.cutaway === true || CUTAWAY_WORDS.test(w.place)),
    foliage: false,
  },
  { id: "underwater", builder: "underwater_reef", match: (w) => w.setting === "underwater" || (w.setting === "outdoor" && UNDERWATER_WORDS.test(w.place)), foliage: false },
  {
    id: "planet-surface",
    builder: "planet_surface",
    match: (w) => (w.setting === "space" && SURFACE_WORDS.test(w.place)) || (w.setting === "outdoor" && w.scale !== "planet" && OFFWORLD_GROUND.test(w.place)),
    foliage: false,
  },
  { id: "space", builder: "space_void", match: (w) => w.setting === "space" || w.scale === "planet" || (w.setting === "outdoor" && SPACE_WORDS.test(w.place)), foliage: false },
  { id: "micro", builder: "micro_world", match: (w) => w.setting === "micro" || (w.setting === "outdoor" && MICRO_WORDS.test(w.place)), foliage: false },
  { id: "railway", builder: "railway_pass", match: words(/\b(rail(way)?|train track|locomotive|rel kereta|jalur kereta)\b/i), foliage: true },
  {
    id: "coast",
    builder: "coastal_water",
    // The water set renders liquid water; a frozen lake is a snowfield.
    match: (w, c) => !c.frozen && /\b(coast|beach|sea|ocean|harbou?r|lighthouse|bay|lake|shore|pier|pantai|laut|pelabuhan|danau|mercusuar)\b/i.test(w.place),
    foliage: true,
  },
  { id: "trench", builder: "exterior_trench", match: words(/\b(trench|battlefield|front line|parit|medan perang)\b/i), foliage: true },
  { id: "valley", builder: "valley_corridor", match: (w) => w.scale === "valley" || /\b(valley|canyon|gorge|mountain pass|ravine|lembah|ngarai)\b/i.test(w.place), foliage: true },
  { id: "forest", builder: "forest_clearing", match: words(/\b(forest|woods?|jungle|meadow|field|orchard|park|grove|hutan|padang|kebun|taman|sawah)\b/i), foliage: true },
  {
    id: "village",
    builder: "open_horizon",
    match: (w) => w.scale === "village" || VILLAGE_WORDS.test(w.place),
    foliage: true,
    structures: villageStructures,
  },
  {
    id: "street",
    builder: "exterior_road",
    // "a mountain town" seen from afar is a landscape, not a street set.
    match: (w, c) => !c.wide && /\b(street|city|town|road|alley|avenue|square|highway|jalan|kota|gang|alun)\b/i.test(w.place),
    foliage: false,
  },
  { id: "island", builder: "diorama_island", match: words(/\b(island|diorama|miniature|pulau)\b/i), foliage: true },
  { id: "small-scale", builder: "diorama_island", match: (w) => w.scale === "macro" || w.scale === "tabletop", foliage: true },
  { id: "built-up", builder: "exterior_road", match: (w) => w.scale === "street" || w.scale === "building", foliage: false },
];

const FALLBACK: WorldRecipe = { id: "open-land", builder: "open_horizon", match: () => true, foliage: true };

/** The recipe a world uses (indoor and abstract places have their own rooms and studios). */
export function resolveWorldRecipe(world: IntentWorld): WorldRecipe {
  const ctx = {
    wide: world.scale === "landscape" || world.scale === "vast" || world.scale === "valley",
    frozen: /\b(frozen|icy|ice sheet|ice field|glacier|beku|membeku|es)\b/i.test(world.place),
  };
  return WORLD_RECIPES.find((r) => r.match(world, ctx)) ?? FALLBACK;
}

/** The planet or moon in a space sky: named bodies keep their colours, otherwise a blue world. */
export function planetForWorld(world: IntentWorld): Planet {
  const text = world.place.toLowerCase();
  const big = world.scale === "planet" || world.scale === "vast";
  // Ahead of the usual cameras (they look toward -z: azimuth ±180), a little to the left.
  const at = { sizeDeg: big ? 26 : 11, elevationDeg: big ? 2 : 12, azimuthDeg: -165 };
  if (/\b(mars|martian|red planet|planet merah)\b/.test(text)) return { colorHex: "#c1532a", rimHex: "#f4a27a", ...at };
  if (/\b(jupiter|saturn|gas giant|yupiter|saturnus)\b/.test(text)) return { colorHex: "#d6b48a", rimHex: "#f6e3c4", ...at };
  if (/\b(moon|lunar|bulan)\b/.test(text) && !/\b(earth|bumi)\b/.test(text)) return { colorHex: "#b9bcc2", rimHex: "#e5e7eb", ...at };
  return { colorHex: "#3f7fd0", rimHex: "#a7dcff", ...at };
}
