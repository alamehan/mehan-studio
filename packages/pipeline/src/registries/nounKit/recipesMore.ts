import {
  BLACK, BLUE, BRASS, BROWN, CREAM, DARK_METAL, DARK_WOOD, FLAME, GLASS, GOLD, GREEN, GREY, type KitPart, type KitRecipe, 
  METAL, ORANGE, PINK, RED, RUBBER, STEEL, STONE, WATER, WHITE, WOOD, YELLOW,
  ball, box, capsule, cone, cyl, gem, group, lathe, panel, rbox, ring, rodX, rodZ,
} from "./dsl.js";
import { k } from "./recipesHome.js";

const rad = (d: number): number => (d * Math.PI) / 180;
const STRAW = 0xe2c46a;

/** A standing figure that is a thing, not a cast member (an astronaut suit on display, a scarecrow). */
function figure(o: { body: number | "main"; head: KitPart[]; limbs?: number | "main"; h?: number }): KitPart[] {
  const h = o.h ?? 1.7;
  const s = h / 1.7;
  const limb = o.limbs ?? o.body;
  return [
    ...[-1, 1].map((x) => capsule(0.07 * s, 0.6 * s, { at: [x * 0.11 * s, 0.4 * s, 0], c: limb, role: "fabric" })),
    capsule(0.2 * s, 0.35 * s, { at: [0, 1.0 * s, 0], scale: [1.1, 1, 0.75], c: o.body, role: "fabric" }),
    ...[-1, 1].map((x) => group([capsule(0.06 * s, 0.5 * s, { at: [0, -0.28 * s, 0], c: limb, role: "fabric" })], { at: [x * 0.27 * s, 1.25 * s, 0], rot: [0, 0, x * 12], mech: { kind: "swing", axis: [1, 0, 0], amplitudeDeg: 4, rateHz: 0.3 } })),
    group(o.head, { at: [0, 1.52 * s, 0], mech: { kind: "swing", axis: [0, 1, 0], amplitudeDeg: 6, rateHz: 0.2 } }),
  ];
}

