import {
  BLACK, BLUE, BRASS, BROWN, CREAM, DARK_METAL, DARK_WOOD, FLAME, GOLD, GREY, type KitPart, type KitRecipe, ORANGE, PAPER, RED, STEEL, STONE, WHITE, WOOD, YELLOW,
  ball, box, capsule, cone, cyl, gem, group, lathe, rbox, ring, rodX, 
} from "./dsl.js";
import { k } from "./recipesHome.js";

const LIGHT = 0xe8d2a8;
const rad = (d: number): number => (d * Math.PI) / 180;

/** A hand tool lying on the ground (handle along x). */
const lying = (parts: KitPart[], y = 0.03): KitPart[] => [group(parts, { at: [0, y, 0], rot: [0, 25, 90] })];

const handle = (len: number, r = 0.016, c: number | "main" = WOOD): KitPart => cyl(r, r, len, { at: [0, len / 2, 0], c, role: "wood" });

/** Tools, weapons, music, toys, clothing and small things. */
export const TOOL_RECIPES: KitRecipe[] = [
  k("hammer", "artifact", ["hammer", "mallet", "sledgehammer", "gavel"], ["palu", "martil", "godam", "palu hakim"], STEEL, () =>
    lying([handle(0.32), box([0.14, 0.05, 0.05], { at: [0, 0.33, 0], role: "metal" })]), { role: "metal" }),
  k("wrench", "artifact", ["wrench", "spanner", "monkey wrench", "pipe wrench", "pliers"], ["kunci inggris", "kunci pas", "tang", "kunci pipa"], STEEL, () =>
    lying([box([0.03, 0.28, 0.012], { at: [0, 0.14, 0], role: "metal" }), ring(0.03, 0.01, { at: [0, 0.3, 0], role: "metal" }, 280)]), { role: "metal" }),
  k("screwdriver", "artifact", ["screwdriver", "drill", "power drill", "screw", "screws", "bolt", "nut and bolt", "nail", "nails"], ["obeng", "bor", "sekrup", "baut", "mur", "paku"], RED, () =>
    lying([capsule(0.02, 0.08, { at: [0, 0.05, 0], role: "fabric" }), cyl(0.005, 0.005, 0.14, { at: [0, 0.17, 0], c: STEEL, role: "metal" })]), { role: "fabric" }),
  k("saw", "artifact", ["saw", "handsaw", "hand saw", "chainsaw", "hacksaw"], ["gergaji", "gergaji tangan", "gergaji mesin"], STEEL, () =>
    lying([box([0.04, 0.12, 0.1], { at: [0, 0.06, 0], c: WOOD, role: "wood" }), box([0.006, 0.45, 0.11], { at: [0, 0.34, 0.01], scale: [1, 1, 1], role: "metal" })]), { role: "metal" }),
  k("shovel", "artifact", ["shovel", "spade", "trowel", "scoop"], ["sekop", "sekopang", "skop", "sendok semen", "cetok"], STEEL, () => [
    group([handle(1.0), box([0.1, 0.03, 0.03], { at: [0, 1.0, 0], c: BLACK, role: "fabric" }), box([0.22, 0.28, 0.02], { at: [0, -0.12, 0], role: "metal" })], { at: [0, 0.25, 0], rot: [0, 0, 18] }),
  ], { role: "metal" }),
  k("axe", "artifact", ["axe", "hatchet", "ax", "battle axe", "stone axe", "ice axe", "pickaxe", "pick", "mattock"], ["kapak", "kampak", "beliung", "kapak es", "cangkul", "linggis"], STEEL, () =>
    lying([handle(0.7), box([0.16, 0.12, 0.025], { at: [0.06, 0.66, 0], role: "metal" }), cone(0.03, 0.1, { at: [-0.06, 0.66, 0], rot: [0, 0, 90], role: "metal" })]), { role: "metal" }),
  k("broom", "artifact", ["broom", "mop", "broomstick", "brush broom", "witch broom"], ["sapu", "pel", "sapu lidi", "sapu ijuk", "sapu terbang"], 0xd9b060, () => [
    group([handle(1.2, 0.016, DARK_WOOD), cone(0.12, 0.35, { at: [0, -0.15, 0], role: "fabric" }, 12), ring(0.04, 0.012, { at: [0, 0.02, 0], rot: [90, 0, 0], c: RED, role: "fabric" })], { at: [0, 0.35, 0], rot: [0, 0, 14] }),
  ], { role: "fabric" }),
  k("rake", "artifact", ["rake", "garden rake", "leaf rake", "hoe", "pitchfork", "fork tool", "sickle", "scythe"], ["garu", "penggaruk", "garpu tanah", "cangkul kecil", "sabit", "arit", "celurit"], STEEL, () =>
    lying([handle(1.3), box([0.4, 0.03, 0.03], { at: [0, 1.3, 0], role: "metal" }), ...Array.from({ length: 8 }, (_, i) => box([0.012, 0.1, 0.012], { at: [-0.18 + i * 0.052, 1.36, 0], role: "metal" }))]), { role: "metal" }),
  k("chisel", "artifact", ["chisel", "carving tool", "awl", "file", "rasp"], ["pahat", "tatah", "kikir", "alat ukir"], STEEL, () =>
    lying([cyl(0.018, 0.018, 0.12, { at: [0, 0.06, 0], c: WOOD, role: "wood" }), box([0.024, 0.14, 0.008], { at: [0, 0.19, 0], role: "metal" })]), { role: "metal" }),
  k("scissors", "artifact", ["scissors", "shears", "clippers"], ["gunting", "gunting kain", "gunting rumput"], STEEL, () => [
    ...[-1, 1].map((s) => group([box([0.012, 0.004, 0.16], { at: [0, 0, 0.08], role: "metal" }), ring(0.03, 0.008, { at: [s * 0.03, 0, -0.04], rot: [90, 0, 0], c: RED, role: "fabric" })], { at: [0, 0.008, 0], rot: [0, s * 10, 0] })),
  ], { role: "metal" }),
  k("knife", "artifact", ["knife", "kitchen knife", "dagger", "blade", "machete", "cleaver", "pocket knife"], ["pisau", "pisau dapur", "belati", "golok", "parang", "keris", "pisau lipat"], STEEL, () =>
    lying([box([0.03, 0.1, 0.02], { at: [0, 0.05, 0], c: BLACK, role: "wood" }), box([0.04, 0.2, 0.004], { at: [0.004, 0.2, 0], role: "metal" })]), { role: "metal" }),
  k("cutlery", "artifact", ["fork", "spoon", "cutlery", "utensils", "chopsticks", "ladle", "spatula", "whisk", "wooden spoon"], ["garpu", "sendok", "alat makan", "sumpit", "sendok sayur", "spatula", "pengocok", "sendok kayu"], STEEL, () => [
    group([box([0.014, 0.16, 0.004], { at: [0, 0.08, 0], role: "metal" }), ...[-0.012, 0, 0.012].map((x) => box([0.004, 0.05, 0.004], { at: [x, 0.185, 0], role: "metal" }))], { at: [-0.04, 0.004, 0], rot: [-90, 0, 0] }),
    group([box([0.014, 0.16, 0.004], { at: [0, 0.08, 0], role: "metal" }), ball(0.022, { at: [0, 0.18, 0], scale: [1, 1.4, 0.3], role: "metal" })], { at: [0.04, 0.004, 0], rot: [-90, 0, 0] }),
  ], { role: "metal" }),
  k("sword", "artifact", ["sword", "katana", "sabre", "saber", "rapier", "longsword", "gladius", "scimitar"], ["pedang", "katana", "kelewang", "pedang samurai", "golok panjang"], 0xc8ced6, () =>
    lying([cyl(0.018, 0.018, 0.16, { at: [0, 0.08, 0], c: BROWN, role: "fabric" }), box([0.2, 0.03, 0.03], { at: [0, 0.17, 0], c: GOLD, role: "metal" }), box([0.05, 0.75, 0.008], { at: [0, 0.56, 0], role: "metal" }), cone(0.025, 0.08, { at: [0, 0.97, 0], scale: [1, 1, 0.16], role: "metal" }, 4), ball(0.025, { at: [0, -0.01, 0], c: GOLD, role: "metal" })]), { role: "metal" }),
  k("spear", "artifact", ["spear", "lance", "javelin", "trident", "pike", "harpoon", "avalanche probe", "probe pole", "pole"], ["tombak", "lembing", "trisula", "seruit", "galah", "tongkat penyelidik", "tiang"], DARK_WOOD, () => [
    group([cyl(0.018, 0.02, 2.0, { at: [0, 1.0, 0], role: "wood" }), cone(0.04, 0.22, { at: [0, 2.1, 0], scale: [1, 1, 0.3], c: STONE, role: "stone" }, 4), ring(0.02, 0.008, { at: [0, 1.97, 0], rot: [90, 0, 0], c: BROWN, role: "fabric" })], { at: [0, 0, 0], rot: [0, 0, 6] }),
  ], { role: "wood" }),
  k("bow-arrow", "artifact", ["bow", "bow and arrow", "arrow", "arrows", "crossbow", "slingshot", "quiver"], ["busur", "panah", "busur panah", "anak panah", "ketapel", "tabung panah"], DARK_WOOD, () => [
    group([ring(0.5, 0.015, { role: "wood" }, 130), cyl(0.002, 0.002, 0.9, { at: [0.5 * Math.cos(rad(65)) * 0.86, 0, 0], c: WHITE, role: "fabric" })], { at: [0, 0.6, 0], rot: [0, 0, -65] }),
    group([cyl(0.006, 0.006, 0.8, { at: [0, 0.4, 0], c: WOOD, role: "wood" }), cone(0.015, 0.05, { at: [0, 0.82, 0], c: STONE, role: "stone" }), ...[0, 120, 240].map((a) => box([0.002, 0.08, 0.03], { at: [0, 0.04, 0], rot: [0, a, 0], c: RED, role: "fabric" }))], { at: [0.25, 0.2, 0.1], rot: [0, 0, -20] }),
  ], { role: "wood" }),
  k("shield", "artifact", ["shield", "roman shield", "buckler", "round shield", "crest", "coat of arms"], ["perisai", "tameng", "lambang", "lambang kerajaan"], 0xa8222a, () => [
    group([
      cyl(0.4, 0.4, 0.05, { rot: [90, 0, 0], scale: [1, 1.25, 1], role: "metal" }),
      ring(0.4, 0.025, { scale: [1, 1.25, 1], c: GOLD, role: "metal" }),
      ball(0.08, { at: [0, 0, 0.03], scale: [1, 1, 0.5], c: GOLD, role: "metal" }),
      box([0.04, 0.9, 0.01], { at: [0, 0, 0.03], c: GOLD, role: "metal" }),
    ], { at: [0, 0.52, 0], rot: [-12, 0, 0] }),
  ], { role: "metal" }),
  k("helmet-prop", "artifact", ["helmet", "army helmet", "soldier helmet", "war helmet", "knight helmet", "astronaut helmet", "space helmet", "hard hat", "bike helmet", "football helmet", "crash helmet"], ["helm", "helm tentara", "helm perang", "helm ksatria", "helm astronot", "helm proyek", "helm sepeda", "topi baja"], 0x5f6b3a, () => [
    lathe([[0, 0.24], [0.1, 0.22], [0.16, 0.16], [0.18, 0.06], [0.24, 0.02], [0.24, 0], [0.16, 0.02], [0, 0.02]], { role: "metal" }, 24),
    ring(0.17, 0.008, { at: [0, 0.05, 0], rot: [90, 0, 0], c: BROWN, role: "fabric" }),
  ], { role: "metal" }),
  k("crown-prop", "artifact", ["crown", "tiara", "diadem", "royal crown", "laurel wreath", "wreath"], ["mahkota", "tiara", "makuta", "mahkota raja", "karangan daun"], GOLD, () => [
    cyl(0.12, 0.12, 0.08, { at: [0, 0.04, 0], role: "metal" }, 24),
    ...Array.from({ length: 8 }, (_, i) => cone(0.03, 0.08, { at: [0.12 * Math.cos(rad(i * 45)), 0.12, 0.12 * Math.sin(rad(i * 45))], role: "metal" }, 4)),
    ...Array.from({ length: 8 }, (_, i) => ball(0.014, { at: [0.12 * Math.cos(rad(i * 45)), 0.165, 0.12 * Math.sin(rad(i * 45))], c: i % 2 ? RED : 0x3a8fe0, role: "glass", glow: 0.4 })),
    ring(0.121, 0.012, { at: [0, 0.01, 0], rot: [90, 0, 0], c: RED, role: "fabric" }),
  ], { role: "metal" }),
  k("rifle", "artifact", ["rifle", "gun", "musket", "shotgun", "machine gun", "pistol", "revolver", "weapon", "firearm", "bayonet"], ["senapan", "bedil", "senjata", "pistol", "senapan mesin", "senjata api", "bayonet"], DARK_METAL, () =>
    lying([box([0.05, 0.3, 0.1], { at: [0, 0.15, 0.02], c: BROWN, role: "wood" }), box([0.04, 0.4, 0.05], { at: [0, 0.5, 0.04], c: BROWN, role: "wood" }), cyl(0.012, 0.012, 0.6, { at: [0, 0.85, 0.06], role: "metal" }), box([0.03, 0.04, 0.06], { at: [0, 0.38, -0.04], role: "metal" })]), { role: "metal" }),
  k("torch", "artifact", ["torch", "flaming torch", "fire torch", "burning torch", "olympic torch"], ["obor", "suluh", "obor api"], DARK_WOOD, () => [
    group([
      cyl(0.025, 0.03, 0.6, { at: [0, 0.3, 0], role: "wood" }),
      cyl(0.05, 0.035, 0.12, { at: [0, 0.62, 0], c: 0x3a2a1a, role: "fabric" }),
      group([
        lathe([[0, 0], [0.06, 0.03], [0.07, 0.1], [0.03, 0.2], [0, 0.28]], { c: FLAME, role: "emissive", glow: 2.6, op: 0.9 }, 12),
        lathe([[0, 0.01], [0.035, 0.04], [0.04, 0.1], [0, 0.18]], { c: 0xfff08a, role: "emissive", glow: 3 }, 12),
      ], { at: [0, 0.68, 0], light: { colorHex: 0xffa040, intensity: 1.4, distance: 3 }, mech: { kind: "swing", axis: [0, 0, 1], amplitudeDeg: 7, rateHz: 2 } }),
    ], { rot: [0, 0, 10] }),
    cyl(0.12, 0.14, 0.06, { at: [0, 0.03, 0], c: STONE, role: "stone" }),
  ], { role: "wood" }),
  k("flashlight", "artifact", ["flashlight", "torchlight", "electric torch", "headlamp", "searchlight", "spotlight", "lamp light"], ["senter", "lampu senter", "lampu sorot", "lampu kepala"], 0x2a2c31, () => [
    group([
      cyl(0.022, 0.022, 0.18, { role: "metal" }),
      cyl(0.04, 0.026, 0.07, { at: [0, 0.12, 0], role: "metal" }),
      cyl(0.036, 0.036, 0.006, { at: [0, 0.157, 0], c: 0xfff4c8, role: "emissive", glow: 2.2 }),
      cone(0.3, 1.2, { at: [0, 0.77, 0], rot: [180, 0, 0], c: 0xfff4c8, role: "emissive", glow: 0.25, op: 0.12 }),
    ], { at: [0, 0.03, 0], rot: [0, 0, -80], light: { colorHex: 0xfff0c8, intensity: 1.2, distance: 3 } }),
  ], { role: "metal" }),
  k("umbrella", "artifact", ["umbrella", "parasol", "brolly", "beach umbrella", "rain umbrella", "inside-out umbrella"], ["payung", "payung hujan", "payung pantai", "payung terbalik"], 0xd8262e, () => [
    group([
      cone(0.55, 0.28, { at: [0, 0.82, 0], role: "fabric" }, 8),
      ...Array.from({ length: 8 }, (_, i) => cyl(0.004, 0.004, 0.6, { at: [0.27 * Math.cos(rad(i * 45 + 22.5)), 0.82, 0.27 * Math.sin(rad(i * 45 + 22.5))], rot: [Math.sin(rad(i * 45 + 22.5)) * 64, 0, -Math.cos(rad(i * 45 + 22.5)) * 64], c: DARK_METAL, role: "metal" })),
      cyl(0.008, 0.008, 0.95, { at: [0, 0.47, 0], c: DARK_METAL, role: "metal" }),
      ring(0.05, 0.012, { at: [-0.05, 0.02, 0], c: DARK_WOOD, role: "wood" }, 180),
      cone(0.012, 0.05, { at: [0, 0.98, 0], c: DARK_METAL, role: "metal" }),
    ], { at: [0, 0.05, 0], rot: [0, 0, 14], mech: { kind: "swing", axis: [0, 0, 1], amplitudeDeg: 4, rateHz: 0.6 } }),
  ], { role: "fabric" }),
  k("rope", "artifact", ["rope", "coil of rope", "lasso", "cable", "chain", "cord", "string", "wire"], ["tali", "gulungan tali", "tambang", "rantai", "kabel", "benang", "kawat"], 0xc9a66b, () =>
    Array.from({ length: 6 }, (_, i) => ring(0.18 - (i % 2) * 0.01, 0.02, { at: [0, 0.02 + i * 0.035, 0], rot: [90, 0, i * 30], role: "fabric" })), { role: "fabric" }),
  k("anvil", "artifact", ["anvil", "blacksmith anvil", "forge", "smithy"], ["landasan", "paron", "landasan tempa", "tungku tempa"], DARK_METAL, () => [
    box([0.3, 0.3, 0.3], { at: [0, 0.15, 0], c: DARK_WOOD, role: "wood" }),
    box([0.22, 0.12, 0.14], { at: [0, 0.36, 0], role: "metal" }),
    box([0.5, 0.1, 0.18], { at: [0, 0.47, 0], role: "metal" }),
    cone(0.07, 0.22, { at: [0.35, 0.47, 0], rot: [0, 0, -90], scale: [1, 1, 0.9], role: "metal" }),
  ], { role: "metal" }),
  k("anchor", "artifact", ["anchor", "ship anchor", "boat anchor"], ["jangkar", "sauh", "jangkar kapal"], DARK_METAL, () => [
    group([
      cyl(0.04, 0.04, 1.0, { at: [0, 0.5, 0], role: "metal" }),
      ring(0.09, 0.025, { at: [0, 1.08, 0], role: "metal" }),
      rodX(0.03, 0.5, { at: [0, 0.85, 0], role: "metal" }),
      ring(0.42, 0.04, { at: [0, 0.42, 0], rot: [0, 0, 180], role: "metal" }, 160),
      ...[-1, 1].map((s) => cone(0.06, 0.14, { at: [s * 0.4, 0.5, 0], rot: [0, 0, -s * 30], scale: [1, 1, 0.4], role: "metal" }, 4)),
    ], { at: [0, 0.02, 0], rot: [0, 0, 12] }),
  ], { role: "metal" }),
  k("life-buoy", "artifact", ["life buoy", "lifebuoy", "life ring", "life preserver", "buoy", "float", "rubber ring", "swim ring", "life jacket"], ["pelampung", "ban pelampung", "pelampung penyelamat", "rompi pelampung", "pelampung laut"], WHITE, () => [
    group([
      ring(0.3, 0.09, { role: "fabric" }),
      ...[0, 90, 180, 270].map((a) => ring(0.3, 0.092, { rot: [0, 0, a], c: "accent", role: "fabric" }, 30)),
      ring(0.4, 0.008, { c: 0xe8d6a8, role: "fabric" }),
    ], { at: [0, 0.4, 0], rot: [-75, 0, 0], mech: { kind: "bob", amplitude: 0.03, rateHz: 0.4 } }),
  ], { accent: 0xd8262e, role: "fabric" }),
  k("coin", "artifact", ["coin", "coins", "money", "gold coin", "coin stack", "pile of coins", "cash", "banknote", "banknotes", "currency", "treasure coins", "denarius"], ["koin", "uang logam", "uang", "keping emas", "tumpukan koin", "uang kertas", "duit", "mata uang"], GOLD, () => [
    ...Array.from({ length: 6 }, (_, i) => cyl(0.04, 0.04, 0.008, { at: [0, 0.004 + i * 0.009, 0], rot: [0, i * 17, 0], role: "metal" }, 20)),
    ...Array.from({ length: 4 }, (_, i) => cyl(0.04, 0.04, 0.008, { at: [0.09, 0.004 + i * 0.009, 0.03], role: "metal" }, 20)),
    group([cyl(0.04, 0.04, 0.008, { rot: [90, 0, 0], role: "metal" })], { at: [-0.09, 0.04, 0.02], rot: [0, 30, 0] }),
  ], { role: "metal" }),
  k("medal-ribbon", "artifact", ["medal", "badge", "award medal", "ribbon medal", "military medal", "pin badge"], ["medali", "lencana", "tanda jasa", "pin lencana"], GOLD, () => [
    box([0.05, 0.12, 0.004], { at: [0, 0.26, 0], c: "accent", role: "fabric" }),
    cyl(0.045, 0.045, 0.008, { at: [0, 0.16, 0], rot: [90, 0, 0], role: "metal" }),
    gem(0.02, { at: [0, 0.16, 0.006], scale: [1, 1, 0.3], c: RED, role: "glass" }),
  ], { accent: 0x2a5ab0, role: "metal" }),
  k("drum", "artifact", ["drum", "drums", "war drum", "bongo", "tambourine", "drum kit", "snare drum", "gong"], ["drum", "gendang", "bedug", "kendang", "rebana", "gong", "tifa"], 0xa8322a, () => [
    cyl(0.25, 0.25, 0.4, { at: [0, 0.2, 0], role: "wood" }),
    cyl(0.255, 0.255, 0.02, { at: [0, 0.41, 0], c: 0xf2ead8, role: "fabric" }),
    ...[0.03, 0.39].map((y) => ring(0.255, 0.015, { at: [0, y, 0], rot: [90, 0, 0], c: GOLD, role: "metal" })),
    ...Array.from({ length: 8 }, (_, i) => box([0.006, 0.36, 0.006], { at: [0.255 * Math.cos(rad(i * 45)), 0.21, 0.255 * Math.sin(rad(i * 45))], rot: [0, 0, 10], c: WHITE, role: "fabric" })),
    ...[-1, 1].map((s) => group([cyl(0.008, 0.01, 0.38, { at: [0, 0.19, 0], c: LIGHT, role: "wood" }), ball(0.02, { at: [0, 0.38, 0], c: LIGHT, role: "wood" })], { at: [s * 0.1, 0.42, 0.15], rot: [70, s * 20, 0] })),
  ], { role: "wood" }),
  k("violin", "artifact", ["violin", "fiddle", "cello", "viola", "ukulele", "lute", "banjo", "sitar"], ["biola", "cello", "ukulele", "kecapi", "sasando", "gambus"], 0x9a4a22, () => [
    group([
      ball(0.12, { at: [0, 0.12, 0], scale: [1, 0.85, 0.22], role: "wood" }),
      ball(0.09, { at: [0, 0.3, 0], scale: [1, 0.85, 0.22], role: "wood" }),
      box([0.03, 0.3, 0.02], { at: [0, 0.5, 0.01], c: BLACK, role: "wood" }),
      ring(0.025, 0.01, { at: [0, 0.68, 0], rot: [0, 90, 0], role: "wood" }),
      ...[-0.01, 0.01].map((x) => box([0.002, 0.55, 0.002], { at: [x, 0.38, 0.03], c: CREAM, role: "metal" })),
    ], { at: [0, 0.05, 0], rot: [-70, 0, 15] }),
  ], { role: "wood" }),
  k("trumpet", "artifact", ["trumpet", "horn", "bugle", "trombone", "saxophone", "tuba", "french horn", "brass instrument"], ["terompet", "trompet", "saksofon", "tuba", "alat musik tiup"], BRASS, () => [
    group([
      cyl(0.012, 0.012, 0.45, { at: [0, 0, 0.1], rot: [90, 0, 0], role: "metal" }),
      lathe([[0.012, 0], [0.02, 0.08], [0.05, 0.14], [0.08, 0.17]], { at: [0, 0, 0.32], rot: [90, 0, 0], role: "metal" }),
      ring(0.06, 0.012, { at: [0, -0.06, 0.05], rot: [0, 90, 0], role: "metal" }, 360),
      ...[0, 0.04, 0.08].map((z) => cyl(0.008, 0.008, 0.05, { at: [0, 0.035, z], role: "metal" })),
    ], { at: [0, 0.12, 0] }),
  ], { role: "metal" }),
  k("flute", "artifact", ["flute", "recorder", "pan flute", "whistle", "conductor whistle", "fife", "clarinet"], ["seruling", "suling", "peluit", "rekorder", "klarinet"], 0xd9b07a, () => [
    rodX(0.014, 0.5, { at: [0, 0.015, 0], role: "wood" }),
    ...Array.from({ length: 6 }, (_, i) => cyl(0.005, 0.005, 0.004, { at: [-0.12 + i * 0.045, 0.029, 0], c: BLACK, role: "wood" })),
  ], { role: "wood" }),
  k("piano", "furniture", ["piano", "grand piano", "upright piano", "keyboard", "organ", "harpsichord", "synthesizer"], ["piano", "organ", "keyboard musik", "harmonium"], 0x1a1a1e, () => [
    box([1.5, 1.2, 0.6], { at: [0, 0.75, -0.1], role: "wood" }),
    box([1.4, 0.06, 0.3], { at: [0, 0.75, 0.32], c: WHITE, role: "stone" }),
    ...Array.from({ length: 14 }, (_, i) => box([0.04, 0.04, 0.16], { at: [-0.62 + i * 0.1 - (i > 6 ? 0.05 : 0), 0.79, 0.24], c: BLACK, role: "wood" })).filter((_, i) => i % 7 !== 2 && i % 7 !== 6),
    ...[-0.65, 0.65].map((x) => box([0.08, 0.72, 0.1], { at: [x, 0.36, 0.35], role: "wood" })),
    box([1.5, 0.05, 0.7], { at: [0, 1.37, -0.05], role: "wood" }),
  ], { role: "wood" }),
  k("teddy-toy", "artifact", ["toy", "doll", "plush toy", "stuffed animal", "toy bear", "action figure", "puppet", "rag doll"], ["mainan", "boneka", "boneka kain", "boneka binatang", "wayang", "figur mainan"], 0xb07a42, () => [
    ball(0.12, { at: [0, 0.14, 0], scale: [1, 1.1, 0.9], role: "fabric" }),
    ball(0.09, { at: [0, 0.32, 0], role: "fabric" }),
    ...[-1, 1].map((s) => ball(0.035, { at: [s * 0.07, 0.4, 0], role: "fabric" })),
    ball(0.035, { at: [0, 0.3, 0.08], c: 0xe8d2b0, role: "fabric" }),
    ball(0.012, { at: [0, 0.31, 0.112], c: BLACK, role: "fabric" }),
    ...[-1, 1].map((s) => ball(0.012, { at: [s * 0.035, 0.35, 0.08], c: BLACK, role: "glass" })),
    ...[-1, 1].map((s) => ball(0.045, { at: [s * 0.13, 0.17, 0.02], scale: [0.8, 1.3, 0.8], role: "fabric" })),
    ...[-1, 1].map((s) => ball(0.05, { at: [s * 0.07, 0.04, 0.06], scale: [0.9, 0.8, 1.3], role: "fabric" })),
    box([0.1, 0.02, 0.02], { at: [0, 0.25, 0.07], c: RED, role: "fabric" }),
  ], { role: "fabric" }),
  k("toy-car", "artifact", ["toy car", "toy truck", "toy train", "model car", "remote control car", "toy"], ["mobil mainan", "truk mainan", "kereta mainan", "mobil remote"], 0x3a8fe0, () => [
    rbox([0.12, 0.05, 0.22], { at: [0, 0.04, 0], role: "metal" }, 0.015),
    rbox([0.1, 0.04, 0.1], { at: [0, 0.08, -0.02], c: YELLOW, role: "metal" }, 0.015),
    ...[-0.07, 0.07].flatMap((z) => [-0.06, 0.06].map((x) => cyl(0.022, 0.022, 0.02, { at: [x, 0.022, z], rot: [0, 0, 90], c: BLACK, role: "fabric" }))),
  ], { role: "metal" }),
  k("kite", "artifact", ["kite", "kites", "paper kite", "flying kite"], ["layang-layang", "layangan", "layang layang"], 0xd8262e, () => [
    group([
      cyl(0.4, 0.4, 0.01, { rot: [90, 45, 0], scale: [0.75, 1, 1.25], role: "paper" }, 4),
      box([0.008, 0.95, 0.01], { at: [0, 0, 0.01], c: DARK_WOOD, role: "wood" }),
      box([0.7, 0.008, 0.01], { at: [0, 0.12, 0.01], c: DARK_WOOD, role: "wood" }),
      ...[0, 1, 2, 3].map((i) => box([0.06, 0.03, 0.004], { at: [0.02 * (i % 2), -0.6 - i * 0.12, 0], rot: [0, 0, 20 - (i % 2) * 40], c: i % 2 ? YELLOW : "accent", role: "fabric" })),
    ], { at: [0, 2.6, 0], rot: [-20, 0, 0], mech: { kind: "swing", axis: [0, 0, 1], amplitudeDeg: 9, rateHz: 0.4 } }),
    cyl(0.002, 0.002, 2.6, { at: [0, 1.3, 0.4], rot: [-10, 0, 0], c: WHITE, role: "fabric" }),
  ], { accent: 0x3a6fd0, role: "paper" }),
  k("ball-sport", "artifact", ["basketball", "tennis ball", "beach ball", "baseball", "volleyball", "bowling ball", "rugby ball", "marble", "marbles", "ball", "golf ball", "cricket ball"], ["bola basket", "bola tenis", "bola pantai", "bola voli", "bola bowling", "kelereng", "gundu", "bola golf", "bola kasti"], ORANGE, () => [
    group([
      ball(0.12, { role: "fabric" }, 24),
      ...[0, 90].map((a) => ring(0.121, 0.004, { rot: [0, a, 0], c: BLACK, role: "fabric" })),
      ring(0.121, 0.004, { rot: [90, 0, 0], c: BLACK, role: "fabric" }),
    ], { at: [0, 0.12, 0] }),
  ], { role: "fabric" }),
  k("dice", "artifact", ["dice", "die", "cube die", "game die", "board game", "chess", "chessboard", "chess piece", "checkers", "puzzle", "jigsaw puzzle", "game"], ["dadu", "catur", "papan catur", "bidak catur", "permainan papan", "teka-teki", "puzzle", "ular tangga", "congklak"], WHITE, () => [
    box([0.6, 0.03, 0.6], { at: [0, 0.015, 0], c: DARK_WOOD, role: "wood" }),
    ...Array.from({ length: 16 }, (_, i) => box([0.13, 0.032, 0.13], { at: [-0.225 + (i % 4) * 0.15, 0.017, -0.225 + Math.floor(i / 4) * 0.15], c: (i + Math.floor(i / 4)) % 2 ? 0xe8d8b8 : 0x6b4426, role: "wood" })),
    ...[[-0.15, 0.08], [0.15, -0.08]].map(([x, z], i) => group([cyl(0.03, 0.04, 0.02, { c: i ? BLACK : WHITE, role: "wood" }), cyl(0.02, 0.03, 0.08, { at: [0, 0.05, 0], c: i ? BLACK : WHITE, role: "wood" }), ball(0.03, { at: [0, 0.11, 0], c: i ? BLACK : WHITE, role: "wood" })], { at: [x!, 0.04, z!] })),
    group([rbox([0.06, 0.06, 0.06], { role: "stone" }, 0.01), ...[[0, 0.031, 0], [0.031, 0.015, 0.015], [0.031, -0.015, -0.015]].map((p) => ball(0.007, { at: p as [number, number, number], c: BLACK, role: "stone" }))], { at: [0.38, 0.03, 0.2], rot: [0, 20, 0] }),
  ], { role: "stone" }),
  k("spinning-top", "artifact", ["spinning top", "top", "gasing", "dreidel", "yo-yo", "yoyo", "fidget spinner", "pinwheel"], ["gasing", "yoyo", "kitiran", "baling-baling kertas"], RED, () => [
    group([
      lathe([[0, 0], [0.06, 0.06], [0.09, 0.1], [0.05, 0.14], [0.012, 0.15], [0.012, 0.2], [0, 0.2]], { role: "wood" }, 20),
      ring(0.085, 0.008, { at: [0, 0.1, 0], rot: [90, 0, 0], c: YELLOW, role: "wood" }),
    ], { mech: { kind: "spin", axis: [0, 1, 0], rateHz: 4 } }),
  ], { role: "wood" }),
  k("hat", "artifact", ["hat", "cap", "top hat", "cowboy hat", "straw hat", "sun hat", "beret", "witch hat", "wizard hat", "party hat", "chef hat"], ["topi", "topi koboi", "caping", "topi jerami", "baret", "topi penyihir", "topi pesta", "peci", "kopiah"], 0x2a2c31, () => [
    cyl(0.17, 0.17, 0.015, { at: [0, 0.008, 0], role: "fabric" }, 24),
    cyl(0.1, 0.105, 0.14, { at: [0, 0.085, 0], role: "fabric" }, 24),
    cyl(0.106, 0.106, 0.03, { at: [0, 0.035, 0], c: "accent", role: "fabric" }, 24),
  ], { accent: 0xa8222a, role: "fabric" }),
  k("shoe", "artifact", ["shoe", "shoes", "boot", "boots", "sneaker", "sneakers", "sandal", "sandals", "slipper", "mittens", "gloves", "glove", "sock"], ["sepatu", "sepatu bot", "sandal", "sendal", "selop", "sarung tangan", "kaus kaki"], 0x7a4a2a, () =>
    [-1, 1].map((s) => group([
      rbox([0.1, 0.08, 0.26], { at: [0, 0.04, 0], role: "fabric" }, 0.03),
      rbox([0.09, 0.12, 0.1], { at: [0, 0.12, -0.07], role: "fabric" }, 0.03),
      box([0.105, 0.02, 0.27], { at: [0, 0.01, 0], c: BLACK, role: "fabric" }),
    ], { at: [s * 0.07, 0, 0], rot: [0, s * 6, 0] })), { role: "fabric" }),
  k("bag", "artifact", ["bag", "handbag", "purse", "sack bag", "shopping bag", "tote bag", "satchel", "pouch", "wallet", "briefcase"], ["tas", "tas tangan", "dompet", "kantong", "tas belanja", "tas kerja", "koper kecil"], 0x8a4a2a, () => [
    rbox([0.36, 0.26, 0.12], { at: [0, 0.13, 0], role: "fabric" }, 0.04),
    ring(0.09, 0.012, { at: [0, 0.27, 0], role: "fabric" }, 180),
    box([0.37, 0.08, 0.125], { at: [0, 0.21, 0.002], c: "accent", role: "fabric" }),
    box([0.04, 0.03, 0.01], { at: [0, 0.18, 0.066], c: GOLD, role: "metal" }),
  ], { accent: 0x6a3a1e, role: "fabric" }),
  k("goggles", "artifact", ["goggles", "snow goggles", "glasses", "eyeglasses", "sunglasses", "spectacles", "binoculars", "diving mask", "swim goggles"], ["kacamata", "kaca mata", "kacamata salju", "kacamata hitam", "teropong", "teropong binokular", "kacamata selam"], 0x2a2c31, () => [
    ...[-1, 1].map((s) => group([cyl(0.05, 0.05, 0.08, { rot: [90, 0, 0], role: "metal" }), cyl(0.045, 0.045, 0.082, { rot: [90, 0, 0], c: 0x5ab8e8, role: "glass", op: 0.6 })], { at: [s * 0.065, 0.06, 0] })),
    box([0.04, 0.02, 0.02], { at: [0, 0.06, 0], role: "metal" }),
    ring(0.11, 0.008, { at: [0, 0.06, -0.09], rot: [90, 0, 0], c: 0x3a3a3e, role: "fabric" }, 180),
  ], { role: "metal" }),
  k("necklace", "artifact", ["necklace", "ring", "jewelry", "jewellery", "bracelet", "pendant", "amulet", "earring", "pearl", "pearls"], ["kalung", "cincin", "perhiasan", "gelang", "liontin", "jimat", "anting", "mutiara"], GOLD, () => [
    ring(0.12, 0.006, { at: [0, 0.006, 0], rot: [90, 0, 0], role: "metal" }),
    ...Array.from({ length: 12 }, (_, i) => ball(0.012, { at: [0.12 * Math.cos(rad(i * 30)), 0.012, 0.12 * Math.sin(rad(i * 30))], c: 0xf2efe8, role: "glass" })),
    gem(0.03, { at: [0, 0.02, 0.135], c: 0x3ab0e0, role: "glass", glow: 0.5 }),
  ], { role: "metal" }),
  k("dynamite", "artifact", ["dynamite", "tnt", "explosive", "explosives", "stick of dynamite", "firecracker", "fireworks", "rocket firework"], ["dinamit", "bahan peledak", "petasan", "mercon", "kembang api"], 0xc8282a, () => [
    ...[[-0.03, 0], [0.03, 0], [0, 0.05]].map(([x, z]) => cyl(0.03, 0.03, 0.22, { at: [x!, 0.11, z!], role: "paper" })),
    box([0.13, 0.03, 0.11], { at: [0, 0.12, 0.02], c: BLACK, role: "fabric" }),
    cyl(0.003, 0.003, 0.08, { at: [0, 0.26, 0.02], rot: [0, 0, 20], c: 0x6a6a6a, role: "fabric" }),
    ball(0.012, { at: [0.015, 0.3, 0.02], c: 0xffd04a, role: "emissive", glow: 3, mech: { kind: "bob", amplitude: 0.005, rateHz: 5 } }),
  ], { role: "paper" }),
  k("trophy-cup", "artifact", ["goblet", "chalice", "grail", "holy grail", "wine glass", "cup of gold"], ["piala emas", "cawan", "gelas anggur", "cawan suci", "piala kecil"], GOLD, () => [
    lathe([[0, 0], [0.06, 0], [0.06, 0.015], [0.012, 0.03], [0.012, 0.12], [0.05, 0.16], [0.065, 0.24], [0.058, 0.24], [0.045, 0.165], [0, 0.15]], { role: "metal" }, 24),
  ], { role: "metal" }),
  k("pencil", "artifact", ["pencil", "pen", "crayon", "marker", "chalk", "paintbrush", "brush", "ballpoint", "fountain pen", "pencils", "ruler"], ["pensil", "pena", "pulpen", "krayon", "spidol", "kapur", "kuas", "penggaris", "pena tinta"], 0xf2c230, () => [
    ...[0, 1, 2].map((i) => group([
      cyl(0.008, 0.008, 0.18, { at: [0, 0.09, 0], c: [YELLOW, RED, BLUE][i]!, role: "wood" }, 6),
      cone(0.008, 0.025, { at: [0, 0.192, 0], c: 0xe8c89a, role: "wood" }, 6),
      cone(0.003, 0.008, { at: [0, 0.204, 0], c: BLACK, role: "wood" }, 6),
    ], { at: [i * 0.03 - 0.03, 0.008, 0], rot: [-90, i * 10 - 10, 0] })),
    box([0.3, 0.003, 0.03], { at: [0.02, 0.0015, -0.06], c: 0xe8d6a8, role: "wood" }),
  ], { role: "wood" }),
  k("book-open", "artifact", ["open book", "notebook", "diary book", "journal", "sketchbook", "textbook", "bible", "quran", "spellbook", "recipe book", "atlas"], ["buku terbuka", "buku catatan", "jurnal", "buku pelajaran", "kitab", "alkitab", "al-quran", "buku resep", "atlas"], 0x7a2a2a, () => [
    ...[-1, 1].map((s) => box([0.16, 0.012, 0.22], { at: [s * 0.082, 0.008, 0], rot: [0, 0, s * 4], role: "paper" })),
    ...[-1, 1].map((s) => box([0.15, 0.02, 0.21], { at: [s * 0.08, 0.024, 0], rot: [0, 0, s * 6], c: PAPER, role: "paper" })),
    ...[-1, 1].flatMap((s) => Array.from({ length: 6 }, (_, i) => box([0.11, 0.001, 0.006], { at: [s * 0.08, 0.035 + s * 0.0, -0.08 + i * 0.03], rot: [0, 0, s * 6], c: GREY, role: "paper" }))),
  ], { role: "paper" }),
  k("tent-teepee", "nature", ["teepee", "tipi", "wigwam", "yurt", "hide tent", "shelter"], ["tenda kerucut", "tenda suku", "yurt", "naungan", "bivak"], 0xd9c09a, () => [
    cone(1.3, 2.6, { at: [0, 1.3, 0], role: "fabric" }, 10),
    ...Array.from({ length: 6 }, (_, i) => cyl(0.025, 0.025, 3.0, { at: [0.05 * Math.cos(rad(i * 60)), 1.5, 0.05 * Math.sin(rad(i * 60))], rot: [Math.sin(rad(i * 60)) * 24, 0, -Math.cos(rad(i * 60)) * 24], c: DARK_WOOD, role: "wood" })),
    cone(0.45, 1.0, { at: [0, 0.5, 1.0], rot: [-26, 0, 0], scale: [1, 1, 0.3], c: 0x3a2a1a, role: "fabric" }, 3),
    ...[0.8, 1.4].map((y) => ring(1.3 * (1 - y / 2.6) + 0.01, 0.02, { at: [0, y, 0], rot: [90, 0, 0], c: 0xa8322a, role: "fabric" })),
  ], { role: "fabric" }),
];

