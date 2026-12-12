import {
  BLACK, BLUE, BRASS, BROWN, CREAM, DARK_METAL, DARK_WOOD, FLAME, GLASS, GOLD, GREY, type KitCategory, type KitPart,
  type KitRecipe, type KitVariant, LEAF, METAL, ORANGE, PAPER, PINK, PURPLE, RED, SAND, STEEL, WATER, WHITE, WOOD, YELLOW,
  ball, box, capsule, cone, cyl, gem, group, lathe, rbox, ring, rodX, rodZ,
} from "./dsl.js";

const LIGHT_TAN = 0xe0c08a;
/** A recipe from its slug, category, names (EN, ID), main colour and parts. */
export function k(
  slug: string,
  cat: KitCategory,
  en: string[],
  id: string[],
  main: number,
  parts: (v: KitVariant) => KitPart[],
  extra: Partial<Pick<KitRecipe, "accent" | "role" | "tags" | "titleEn" | "titleId" | "textPanel">> = {},
): KitRecipe {
  const title = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
  return {
    slug,
    titleEn: extra.titleEn ?? title(en[0]!),
    titleId: extra.titleId ?? title(id[0] ?? en[0]!),
    cat,
    en,
    id,
    main,
    ...(extra.accent !== undefined ? { accent: extra.accent } : {}),
    ...(extra.role ? { role: extra.role } : {}),
    ...(extra.tags ? { tags: extra.tags } : {}),
    ...(extra.textPanel ? { textPanel: extra.textPanel } : {}),
    parts,
  };
}

const flameParts = (y: number, s = 1): KitPart[] => [
  lathe([[0, 0], [0.012 * s, 0.006 * s], [0.016 * s, 0.02 * s], [0.008 * s, 0.045 * s], [0, 0.06 * s]], {
    at: [0, y, 0],
    c: FLAME,
    role: "emissive",
    glow: 2.6,
    mech: { kind: "swing", axis: [0, 0, 1], amplitudeDeg: 6, rateHz: 2.3 },
  }),
];