/** More everyday things: food, music, sport, health, the home and the landscape. */
export const MORE_RECIPES: KitRecipe[] = [
  k("mountain", "nature", ["mountain", "mountains", "hill", "hills", "peak", "mountain peak", "snowy mountain", "mount everest", "cliff"], ["gunung", "pegunungan", "bukit", "puncak gunung", "tebing"], 0x7a8a6a, () => [
    cone(4.0, 5.0, { at: [0, 2.5, 0], role: "stone" }, 9),
    cone(1.35, 1.7, { at: [0, 4.16, 0], c: WHITE, role: "stone" }, 9),
    cone(2.6, 3.2, { at: [3.2, 1.6, -1.0], c: 0x6a7a5a, role: "stone" }, 8),
    cone(0.8, 1.0, { at: [3.2, 2.71, -1.0], c: WHITE, role: "stone" }, 8),
  ], { role: "stone" }),
  k("volcano", "nature", ["volcano", "erupting volcano", "lava", "crater", "magma", "volcanic eruption"], ["gunung berapi", "gunung api", "lava", "kawah", "magma", "letusan gunung"], 0x5a4a42, () => [
    lathe([[0.7, 4.0], [0.9, 3.9], [2.0, 2.4], [3.4, 0.8], [4.0, 0]], { role: "stone" }, 20),
    cyl(0.75, 0.75, 0.08, { at: [0, 3.92, 0], c: FLAME, role: "emissive", glow: 2.6 }, 16),
    ...[0, 120, 240].map((a, i) => box([0.25, 2.4 - i * 0.4, 0.05], { at: [1.3 * Math.cos(rad(a)), 2.6 - i * 0.2, 1.3 * Math.sin(rad(a))], rot: [Math.sin(rad(a)) * 30, -a + 90, -Math.cos(rad(a)) * 30], c: 0xff6a2a, role: "emissive", glow: 2 })),
    group([ball(0.8, { c: 0x6a6a6e, role: "fabric", op: 0.75 }), ball(0.6, { at: [0.5, 0.8, 0.2], c: 0x8a8a8e, role: "fabric", op: 0.6 })], { at: [0, 5.0, 0], light: { colorHex: 0xff6a2a, intensity: 2.5, distance: 10 }, mech: { kind: "bob", amplitude: 0.3, rateHz: 0.2 } }),
  ], { role: "stone" }),
  k("waterfall", "nature", ["waterfall", "falls", "cascade", "rapids", "stream", "river", "creek", "river stones"], ["air terjun", "curug", "jeram", "sungai", "kali", "anak sungai", "batu sungai"], WATER, () => [
    box([3.0, 4.0, 1.2], { at: [0, 2.0, -0.8], c: STONE, role: "stone" }),
    panel([1.4, 3.8, 0.05], { at: [0, 2.0, 0], role: "liquid", op: 0.8, glow: 0.2, mech: { kind: "wave", amplitude: 0.04, rateHz: 1.6 } }, [4, 12]),
    cyl(1.6, 1.6, 0.06, { at: [0, 0.03, 0.9], scale: [1, 1, 0.6], role: "liquid", op: 0.85 }, 24),
    ...Array.from({ length: 8 }, (_, i) => gem(0.25 + (i % 3) * 0.08, { at: [1.6 * Math.cos(rad(i * 45 + 10)), 0.12, 0.9 + 1.0 * Math.sin(rad(i * 45 + 10))], c: GREY, role: "stone" }, "dodeca")),
    group([ball(0.4, { c: WHITE, role: "fabric", op: 0.5 })], { at: [0, 0.25, 0.4], mech: { kind: "bob", amplitude: 0.08, rateHz: 1.2 } }),
  ], { role: "liquid" }),
  k("aurora", "nature", ["northern lights", "aurora", "aurora borealis", "southern lights", "light curtain"], ["aurora", "cahaya utara", "aurora borealis"], 0x5aff9a, () =>
    [0x5aff9a, 0x5ab8ff, 0xb85aff].map((c, i) => panel([8.0, 1.6, 0.02], { at: [0, 6.0 + i * 0.5, -i * 0.8], rot: [0, i * 12 - 12, 0], c, role: "emissive", glow: 1.4, op: 0.35, mech: { kind: "wave", amplitude: 0.5, rateHz: 0.15 + i * 0.05 } }, [24, 2])), { role: "emissive" }),
  k("rice-field", "nature", ["rice field", "rice paddy", "paddy", "paddy field", "farm field", "crop field", "wheat field", "crops", "farmland", "terrace field"], ["sawah", "sawah padi", "ladang", "kebun", "padi", "ladang gandum", "sawah terasering"], 0x7fb84a, () => [
    box([4.0, 0.1, 4.0], { at: [0, 0.05, 0], c: 0x6a5a3a, role: "stone" }),
    box([3.8, 0.02, 3.8], { at: [0, 0.11, 0], c: WATER, role: "liquid", op: 0.6 }),
    ...Array.from({ length: 7 }, (_, r) => Array.from({ length: 7 }, (_, c) => cone(0.08, 0.35, { at: [-1.6 + c * 0.53, 0.28, -1.6 + r * 0.53], role: "fabric" }, 5))).flat(),
  ], { role: "fabric" }),
  k("haystack", "nature", ["haystack", "hay bale", "hay", "straw", "straw bale", "hay pile", "bale"], ["jerami", "tumpukan jerami", "bal jerami", "gulungan jerami", "rumput kering"], STRAW, () => [
    cyl(0.6, 0.6, 1.2, { at: [0, 0.6, 0], rot: [0, 0, 90], role: "fabric" }, 20),
    ...[-0.3, 0.3].map((x) => ring(0.6, 0.015, { at: [x, 0.6, 0], rot: [0, 90, 0], c: 0xb89a4a, role: "fabric" })),
    lathe([[0, 1.2], [0.4, 1.0], [0.9, 0.3], [1.0, 0]], { at: [1.8, 0, 0.4], role: "fabric" }, 16),
  ], { role: "fabric" }),
  k("scarecrow", "street", ["scarecrow", "straw man", "dummy", "training dummy", "mannequin"], ["orang-orangan sawah", "orang orangan", "boneka sawah", "manekin", "boneka latihan"], 0x8a5a32, () => [
    cyl(0.04, 0.05, 1.9, { at: [0, 0.95, 0], c: DARK_WOOD, role: "wood" }),
    rodX(0.035, 1.3, { at: [0, 1.4, 0], c: DARK_WOOD, role: "wood" }),
    box([0.6, 0.7, 0.25], { at: [0, 1.25, 0], c: 0x4a6a9a, role: "fabric" }),
    ...[-1, 1].map((s) => box([0.4, 0.15, 0.2], { at: [s * 0.45, 1.4, 0], c: 0x9a3a2e, role: "fabric" })),
    ...[-1, 1].map((s) => cone(0.07, 0.16, { at: [s * 0.68, 1.4, 0], rot: [0, 0, s * 90], c: STRAW, role: "fabric" }, 6)),
    ball(0.17, { at: [0, 1.78, 0], c: 0xd9b07a, role: "fabric" }),
    cyl(0.32, 0.32, 0.03, { at: [0, 1.9, 0], c: STRAW, role: "fabric" }),
    cone(0.16, 0.22, { at: [0, 2.02, 0], c: STRAW, role: "fabric" }),
  ], { role: "fabric" }),
  k("hammock", "furniture", ["hammock", "hanging bed", "swing bed"], ["tempat tidur gantung", "ayunan jaring", "hammock"], 0xd8862e, () => [
    ...[-1.2, 1.2].map((x) => cyl(0.08, 0.1, 1.8, { at: [x, 0.9, 0], c: DARK_WOOD, role: "wood" })),
    group([ring(1.0, 0.05, { at: [0, 0.6, 0], rot: [0, 0, 180], scale: [1, 0.35, 5], role: "fabric" }, 180)], { at: [0, 0.9, 0], mech: { kind: "swing", axis: [1, 0, 0], amplitudeDeg: 6, rateHz: 0.3 } }),
  ], { role: "fabric" }),
  k("wind-chime", "artifact", ["wind chime", "wind chimes", "chime", "chimes", "dreamcatcher", "mobile"], ["lonceng angin", "genta angin", "penangkap mimpi"], BRASS, () => [
    group([
      cyl(0.12, 0.12, 0.02, { c: WOOD, role: "wood" }),
      ...Array.from({ length: 5 }, (_, i) => group([cyl(0.012, 0.012, 0.2 + i * 0.04, { at: [0, -(0.12 + i * 0.02), 0], role: "metal" })], { at: [0.09 * Math.cos(rad(i * 72)), -0.02, 0.09 * Math.sin(rad(i * 72))], mech: { kind: "swing", axis: [1, 0, 0.3], amplitudeDeg: 8, rateHz: 0.7 + i * 0.1 } })),
      cyl(0.003, 0.003, 0.2, { at: [0, 0.1, 0], c: BLACK, role: "fabric" }),
    ], { at: [0, 1.5, 0] }),
  ], { role: "metal" }),
  k("candy", "artifact", ["candy", "candies", "sweets", "lollipop", "lollipops", "candy cane", "gummy bear", "marshmallow", "toffee"], ["permen", "gula-gula", "lolipop", "permen loli", "permen karet", "marshmallow", "manisan"], 0xe84a8a, () => [
    group([cyl(0.004, 0.004, 0.16, { at: [0, 0.08, 0], c: WHITE, role: "paper" }), cyl(0.05, 0.05, 0.015, { at: [0, 0.17, 0], rot: [90, 0, 0], role: "fabric" }, 24), ring(0.035, 0.008, { at: [0, 0.17, 0.008], c: WHITE, role: "fabric" }), ring(0.018, 0.006, { at: [0, 0.17, 0.008], c: YELLOW, role: "fabric" })], { at: [0, 0, 0], rot: [0, 0, 12] }),
    ...[[0.1, 0.02, 0.05, ORANGE], [0.06, 0.02, -0.06, 0x3ab0e0], [-0.08, 0.02, 0.04, YELLOW]].map(([x, y, z, c]) => group([capsule(0.015, 0.03, { rot: [0, 0, 90], c: c as number, role: "fabric" }), ...[-1, 1].map((s) => cone(0.016, 0.02, { at: [s * 0.04, 0, 0], rot: [0, 0, s * 90], c: c as number, role: "paper" }, 6))], { at: [x as number, y as number, z as number] })),
  ], { role: "fabric" }),
  k("chocolate-bar", "artifact", ["chocolate bar", "chocolate", "chocolates", "bar of chocolate", "candy bar", "brownie"], ["cokelat", "coklat batangan", "cokelat batangan", "brownies"], 0x5a321e, () => [
    rbox([0.16, 0.015, 0.08], { at: [0, 0.008, 0], role: "fabric" }, 0.004),
    ...Array.from({ length: 8 }, (_, i) => rbox([0.036, 0.008, 0.036], { at: [-0.06 + (i % 4) * 0.04, 0.019, -0.019 + Math.floor(i / 4) * 0.038], role: "fabric" }, 0.003)),
    box([0.1, 0.017, 0.084], { at: [0.04, 0.009, 0], c: RED, role: "paper" }),
  ], { role: "fabric" }),
  k("cookie", "artifact", ["cookie", "cookies", "biscuit", "biscuits", "cracker", "plate of cookies"], ["kue kering", "biskuit", "kukis", "kerupuk", "nastar"], 0xd9a05a, () => [
    cyl(0.12, 0.12, 0.012, { at: [0, 0.006, 0], c: WHITE, role: "stone" }),
    ...[[0, 0.02, 0], [0.06, 0.03, 0.03], [-0.05, 0.03, 0.04], [0.01, 0.04, -0.05]].map(([x, y, z], i) => group([cyl(0.04, 0.04, 0.012, { role: "fabric" }, 16), ...[[0.01, 0.01], [-0.015, -0.005], [0.005, -0.02]].map(([a, b]) => ball(0.006, { at: [a!, 0.006, b!], c: 0x3a2014, role: "fabric" }))], { at: [x!, y!, z!], rot: [i * 6, i * 40, 0] })),
  ], { role: "fabric" }),
  k("popcorn", "artifact", ["popcorn", "bucket of popcorn", "popcorn box", "snack box", "fries", "french fries", "chips"], ["berondong", "popcorn", "kentang goreng", "keripik"], 0xf6eed8, () => [
    lathe([[0, 0], [0.07, 0], [0.1, 0.22], [0, 0.22]], { c: RED, role: "paper" }, 12),
    ...Array.from({ length: 6 }, (_, i) => box([0.012, 0.221, 0.06], { at: [0.085 * Math.cos(rad(i * 60 + 15)), 0.11, 0.085 * Math.sin(rad(i * 60 + 15))], rot: [0, -i * 60 - 15, 0], c: WHITE, role: "paper" })),
    ...Array.from({ length: 14 }, (_, i) => ball(0.022, { at: [0.06 * Math.cos(rad(i * 51)) * ((i % 3) / 3 + 0.4), 0.23 + (i % 4) * 0.012, 0.06 * Math.sin(rad(i * 51)) * ((i % 3) / 3 + 0.4)], role: "fabric" }, 8)),
  ], { role: "fabric" }),
  k("sushi", "artifact", ["sushi", "sushi platter", "onigiri", "rice ball", "dumplings", "dim sum", "spring roll"], ["sushi", "onigiri", "nasi kepal", "pangsit", "dimsum", "lumpia"], 0xf2efe8, () => [
    rbox([0.3, 0.02, 0.14], { at: [0, 0.01, 0], c: 0x2a2a2e, role: "wood" }, 0.006),
    ...[-0.09, 0, 0.09].map((x, i) => group([capsule(0.022, 0.03, { rot: [0, 0, 90], role: "fabric" }), box([0.065, 0.012, 0.042], { at: [0, 0.022, 0], c: [0xf07a5a, 0xe8442a, 0xf2c230][i]!, role: "fabric" })], { at: [x, 0.04, 0] })),
  ], { role: "fabric" }),
  k("manhole", "street", ["manhole", "manhole cover", "sewer", "drain", "storm drain", "grate", "drain cover"], ["lubang got", "tutup got", "selokan", "got", "gorong-gorong", "saluran air", "drainase"], DARK_METAL, () => [
    cyl(0.4, 0.4, 0.03, { at: [0, 0.015, 0], role: "metal" }, 28),
    ...Array.from({ length: 5 }, (_, i) => box([0.6 - Math.abs(i - 2) * 0.12, 0.034, 0.03], { at: [0, 0.017, -0.24 + i * 0.12], c: 0x3a3e44, role: "metal" })),
    ring(0.4, 0.02, { at: [0, 0.02, 0], rot: [90, 0, 0], c: GREY, role: "stone" }),
  ], { role: "metal" }),
  k("fishing-rod", "artifact", ["fishing rod", "fishing pole", "rod and reel", "fishing line", "fishing hook"], ["pancing", "joran", "alat pancing", "kail", "tali pancing"], 0x3a3a3e, () => [
    group([
      cyl(0.008, 0.02, 2.2, { at: [0, 1.1, 0], role: "metal" }),
      cyl(0.022, 0.022, 0.3, { at: [0, 0.2, 0], c: BROWN, role: "fabric" }),
      cyl(0.05, 0.05, 0.04, { at: [0.04, 0.4, 0], rot: [0, 0, 90], c: GREY, role: "metal" }),
    ], { at: [0, 0, 0], rot: [-50, 0, 0] }),
    group([cyl(0.001, 0.001, 1.2, { at: [0, -0.6, 0], c: WHITE, role: "fabric" }), ball(0.025, { at: [0, -1.2, 0], c: RED, role: "fabric" })], { at: [0, 1.4, 1.68], mech: { kind: "swing", axis: [1, 0, 0], amplitudeDeg: 6, rateHz: 0.4 } }),
  ], { role: "metal" }),
  k("fishing-net", "artifact", ["fishing net", "net", "nets", "cast net", "fish net", "trawl net", "lobster trap", "fish trap"], ["jala", "jaring", "jaring ikan", "pukat", "bubu", "perangkap ikan"], 0x7a8a6a, () => [
    lathe([[0, 0.08], [0.4, 0.06], [0.7, 0.02], [0.8, 0]], { role: "fabric", op: 0.7 }, 16),
    ...Array.from({ length: 8 }, (_, i) => box([0.004, 0.02, 1.6], { at: [0, 0.05, 0], rot: [0, i * 22.5, 0], c: 0x5a6a4a, role: "fabric" })),
    ...[0.25, 0.5, 0.75].map((r) => ring(r, 0.005, { at: [0, 0.07 - r * 0.07, 0], rot: [90, 0, 0], c: 0x5a6a4a, role: "fabric" })),
    ...Array.from({ length: 8 }, (_, i) => ball(0.02, { at: [0.8 * Math.cos(rad(i * 45)), 0.01, 0.8 * Math.sin(rad(i * 45))], c: GREY, role: "metal" })),
  ], { role: "fabric" }),
  k("astronaut", "artifact", ["astronaut", "space suit", "spacesuit", "cosmonaut", "diver", "deep sea diver", "diving suit", "hazmat suit"], ["astronot", "baju astronot", "pakaian antariksa", "kosmonot", "penyelam", "baju selam"], 0xf2efe8, () => [
    ...figure({ body: "main", head: [ball(0.17, { c: "main", role: "fabric" }), ball(0.13, { at: [0, 0, 0.06], scale: [1, 0.85, 0.7], c: 0xd9a03a, role: "glass", glow: 0.3 })] }),
    rbox([0.34, 0.45, 0.16], { at: [0, 1.05, -0.2], c: "main", role: "metal" }, 0.05),
    box([0.14, 0.1, 0.02], { at: [0, 1.1, 0.16], c: 0x3a6fd0, role: "emissive", glow: 0.6 }),
    ...[-1, 1].map((x) => box([0.15, 0.1, 0.24], { at: [x * 0.11, 0.05, 0.03], c: GREY, role: "fabric" })),
  ], { role: "fabric" }),
  k("alien", "artifact", ["alien", "aliens", "martian", "extraterrestrial", "little green man", "monster", "creature", "ghost"], ["alien", "makhluk asing", "makhluk luar angkasa", "monster", "makhluk", "hantu"], 0x7ad05a, () => [
    ...figure({ body: "main", h: 1.1, head: [
      ball(0.2, { scale: [1, 1.2, 1], c: "main", role: "fabric" }),
      ...[-1, 1].map((x) => ball(0.07, { at: [x * 0.08, 0.04, 0.16], scale: [1, 1.4, 0.5], c: BLACK, role: "glass" })),
      ...[-1, 1].map((x) => group([cyl(0.006, 0.006, 0.2, { at: [0, 0.1, 0], c: "main", role: "fabric" }), ball(0.025, { at: [0, 0.2, 0], c: YELLOW, role: "emissive", glow: 1.5 })], { at: [x * 0.08, 0.2, 0], rot: [0, 0, -x * 20], mech: { kind: "swing", axis: [1, 0, 0], amplitudeDeg: 10, rateHz: 1 } })),
    ] }),
  ], { role: "fabric" }),
  k("xray", "laboratory", ["x-ray", "x ray", "xray", "x-ray image", "light box", "scan", "mri scan", "ultrasound screen"], ["rontgen", "foto rontgen", "hasil rontgen", "sinar x", "pemindaian"], 0x1a2a3a, () => [
    box([0.9, 0.7, 0.06], { at: [0, 1.25, 0], c: GREY, role: "metal" }),
    box([0.82, 0.62, 0.01], { at: [0, 1.25, 0.035], c: "main", role: "emissive", glow: 0.6 }),
    ...Array.from({ length: 5 }, (_, i) => ring(0.2 - Math.abs(i - 2) * 0.02, 0.01, { at: [0, 1.4 - i * 0.07, 0.045], rot: [0, 0, 0], scale: [1, 0.3, 0.1], c: 0xdff4ff, role: "emissive", glow: 1.5 }, 180)),
    box([0.025, 0.45, 0.01], { at: [0, 1.25, 0.045], c: 0xdff4ff, role: "emissive", glow: 1.5 }),
    ...[-1, 1].map((x) => box([0.08, 0.9, 0.08], { at: [x * 0.35, 0.45, 0], c: DARK_METAL, role: "metal" })),
  ], { role: "emissive" }),
  k("first-aid-kit", "artifact", ["first aid kit", "first-aid kit", "medical kit", "medkit", "medicine box", "medical bag", "doctor's bag"], ["kotak p3k", "kotak obat", "tas dokter", "perlengkapan medis", "p3k"], WHITE, () => [
    rbox([0.4, 0.26, 0.14], { at: [0, 0.13, 0], role: "metal" }, 0.03),
    box([0.06, 0.16, 0.01], { at: [0, 0.13, 0.071], c: RED, role: "metal" }),
    box([0.16, 0.06, 0.01], { at: [0, 0.13, 0.071], c: RED, role: "metal" }),
    ring(0.07, 0.012, { at: [0, 0.27, 0], role: "metal" }, 180),
  ], { role: "metal" }),
  k("wheelchair", "furniture", ["wheelchair", "wheel chair", "mobility chair"], ["kursi roda"], 0x3a3e44, () => [
    box([0.45, 0.06, 0.45], { at: [0, 0.5, 0], c: BLACK, role: "fabric" }),
    box([0.45, 0.45, 0.05], { at: [0, 0.78, -0.22], c: BLACK, role: "fabric" }),
    ...[-1, 1].map((x) => group([ring(0.3, 0.025, { rot: [0, 90, 0], c: RUBBER, role: "fabric" }), ring(0.26, 0.01, { rot: [0, 90, 0], role: "metal" }), ...[0, 60, 120].map((a) => box([0.01, 0.5, 0.01], { rot: [a, 0, 0], role: "metal" }))], { at: [x * 0.28, 0.3, -0.05], mech: { kind: "spin", axis: [1, 0, 0], rateHz: 0, drive: "travel", wheelRadiusM: 0.3 } })),
    ...[-1, 1].map((x) => ball(0.05, { at: [x * 0.2, 0.05, 0.3], c: RUBBER, role: "fabric" })),
    ...[-1, 1].map((x) => box([0.03, 0.5, 0.03], { at: [x * 0.22, 0.3, 0.25], role: "metal" })),
    ...[-1, 1].map((x) => box([0.04, 0.04, 0.4], { at: [x * 0.24, 0.68, 0], role: "metal" })),
  ], { role: "metal" }),
  k("crutches", "artifact", ["crutches", "crutch", "cane", "walking cane", "walker", "walking frame"], ["kruk", "tongkat ketiak", "tongkat jalan", "alat bantu jalan"], STEEL, () =>
    [-1, 1].map((x) => group([
      cyl(0.012, 0.012, 1.1, { at: [0, 0.55, 0], role: "metal" }),
      box([0.16, 0.04, 0.05], { at: [0, 1.12, 0], c: BLACK, role: "fabric" }),
      box([0.1, 0.03, 0.03], { at: [0, 0.75, 0], c: BLACK, role: "fabric" }),
      cyl(0.02, 0.02, 0.04, { at: [0, 0.02, 0], c: RUBBER, role: "fabric" }),
    ], { at: [x * 0.12, 0, 0], rot: [0, 0, x * 3] })), { role: "metal" }),
  k("racket", "artifact", ["tennis racket", "racket", "racquet", "badminton racket", "shuttlecock", "ping pong paddle", "table tennis bat"], ["raket", "raket tenis", "raket badminton", "kok", "bet pingpong"], 0x3a8fe0, () => [
    group([
      ring(0.13, 0.012, { scale: [0.8, 1.15, 1], role: "metal" }),
      ...Array.from({ length: 7 }, (_, i) => box([0.002, 0.28, 0.002], { at: [-0.075 + i * 0.025, 0, 0], c: WHITE, role: "fabric" })),
      ...Array.from({ length: 9 }, (_, i) => box([0.19, 0.002, 0.002], { at: [0, -0.12 + i * 0.03, 0], c: WHITE, role: "fabric" })),
      cyl(0.015, 0.015, 0.25, { at: [0, -0.27, 0], c: BLACK, role: "fabric" }),
    ], { at: [0, 0.015, 0], rot: [-90, 20, 0] }),
    ball(0.033, { at: [0.2, 0.033, 0.1], c: 0xd8f05a, role: "fabric" }),
  ], { role: "metal" }),
  k("podium", "street", ["podium", "winners podium", "lectern", "pulpit", "stage", "platform stage", "rostrum"], ["podium", "mimbar", "panggung", "podium juara"], WHITE, () => [
    box([1.0, 1.0, 1.0], { at: [0, 0.5, 0], role: "stone" }),
    box([1.0, 0.7, 1.0], { at: [-1.0, 0.35, 0], role: "stone" }),
    box([1.0, 0.45, 1.0], { at: [1.0, 0.225, 0], role: "stone" }),
    ...[[0, 0.5, "1"], [-1.0, 0.35, "2"], [1.0, 0.225, "3"]].map(([x, y], i) => cyl(0.16, 0.16, 0.02, { at: [x as number, y as number, 0.51], rot: [90, 0, 0], c: [GOLD, 0xc8ced6, 0xb07a3e][i]!, role: "metal" })),
  ], { role: "stone" }),
  k("dumbbell", "artifact", ["dumbbell", "dumbbells", "barbell", "weights", "kettlebell", "weight plate"], ["barbel", "dumbel", "beban", "angkat beban", "kettlebell"], DARK_METAL, () =>
    [-0.1, 0.1].map((z) => group([rodX(0.012, 0.3, { c: STEEL, role: "metal" }), ...[-1, 1].map((s) => cyl(0.05, 0.05, 0.05, { at: [s * 0.11, 0, 0], rot: [0, 0, 90], role: "metal" }, 8))], { at: [0, 0.05, z] })), { role: "metal" }),
  k("treadmill", "furniture", ["treadmill", "exercise bike", "gym machine", "rowing machine", "fitness machine", "running machine"], ["treadmill", "sepeda statis", "alat fitnes", "alat olahraga", "mesin lari"], 0x2a2c31, () => [
    rbox([0.7, 0.18, 1.7], { at: [0, 0.09, 0], role: "metal" }, 0.04),
    box([0.55, 0.01, 1.5], { at: [0, 0.185, 0], c: BLACK, role: "fabric" }),
    ...[-1, 1].map((x) => cyl(0.025, 0.025, 1.2, { at: [x * 0.32, 0.75, 0.75], rot: [-12, 0, 0], c: GREY, role: "metal" })),
    rbox([0.7, 0.25, 0.12], { at: [0, 1.35, 0.85], rot: [-30, 0, 0], role: "metal" }, 0.03),
    box([0.3, 0.14, 0.01], { at: [0, 1.36, 0.92], rot: [-30, 0, 0], c: 0x3ad0a0, role: "emissive", glow: 1 }),
  ], { role: "metal" }),
  k("harp", "artifact", ["harp", "lyre", "zither", "kecapi harp"], ["harpa", "lira", "siter", "kecapi"], 0xc8963a, () => [
    box([0.12, 1.4, 0.08], { at: [-0.35, 0.7, 0], role: "wood" }),
    ring(0.45, 0.04, { at: [0.0, 1.25, 0], rot: [0, 0, 20], scale: [1, 0.5, 1], role: "wood" }, 150),
    box([0.08, 1.2, 0.08], { at: [0.25, 0.55, 0], rot: [0, 0, -24], role: "wood" }),
    ...Array.from({ length: 10 }, (_, i) => cyl(0.002, 0.002, 1.0 - i * 0.06, { at: [-0.28 + i * 0.05, 0.15 + (1.0 - i * 0.06) / 2 + i * 0.02, 0], c: CREAM, role: "metal" })),
  ], { role: "wood" }),
  k("accordion", "artifact", ["accordion", "concertina", "harmonica", "bagpipes"], ["akordeon", "harmonika", "bagpipe"], 0xb8282a, () => [
    ...[-1, 1].map((x) => rbox([0.08, 0.38, 0.2], { at: [x * 0.2, 0.2, 0], role: "wood" }, 0.02)),
    group(Array.from({ length: 7 }, (_, i) => box([0.03, 0.36, 0.2], { at: [-0.135 + i * 0.045, 0, 0], rot: [0, 0, i % 2 ? 6 : -6], c: i % 2 ? BLACK : WHITE, role: "fabric" })), { at: [0, 0.2, 0], mech: { kind: "bob", amplitude: 0.005, rateHz: 0.8 } }),
    ...Array.from({ length: 8 }, (_, i) => box([0.012, 0.03, 0.08], { at: [-0.245, 0.06 + i * 0.04, 0], c: WHITE, role: "stone" })),
  ], { role: "wood" }),
  k("gramophone", "artifact", ["gramophone", "phonograph", "record player", "turntable", "vinyl record", "record", "jukebox"], ["gramofon", "piringan hitam", "pemutar piringan hitam", "fonograf"], 0x7a4a22, () => [
    box([0.4, 0.16, 0.4], { at: [0, 0.08, 0], role: "wood" }),
    group([cyl(0.15, 0.15, 0.01, { c: BLACK, role: "fabric" }, 28), cyl(0.04, 0.04, 0.012, { c: RED, role: "paper" })], { at: [0, 0.17, 0], mech: { kind: "spin", axis: [0, 1, 0], rateHz: 0.55 } }),
    cyl(0.012, 0.012, 0.25, { at: [0.15, 0.28, -0.12], rot: [20, 0, 0], c: BRASS, role: "metal" }),
    lathe([[0.012, 0], [0.04, 0.1], [0.12, 0.22], [0.2, 0.28]], { at: [0.15, 0.38, -0.18], rot: [-60, 0, 0], c: BRASS, role: "metal" }, 16),
    box([0.012, 0.012, 0.15], { at: [0.12, 0.2, 0.02], rot: [0, 30, 0], c: METAL, role: "metal" }),
  ], { role: "wood" }),
  k("cassette", "artifact", ["cassette tape", "cassette", "tape", "mixtape", "floppy disk", "cd", "compact disc", "dvd", "usb stick", "memory card"], ["kaset", "pita kaset", "disket", "cd", "dvd", "flashdisk", "kartu memori"], 0x2a2a2e, () => [
    rbox([0.1, 0.012, 0.064], { at: [0, 0.006, 0], role: "fabric" }, 0.003),
    box([0.07, 0.013, 0.03], { at: [0, 0.007, -0.005], c: WHITE, role: "paper" }),
    ...[-0.022, 0.022].map((x) => ring(0.009, 0.003, { at: [x, 0.014, -0.005], rot: [90, 0, 0], c: BLACK, role: "fabric" }, 360)),
  ], { role: "fabric" }),
  k("headphones", "artifact", ["headphones", "headset", "earphones", "earbuds", "ear muffs", "earmuffs"], ["headphone", "headset", "earphone", "penutup telinga", "headset gaming"], 0x2a2a2e, () => [
    ring(0.1, 0.012, { at: [0, 0.12, 0], role: "fabric" }, 180),
    ...[-1, 1].map((x) => group([cyl(0.045, 0.045, 0.035, { rot: [0, 0, 90], role: "fabric" }), cyl(0.04, 0.04, 0.037, { rot: [0, 0, 90], c: "accent", role: "fabric" })], { at: [x * 0.1, 0.12, 0] })),
  ], { accent: RED, role: "fabric" }),
  k("remote-control", "artifact", ["remote control", "remote", "tv remote", "game controller", "joystick", "gamepad", "calculator"], ["remote", "remot", "remote tv", "stik game", "joystick", "kalkulator"], 0x2a2a2e, () => [
    rbox([0.05, 0.02, 0.18], { at: [0, 0.01, 0], role: "fabric" }, 0.008),
    ...Array.from({ length: 9 }, (_, i) => cyl(0.005, 0.005, 0.006, { at: [-0.012 + (i % 3) * 0.012, 0.021, -0.04 + Math.floor(i / 3) * 0.022], c: GREY, role: "fabric" }, 8)),
    cyl(0.007, 0.007, 0.006, { at: [0, 0.021, 0.06], c: RED, role: "fabric" }, 10),
  ], { role: "fabric" }),
  k("curtains", "furniture", ["curtains", "curtain", "drapes", "theatre curtain", "stage curtain", "blinds"], ["tirai", "gorden", "korden", "tirai panggung", "kerai"], 0xa8222a, () => [
    rodX(0.02, 2.4, { at: [0, 2.4, 0], c: BRASS, role: "metal" }),
    ...[-1, 1].map((x) => panel([0.8, 2.3, 0.04], { at: [x * 0.75, 1.2, 0], role: "fabric", mech: { kind: "wave", amplitude: 0.03, rateHz: 0.25 } }, [12, 4])),
    ...[-1, 1].flatMap((x) => Array.from({ length: 5 }, (_, i) => cyl(0.03, 0.03, 2.3, { at: [x * (0.4 + i * 0.18), 1.2, 0.03], role: "fabric" }, 8))),
  ], { role: "fabric" }),
  k("toothbrush", "artifact", ["toothbrush", "toothpaste", "toothbrush and toothpaste", "hairbrush", "comb"], ["sikat gigi", "pasta gigi", "odol", "sisir", "sikat rambut"], 0x3a8fe0, () => [
    group([box([0.012, 0.008, 0.18], { at: [0, 0, 0], role: "fabric" }), box([0.012, 0.016, 0.03], { at: [0, 0.012, 0.075], c: WHITE, role: "fabric" })], { at: [-0.03, 0.006, 0] }),
    group([capsule(0.015, 0.1, { rot: [90, 0, 0], c: WHITE, role: "fabric" }), cyl(0.008, 0.008, 0.02, { at: [0, 0, 0.075], rot: [90, 0, 0], c: RED, role: "fabric" })], { at: [0.04, 0.016, 0] }),
  ], { role: "fabric" }),
  k("bathtub", "furniture", ["bathtub", "bath tub", "bath", "tub", "hot tub", "jacuzzi"], ["bak mandi", "bathtub", "bak berendam", "jacuzzi"], WHITE, () => [
    rbox([0.8, 0.55, 1.7], { at: [0, 0.35, 0], role: "stone" }, 0.12),
    box([0.66, 0.02, 1.5], { at: [0, 0.55, 0], c: WATER, role: "liquid", op: 0.7 }),
    ...[-1, 1].flatMap((x) => [-1, 1].map((z) => ball(0.05, { at: [x * 0.32, 0.04, z * 0.72], c: GOLD, role: "metal" }))),
    group([cyl(0.015, 0.015, 0.2, { at: [0, 0.1, 0], c: METAL, role: "metal" }), rodZ(0.015, 0.12, { at: [0, 0.2, 0.06], c: METAL, role: "metal" })], { at: [0, 0.62, -0.78] }),
    ...[[0.1, 0.6, 0.2], [-0.15, 0.62, -0.1], [0.05, 0.63, 0.4]].map((p) => ball(0.08, { at: p as [number, number, number], c: WHITE, role: "fabric", op: 0.85 })),
  ], { role: "stone" }),
  k("shower", "furniture", ["shower", "shower head", "shower stall", "sink", "washbasin", "basin", "tap", "faucet", "toilet"], ["pancuran mandi", "shower", "wastafel", "keran", "kran", "kloset", "toilet", "bak cuci"], METAL, () => [
    cyl(0.02, 0.02, 2.0, { at: [0, 1.0, -0.4], role: "metal" }),
    rodZ(0.015, 0.4, { at: [0, 2.0, -0.2], role: "metal" }),
    cyl(0.1, 0.06, 0.05, { at: [0, 1.97, 0.0], role: "metal" }),
    ...Array.from({ length: 10 }, (_, i) => group([cyl(0.003, 0.003, 0.5, { c: 0xcfeeff, role: "glass", op: 0.5 })], { at: [0.06 * Math.cos(rad(i * 36)), 1.6, 0.06 * Math.sin(rad(i * 36))], mech: { kind: "bob", amplitude: 0.05, rateHz: 2 + i * 0.1 } })),
    box([0.9, 0.04, 0.9], { at: [0, 0.02, 0], c: WHITE, role: "stone" }),
  ], { role: "metal" }),
  k("sewing-machine", "artifact", ["sewing machine", "loom", "spinning wheel", "typewriter", "old typewriter"], ["mesin jahit", "alat tenun", "roda pemintal", "mesin ketik"], BLACK, () => [
    rbox([0.4, 0.05, 0.22], { at: [0, 0.025, 0], c: WOOD, role: "wood" }, 0.01),
    rbox([0.08, 0.2, 0.1], { at: [0.14, 0.15, 0], role: "metal" }, 0.02),
    rbox([0.34, 0.07, 0.1], { at: [0, 0.27, 0], role: "metal" }, 0.03),
    rbox([0.07, 0.12, 0.08], { at: [-0.14, 0.2, 0], role: "metal" }, 0.02),
    group([cyl(0.002, 0.002, 0.06, { c: STEEL, role: "metal" })], { at: [-0.14, 0.1, 0], mech: { kind: "bob", amplitude: 0.01, rateHz: 3 } }),
    group([cyl(0.05, 0.05, 0.02, { rot: [0, 0, 90], c: GOLD, role: "metal" })], { at: [0.19, 0.25, 0], mech: { kind: "spin", axis: [1, 0, 0], rateHz: 1 } }),
    ...Array.from({ length: 6 }, (_, i) => box([0.06, 0.004, 0.02], { at: [-0.03 + (i % 3) * 0.03, 0.31, -0.03 + Math.floor(i / 3) * 0.06], c: GOLD, role: "metal" })),
  ], { role: "metal" }),
  k("bunsen-burner", "laboratory", ["bunsen burner", "burner", "gas burner", "spirit lamp", "alcohol burner", "hot plate", "lab burner"], ["pembakar bunsen", "pembakar spiritus", "lampu spiritus", "kompor listrik kecil"], STEEL, () => [
    cyl(0.06, 0.07, 0.02, { at: [0, 0.01, 0], c: DARK_METAL, role: "metal" }),
    cyl(0.012, 0.014, 0.15, { at: [0, 0.095, 0], role: "metal" }),
    rodX(0.006, 0.06, { at: [0.04, 0.03, 0], c: 0xe8a040, role: "fabric" }),
    group([lathe([[0, 0], [0.012, 0.02], [0.01, 0.07], [0, 0.11]], { c: 0x5a8aff, role: "emissive", glow: 2.5, op: 0.7 }, 12)], { at: [0, 0.17, 0], light: { colorHex: 0x7aa0ff, intensity: 0.8, distance: 1.5 }, mech: { kind: "swing", axis: [0, 0, 1], amplitudeDeg: 4, rateHz: 3 } }),
  ], { role: "metal" }),
  k("petri-dish", "laboratory", ["petri dish", "petri dishes", "culture dish", "watch glass", "slide", "microscope slide", "specimen"], ["cawan petri", "kaca arloji", "kaca preparat", "spesimen"], GLASS, () =>
    [[0, 0], [0.12, 0.04], [-0.05, 0.11]].map(([x, z], i) => group([
      cyl(0.045, 0.045, 0.012, { role: "glass", op: 0.4 }, 24),
      cyl(0.042, 0.042, 0.006, { at: [0, -0.002, 0], c: [0xe8d870, 0xd87a8a, 0xa8d870][i]!, role: "liquid", op: 0.8 }, 24),
      ...[[0.01, 0.01], [-0.015, 0.005], [0.005, -0.02]].map(([a, b]) => ball(0.006, { at: [a!, 0.002, b!], scale: [1, 0.4, 1], c: WHITE, role: "fabric" })),
    ], { at: [x!, 0.006, z!] })), { role: "glass" }),
  k("soccer-goal", "street", ["goal post", "goal", "soccer goal", "football goal", "basketball hoop", "basketball net", "hoop", "net goal"], ["gawang", "tiang gawang", "ring basket", "keranjang basket"], WHITE, () => [
    ...[-1.8, 1.8].map((x) => cyl(0.05, 0.05, 2.0, { at: [x, 1.0, 0], role: "metal" })),
    rodX(0.05, 3.7, { at: [0, 2.0, 0], role: "metal" }),
    ...[-1.8, 1.8].map((x) => box([0.03, 0.03, 1.2], { at: [x, 0.02, -0.6], role: "metal" })),
    ...[-1.8, 1.8].map((x) => box([0.03, 2.3, 0.03], { at: [x, 1.0, -0.6], rot: [-30, 0, 0], role: "metal" })),
    panel([3.6, 2.0, 0.01], { at: [0, 1.0, -0.62], rot: [-30, 0, 0], c: 0xe8e8ec, role: "fabric", op: 0.5, mech: { kind: "wave", amplitude: 0.02, rateHz: 0.4 } }, [8, 4]),
  ], { role: "metal" }),
  k("chicken-coop", "street", ["chicken coop", "henhouse", "hen house", "birdhouse", "bird house", "dog house", "doghouse", "kennel", "rabbit hutch", "cage", "birdcage", "bird cage"], ["kandang ayam", "rumah burung", "kandang anjing", "kandang kelinci", "sangkar", "sangkar burung", "kurungan"], 0xa8622a, () => [
    box([1.0, 0.8, 0.8], { at: [0, 0.6, 0], role: "wood" }),
    cyl(0.75, 0.75, 1.1, { at: [0, 1.0, 0], rot: [0, 0, 90], scale: [0.5, 1, 1], c: 0x5a3a2a, role: "wood" }, 3),
    box([0.3, 0.32, 0.02], { at: [0, 0.45, 0.41], c: 0x2a1a10, role: "wood" }),
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => box([0.06, 0.25, 0.06], { at: [x! * 0.45, 0.12, z! * 0.35], c: DARK_WOOD, role: "wood" })),
    box([0.15, 0.02, 0.6], { at: [0, 0.15, 0.7], rot: [25, 0, 0], c: WOOD, role: "wood" }),
  ], { role: "wood" }),
  k("lily-pad", "nature", ["lily pad", "lily pads", "water lily", "lotus leaf", "lotus pond"], ["daun teratai", "teratai", "bunga teratai", "daun lotus"], 0x4f9a3c, () =>
    [[0, 0, 0.3], [0.4, 0.2, 0.22], [-0.35, 0.25, 0.25]].map(([x, z, r], i) => group([
      cyl(r!, r!, 0.01, { role: "fabric" }, 20),
      box([r!, 0.012, 0.01], { at: [r! / 2, 0, 0], c: 0x2a6a2a, role: "fabric" }),
      ...(i === 0 ? [ball(0.06, { at: [0.05, 0.05, 0.05], scale: [1, 0.8, 1], c: PINK, role: "fabric" })] : []),
    ], { at: [x!, 0.01, z!], rot: [0, i * 70, 0], mech: { kind: "bob", amplitude: 0.01, rateHz: 0.3 + i * 0.1 } })), { role: "fabric" }),
  k("guitar-case", "artifact", ["guitar case", "violin case", "instrument case", "music case"], ["tas gitar", "kotak biola", "tas alat musik"], 0x2a2a2e, () => [
    group([
      ball(0.22, { at: [0, 0, -0.25], scale: [1, 0.25, 1.1], role: "fabric" }),
      ball(0.17, { at: [0, 0, 0.12], scale: [1, 0.25, 1.1], role: "fabric" }),
      box([0.12, 0.1, 0.45], { at: [0, 0, 0.5], role: "fabric" }),
      ring(0.05, 0.01, { at: [0.22, 0, 0], rot: [0, 0, 90], c: GREY, role: "metal" }, 180),
    ], { at: [0, 0.055, 0] }),
  ], { role: "fabric" }),
  k("toy-blocks", "artifact", ["toy blocks", "building blocks", "wooden blocks", "lego", "lego bricks", "alphabet blocks", "jenga"], ["balok mainan", "lego", "balok kayu mainan", "susun balok"], 0xd23a32, () =>
    [[0, 0.05, 0, RED], [0.11, 0.05, 0.02, BLUE], [0.05, 0.15, 0.01, YELLOW], [-0.1, 0.05, 0.08, GREEN], [0.06, 0.25, 0.0, ORANGE]].map(([x, y, z, c], i) =>
      rbox([0.1, 0.1, 0.1], { at: [x as number, y as number, z as number], rot: [0, i * 13, 0], c: c as number, role: "wood" }, 0.01)), { role: "wood" }),
  k("jump-rope", "artifact", ["jump rope", "skipping rope", "skip rope", "lasso rope"], ["tali skipping", "lompat tali", "tali lompat"], RED, () => [
    ring(0.4, 0.008, { at: [0, 0.01, 0], rot: [90, 0, 0], scale: [1, 0.6, 1], role: "fabric" }, 300),
    ...[-1, 1].map((x) => cyl(0.018, 0.018, 0.14, { at: [x * 0.38, 0.02, 0.18], rot: [90, 0, x * 20], c: YELLOW, role: "wood" })),
  ], { role: "fabric" }),
];
