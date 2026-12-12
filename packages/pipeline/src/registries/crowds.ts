import type { CastAccessory, CrowdSpec, CrowdSpecies } from "@mehan-studio/schema";

/**
 * The Character Kit and crowd registry: what a role wears (a king's crown, a soldier's helmet, a
 * chef's hat) and what a crowd is made of and does (soldiers march in rows, cows graze, a school
 * of fish circles, ants trail in a line). Words are English and Indonesian. Adding a role or an
 * animal is a row.
 */
interface RoleKit {
  words: RegExp;
  accessory: CastAccessory;
  /** Outfit colours for a crowd of them. */
  palette?: number[];
  activity?: CrowdSpec["activity"];
  formation?: CrowdSpec["formation"];
  /** Children are smaller. */
  sizeScale?: number;
}

const ROLE_KITS: readonly RoleKit[] = [
  { words: /\b(king|queen|emperor|empress|pharaoh|sultan|raja|ratu|kaisar|firaun|sultan)s?\b/i, accessory: "crown", palette: [0x7b2d8b, 0xb91c1c, 0x1e3a8a] },
  { words: /\b(chef|cook|baker|koki|juru masak|tukang roti)s?\b/i, accessory: "chef_hat", palette: [0xf5f5f0, 0xe8e6df] },
  { words: /\b(astronaut|cosmonaut|spaceman|antariksawan|astronot)s?\b/i, accessory: "space_helmet", palette: [0xf1f3f5, 0xe2e6ea] },
  { words: /\b(roman|legion(ary|aries)?|centurion|gladiator|romawi|legiun)s?\b/i, accessory: "helmet", palette: [0xa61c1c, 0x8c1515, 0xb32222], activity: "walk", formation: "march" },
  { words: /\b(soldier|troop|army|infantry|warrior|knight|guard|tentara|prajurit|serdadu|pasukan|ksatria|penjaga)s?\b/i, accessory: "helmet", palette: [0x5b6b3a, 0x4d5c32, 0x66753f], activity: "walk", formation: "march" },
  { words: /\b(worker|builder|labou?rer|construction|engineer|miner|slave|pekerja|buruh|tukang|kuli|insinyur|penambang|budak)s?\b/i, accessory: "hardhat", palette: [0xe07b24, 0x2f5d8a, 0xc2a35a, 0x8a6a4a], activity: "work", formation: "scatter" },
  { words: /\b(farmer|peasant|villager|harvester|petani|penduduk desa|warga desa)s?\b/i, accessory: "straw_hat", palette: [0x8a6a4a, 0x5f7f3a, 0xc2a35a, 0x6b4a32], activity: "work", formation: "scatter" },
  { words: /\b(gentleman|magician|ringmaster|detective|victorian|tuan|pesulap|detektif)s?\b/i, accessory: "top_hat", palette: [0x1f2430, 0x3b2a1e, 0x2e3440] },
  { words: /\b(professor|inventor|scientist|wizard|grandpa|grandfather|old man|sage|profesor|penemu|ilmuwan|kakek|penyihir)s?\b/i, accessory: "moustache", palette: [0xf5f5f0, 0x3f6fb5, 0x6b4a32] },
  { words: /\b(viking|pirate|hermit|caveman|cavemen|hunter|lumberjack|bajak laut|pemburu|manusia gua|penebang)s?\b/i, accessory: "beard", palette: [0x6b4a32, 0x8a5a33, 0x4a3020] },
  { words: /\b(builder|construction worker|mandor)s?\b/i, accessory: "hardhat" },
  { words: /\b(winter|skier|explorer|expedition|climber|mountaineer|penjelajah|pendaki|musim dingin)s?\b/i, accessory: "scarf", palette: [0xb91c1c, 0x1d4ed8, 0x15803d, 0xca8a04] },
  { words: /\b(student|pupil|kid|child|children|schoolchild|siswa|murid|anak|anak-anak|pelajar)s?\b/i, accessory: "none", palette: [0xf2f2f2, 0x3f6fb5, 0xd9a441, 0xc2523c], sizeScale: 0.78 },
  { words: /\b(fan|fans|audience|spectator|supporter|crowd cheers|penonton|suporter)s?\b/i, accessory: "cap", palette: [0xc2523c, 0x3f6fb5, 0xd9a441, 0x4f8a5b], activity: "cheer", formation: "cluster" },
  { words: /\b(commuter|pedestrian|shopper|traveller|traveler|tourist|pilgrim|komuter|pejalan|pembeli|wisatawan|turis|peziarah)s?\b/i, accessory: "none", activity: "walk", formation: "scatter" },
  { words: /\b(trader|merchant|vendor|seller|pedagang|penjual|saudagar)s?\b/i, accessory: "straw_hat", palette: [0xd9a441, 0x8a6a4a, 0xc2523c], activity: "idle", formation: "scatter" },
];