/** Containers, kitchen and table things, food. */
export const HOME_RECIPES: KitRecipe[] = [
  k("bottle", "artifact", ["bottle", "water bottle", "glass bottle", "milk bottle", "potion"], ["botol", "botol air", "botol kaca", "botol susu", "ramuan"], 0x3f8f5a, () => [
    lathe([[0, 0], [0.038, 0], [0.04, 0.01], [0.04, 0.19], [0.03, 0.23], [0.014, 0.26], [0.014, 0.3], [0, 0.3]], { role: "glass", op: 0.6 }),
    cyl(0.016, 0.016, 0.022, { at: [0, 0.31, 0], c: "accent", role: "metal" }),
    cyl(0.041, 0.041, 0.08, { at: [0, 0.1, 0], c: CREAM, role: "paper" }),
  ], { accent: RED, role: "glass" }),
  k("jar", "artifact", ["jar", "honey jar", "glass jar", "jam jar", "cookie jar", "specimen jar"], ["toples", "stoples", "botol selai", "toples madu", "guci kaca"], GLASS, () => [
    lathe([[0, 0], [0.06, 0], [0.066, 0.02], [0.066, 0.15], [0.056, 0.17], [0, 0.17]], { role: "glass", op: 0.45 }),
    cyl(0.058, 0.058, 0.11, { at: [0, 0.07, 0], c: "accent", role: "liquid", op: 0.9 }),
    cyl(0.06, 0.06, 0.026, { at: [0, 0.183, 0], c: DARK_METAL, role: "metal" }),
  ], { accent: 0xe7a21f, role: "glass" }),
  k("test-tube", "laboratory", ["test tube", "vial", "glass vial", "tube", "sample tube", "sample", "ampoule"], ["tabung reaksi", "vial", "tabung kaca", "sampel"], GLASS, () => [
    cyl(0.04, 0.045, 0.02, { at: [0, 0.01, 0], c: DARK_WOOD, role: "wood" }),
    lathe([[0, 0.02], [0.008, 0.021], [0.013, 0.03], [0.013, 0.2], [0, 0.2]], { role: "glass", op: 0.45 }),
    cyl(0.0115, 0.0115, 0.08, { at: [0, 0.07, 0], c: "accent", role: "liquid", glow: 0.6 }),
    cyl(0.015, 0.015, 0.02, { at: [0, 0.205, 0], c: 0xd9483b, role: "fabric" }),
  ], { accent: 0x3fd06a, role: "glass" }),
  k("flask", "laboratory", ["flask", "erlenmeyer", "erlenmeyer flask", "conical flask", "chemical flask", "lab flask"], ["labu erlenmeyer", "labu kimia", "labu ukur", "tabung erlenmeyer"], GLASS, () => [
    lathe([[0, 0], [0.075, 0], [0.078, 0.01], [0.022, 0.14], [0.022, 0.2], [0.027, 0.205], [0, 0.205]], { role: "glass", op: 0.45 }),
    lathe([[0, 0.006], [0.07, 0.006], [0.045, 0.06], [0, 0.06]], { c: "accent", role: "liquid", glow: 0.4 }),
  ], { accent: 0x8a4de0, role: "glass" }),
  k("beaker", "laboratory", ["beaker", "measuring cup", "graduated cylinder", "lab beaker"], ["gelas kimia", "gelas ukur", "gelas beker", "beker"], GLASS, () => [
    lathe([[0, 0], [0.055, 0], [0.055, 0.14], [0.06, 0.145], [0.051, 0.145], [0.051, 0.005], [0, 0.005]], { role: "glass", op: 0.4 }),
    cyl(0.05, 0.05, 0.07, { at: [0, 0.04, 0], c: "accent", role: "liquid", op: 0.85 }),
    ...[0.04, 0.07, 0.1].map((y) => box([0.02, 0.003, 0.002], { at: [0, y, 0.056], c: WHITE, role: "paper" })),
  ], { accent: WATER, role: "glass" }),
  k("drinking-glass", "artifact", ["glass", "drinking glass", "glass of water", "tumbler", "glass of milk", "juice"], ["gelas", "segelas air", "gelas air", "jus", "segelas susu"], GLASS, () => [
    lathe([[0, 0], [0.034, 0], [0.042, 0.13], [0.037, 0.13], [0.03, 0.006], [0, 0.006]], { role: "glass", op: 0.35 }),
    cyl(0.038, 0.031, 0.09, { at: [0, 0.05, 0], c: "accent", role: "liquid", op: 0.75 }),
  ], { accent: WATER, role: "glass" }),
  k("vase", "artifact", ["vase", "urn", "ceramic vase", "porcelain vase", "pottery"], ["vas", "vas bunga", "guci", "jambangan", "tembikar", "keramik"], BLUE, () => [
    lathe([[0, 0], [0.06, 0], [0.09, 0.08], [0.1, 0.14], [0.06, 0.24], [0.05, 0.3], [0.07, 0.33], [0.06, 0.33], [0.045, 0.3], [0, 0.3]], { role: "stone" }),
    ring(0.093, 0.006, { at: [0, 0.14, 0], rot: [90, 0, 0], c: "accent", role: "stone" }),
  ], { accent: WHITE, role: "stone" }),
  k("amphora", "artifact", ["amphora", "clay jar", "clay pot", "jug", "pitcher", "water jug", "olive oil jar"], ["amfora", "kendi", "tempayan", "gentong", "teko tanah liat", "kendi air"], 0xb5653a, () => [
    lathe([[0, 0], [0.03, 0], [0.12, 0.14], [0.145, 0.3], [0.11, 0.45], [0.05, 0.52], [0.045, 0.6], [0.07, 0.62], [0.05, 0.62], [0.035, 0.58], [0, 0.58]], { role: "stone" }),
    ring(0.06, 0.012, { at: [0.08, 0.53, 0], rot: [90, 0, 0], role: "stone" }, 200),
    ring(0.06, 0.012, { at: [-0.08, 0.53, 0], rot: [90, 0, 180], role: "stone" }, 200),
    ring(0.146, 0.008, { at: [0, 0.3, 0], rot: [90, 0, 0], c: BLACK, role: "stone" }),
  ], { role: "stone" }),
  k("cooking-pot", "artifact", ["pot", "cooking pot", "saucepan", "stew pot", "soup pot", "pot of soup"], ["panci", "periuk", "kuali", "dandang", "panci sup"], STEEL, () => [
    cyl(0.14, 0.13, 0.16, { at: [0, 0.08, 0], role: "metal" }),
    cyl(0.147, 0.147, 0.014, { at: [0, 0.167, 0], role: "metal" }),
    ball(0.018, { at: [0, 0.185, 0], c: BLACK, role: "fabric" }),
    rodX(0.012, 0.07, { at: [0.17, 0.13, 0], c: BLACK, role: "fabric" }),
    rodX(0.012, 0.07, { at: [-0.17, 0.13, 0], c: BLACK, role: "fabric" }),
  ], { role: "metal" }),
  k("cauldron", "artifact", ["cauldron", "witch cauldron", "kettle pot"], ["kuali besar", "kawah", "kancah"], 0x2f3236, () => [
    lathe([[0, 0.06], [0.12, 0.07], [0.24, 0.18], [0.26, 0.3], [0.22, 0.42], [0.24, 0.44], [0, 0.44]], { role: "metal" }),
    cyl(0.215, 0.215, 0.02, { at: [0, 0.425, 0], c: "accent", role: "liquid", glow: 1.2 }),
    ...[0, 120, 240].map((a) => cyl(0.025, 0.02, 0.08, { at: [0.14 * Math.cos((a * Math.PI) / 180), 0.04, 0.14 * Math.sin((a * Math.PI) / 180)], role: "metal" })),
    ...[0, 1, 2].map((i) => ball(0.03, { at: [-0.08 + i * 0.07, 0.45, 0.04 * i], c: "accent", role: "liquid", glow: 1.4, mech: { kind: "bob", amplitude: 0.02, rateHz: 0.9 + i * 0.3 } })),
  ], { accent: 0x6fe05a, role: "metal" }),
  k("frying-pan", "artifact", ["frying pan", "pan", "skillet", "wok", "frypan"], ["wajan", "penggorengan", "teflon", "kuali kecil"], 0x34383d, () => [
    lathe([[0, 0], [0.12, 0], [0.14, 0.045], [0.13, 0.045], [0.115, 0.008], [0, 0.008]], { role: "metal" }),
    rodX(0.012, 0.24, { at: [0.25, 0.035, 0], rot: [0, 0, 80], c: BLACK, role: "wood" }),
  ], { role: "metal" }),
  k("kettle", "artifact", ["kettle", "tea kettle", "whistling kettle"], ["ketel", "cerek", "ceret", "teko air"], 0xd94b3a, () => [
    lathe([[0, 0], [0.1, 0], [0.11, 0.05], [0.1, 0.13], [0.06, 0.17], [0, 0.17]], { role: "metal" }),
    cyl(0.012, 0.026, 0.13, { at: [0.12, 0.1, 0], rot: [0, 0, -55], role: "metal" }),
    ring(0.07, 0.01, { at: [0, 0.17, 0], c: BLACK, role: "fabric" }, 180),
    ball(0.015, { at: [0, 0.18, 0], c: BLACK, role: "fabric" }),
  ], { role: "metal" }),
  k("teapot", "artifact", ["teapot", "tea pot", "coffee pot"], ["teko", "teko teh", "poci", "teko kopi"], WHITE, () => [
    lathe([[0, 0], [0.07, 0], [0.1, 0.05], [0.1, 0.09], [0.07, 0.14], [0, 0.14]], { role: "stone" }),
    cyl(0.01, 0.022, 0.11, { at: [0.11, 0.09, 0], rot: [0, 0, -50], role: "stone" }),
    ring(0.045, 0.01, { at: [-0.1, 0.08, 0], rot: [0, 0, 0], role: "stone" }, 220),
    ball(0.02, { at: [0, 0.15, 0], c: "accent", role: "stone" }),
  ], { accent: BLUE, role: "stone" }),
  k("bucket", "artifact", ["bucket", "pail", "water bucket", "bucket of water"], ["ember", "timba", "ember air"], 0x8a96a3, () => [
    lathe([[0, 0], [0.11, 0], [0.14, 0.25], [0.13, 0.25], [0.1, 0.01], [0, 0.01]], { role: "metal" }),
    cyl(0.125, 0.125, 0.01, { at: [0, 0.2, 0], c: WATER, role: "liquid", op: 0.8 }),
    ring(0.14, 0.006, { at: [0, 0.25, 0], rot: [0, 0, 0], c: DARK_METAL, role: "metal" }, 180),
  ], { role: "metal" }),
  k("barrel", "artifact", ["barrel", "cask", "keg", "wooden barrel", "wine barrel", "powder keg"], ["tong", "tong kayu", "barel", "gentong kayu"], WOOD, () => [
    lathe([[0, 0], [0.25, 0], [0.29, 0.22], [0.3, 0.38], [0.29, 0.54], [0.25, 0.76], [0, 0.76]], { role: "wood" }),
    ...[0.08, 0.26, 0.5, 0.68].map((y) => ring(y < 0.3 ? 0.27 + (y - 0.08) * 0.13 : 0.27 + (0.68 - y) * 0.13, 0.012, { at: [0, y, 0], rot: [90, 0, 0], c: DARK_METAL, role: "metal" })),
  ], { role: "wood" }),
  k("oil-drum", "artifact", ["oil drum", "fuel drum", "fuel barrel", "oil barrel", "steel drum", "drum of oil", "petrol drum", "fuel"], ["drum minyak", "drum oli", "tong minyak", "drum bahan bakar", "bahan bakar"], 0x2f6b9a, () => [
    cyl(0.29, 0.29, 0.88, { at: [0, 0.44, 0], role: "metal" }),
    ...[0.29, 0.59].map((y) => ring(0.292, 0.012, { at: [0, y, 0], rot: [90, 0, 0], role: "metal" })),
    cyl(0.03, 0.03, 0.02, { at: [0.15, 0.885, 0.05], c: DARK_METAL, role: "metal" }),
  ], { role: "metal" }),
  k("tin-can", "artifact", ["can", "tin can", "soda can", "tin", "can of soup", "canned food"], ["kaleng", "kaleng minuman", "kaleng sup", "makanan kaleng"], RED, () => [
    cyl(0.033, 0.033, 0.12, { at: [0, 0.06, 0], c: METAL, role: "metal" }),
    cyl(0.0335, 0.0335, 0.08, { at: [0, 0.06, 0], role: "paper" }),
  ], { role: "paper" }),
  k("bowl", "artifact", ["bowl", "mixing bowl", "dough bowl", "salad bowl", "soup bowl", "bowl of"], ["mangkuk", "mangkok", "baskom", "wadah"], 0xe9e3d6, () => [
    lathe([[0, 0], [0.06, 0], [0.13, 0.06], [0.15, 0.1], [0.14, 0.1], [0.12, 0.065], [0.05, 0.016], [0, 0.016]], { role: "stone" }),
  ], { role: "stone" }),
  k("dough", "artifact", ["dough", "bread dough", "pizza dough", "yeast dough", "dough ball"], ["adonan", "adonan roti", "adonan kue"], 0xf0dcb0, () => [
    lathe([[0, 0], [0.06, 0], [0.13, 0.06], [0.15, 0.1], [0.14, 0.1], [0.12, 0.065], [0.05, 0.016], [0, 0.016]], { c: "accent", role: "stone" }),
    ball(0.12, { at: [0, 0.1, 0], scale: [1, 0.62, 1], role: "fabric" }),
  ], { accent: 0xc9d6e3, role: "fabric" }),
  k("rice-bowl", "artifact", ["rice bowl", "bowl of rice", "rice", "noodles", "bowl of noodles", "ramen", "soup"], ["nasi", "semangkuk nasi", "mangkuk nasi", "mie", "mi", "bakso", "sup", "soto"], WHITE, () => [
    lathe([[0, 0], [0.04, 0], [0.09, 0.05], [0.1, 0.08], [0.093, 0.08], [0.08, 0.05], [0.035, 0.01], [0, 0.01]], { c: "accent", role: "stone" }),
    ball(0.085, { at: [0, 0.07, 0], scale: [1, 0.45, 1], role: "fabric" }),
  ], { accent: 0x3a6fd0, role: "fabric" }),
  k("bell", "artifact", ["bell", "church bell", "school bell", "harbour bell", "harbor bell", "ship bell", "temple bell"], ["lonceng", "bel", "genta", "klenengan"], BRASS, () => [
    box([0.36, 0.04, 0.06], { at: [0, 0.48, 0], c: DARK_WOOD, role: "wood" }),
    group([
      lathe([[0, -0.4], [0.16, -0.4], [0.15, -0.37], [0.1, -0.28], [0.09, -0.18], [0.06, -0.14], [0, -0.13]], { role: "metal" }),
      ball(0.03, { at: [0, -0.37, 0], c: DARK_METAL, role: "metal" }),
      ring(0.035, 0.01, { at: [0, -0.11, 0], role: "metal" }),
    ], { at: [0, 0.46, 0], mech: { kind: "swing", axis: [1, 0, 0], amplitudeDeg: 9, rateHz: 0.5 } }),
  ], { role: "metal" }),
  k("light-bulb", "artifact", ["light bulb", "lightbulb", "bulb", "lamp bulb", "edison bulb", "idea"], ["bohlam", "lampu pijar", "bola lampu", "ide"], 0xfff1a8, () => [
    cyl(0.02, 0.018, 0.035, { at: [0, 0.0175, 0], c: METAL, role: "metal" }),
    lathe([[0.018, 0.035], [0.022, 0.06], [0.045, 0.1], [0.05, 0.13], [0.035, 0.165], [0, 0.172]], { role: "emissive", glow: 1.8, op: 0.92 }),
  ], { role: "emissive" }),
  k("candle", "artifact", ["candle", "candlestick", "taper", "wax candle", "candle flame", "wax"], ["lilin", "batang lilin", "nyala lilin"], 0xf4ecd8, () => [
    cyl(0.06, 0.07, 0.015, { at: [0, 0.0075, 0], c: BRASS, role: "metal" }),
    cyl(0.024, 0.026, 0.16, { at: [0, 0.095, 0], role: "fabric" }),
    cyl(0.002, 0.002, 0.014, { at: [0, 0.182, 0], c: BLACK, role: "fabric" }),
    group(flameParts(0, 1), { at: [0, 0.185, 0], light: { colorHex: 0xffb04a, intensity: 1.1, distance: 2.2 } }),
  ], { role: "fabric" }),
  k("oil-lamp", "artifact", ["oil lamp", "clay lamp", "aladdin lamp", "genie lamp", "kerosene lamp"], ["pelita", "lampu minyak", "lampu teplok", "dian", "lampu cempor"], 0xb5653a, () => [
    lathe([[0, 0], [0.05, 0], [0.09, 0.03], [0.07, 0.06], [0.02, 0.07], [0, 0.07]], { role: "stone" }),
    cone(0.02, 0.09, { at: [0.1, 0.045, 0], rot: [0, 0, -90], role: "stone" }),
    group(flameParts(0, 0.9), { at: [0.145, 0.05, 0], light: { colorHex: 0xffb04a, intensity: 0.9, distance: 2 } }),
  ], { role: "stone" }),
  k("hourglass", "artifact", ["hourglass", "sand timer", "sand clock", "egg timer"], ["jam pasir", "pengatur waktu"], GLASS, () => [
    cyl(0.07, 0.07, 0.02, { at: [0, 0.01, 0], c: DARK_WOOD, role: "wood" }),
    cyl(0.07, 0.07, 0.02, { at: [0, 0.29, 0], c: DARK_WOOD, role: "wood" }),
    lathe([[0.05, 0.02], [0.055, 0.06], [0.01, 0.15], [0.055, 0.24], [0.05, 0.28]], { role: "glass", op: 0.4 }),
    cone(0.045, 0.05, { at: [0, 0.045, 0], c: SAND, role: "stone" }),
    lathe([[0.035, 0.18], [0.012, 0.15], [0, 0.15]], { c: SAND, role: "stone" }),
    ...[0, 120, 240].map((a) => rodZ(0.008, 0.26, { at: [0.06 * Math.cos((a * Math.PI) / 180), 0.15, 0.06 * Math.sin((a * Math.PI) / 180)], rot: [0, 0, 0], c: DARK_WOOD, role: "wood" })),
  ], { role: "glass" }),
  k("glow-stick", "artifact", ["glow stick", "glowstick", "light stick", "chemical light", "lightstick"], ["stik cahaya", "lampu kimia", "tongkat cahaya"], 0x6dff6a, () => [
    capsule(0.012, 0.16, { at: [0, 0.09, 0], role: "emissive", glow: 2.4, light: { colorHex: 0x6dff6a, intensity: 0.8, distance: 1.8 } }),
    ring(0.012, 0.003, { at: [0, 0.188, 0], c: WHITE, role: "fabric" }),
  ], { role: "emissive" }),
  k("jerry-can", "artifact", ["jerry can", "jerrycan", "gas can", "fuel can", "petrol can", "gasoline can", "water can", "oil can", "oiler"], ["jeriken", "jerigen", "jerigen bensin", "jeriken air"], 0x5f6b3a, () => [
    rbox([0.17, 0.34, 0.3], { at: [0, 0.17, 0], role: "metal" }),
    box([0.03, 0.04, 0.12], { at: [0, 0.36, -0.05], role: "metal" }),
    cyl(0.022, 0.022, 0.05, { at: [0, 0.36, 0.1], rot: [25, 0, 0], c: DARK_METAL, role: "metal" }),
    box([0.172, 0.18, 0.012], { at: [0, 0.17, 0], rot: [0, 90, 35], c: DARK_METAL, role: "metal" }),
  ], { role: "metal" }),
  k("gas-cylinder", "artifact", ["oxygen tank", "gas cylinder", "gas tank", "scuba tank", "air tank", "oxygen cylinder", "propane tank", "ballast tank", "fuel tank", "storage tank"], ["tangki bensin", "tangki bahan bakar", "tabung oksigen", "tabung gas", "tabung elpiji", "tabung udara", "tabung selam"], 0x3a8fd0, () => [
    capsule(0.11, 0.5, { at: [0, 0.36, 0], role: "metal" }),
    cyl(0.03, 0.03, 0.06, { at: [0, 0.7, 0], c: BRASS, role: "metal" }),
    ring(0.035, 0.01, { at: [0, 0.74, 0], c: BLACK, role: "fabric" }),
    cyl(0.112, 0.112, 0.08, { at: [0, 0.48, 0], c: WHITE, role: "paper" }),
  ], { role: "metal" }),
  k("sack", "artifact", ["sack", "flour bag", "bag of flour", "flour sack", "rice sack", "grain sack", "sack of rice", "potato sack", "flour", "bag of rice", "coffee sack"], ["karung", "karung beras", "karung tepung", "sak", "tepung", "beras", "karung gandum", "karung kopi"], 0xd8c69a, () => [
    lathe([[0, 0], [0.16, 0], [0.21, 0.1], [0.22, 0.28], [0.18, 0.42], [0.08, 0.5], [0.05, 0.53], [0.09, 0.58], [0, 0.58]], { role: "fabric" }),
    ring(0.055, 0.012, { at: [0, 0.525, 0], rot: [90, 0, 0], c: BROWN, role: "fabric" }),
    box([0.2, 0.12, 0.01], { at: [0, 0.25, 0.205], rot: [-8, 0, 0], c: "accent", role: "paper" }),
  ], { accent: 0xc9452f, role: "fabric" }),
  k("sandbag", "artifact", ["sandbag", "sandbags", "sandbag wall", "sand bag"], ["karung pasir", "tumpukan karung pasir", "benteng karung"], 0xb8a77a, () =>
    [[-0.27, 0.08, 0], [0.27, 0.08, 0], [0, 0.24, 0], [-0.54, 0.24, 0.02], [0.54, 0.24, -0.02], [-0.27, 0.4, 0], [0.27, 0.4, 0]].map((p, i) =>
      rbox([0.52, 0.16, 0.3], { at: p as [number, number, number], rot: [0, (i % 3) * 3 - 3, 0], role: "fabric" }, 0.06)), { role: "fabric" }),
  k("basket", "artifact", ["basket", "wicker basket", "fruit basket", "picnic basket", "shopping basket"], ["keranjang", "bakul", "keranjang buah", "tampah", "keranjang belanja"], 0xb98a4e, () => [
    lathe([[0, 0], [0.15, 0], [0.2, 0.17], [0.19, 0.17], [0.14, 0.015], [0, 0.015]], { role: "wood" }, 16),
    ...[0.05, 0.1, 0.15].map((y) => ring(0.155 + y * 0.28, 0.006, { at: [0, y, 0], rot: [90, 0, 0], c: DARK_WOOD, role: "wood" })),
    ring(0.19, 0.012, { at: [0, 0.17, 0], c: DARK_WOOD, role: "wood" }, 180),
    ball(0.05, { at: [-0.06, 0.15, 0.02], c: RED, role: "fabric" }),
    ball(0.05, { at: [0.05, 0.15, -0.03], c: ORANGE, role: "fabric" }),
    ball(0.045, { at: [0.01, 0.17, 0.07], c: 0x9ccc3a, role: "fabric" }),
  ], { role: "wood" }),
  k("gift", "artifact", ["gift", "present", "gift box", "birthday present", "christmas present", "surprise box"], ["kado", "hadiah", "bingkisan", "kotak hadiah"], RED, () => [
    box([0.3, 0.24, 0.3], { at: [0, 0.12, 0], role: "paper" }),
    box([0.31, 0.245, 0.05], { at: [0, 0.122, 0], c: "accent", role: "fabric" }),
    box([0.05, 0.245, 0.31], { at: [0, 0.122, 0], c: "accent", role: "fabric" }),
    ring(0.05, 0.015, { at: [-0.04, 0.27, 0], rot: [0, 20, 30], c: "accent", role: "fabric" }),
    ring(0.05, 0.015, { at: [0.04, 0.27, 0], rot: [0, -20, -30], c: "accent", role: "fabric" }),
  ], { accent: GOLD, role: "paper" }),
  k("scroll", "artifact", ["scroll", "papyrus", "papyrus scroll", "parchment", "manuscript", "decree", "ancient scroll"], ["gulungan", "gulungan kertas", "naskah", "perkamen", "papirus", "lontar", "prasasti kertas"], 0xe9d9a8, () => [
    rodX(0.035, 0.36, { at: [0, 0.035, -0.1], role: "paper" }),
    box([0.34, 0.004, 0.22], { at: [0, 0.004, 0.02], role: "paper" }),
    rodX(0.03, 0.34, { at: [0, 0.03, 0.15], role: "paper" }),
    ...[-0.2, 0.2].map((x) => rodX(0.012, 0.05, { at: [x, 0.035, -0.1], c: DARK_WOOD, role: "wood" })),
    ...[0, 1, 2, 3].map((i) => box([0.24 - i * 0.04, 0.002, 0.008], { at: [-0.02, 0.0065, -0.02 + i * 0.035], c: BROWN, role: "paper" })),
  ], { role: "paper" }),
  k("envelope", "artifact", ["letter", "envelope", "mail", "postcard", "love letter", "telegram", "note", "invitation"], ["surat", "amplop", "kartu pos", "surat cinta", "telegram", "catatan", "undangan", "pesan"], 0xf3ead8, () => [
    box([0.24, 0.006, 0.16], { at: [0, 0.003, 0], role: "paper" }),
    box([0.17, 0.004, 0.17], { at: [0, 0.007, -0.02], rot: [0, 45, 0], scale: [1, 1, 0.6], c: 0xe5d8bf, role: "paper" }),
    cyl(0.018, 0.018, 0.006, { at: [0, 0.011, 0.02], c: "accent", role: "fabric" }),
  ], { accent: 0xb3262e, role: "paper" }),
  k("papers", "artifact", ["paper", "papers", "document", "documents", "newspaper", "report", "file", "page", "sheet of paper", "homework", "contract", "ticket", "paper sheets", "sheets of paper", "sheet", "sheets", "letterhead"], ["kertas", "dokumen", "koran", "surat kabar", "laporan", "berkas", "lembaran", "pr", "tiket", "kontrak"], PAPER, () => [
    ...[0, 1, 2, 3].map((i) => box([0.21, 0.004, 0.297], { at: [i * 0.006, 0.002 + i * 0.004, -i * 0.004], rot: [0, i * 4 - 6, 0], role: "paper" })),
    ...[0, 1, 2, 3, 4, 5].map((i) => box([0.15, 0.001, 0.008], { at: [0.015, 0.0165, -0.1 + i * 0.035], rot: [0, 6, 0], c: GREY, role: "paper" })),
  ], { role: "paper" }),
  k("map", "artifact", ["map", "treasure map", "world map", "chart", "nautical chart", "battle map", "route map"], ["peta", "peta harta karun", "peta dunia", "denah", "peta perang"], 0xe6d3a3, () => [
    box([0.6, 0.004, 0.42], { at: [0, 0.002, 0], role: "paper" }),
    ball(0.12, { at: [-0.12, 0.004, -0.04], scale: [1, 0.02, 0.7], c: 0x7aa35a, role: "paper" }),
    ball(0.09, { at: [0.15, 0.004, 0.06], scale: [1.2, 0.02, 0.8], c: 0x7aa35a, role: "paper" }),
    ball(0.035, { at: [0.12, 0.006, -0.1], scale: [1, 0.02, 1], c: RED, role: "paper" }),
    box([0.004, 0.002, 0.22], { at: [0, 0.006, 0.0], rot: [0, 40, 0], c: RED, role: "paper" }),
    rodX(0.025, 0.62, { at: [0, 0.025, -0.22], role: "paper" }),
  ], { role: "paper" }),
  k("calendar", "artifact", ["calendar", "wall calendar", "date", "diary"], ["kalender", "penanggalan", "almanak", "buku harian"], WHITE, () => [
    box([0.3, 0.36, 0.012], { at: [0, 0.18, 0], role: "paper" }),
    box([0.3, 0.08, 0.014], { at: [0, 0.32, 0.001], c: "accent", role: "paper" }),
    ...Array.from({ length: 20 }, (_, i) => box([0.034, 0.03, 0.002], { at: [-0.11 + (i % 5) * 0.055, 0.24 - Math.floor(i / 5) * 0.05, 0.008], c: i === 12 ? RED : 0xd8d8d8, role: "paper" })),
  ], { accent: RED, role: "paper" }),
  k("wall-clock", "artifact", ["wall clock", "clock face", "alarm clock", "kitchen clock", "station clock", "clock hands"], ["jam dinding", "jam weker", "jam beker", "penunjuk waktu"], WHITE, () => [
    cyl(0.17, 0.17, 0.04, { at: [0, 0.17, 0], rot: [90, 0, 0], c: "accent", role: "metal" }),
    cyl(0.155, 0.155, 0.042, { at: [0, 0.17, 0.001], rot: [90, 0, 0], role: "paper" }),
    ...Array.from({ length: 12 }, (_, i) => box([0.012, 0.025, 0.004], { at: [0.13 * Math.sin((i * Math.PI) / 6), 0.17 + 0.13 * Math.cos((i * Math.PI) / 6), 0.023], rot: [0, 0, (-i * 30)], c: BLACK, role: "paper" })),
    group([box([0.008, 0.1, 0.004], { at: [0, 0.045, 0], c: BLACK, role: "metal" })], { at: [0, 0.17, 0.026], mech: { kind: "spin", axis: [0, 0, -1], rateHz: 0.08 } }),
    group([box([0.012, 0.07, 0.004], { at: [0, 0.03, 0], c: BLACK, role: "metal" })], { at: [0, 0.17, 0.03], mech: { kind: "spin", axis: [0, 0, -1], rateHz: 0.008 } }),
    ball(0.012, { at: [0, 0.17, 0.032], c: RED, role: "metal" }),
  ], { accent: RED, role: "paper" }),
  k("pocket-watch", "artifact", ["pocket watch", "watch", "wristwatch", "stopwatch", "chronometer", "timer", "kitchen timer", "egg timer"], ["jam saku", "arloji", "jam tangan", "stopwatch", "pengatur waktu", "timer"], GOLD, () => [
    cyl(0.05, 0.05, 0.016, { at: [0, 0.05, 0], rot: [90, 0, 0], role: "metal" }),
    cyl(0.043, 0.043, 0.018, { at: [0, 0.05, 0.0], rot: [90, 0, 0], c: WHITE, role: "paper" }),
    ring(0.012, 0.004, { at: [0, 0.108, 0], role: "metal" }),
    group([box([0.003, 0.035, 0.002], { at: [0, 0.016, 0], c: BLACK, role: "metal" })], { at: [0, 0.05, 0.011], mech: { kind: "spin", axis: [0, 0, -1], rateHz: 0.2 } }),
    group([box([0.004, 0.024, 0.002], { at: [0, 0.011, 0], c: BLACK, role: "metal" })], { at: [0, 0.05, 0.012], mech: { kind: "spin", axis: [0, 0, -1], rateHz: 0.02 } }),
  ], { role: "metal" }),
  k("tablet", "artifact", ["tablet", "ipad", "e-reader", "digital tablet", "touchscreen"], ["tablet", "layar sentuh", "ipad"], 0x26292e, () => [
    rbox([0.25, 0.17, 0.012], { at: [0, 0.12, 0], rot: [-15, 0, 0], role: "metal" }, 0.006),
    box([0.23, 0.15, 0.002], { at: [0, 0.12, 0.007], rot: [-15, 0, 0], c: 0x5aa8ff, role: "emissive", glow: 0.9 }),
    box([0.08, 0.1, 0.01], { at: [0, 0.05, -0.05], rot: [30, 0, 0], role: "metal" }),
  ], { role: "metal" }),
  k("television", "artifact", ["television", "tv", "tv set", "old tv", "crt tv", "sonar screen", "radar screen", "control screen"], ["televisi", "tv", "layar tv", "layar sonar", "layar radar"], 0x2a2c31, () => [
    rbox([0.7, 0.44, 0.08], { at: [0, 0.46, 0], role: "metal" }, 0.02),
    box([0.64, 0.38, 0.01], { at: [0, 0.46, 0.041], c: "accent", role: "emissive", glow: 0.9 }),
    box([0.2, 0.2, 0.05], { at: [0, 0.14, -0.01], role: "metal" }),
    box([0.36, 0.03, 0.2], { at: [0, 0.015, 0], role: "metal" }),
  ], { accent: 0x4fc3ff, role: "metal", textPanel: { at: [0, 0.46, 0.047], size: [0.64, 0.38], ink: 0xf4fbff } }),
  k("radio", "artifact", ["radio", "field radio", "transistor radio", "radio set", "walkie-talkie", "transmitter", "receiver", "wireless"], ["radio", "radio lapangan", "pesawat radio", "walkie talkie", "handy talky", "pemancar"], 0x7a5232, () => [
    rbox([0.36, 0.22, 0.14], { at: [0, 0.11, 0], role: "wood" }, 0.02),
    cyl(0.06, 0.06, 0.01, { at: [-0.08, 0.11, 0.071], rot: [90, 0, 0], c: CREAM, role: "fabric" }),
    box([0.12, 0.05, 0.01], { at: [0.08, 0.14, 0.071], c: 0xf5d78a, role: "emissive", glow: 0.5 }),
    ...[0.05, 0.11].map((x) => cyl(0.014, 0.014, 0.02, { at: [x, 0.07, 0.075], rot: [90, 0, 0], c: BLACK, role: "fabric" })),
    cyl(0.004, 0.004, 0.32, { at: [0.15, 0.36, -0.04], rot: [0, 0, -12], c: METAL, role: "metal" }),
  ], { role: "wood" }),
  k("megaphone", "artifact", ["megaphone", "bullhorn", "loudhailer", "loudspeaker", "speaker", "siren", "foghorn", "fog horn", "air horn", "horn speaker"], ["toa", "megafon", "pengeras suara", "speaker", "sirene"], WHITE, () => [
    cyl(0.12, 0.035, 0.32, { at: [0, 0.2, 0.08], rot: [90, 0, 0], role: "metal" }),
    cyl(0.11, 0.11, 0.004, { at: [0, 0.2, 0.24], rot: [90, 0, 0], c: DARK_METAL, role: "metal" }),
    box([0.04, 0.14, 0.05], { at: [0, 0.1, -0.02], c: BLACK, role: "fabric" }),
    ring(0.121, 0.01, { at: [0, 0.2, 0.24], c: "accent", role: "metal" }),
  ], { accent: RED, role: "metal" }),
  k("fridge", "furniture", ["fridge", "refrigerator", "freezer", "icebox"], ["kulkas", "lemari es", "pendingin", "freezer"], 0xe9eef2, () => [
    rbox([0.7, 1.8, 0.66], { at: [0, 0.9, 0], role: "metal" }, 0.04),
    box([0.68, 0.012, 0.01], { at: [0, 1.25, 0.335], c: GREY, role: "metal" }),
    group([
      box([0.68, 1.22, 0.04], { at: [0.34, 0, 0.02], role: "metal" }),
      box([0.03, 0.4, 0.04], { at: [0.62, 0.1, 0.06], c: GREY, role: "metal" }),
    ], { at: [-0.34, 0.62, 0.33], joint: { id: "door_hinge", type: "revolute", axis: [0, 1, 0], min: 0, max: 1.8 } }),
  ], { role: "metal" }),
  k("toaster", "artifact", ["toaster", "toast", "slice of toast", "toast slice"], ["pemanggang roti", "roti panggang", "roti bakar", "toaster"], 0xc8ced6, () => [
    rbox([0.28, 0.18, 0.16], { at: [0, 0.09, 0], role: "metal" }, 0.04),
    ...[-0.05, 0.05].map((x) => rbox([0.035, 0.12, 0.12], { at: [x, 0.2, 0], c: 0xc98d4a, role: "fabric" }, 0.02)),
    box([0.02, 0.04, 0.02], { at: [0.15, 0.13, 0], c: BLACK, role: "fabric" }),
  ], { role: "metal" }),
  k("bread", "artifact", ["bread", "loaf", "loaf of bread", "baguette", "bun", "roll", "croissant", "pastry"], ["roti", "roti tawar", "sepotong roti", "roti bulat", "roti manis", "kue roti"], 0xc98d4a, () => [
    capsule(0.08, 0.16, { at: [0, 0.075, 0], rot: [0, 0, 90], scale: [1, 1.15, 0.95], role: "fabric" }),
    ...[-0.06, 0, 0.06].map((x) => box([0.012, 0.01, 0.1], { at: [x, 0.155, 0], rot: [0, 30, 0], c: 0xe8c48a, role: "fabric" })),
  ], { role: "fabric" }),
  k("cake", "artifact", ["cake", "birthday cake", "wedding cake", "pie", "tart", "dessert"], ["kue", "kue ulang tahun", "tart", "kue tart", "pai", "kue pengantin", "hidangan penutup"], 0xf6d7e1, () => [
    cyl(0.16, 0.16, 0.12, { at: [0, 0.06, 0], role: "fabric" }),
    cyl(0.11, 0.11, 0.1, { at: [0, 0.17, 0], role: "fabric" }),
    ...[0.12, 0.22].map((y, i) => ring(i === 0 ? 0.16 : 0.11, 0.012, { at: [0, y, 0], rot: [90, 0, 0], c: WHITE, role: "fabric" })),
    ...[-0.04, 0, 0.04].map((x) => cyl(0.006, 0.006, 0.06, { at: [x, 0.25, 0], c: "accent", role: "fabric" })),
    ...[-0.04, 0, 0.04].map((x) => group(flameParts(0, 0.5), { at: [x, 0.28, 0] })),
    ball(0.025, { at: [0.06, 0.23, 0.05], c: RED, role: "fabric" }),
  ], { accent: 0x5aa8ff, role: "fabric" }),
  k("egg", "artifact", ["egg", "eggs", "fried egg", "boiled egg", "dinosaur egg"], ["telur", "telor", "telur rebus", "telur dinosaurus"], 0xf4ead6, () => [
    ball(0.03, { at: [0, 0.04, 0], scale: [1, 1.3, 1], role: "stone" }),
    ball(0.03, { at: [0.07, 0.04, 0.02], scale: [1, 1.3, 1], rot: [0, 0, 70], role: "stone" }),
  ], { role: "stone" }),
  k("apple", "artifact", ["apple", "red apple", "green apple", "fruit", "pear", "peach"], ["apel", "buah", "buah apel", "pir", "persik"], 0xd23a32, () => [
    lathe([[0, 0.005], [0.03, 0], [0.05, 0.025], [0.052, 0.05], [0.04, 0.08], [0.015, 0.085], [0, 0.075]], { role: "fabric" }),
    cyl(0.004, 0.004, 0.03, { at: [0, 0.09, 0], rot: [0, 0, 10], c: BROWN, role: "wood" }),
    ball(0.02, { at: [0.015, 0.1, 0], scale: [1, 0.2, 0.5], rot: [0, 0, 30], c: LEAF, role: "fabric" }),
  ], { role: "fabric" }),
  k("orange-fruit", "artifact", ["orange", "tangerine", "lemon", "lime", "citrus", "mango"], ["jeruk", "jeruk nipis", "lemon", "mangga"], ORANGE, () => [
    ball(0.045, { at: [0, 0.045, 0], role: "fabric" }),
    ball(0.012, { at: [0.008, 0.092, 0], scale: [1, 0.25, 0.6], c: LEAF, role: "fabric" }),
  ], { role: "fabric" }),
  k("tomato", "artifact", ["tomato", "tomatoes", "cherry"], ["tomat", "ceri"], 0xe2382b, () => [
    ball(0.04, { at: [0, 0.035, 0], scale: [1, 0.82, 1], role: "fabric" }),
    ...[0, 72, 144, 216, 288].map((a) => box([0.03, 0.003, 0.008], { at: [0.01 * Math.cos((a * Math.PI) / 180), 0.068, 0.01 * Math.sin((a * Math.PI) / 180)], rot: [0, -a, 0], c: LEAF, role: "fabric" })),
  ], { role: "fabric" }),
  k("watermelon", "artifact", ["watermelon", "melon", "durian", "jackfruit"], ["semangka", "melon", "durian", "nangka"], 0x2f8a3a, () => [
    ball(0.17, { at: [0, 0.15, 0], scale: [1.25, 0.9, 1], role: "fabric" }),
    ...[-0.1, 0, 0.1].map((x) => ball(0.172, { at: [x * 0.2, 0.15, 0], scale: [0.12, 0.9, 1.01], c: "accent", role: "fabric" })),
    cyl(0.01, 0.012, 0.04, { at: [0, 0.31, 0], c: BROWN, role: "wood" }),
  ], { accent: 0x1d5e25, role: "fabric" }),
  k("banana", "artifact", ["banana", "bananas", "bunch of bananas", "plantain"], ["pisang", "setandan pisang", "sisir pisang"], YELLOW, () =>
    [0, 1, 2, 3].map((i) => ring(0.12, 0.022, { at: [0, 0.03 + i * 0.012, i * 0.03 - 0.045], rot: [90, 0, 200 + i * 6], role: "fabric" }, 100)), { role: "fabric" }),
  k("grapes", "artifact", ["grapes", "bunch of grapes", "grape", "berries", "blueberries"], ["anggur", "setangkai anggur", "beri"], PURPLE, () => [
    ...[[0, 0.18, 0], [-0.025, 0.16, 0.01], [0.025, 0.16, 0], [0, 0.14, 0.02], [-0.04, 0.13, 0], [0.04, 0.13, 0.01], [0, 0.11, 0], [-0.02, 0.09, 0.01], [0.02, 0.09, 0], [0, 0.07, 0.01], [0, 0.05, 0]].map((p) =>
      ball(0.02, { at: p as [number, number, number], role: "fabric" })),
    cyl(0.003, 0.003, 0.04, { at: [0, 0.21, 0], c: BROWN, role: "wood" }),
  ], { role: "fabric" }),
  k("coconut", "nature", ["coconut", "coconuts", "nut"], ["kelapa", "buah kelapa", "kelapa muda"], 0x7a5232, () => [
    ball(0.08, { at: [0, 0.075, 0], scale: [1, 0.92, 1], role: "wood" }),
    ...[0, 120, 240].map((a) => ball(0.008, { at: [0.025 * Math.cos((a * Math.PI) / 180), 0.145, 0.025 * Math.sin((a * Math.PI) / 180)], c: BLACK, role: "wood" })),
  ], { role: "wood" }),
  k("carrot", "artifact", ["carrot", "carrots", "vegetable", "vegetables", "radish"], ["wortel", "sayur", "sayuran", "lobak"], ORANGE, () => [
    cone(0.03, 0.2, { at: [0, 0.1, 0], rot: [0, 0, 180], role: "fabric" }),
    ...[-20, 0, 20].map((r) => box([0.008, 0.08, 0.004], { at: [Math.sin((r * Math.PI) / 180) * 0.02, 0.23, 0], rot: [0, 0, r], c: LEAF, role: "fabric" })),
  ], { role: "fabric" }),
  k("corn", "artifact", ["corn", "maize", "corn cob", "ear of corn", "wheat", "grain"], ["jagung", "tongkol jagung", "gandum", "padi", "biji-bijian"], 0xf2c230, () => [
    capsule(0.035, 0.16, { at: [0, 0.12, 0], role: "fabric" }),
    ...[0, 120, 240].map((a) => box([0.04, 0.2, 0.004], { at: [0.03 * Math.cos((a * Math.PI) / 180), 0.1, 0.03 * Math.sin((a * Math.PI) / 180)], rot: [0, -a, 8], c: 0x8fbf4a, role: "fabric" })),
  ], { role: "fabric" }),
  k("cheese", "artifact", ["cheese", "wedge of cheese", "cheese wheel", "butter"], ["keju", "sepotong keju", "mentega"], 0xf2c64a, () => [
    cyl(0.14, 0.14, 0.09, { at: [0, 0.045, 0], role: "fabric" }, 3),
    ...[[0.02, 0.06, 0.03], [-0.04, 0.03, -0.01], [0.05, 0.05, -0.04]].map((p) => ball(0.014, { at: p as [number, number, number], c: 0xd9a52f, role: "fabric" })),
  ], { role: "fabric" }),
  k("pizza", "artifact", ["pizza", "pizza slice", "flatbread"], ["pizza", "martabak"], 0xe8b860, () => [
    cyl(0.17, 0.17, 0.02, { at: [0, 0.01, 0], role: "fabric" }),
    cyl(0.155, 0.155, 0.022, { at: [0, 0.012, 0], c: 0xd2452e, role: "fabric" }),
    ...[[0.05, 0.03], [-0.07, 0.02], [0.02, -0.08], [-0.03, 0.08], [0.09, -0.04], [-0.08, -0.06]].map(([x, z]) => cyl(0.022, 0.022, 0.008, { at: [x!, 0.026, z!], c: 0xa3302a, role: "fabric" })),
  ], { role: "fabric" }),
  k("donut", "artifact", ["donut", "doughnut", "bagel", "cookie", "biscuit", "cookies"], ["donat", "kue kering", "biskuit", "kukis", "kue"], 0xd99a5a, () => [
    ring(0.05, 0.026, { at: [0, 0.026, 0], rot: [90, 0, 0], role: "fabric" }),
    ring(0.05, 0.022, { at: [0, 0.034, 0], rot: [90, 0, 0], c: "accent", role: "fabric" }),
  ], { accent: PINK, role: "fabric" }),
  k("ice-cream", "artifact", ["ice cream", "ice-cream", "ice cream cone", "gelato", "popsicle", "sundae"], ["es krim", "es loli", "eskrim"], PINK, () => [
    cone(0.04, 0.13, { at: [0, 0.065, 0], rot: [180, 0, 0], c: 0xd9a05a, role: "fabric" }),
    ball(0.045, { at: [0, 0.15, 0], role: "fabric" }),
    ball(0.04, { at: [0, 0.205, 0], c: "accent", role: "fabric" }),
  ], { accent: 0x8a5a3a, role: "fabric" }),
  k("burger", "artifact", ["burger", "hamburger", "sandwich", "cheeseburger", "sub sandwich"], ["burger", "hamburger", "roti lapis", "sandwich", "roti isi"], 0xd99a4a, () => [
    lathe([[0, 0], [0.08, 0], [0.085, 0.02], [0, 0.02]], { role: "fabric" }),
    cyl(0.085, 0.085, 0.025, { at: [0, 0.033, 0], c: 0x6b3a22, role: "fabric" }),
    cyl(0.09, 0.09, 0.008, { at: [0, 0.05, 0], c: LEAF, role: "fabric" }),
    box([0.15, 0.006, 0.15], { at: [0, 0.056, 0], rot: [0, 45, 0], c: YELLOW, role: "fabric" }),
    lathe([[0, 0.06], [0.085, 0.06], [0.08, 0.09], [0.05, 0.11], [0, 0.115]], { role: "fabric" }),
  ], { role: "fabric" }),
  k("sugar-cube", "artifact", ["sugar cube", "sugar", "salt", "sugar cubes", "cube of sugar", "crystal of salt"], ["gula", "gula batu", "garam", "kristal garam"], 0xfafafa, () => [
    box([0.03, 0.03, 0.03], { at: [0, 0.015, 0], role: "stone" }),
    box([0.03, 0.03, 0.03], { at: [0.035, 0.015, 0.01], rot: [0, 20, 0], role: "stone" }),
    box([0.03, 0.03, 0.03], { at: [0.015, 0.045, 0.005], rot: [0, 40, 0], role: "stone" }),
  ], { role: "stone" }),
  k("crumbs", "artifact", ["crumb", "crumbs", "bread crumb", "food scrap", "morsel"], ["remah", "remah roti", "remahan", "sisa makanan"], 0xd8a868, () =>
    [[0, 0.01, 0], [0.03, 0.008, 0.02], [-0.025, 0.009, 0.015], [0.01, 0.007, -0.03], [-0.02, 0.01, -0.02]].map((p, i) => gem(0.012 + (i % 2) * 0.004, { at: p as [number, number, number], role: "fabric" }, "dodeca")), { role: "fabric" }),
  k("honeycomb", "nature", ["honeycomb", "comb", "honey", "honey comb", "wax comb"], ["sarang madu", "madu", "sarang lebah madu", "lilin lebah"], 0xf2b230, () => [
    ...[[0, 0], [0.052, 0], [-0.052, 0], [0.026, 0.045], [-0.026, 0.045], [0.026, -0.045], [-0.026, -0.045], [0.078, 0.045], [-0.078, -0.045]].map(([x, y]) =>
      cyl(0.03, 0.03, 0.04, { at: [x!, 0.12 + y!, 0], rot: [90, 0, 0], role: "fabric" }, 6)),
    ...[[0, 0], [0.052, 0], [-0.026, 0.045]].map(([x, y]) => cyl(0.022, 0.022, 0.042, { at: [x!, 0.12 + y!, 0.001], rot: [90, 0, 0], c: 0xe89a1a, role: "liquid", glow: 0.3 }, 6)),
  ], { role: "fabric" }),
  k("coffee-beans", "artifact", ["coffee beans", "beans", "cocoa", "chocolate", "chocolate bar", "candy", "sweets"], ["biji kopi", "kakao", "cokelat", "coklat", "permen", "gula-gula"], 0x5a3a22, () => [
    rbox([0.2, 0.02, 0.1], { at: [0, 0.01, 0], role: "fabric" }, 0.006),
    ...Array.from({ length: 8 }, (_, i) => box([0.045, 0.006, 0.045], { at: [-0.075 + (i % 4) * 0.05, 0.022, -0.025 + Math.floor(i / 4) * 0.05], role: "fabric" })),
    box([0.08, 0.022, 0.102], { at: [0.06, 0.012, 0], c: "accent", role: "paper" }),
  ], { accent: RED, role: "fabric" }),
  k("milk-carton", "artifact", ["milk", "milk carton", "juice box", "carton"], ["susu", "kotak susu", "susu kotak"], WHITE, () => [
    box([0.08, 0.2, 0.08], { at: [0, 0.1, 0], role: "paper" }),
    cyl(0.057, 0.057, 0.08, { at: [0, 0.22, 0], rot: [90, 45, 0], scale: [1, 1, 1], c: WHITE, role: "paper" }, 4),
    box([0.082, 0.08, 0.082], { at: [0, 0.1, 0], c: "accent", role: "paper" }),
  ], { accent: BLUE, role: "paper" }),
  k("ink-pot", "artifact", ["ink pot", "inkwell", "ink", "quill", "quill pen", "ink bottle"], ["tinta", "botol tinta", "pena bulu", "bak tinta"], 0x1e2438, () => [
    lathe([[0, 0], [0.04, 0], [0.042, 0.04], [0.02, 0.055], [0.02, 0.06], [0, 0.06]], { role: "glass", op: 0.9 }),
    group([
      cyl(0.0025, 0.0025, 0.24, { at: [0, 0.12, 0], c: 0xe9e2d0, role: "fabric" }),
      ball(0.03, { at: [0.012, 0.17, 0], scale: [0.5, 2.5, 0.1], c: WHITE, role: "fabric" }),
    ], { at: [0, 0.03, 0], rot: [0, 0, -18] }),
  ], { role: "glass" }),
  k("matchbox", "artifact", ["match", "matches", "matchbox", "matchstick", "lighter"], ["korek api", "korek", "batang korek", "geretan", "pemantik"], 0xd23a32, () => [
    box([0.1, 0.02, 0.06], { at: [0, 0.01, 0], role: "paper" }),
    box([0.09, 0.016, 0.055], { at: [0.035, 0.012, 0], c: 0xe8d6a8, role: "paper" }),
    group([
      box([0.005, 0.08, 0.005], { at: [0, 0.04, 0], c: LIGHT_TAN, role: "wood" }),
      ball(0.006, { at: [0, 0.083, 0], scale: [1, 1.4, 1], c: RED, role: "fabric" }),
      ...flameParts(0.088, 0.6),
    ], { at: [-0.02, 0.02, 0.05], rot: [0, 0, 25] }),
  ], { role: "paper" }),
];