/** The kit a role or crowd description implies (first match), if any. */
function roleKitFor(text: string): RoleKit | null {
  return ROLE_KITS.find((k) => k.words.test(text)) ?? null;
}

/** A cast member's accessory: the one asked for, else what the role implies. */
export function accessoryForRole(asked: CastAccessory, role: string, name = ""): CastAccessory {
  if (asked !== "none") return asked;
  const kit = roleKitFor(`${role} ${name}`);
  return kit?.accessory ?? "none";
}

const SPECIES_WORDS: ReadonlyArray<[CrowdSpecies, RegExp]> = [
  ["mammoth", /\b(mammoths?|mamut|mammut)\b/i],
  ["elephant", /\b(elephants?|gajah)\b/i],
  ["shark", /\b(sharks?|hiu)\b/i],
  ["fish", /\b(fish(es)?|ikan|school of|tuna|salmon|sardines?|clownfish)\b/i],
  ["ant", /\b(ants?|semut|colony|koloni)\b/i],
  ["bee", /\b(bees?|lebah|hive|sarang lebah|swarm of bees)\b/i],
  ["butterfly", /\b(butterfl(y|ies)|kupu-kupu|kupu kupu|moths?)\b/i],
  ["penguin", /\b(penguins?|pinguin)\b/i],
  ["eagle", /\b(eagles?|hawks?|elang|rajawali|vultures?|burung nasar)\b/i],
  ["duck", /\b(ducks?|bebek|itik|geese|goose|angsa)\b/i],
  ["chicken", /\b(chickens?|hens?|roosters?|ayam)\b/i],
  ["bird", /\b(birds?|flock|sparrows?|pigeons?|doves?|seagulls?|gulls?|crows?|burung|merpati|camar|gagak)\b/i],
  ["horse", /\b(horses?|kuda|ponies|pony|cavalry|kavaleri)\b/i],
  ["camel", /\b(camels?|unta|caravan|kafilah)\b/i],
  ["cow", /\b(cows?|cattle|bulls?|oxen|ox|sapi|kerbau|lembu|buffalo(es)?|bison)\b/i],
  ["sheep", /\b(sheep|lambs?|goats?|domba|kambing)\b/i],
  ["pig", /\b(pigs?|hogs?|boars?|babi)\b/i],
  ["deer", /\b(deer|reindeer|elk|moose|antelopes?|gazelles?|rusa|kijang|reindeer)\b/i],
  ["bear", /\b(bears?|beruang)\b/i],
  ["rabbit", /\b(rabbits?|bunn(y|ies)|hares?|kelinci)\b/i],
  ["cat", /\b(cats?|kittens?|kucing)\b/i],
  ["dog", /\b(dogs?|pupp(y|ies)|wolves|wolf|hounds?|anjing|serigala)\b/i],
];

/** What a crowd is made of, read from its description ("a herd of mammoths" → mammoth). */
export function speciesFromWords(text: string): CrowdSpecies {
  for (const [species, rx] of SPECIES_WORDS) if (rx.test(text)) return species;
  return "person";
}

interface SpeciesHabit {
  activity: CrowdSpec["activity"];
  formation: CrowdSpec["formation"];
  airborne?: boolean;
  insect?: boolean;
}

const HABITS: Record<CrowdSpecies, SpeciesHabit> = {
  person: { activity: "idle", formation: "cluster" },
  dog: { activity: "walk", formation: "scatter" },
  cat: { activity: "idle", formation: "scatter" },
  horse: { activity: "graze", formation: "scatter" },
  cow: { activity: "graze", formation: "scatter" },
  sheep: { activity: "graze", formation: "cluster" },
  pig: { activity: "graze", formation: "cluster" },
  deer: { activity: "graze", formation: "scatter" },
  elephant: { activity: "walk", formation: "line" },
  mammoth: { activity: "walk", formation: "line" },
  camel: { activity: "walk", formation: "line" },
  bear: { activity: "idle", formation: "scatter" },
  rabbit: { activity: "graze", formation: "scatter" },
  chicken: { activity: "idle", formation: "scatter" },
  duck: { activity: "walk", formation: "line" },
  penguin: { activity: "idle", formation: "cluster" },
  bird: { activity: "fly", formation: "swarm", airborne: true },
  eagle: { activity: "fly", formation: "swarm", airborne: true },
  fish: { activity: "swim", formation: "swarm", airborne: true },
  shark: { activity: "swim", formation: "swarm", airborne: true },
  ant: { activity: "walk", formation: "line", insect: true },
  bee: { activity: "fly", formation: "swarm", airborne: true, insect: true },
  butterfly: { activity: "fly", formation: "swarm", airborne: true, insect: true },
};

/** Words for what the crowd is doing, when the AI did not say. */
const ACTIVITY_WORDS: ReadonlyArray<[CrowdSpec["activity"], RegExp]> = [
  ["cheer", /\b(cheer\w*|celebrat\w*|applaud\w*|bersorak|merayakan|bertepuk)\b/i],
  ["work", /\b(work\w*|build\w*|dig\w*|haul\w*|carry\w*|harvest\w*|bekerja|membangun|menggali|mengangkut|memanen)\b/i],
  ["walk", /\b(walk\w*|march\w*|migrat\w*|travel\w*|commut\w*|cross\w*|berjalan|berbaris|bermigrasi|menyeberang)\b/i],
  ["graze", /\b(graz\w*|feed\w*|eat\w*|merumput|makan)\b/i],
];

export interface CrowdPlan {
  species: CrowdSpecies;
  activity: CrowdSpec["activity"];
  formation: CrowdSpec["formation"];
  accessory?: CastAccessory;
  palette?: number[];
  sizeScale: number;
  facingDeg: number;
  airborne: boolean;
}

/** Everything about a crowd except where it stands: species, behaviour, outfits and size. */
export function planCrowd(input: {
  what: string;
  species?: CrowdSpecies;
  activity?: CrowdSpec["activity"];
  formation?: CrowdSpec["formation"];
  /** The set it stands in (`micro_world` makes insects big; under water fish swim). */
  builder: string;
}): CrowdPlan {
  const species = input.species ?? speciesFromWords(input.what);
  const habit = HABITS[species];
  const kit = species === "person" ? roleKitFor(input.what) : null;
  const wordActivity = ACTIVITY_WORDS.find(([, rx]) => rx.test(input.what))?.[0];
  let activity = input.activity ?? (species === "person" ? (wordActivity ?? kit?.activity ?? habit.activity) : habit.airborne ? habit.activity : (wordActivity ?? habit.activity));
  // Fish swim and birds fly whatever the words say, unless they are explicitly resting.
  if (habit.airborne && activity !== "idle") activity = species === "fish" || species === "shark" ? "swim" : "fly";
  const formation = input.formation ?? (species === "person" ? (activity === "walk" && kit?.formation === "march" ? "march" : (kit?.formation ?? habit.formation)) : habit.formation);
  const micro = input.builder === "micro_world";
  const insectScale = species === "ant" ? (micro ? 2.6 : 0.5) : species === "bee" ? (micro ? 3 : 0.7) : species === "butterfly" ? (micro ? 3.2 : 1.3) : 1;
  const sizeScale = habit.insect ? insectScale : species === "person" ? (kit?.sizeScale ?? 1) : 1;
  const facingDeg = activity === "walk" || formation === "march" || formation === "line" ? 90 : 0;
  return {
    species,
    activity,
    formation,
    ...(species === "person" && kit?.accessory && kit.accessory !== "none" ? { accessory: kit.accessory } : {}),
    ...(species === "person" && kit?.palette ? { palette: kit.palette } : {}),
    sizeScale,
    facingDeg,
    airborne: Boolean(habit.airborne) && activity !== "idle",
  };
}

/** Footprint radius of one figure (metres at size 1), for sizing the crowd's area. */
const FOOTPRINT: Partial<Record<CrowdSpecies, number>> = {
  person: 0.34,
  elephant: 1.4,
  mammoth: 1.4,
  horse: 0.85,
  cow: 0.85,
  camel: 0.9,
  bear: 0.72,
  deer: 0.55,
  sheep: 0.5,
  pig: 0.5,
  dog: 0.35,
  cat: 0.25,
  rabbit: 0.2,
  chicken: 0.2,
  duck: 0.22,
  penguin: 0.25,
  ant: 0.22,
};

export interface CrowdStage {
  anchorX: number;
  anchorZ: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  indoor: boolean;
}

/**
 * Where a crowd stands on a set: on the ground behind the action (the usual cameras look toward
 * −z), wide and deep enough for its count; fliers and swimmers fill the air around the stage.
 */
export function crowdArea(plan: CrowdPlan, count: number, stage: CrowdStage): Pick<CrowdSpec, "area" | "altitude"> {
  const usableW = Math.max(4, stage.maxX - stage.minX - 1);
  if (plan.airborne) {
    const width = Math.min(usableW, 16);
    const depth = Math.min(Math.max(4, stage.maxZ - stage.minZ - 1), 12);
    const altitude: [number, number] | undefined = stage.indoor ? [1.3, 2.4] : undefined;
    return { area: { x: stage.anchorX, z: stage.anchorZ - 1.5, width, depth }, ...(altitude ? { altitude } : {}) };
  }
  const fp = (FOOTPRINT[plan.species] ?? 0.4) * plan.sizeScale;
  const spacing = fp * 2.3;
  const travels = plan.activity === "walk" || plan.formation === "march";
  // Walkers cross the whole set (they wrap round at its sides), so give them its full width.
  const width = travels ? Math.min(usableW, 22) : Math.min(usableW, Math.max(4, plan.formation === "line" ? count * spacing : Math.sqrt(count) * spacing * 1.6), 22);
  const depthNeed = plan.formation === "line" ? spacing * 1.2 : Math.max(1.2, (count * spacing * spacing) / width);
  // Behind the action: from ~2.2 m behind the stage centre back as far as the set allows.
  const frontZ = stage.anchorZ - (stage.indoor ? 1.6 : 2.6);
  const backLimit = stage.minZ + 0.4;
  const depth = Math.max(0.8, Math.min(depthNeed, frontZ - backLimit, 14));
  const z = frontZ - depth / 2;
  if (plan.formation === "ring") {
    return { area: { x: stage.anchorX, z: stage.anchorZ, width: Math.min(usableW, 9), depth: Math.min(9, (stage.anchorZ - backLimit) * 2) } };
  }
  return { area: { x: stage.anchorX, z, width, depth } };
}
