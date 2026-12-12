import {
  BLACK, BLUE, BRASS, COPPER, DARK_METAL, DARK_WOOD, GLASS, GOLD, GREEN, GREY, type KitPart, type KitRecipe, LEAF, METAL,ORANGE, PAPER, PINK, PURPLE, RED, STEEL, STONE, WATER, WHITE, WOOD, YELLOW,
  ball, box, capsule, cone, cyl, gem, group, lathe, rbox, ring, rodX, rodZ,
} from "./dsl.js";
import { k } from "./recipesHome.js";

const rad = (d: number): number => (d * Math.PI) / 180;
const around = (n: number, r: number, f: (x: number, z: number, deg: number, i: number) => KitPart): KitPart[] =>
  Array.from({ length: n }, (_, i) => {
    const deg = (i * 360) / n;
    return f(r * Math.cos(rad(deg)), r * Math.sin(rad(deg)), deg, i);
  });

/** A toothed wheel in the xy plane (axle along z), turning when `rateHz` is set. */
function gearParts(r: number, teeth: number, depth: number, rateHz: number, at: [number, number, number], c: number | "main" = "main"): KitPart {
  return group(
    [
      cyl(r, r, depth, { rot: [90, 0, 0], c, role: "metal" }, 28),
      cyl(r * 0.25, r * 0.25, depth * 1.4, { rot: [90, 0, 0], c: DARK_METAL, role: "metal" }),
      ...Array.from({ length: teeth }, (_, i) => {
        const a = (i * 360) / teeth;
        return box([r * 0.22, r * 0.2, depth], { at: [(r + r * 0.08) * Math.cos(rad(a)), (r + r * 0.08) * Math.sin(rad(a)), 0], rot: [0, 0, a], c, role: "metal" });
      }),
      ...around(4, r * 0.6, (x, z) => cyl(r * 0.14, r * 0.14, depth * 1.05, { at: [x, z, 0], rot: [90, 0, 0], c: DARK_METAL, role: "metal" })),
    ],
    { at, mech: { kind: "spin", axis: [0, 0, 1], rateHz } },
  );
}

const planet = (r: number, parts: KitPart[] = [], rateHz = 0.03): KitPart[] => [
  group([ball(r, { role: "stone" }, 32), ...parts], { at: [0, r, 0], mech: { kind: "spin", axis: [0, 1, 0], rateHz } }),
];

/** Laboratory, the body, space, machines and mechanisms. */
export const SCIENCE_RECIPES: KitRecipe[] = [
  k("magnet", "laboratory", ["magnet", "horseshoe magnet", "bar magnet", "electromagnet", "magnetic field"], ["magnet", "besi berani", "magnet batang", "magnet ladam"], RED, () => [
    ring(0.08, 0.025, { at: [0, 0.14, 0], rot: [0, 0, 0], role: "metal" }, 180),
    ...[-0.08, 0.08].map((x) => box([0.05, 0.1, 0.05], { at: [x, 0.09, 0], role: "metal" })),
    ...[-0.08, 0.08].map((x) => box([0.052, 0.04, 0.052], { at: [x, 0.02, 0], c: METAL, role: "metal" })),
  ], { role: "metal" }),
  k("magnifying-glass", "laboratory", ["magnifying glass", "magnifier", "loupe", "hand lens"], ["kaca pembesar", "lup", "suryakanta"], DARK_WOOD, () => [
    group([
      ring(0.07, 0.009, { c: BRASS, role: "metal" }),
      cyl(0.068, 0.068, 0.006, { rot: [90, 0, 0], c: GLASS, role: "glass", op: 0.35 }),
      cyl(0.012, 0.015, 0.16, { at: [0, -0.15, 0], role: "wood" }),
    ], { at: [0, 0.24, 0], rot: [0, 0, 20] }),
  ], { role: "wood" }),
  k("lens", "laboratory", ["lens", "convex lens", "concave lens", "fresnel lens", "optical lens", "glass lens", "eyepiece"], ["lensa", "lensa cembung", "lensa cekung", "lensa fresnel", "lensa optik"], GLASS, () => [
    group([
      lathe([[0, -0.02], [0.12, -0.003], [0.12, 0.003], [0, 0.02]], { rot: [90, 0, 0], role: "glass", op: 0.4 }, 32),
      ...[0.04, 0.07, 0.1].map((r) => ring(r, 0.003, { c: 0xdff4ff, role: "glass", op: 0.6 })),
      ring(0.123, 0.008, { c: BRASS, role: "metal" }),
    ], { at: [0, 0.2, 0] }),
    cyl(0.01, 0.012, 0.08, { at: [0, 0.04, 0], c: BRASS, role: "metal" }),
    cyl(0.06, 0.07, 0.015, { at: [0, 0.0075, 0], c: DARK_WOOD, role: "wood" }),
  ], { role: "glass" }),
  k("mirror", "furniture", ["mirror", "looking glass", "hand mirror", "vanity mirror", "reflector"], ["cermin", "kaca rias", "kaca", "pemantul"], 0xdfe9ef, () => [
    group([
      ball(0.22, { scale: [0.8, 1.1, 0.06], c: "accent", role: "wood" }),
      ball(0.2, { at: [0, 0, 0.006], scale: [0.8, 1.1, 0.05], role: "metal" }),
    ], { at: [0, 0.6, 0] }),
    box([0.05, 0.36, 0.04], { at: [0, 0.18, -0.03], c: "accent", role: "wood" }),
    box([0.32, 0.03, 0.2], { at: [0, 0.015, 0], c: "accent", role: "wood" }),
  ], { accent: DARK_WOOD, role: "metal" }),
  k("prism", "laboratory", ["prism", "glass prism", "triangular prism", "rainbow prism"], ["prisma", "prisma kaca"], GLASS, () => [
    cyl(0.07, 0.07, 0.16, { at: [0, 0.07, 0], rot: [0, 0, 90], role: "glass", op: 0.45 }, 3),
    ...[RED, ORANGE, YELLOW, GREEN, BLUE, PURPLE].map((c, i) => box([0.2, 0.004, 0.012], { at: [0.18, 0.05 + i * 0.006, 0.02 + i * 0.012], rot: [0, -12 - i * 2, -6], c, role: "emissive", glow: 1.2, op: 0.8 })),
  ], { role: "glass" }),
  k("thermometer", "laboratory", ["thermometer", "temperature", "mercury thermometer"], ["termometer", "suhu", "pengukur suhu"], GLASS, () => [
    box([0.06, 0.36, 0.012], { at: [0, 0.18, -0.01], c: WHITE, role: "paper" }),
    cyl(0.009, 0.009, 0.3, { at: [0, 0.19, 0], role: "glass", op: 0.5 }),
    ball(0.016, { at: [0, 0.035, 0], c: "accent", role: "liquid" }),
    cyl(0.005, 0.005, 0.18, { at: [0, 0.13, 0], c: "accent", role: "liquid" }),
    ...Array.from({ length: 8 }, (_, i) => box([0.018, 0.003, 0.002], { at: [0.02, 0.07 + i * 0.032, -0.003], c: BLACK, role: "paper" })),
  ], { accent: RED, role: "glass" }),
  k("balance-scale", "laboratory", ["scale", "scales", "balance", "weighing scale", "balance scale", "scales of justice", "kitchen scale"], ["timbangan", "neraca", "timbangan pasar", "dacin"], BRASS, () => [
    cyl(0.1, 0.12, 0.03, { at: [0, 0.015, 0], c: DARK_WOOD, role: "wood" }),
    cyl(0.012, 0.012, 0.4, { at: [0, 0.22, 0], role: "metal" }),
    group([
      box([0.5, 0.014, 0.02], { role: "metal" }),
      ...[-0.24, 0.24].map((x) => group([
        cyl(0.002, 0.002, 0.16, { at: [0, -0.08, 0], c: BLACK, role: "metal" }),
        lathe([[0, -0.17], [0.09, -0.16], [0.095, -0.15], [0, -0.165]], { role: "metal" }),
      ], { at: [x, 0, 0] })),
    ], { at: [0, 0.42, 0], mech: { kind: "swing", axis: [0, 0, 1], amplitudeDeg: 4, rateHz: 0.35 } }),
    cone(0.02, 0.05, { at: [0, 0.45, 0], role: "metal" }),
  ], { role: "metal" }),
  k("compass", "artifact", ["compass", "magnetic compass", "navigation compass", "ship compass"], ["kompas", "pedoman"], BRASS, () => [
    cyl(0.08, 0.085, 0.025, { at: [0, 0.0125, 0], role: "metal" }),
    cyl(0.07, 0.07, 0.026, { at: [0, 0.013, 0], c: WHITE, role: "paper" }),
    group([
      cone(0.012, 0.06, { at: [0, 0, 0.03], rot: [90, 0, 0], c: RED, role: "metal" }),
      cone(0.012, 0.06, { at: [0, 0, -0.03], rot: [-90, 0, 0], c: BLUE, role: "metal" }),
    ], { at: [0, 0.03, 0], mech: { kind: "swing", axis: [0, 1, 0], amplitudeDeg: 14, rateHz: 0.4 } }),
    cyl(0.072, 0.072, 0.004, { at: [0, 0.04, 0], c: GLASS, role: "glass", op: 0.25 }),
    ring(0.012, 0.004, { at: [0, 0.03, -0.09], role: "metal" }),
  ], { role: "metal" }),
  k("stethoscope", "laboratory", ["stethoscope", "doctor stethoscope"], ["stetoskop"], 0x2a2c31, () => [
    ring(0.12, 0.008, { at: [0, 0.008, 0], rot: [90, 0, 0], role: "fabric" }, 300),
    cyl(0.03, 0.03, 0.015, { at: [0.12, 0.008, 0.06], c: METAL, role: "metal" }),
    ...[-0.04, 0.04].map((x) => ball(0.01, { at: [x, 0.008, -0.13], c: METAL, role: "metal" })),
  ], { role: "fabric" }),
  k("syringe", "laboratory", ["syringe", "injection", "needle", "vaccine", "shot", "hypodermic"], ["suntikan", "jarum suntik", "vaksin", "injeksi", "suntik"], GLASS, () => [
    group([
      cyl(0.018, 0.018, 0.16, { role: "glass", op: 0.45 }),
      cyl(0.015, 0.015, 0.08, { at: [0, -0.03, 0], c: "accent", role: "liquid" }),
      cyl(0.003, 0.001, 0.07, { at: [0, -0.115, 0], c: METAL, role: "metal" }),
      cyl(0.006, 0.006, 0.12, { at: [0, 0.1, 0], c: WHITE, role: "fabric" }),
      cyl(0.03, 0.03, 0.006, { at: [0, 0.16, 0], c: WHITE, role: "fabric" }),
    ], { at: [0, 0.03, 0], rot: [0, 0, 90] }),
  ], { accent: 0x4fc3ff, role: "glass" }),
  k("pill", "laboratory", ["pill", "pills", "capsule", "medicine", "tablet pill", "drug", "antibiotic"], ["pil", "kapsul", "obat", "tablet obat", "antibiotik"], RED, () => [
    group([capsule(0.03, 0.05, { at: [0, 0.025, 0], role: "fabric" }), cyl(0.0302, 0.0302, 0.05, { at: [0, -0.025, 0], c: WHITE, role: "fabric" })], { at: [0, 0.03, 0], rot: [0, 0, 90] }),
    cyl(0.03, 0.03, 0.012, { at: [0.09, 0.006, 0.02], c: WHITE, role: "fabric" }),
  ], { role: "fabric" }),
  k("dna", "laboratory", ["dna", "double helix", "gene", "genes", "chromosome", "genome"], ["dna", "gen", "kromosom", "heliks ganda"], BLUE, () => [
    group(
      Array.from({ length: 16 }, (_, i) => {
        const y = i * 0.04;
        const a = i * 36;
        return group([
          ball(0.02, { at: [0.08, 0, 0], role: "fabric" }),
          ball(0.02, { at: [-0.08, 0, 0], c: "accent", role: "fabric" }),
          rodX(0.006, 0.16, { c: [YELLOW, GREEN, ORANGE, PINK][i % 4]!, role: "fabric" }),
        ], { at: [0, y, 0], rot: [0, a, 0] });
      }),
      { at: [0, 0.04, 0], mech: { kind: "spin", axis: [0, 1, 0], rateHz: 0.12 } },
    ),
  ], { accent: RED, role: "fabric" }),
  k("atom", "laboratory", ["atom", "nucleus", "electron", "proton", "lithium ion", "ion", "lithium", "atomic model", "particle"], ["atom", "inti atom", "elektron", "proton", "ion", "ion litium", "litium", "partikel"], RED, () => [
    group([
      ...[[0, 0, 0], [0.025, 0.01, 0], [-0.02, 0.015, 0.01], [0, -0.02, 0.02], [0.01, 0.02, -0.02], [-0.015, -0.01, -0.02]].map((p, i) => ball(0.025, { at: p as [number, number, number], c: i % 2 ? "main" : BLUE, role: "fabric" })),
      ...[0, 60, 120].map((r) => group([
        ring(0.2, 0.004, { c: "accent", role: "emissive", glow: 0.8 }),
        ball(0.018, { at: [0.2, 0, 0], c: 0x4fe0ff, role: "emissive", glow: 1.6 }),
      ], { rot: [70, r, 0], kids: undefined, mech: { kind: "spin", axis: [0, 0, 1], rateHz: 0.4 + r / 400 } })),
    ], { at: [0, 0.25, 0] }),
  ], { accent: 0x9fdcff, role: "fabric" }),
  k("molecule", "laboratory", ["molecule", "water molecule", "oxygen molecule", "co2", "carbon dioxide", "compound", "glucose"], ["molekul", "molekul air", "molekul oksigen", "karbon dioksida", "senyawa"], RED, () => [
    group([
      ball(0.07, { role: "fabric" }),
      ...[-52, 52].map((a) => group([rodX(0.012, 0.1, { at: [0.05, 0, 0], c: GREY, role: "fabric" }), ball(0.045, { at: [0.11, 0, 0], c: WHITE, role: "fabric" })], { rot: [0, 0, a - 90] })),
    ], { at: [0, 0.16, 0], mech: { kind: "spin", axis: [0, 1, 0], rateHz: 0.1 } }),
  ], { role: "fabric" }),
  k("graphite", "laboratory", ["graphite", "carbon", "pencil lead", "carbon sheet", "graphene"], ["grafit", "karbon", "isi pensil", "grafena"], 0x3c3f44, () =>
    [0, 1, 2, 3, 4].map((i) => box([0.2, 0.014, 0.14], { at: [0, 0.007 + i * 0.022, 0], rot: [0, i * 7, 0], role: "metal" })), { role: "metal" }),
  k("battery", "laboratory", ["battery", "batteries", "battery cell", "aa battery", "lithium battery", "battery cutaway", "battery pack", "car battery", "power cell"], ["baterai", "batre", "aki", "sel baterai", "baterai litium"], 0x2f8a4a, () => [
    cyl(0.07, 0.07, 0.26, { at: [0, 0.13, 0], role: "metal" }, 28),
    cyl(0.0705, 0.0705, 0.07, { at: [0, 0.225, 0], c: "accent", role: "metal" }, 28),
    cyl(0.022, 0.022, 0.025, { at: [0, 0.27, 0], c: METAL, role: "metal" }),
    box([0.04, 0.008, 0.004], { at: [0, 0.16, 0.071], c: WHITE, role: "paper" }),
    box([0.008, 0.04, 0.004], { at: [0, 0.16, 0.071], c: WHITE, role: "paper" }),
  ], { accent: BLACK, role: "metal" }),
  k("circuit-board", "laboratory", ["circuit board", "circuit", "motherboard", "chip", "microchip", "processor", "computer chip", "electronics"], ["papan sirkuit", "sirkuit", "cip", "chip", "prosesor", "elektronik"], 0x1f7a44, () => [
    box([0.3, 0.012, 0.2], { at: [0, 0.006, 0], role: "fabric" }),
    box([0.08, 0.016, 0.08], { at: [0, 0.02, 0], c: BLACK, role: "metal" }),
    ...[[-0.1, -0.05], [0.1, 0.05], [-0.1, 0.06], [0.09, -0.06]].map(([x, z]) => box([0.04, 0.014, 0.025], { at: [x!, 0.018, z!], c: 0x2a2a2e, role: "metal" })),
    ...Array.from({ length: 6 }, (_, i) => box([0.26, 0.002, 0.004], { at: [0, 0.013, -0.08 + i * 0.032], c: GOLD, role: "metal" })),
    ...[[0.12, 0.0], [-0.12, 0.0]].map(([x, z]) => cyl(0.012, 0.012, 0.03, { at: [x!, 0.027, z!], c: BLUE, role: "metal" })),
  ], { role: "fabric" }),
  k("solar-panel", "street", ["solar panel", "solar panels", "solar array", "solar cell", "solar farm"], ["panel surya", "panel tenaga surya", "sel surya", "pembangkit surya"], 0x1f3d7a, () => [
    group([
      box([1.6, 0.04, 1.0], { c: METAL, role: "metal" }),
      box([1.54, 0.045, 0.94], { role: "glass", op: 1 }),
      ...Array.from({ length: 5 }, (_, i) => box([0.006, 0.05, 0.94], { at: [-0.62 + i * 0.31, 0, 0], c: 0xb8c4d6, role: "metal" })),
      ...Array.from({ length: 3 }, (_, i) => box([1.54, 0.05, 0.006], { at: [0, 0, -0.24 + i * 0.24], c: 0xb8c4d6, role: "metal" })),
    ], { at: [0, 0.75, 0], rot: [30, 0, 0] }),
    box([0.08, 0.75, 0.08], { at: [0, 0.375, -0.1], c: STEEL, role: "metal" }),
    box([0.6, 0.04, 0.4], { at: [0, 0.02, -0.1], c: STEEL, role: "metal" }),
  ], { role: "glass" }),
  k("satellite", "vehicle", ["satellite", "space probe", "probe", "telescope satellite", "communication satellite"], ["satelit", "wahana antariksa", "satelit komunikasi"], GOLD, () => [
    group([
      box([0.6, 0.6, 0.6], { role: "metal" }),
      ...[-1, 1].map((s) => group([
        rodX(0.02, 0.4, { at: [s * 0.2, 0, 0], c: METAL, role: "metal" }),
        box([1.2, 0.02, 0.5], { at: [s * 1.0, 0, 0], c: 0x1f3d7a, role: "glass", op: 1 }),
      ], { at: [s * 0.3, 0, 0] })),
      lathe([[0, 0], [0.32, 0.08], [0.34, 0.1], [0, 0.03]], { at: [0, 0.32, 0], c: WHITE, role: "metal" }),
      cyl(0.01, 0.01, 0.25, { at: [0, 0.52, 0], c: METAL, role: "metal" }),
    ], { at: [0, 0.8, 0], mech: { kind: "bob", amplitude: 0.06, rateHz: 0.2 } }),
  ], { role: "metal" }),
  k("space-station", "vehicle", ["space station", "iss", "orbital station", "international space station", "station module"], ["stasiun luar angkasa", "stasiun antariksa", "iss"], WHITE, () => [
    group([
      rodX(0.25, 1.6, { role: "metal" }, 20),
      rodZ(0.22, 1.2, { role: "metal" }, 20),
      rodX(0.04, 4.0, { at: [0, 0.45, 0], c: METAL, role: "metal" }),
      ...[-1.7, -1.1, 1.1, 1.7].map((x) => box([0.5, 0.02, 1.6], { at: [x, 0.45, 0], c: 0x2a4a8a, role: "glass", op: 1 })),
      box([0.2, 0.2, 0.6], { at: [0, 0, 0.9], c: GOLD, role: "metal" }),
      ...[-0.8, 0.8].map((x) => cyl(0.26, 0.26, 0.1, { at: [x, 0, 0], rot: [0, 0, 90], c: GREY, role: "metal" })),
    ], { at: [0, 1.2, 0], mech: { kind: "bob", amplitude: 0.05, rateHz: 0.15 } }),
  ], { role: "metal" }),
  k("lunar-lander", "vehicle", ["lunar lander", "moon lander", "lander", "lunar module", "landing module", "eagle lander"], ["pendarat bulan", "modul bulan", "wahana pendarat"], GOLD, () => [
    box([1.4, 0.7, 1.4], { at: [0, 1.0, 0], rot: [0, 45, 0], scale: [1, 1, 1], role: "metal" }),
    cyl(0.6, 0.6, 0.8, { at: [0, 1.75, 0], c: 0xc8ccd2, role: "metal" }, 8),
    box([0.3, 0.3, 0.05], { at: [0, 1.75, 0.58], c: 0x223344, role: "glass", op: 1 }),
    ...[45, 135, 225, 315].map((a) => group([
      cyl(0.03, 0.03, 1.2, { at: [0, -0.4, 0], rot: [0, 0, 30], c: GREY, role: "metal" }),
      cyl(0.16, 0.18, 0.04, { at: [0.35, -0.95, 0], c: GREY, role: "metal" }),
    ], { at: [0.7 * Math.cos(rad(a)), 0.95, 0.7 * Math.sin(rad(a))], rot: [0, -a, 0] })),
    cone(0.25, 0.3, { at: [0, 0.55, 0], rot: [180, 0, 0], c: DARK_METAL, role: "metal" }),
  ], { role: "metal" }),
  k("rover", "vehicle", ["rover", "mars rover", "moon buggy", "lunar rover", "planetary rover", "space rover", "explorer robot"], ["rover", "kendaraan penjelajah", "penjelajah mars", "mobil bulan"], 0xd9d4c7, () => {
    const wheel = (x: number, z: number): KitPart =>
      group([cyl(0.16, 0.16, 0.12, { rot: [0, 0, 90], c: DARK_METAL, role: "metal" }), cyl(0.06, 0.06, 0.13, { rot: [0, 0, 90], c: METAL, role: "metal" })], {
        at: [x, 0.16, z],
        mech: { kind: "spin", axis: [1, 0, 0], rateHz: 0.15, drive: "always" },
      });
    return [
      box([0.9, 0.25, 1.3], { at: [0, 0.55, 0], role: "metal" }),
      box([1.0, 0.03, 1.1], { at: [0, 0.69, -0.1], c: 0x1f3d7a, role: "glass", op: 1 }),
      ...[-0.55, 0.55].flatMap((x) => [-0.5, 0, 0.5].map((z) => wheel(x, z))),
      ...[-0.55, 0.55].map((x) => box([0.06, 0.06, 1.1], { at: [x, 0.38, 0], c: GREY, role: "metal" })),
      cyl(0.03, 0.03, 0.7, { at: [0.25, 1.0, 0.45], c: GREY, role: "metal" }),
      box([0.24, 0.12, 0.12], { at: [0.25, 1.38, 0.45], c: WHITE, role: "metal" }),
      ...[-0.06, 0.06].map((x) => cyl(0.03, 0.03, 0.02, { at: [0.25 + x, 1.38, 0.52], rot: [90, 0, 0], c: BLACK, role: "glass" })),
    ];
  }, { role: "metal" }),
  k("dome", "street", ["dome", "habitat", "habitat dome", "greenhouse dome", "colony dome", "mars base", "base dome", "bubble dome"], ["kubah", "habitat", "kubah kaca", "pangkalan mars", "koloni"], GLASS, () => [
    lathe([[0, 2.2], [0.8, 2.08], [1.6, 1.6], [2.0, 0.9], [2.2, 0.15], [2.2, 0]], { role: "glass", op: 0.35 }, 32),
    ...[0, 45, 90, 135].map((a) => ring(2.18, 0.025, { at: [0, 0.1, 0], rot: [0, a, 0], c: METAL, role: "metal" }, 180)),
    cyl(2.3, 2.3, 0.2, { at: [0, 0.1, 0], c: 0xc8ccd2, role: "metal" }, 32),
    box([0.9, 1.1, 0.5], { at: [0, 0.65, 2.2], c: 0xc8ccd2, role: "metal" }),
    box([0.6, 0.9, 0.04], { at: [0, 0.6, 2.46], c: DARK_METAL, role: "metal" }),
    ...[-0.8, 0, 0.8].map((x) => cone(0.25, 0.6, { at: [x, 0.5, 0], c: LEAF, role: "fabric" })),
  ], { role: "glass" }),
  k("greenhouse", "street", ["greenhouse", "glasshouse", "hothouse", "nursery"], ["rumah kaca", "green house", "pembibitan"], GLASS, () => [
    box([2.4, 1.4, 3.0], { at: [0, 0.7, 0], role: "glass", op: 0.3 }),
    cyl(1.25, 1.25, 3.0, { at: [0, 1.4, 0], rot: [90, 0, 0], scale: [1, 1, 0.45], role: "glass", op: 0.3 }, 3),
    ...[-1.2, 1.2].flatMap((x) => [-1.5, 0, 1.5].map((z) => box([0.05, 1.4, 0.05], { at: [x, 0.7, z], c: WHITE, role: "metal" }))),
    ...[-0.6, 0.6].map((x) => box([0.6, 0.5, 2.4], { at: [x, 0.25, 0], c: 0x6b4426, role: "wood" })),
    ...[-0.6, 0.6].flatMap((x) => [-0.8, 0, 0.8].map((z) => ball(0.18, { at: [x, 0.62, z], c: LEAF, role: "fabric" }))),
  ], { role: "glass" }),
  k("igloo", "street", ["igloo", "snow house", "ice house"], ["iglo", "rumah es", "rumah salju"], 0xf3f8fc, () => [
    lathe([[0, 1.3], [0.7, 1.2], [1.2, 0.8], [1.45, 0.3], [1.5, 0]], { role: "stone" }, 28),
    ...[0.3, 0.6, 0.9].map((y) => ring(Math.sqrt(Math.max(0.01, 1.5 * 1.5 - (y / 1.3) ** 2 * 2.1)), 0.02, { at: [0, y, 0], rot: [90, 0, 0], c: 0xc9dbe8, role: "stone" })),
    cyl(0.5, 0.5, 0.9, { at: [0, 0.45, 1.3], rot: [90, 0, 0], scale: [1, 1, 1], role: "stone" }, 16),
    cyl(0.32, 0.32, 0.92, { at: [0, 0.32, 1.32], rot: [90, 0, 0], c: 0x203040, role: "stone" }, 16),
  ], { role: "stone" }),
  k("earth", "nature", ["earth", "planet earth", "the earth", "world", "blue planet"], ["bumi", "planet bumi", "dunia"], 0x2f6fd0, () =>
    planet(0.5, [
      ball(0.22, { at: [0.25, 0.18, 0.3], scale: [1, 0.8, 0.5], c: 0x4f9a3c, role: "stone" }),
      ball(0.2, { at: [-0.3, -0.05, 0.28], scale: [0.9, 1.3, 0.5], c: 0x4f9a3c, role: "stone" }),
      ball(0.18, { at: [0.1, -0.2, -0.38], scale: [1.3, 0.8, 0.6], c: 0x4f9a3c, role: "stone" }),
      ball(0.2, { at: [0, 0.4, 0], scale: [1, 0.35, 1], c: WHITE, role: "stone" }),
      ball(0.52, { c: WHITE, role: "glass", op: 0.18 }),
    ]), { role: "stone" }),
  k("moon", "nature", ["moon", "the moon", "full moon", "lunar surface", "luna"], ["bulan", "rembulan", "bulan purnama"], 0xc9c6c0, () =>
    planet(0.45, [
      ...[[0.2, 0.25, 0.32], [-0.25, 0.1, 0.33], [0.05, -0.2, 0.4], [-0.1, 0.3, -0.3], [0.3, -0.1, -0.28]].map((p) => ball(0.08, { at: p as [number, number, number], scale: [1, 1, 0.3], c: 0xa29e98, role: "stone" })),
    ], 0.01), { role: "stone" }),
  k("sun", "nature", ["sun", "the sun", "star sun", "sunlight source"], ["matahari", "sang surya", "mentari"], 0xffc23a, () => [
    group([
      ball(0.6, { role: "emissive", glow: 2.2 }, 32),
      ball(0.68, { c: 0xffe08a, role: "emissive", glow: 1.2, op: 0.35 }),
    ], { at: [0, 0.68, 0], light: { colorHex: 0xffd27a, intensity: 2.5, distance: 8 }, mech: { kind: "spin", axis: [0, 1, 0], rateHz: 0.02 } }),
  ], { role: "emissive" }),
  k("mars", "nature", ["mars", "red planet", "planet mars"], ["mars", "planet merah", "planet mars"], 0xc4562e, () =>
    planet(0.4, [ball(0.12, { at: [0, 0.36, 0], scale: [1, 0.3, 1], c: WHITE, role: "stone" }), ball(0.15, { at: [0.2, 0, 0.3], scale: [1, 0.6, 0.4], c: 0x8a3a1e, role: "stone" })]), { role: "stone" }),
  k("jupiter", "nature", ["jupiter", "gas giant", "planet jupiter", "venus", "neptune", "uranus", "mercury", "planet"], ["yupiter", "jupiter", "venus", "neptunus", "uranus", "merkurius", "planet", "planet gas"], 0xd9a46a, () =>
    planet(0.8, [
      ...[-0.45, -0.15, 0.15, 0.45].map((y, i) => ball(0.805, { at: [0, y, 0], scale: [1, 0.1, 1], c: i % 2 ? 0xb8793e : 0xe8c9a0, role: "stone" })),
      ball(0.12, { at: [0.3, -0.25, 0.68], scale: [1.4, 0.8, 0.4], c: 0xc0502e, role: "stone" }),
    ], 0.05), { role: "stone" }),
  k("saturn", "nature", ["saturn", "ringed planet", "planet saturn"], ["saturnus", "planet bercincin"], 0xe3c88a, () => [
    group([
      ball(0.55, { role: "stone" }, 32),
      ring(0.95, 0.14, { rot: [90, 0, 0], scale: [1, 1, 0.08], c: 0xcdb27a, role: "stone" }),
      ring(1.18, 0.06, { rot: [90, 0, 0], scale: [1, 1, 0.08], c: 0xa89060, role: "stone" }),
    ], { at: [0, 0.8, 0], rot: [18, 0, 12], mech: { kind: "spin", axis: [0, 1, 0], rateHz: 0.03 } }),
  ], { role: "stone" }),
  k("star-shape", "artifact", ["star", "gold star", "christmas star", "shooting star", "starfish toy"], ["bintang", "bintang emas", "bintang jatuh"], GOLD, () => [
    group([
      ball(0.06, { scale: [1, 1, 0.5], role: "metal" }),
      ...Array.from({ length: 5 }, (_, i) => cone(0.05, 0.14, { at: [0.08 * Math.sin(rad(i * 72)), 0.08 * Math.cos(rad(i * 72)), 0], rot: [0, 0, -i * 72], scale: [1, 1, 0.45], role: "metal" })),
    ], { at: [0, 0.2, 0], mech: { kind: "spin", axis: [0, 1, 0], rateHz: 0.15 } }),
  ], { role: "metal" }),
  k("asteroid", "nature", ["asteroid", "meteorite", "moon rock", "space rock", "lunar rock"], ["asteroid", "batu meteor", "batu bulan", "meteorit"], 0x6e6862, () => [
    gem(0.3, { at: [0, 0.27, 0], scale: [1.2, 0.9, 1], role: "stone" }, "icosa"),
    gem(0.12, { at: [0.25, 0.42, 0.1], role: "stone" }, "dodeca"),
    gem(0.1, { at: [-0.25, 0.2, 0.2], role: "stone" }, "dodeca"),
  ], { role: "stone" }),
  k("radar-dish", "street", ["radar", "radar dish", "satellite dish", "antenna dish", "weather radar", "radio telescope", "dish antenna", "sonar"], ["radar", "parabola", "antena parabola", "piringan radar", "sonar"], WHITE, () => [
    box([0.4, 0.6, 0.4], { at: [0, 0.3, 0], c: GREY, role: "metal" }),
    group([
      group([
        lathe([[0, -0.1], [0.4, 0.02], [0.6, 0.18], [0.62, 0.2], [0, -0.08]], { rot: [-60, 0, 0], role: "metal" }, 28),
        cyl(0.015, 0.015, 0.5, { at: [0, 0.15, 0.2], rot: [30, 0, 0], c: GREY, role: "metal" }),
      ], { at: [0, 0.3, 0] }),
    ], { at: [0, 0.6, 0], mech: { kind: "spin", axis: [0, 1, 0], rateHz: 0.08 } }),
  ], { role: "metal" }),
  k("antenna-tower", "street", ["antenna", "radio tower", "transmitter tower", "cell tower", "radio mast", "aerial", "telegraph pole", "power pole", "utility pole", "antenna tower", "radio antenna", "communication tower"], ["antena", "menara pemancar", "menara bts", "tiang listrik", "tiang telepon"], 0xb8c0c8, () => [
    ...[[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]].map(([x, z]) => cyl(0.03, 0.03, 4.0, { at: [x! * 0.6, 2.0, z! * 0.6], rot: [z! * 4, 0, -x! * 4], role: "metal" })),
    ...[0.6, 1.4, 2.2, 3.0].map((y) => box([0.5 - y * 0.08, 0.03, 0.5 - y * 0.08], { at: [0, y, 0], role: "metal" })),
    cyl(0.015, 0.015, 1.0, { at: [0, 4.4, 0], role: "metal" }),
    ball(0.06, { at: [0, 4.92, 0], c: RED, role: "emissive", glow: 2 }),
  ], { role: "metal" }),
  k("anemometer", "street", ["anemometer", "wind gauge", "weather station", "wind meter"], ["anemometer", "pengukur angin", "stasiun cuaca"], WHITE, () => [
    cyl(0.02, 0.025, 1.2, { at: [0, 0.6, 0], c: GREY, role: "metal" }),
    group(
      around(3, 0.18, (x, z, deg) => group([rodX(0.006, 0.18, { at: [-0.09, 0, 0], c: GREY, role: "metal" }), lathe([[0, -0.03], [0.04, -0.01], [0.045, 0.02], [0, -0.01]], { rot: [0, 0, 90], role: "metal" })], { at: [x, 0, z], rot: [0, -deg, 0] })),
      { at: [0, 1.22, 0], mech: { kind: "spin", axis: [0, 1, 0], rateHz: 1.2 } },
    ),
  ], { role: "metal" }),
  k("windsock", "street", ["windsock", "wind sock", "wind cone", "wind vane", "weathervane", "weather vane"], ["kantong angin", "penunjuk arah angin", "baling-baling cuaca"], ORANGE, () => [
    cyl(0.025, 0.03, 2.0, { at: [0, 1.0, 0], c: GREY, role: "metal" }),
    group([
      ring(0.12, 0.012, { rot: [0, 90, 0], c: GREY, role: "metal" }),
      group(
        [0, 1, 2, 3].map((i) => cyl(0.12 - i * 0.022, 0.12 - (i + 1) * 0.022, 0.18, { at: [0.09 + i * 0.18, 0, 0], rot: [0, 0, 90], c: i % 2 ? WHITE : "main", role: "fabric" })),
        { mech: { kind: "swing", axis: [0, 1, 0], amplitudeDeg: 10, rateHz: 0.5 } },
      ),
    ], { at: [0, 1.95, 0] }),
  ], { role: "fabric" }),
  k("robot", "artifact", ["robot", "android", "robot chef", "droid", "humanoid robot", "kitchen robot", "cyborg", "automaton", "mech"], ["robot", "android", "robot koki", "robot dapur", "manusia mesin"], 0xc8d2dc, () => [
    rbox([0.44, 0.5, 0.3], { at: [0, 0.75, 0], role: "metal" }, 0.06),
    box([0.24, 0.16, 0.02], { at: [0, 0.8, 0.155], c: 0x1f3d5a, role: "glass" }),
    ...[[-0.06, 0.82], [0.0, 0.78], [0.06, 0.84]].map(([x, y]) => ball(0.015, { at: [x!, y!, 0.168], c: [0x5aff8a, YELLOW, 0x5ac8ff][Math.round((x! + 0.06) / 0.06)]!, role: "emissive", glow: 1.5 })),
    group([
      rbox([0.3, 0.24, 0.26], { role: "metal" }, 0.06),
      box([0.24, 0.08, 0.02], { at: [0, 0.01, 0.13], c: 0x10161e, role: "glass" }),
      ...[-0.06, 0.06].map((x) => ball(0.026, { at: [x, 0.01, 0.14], c: 0x5ad8ff, role: "emissive", glow: 2 })),
      cyl(0.008, 0.008, 0.12, { at: [0, 0.18, 0], c: GREY, role: "metal" }),
      ball(0.025, { at: [0, 0.25, 0], c: RED, role: "emissive", glow: 1.6 }),
    ], { at: [0, 1.17, 0], mech: { kind: "swing", axis: [0, 1, 0], amplitudeDeg: 12, rateHz: 0.25 } }),
    ...[-1, 1].map((s) => group([
      capsule(0.05, 0.3, { at: [0, -0.18, 0], role: "metal" }),
      ball(0.06, { at: [0, -0.38, 0], c: DARK_METAL, role: "metal" }),
    ], { at: [s * 0.28, 0.95, 0], rot: [0, 0, s * 10], mech: { kind: "swing", axis: [1, 0, 0], amplitudeDeg: 14, rateHz: 0.5 } })),
    box([0.34, 0.1, 0.24], { at: [0, 0.46, 0], c: DARK_METAL, role: "metal" }),
    ...[-0.12, 0.12].map((x) => group([cyl(0.1, 0.1, 0.08, { rot: [0, 0, 90], c: DARK_METAL, role: "metal" })], { at: [x, 0.1, 0] })),
    box([0.08, 0.3, 0.08], { at: [0, 0.3, 0], c: GREY, role: "metal" }),
  ], { role: "metal" }),
  k("drone", "vehicle", ["drone", "quadcopter", "uav", "camera drone"], ["drone", "pesawat nirawak", "drone kamera"], 0x2a2c31, () => [
    group([
      rbox([0.22, 0.08, 0.22], { role: "metal" }, 0.03),
      ...[45, 135, 225, 315].map((a) => group([
        rodX(0.012, 0.22, { at: [0.11, 0, 0], c: DARK_METAL, role: "metal" }),
        cyl(0.025, 0.025, 0.05, { at: [0.22, 0.03, 0], c: DARK_METAL, role: "metal" }),
        group([box([0.2, 0.004, 0.025], { c: GREY, role: "metal" })], { at: [0.22, 0.06, 0], mech: { kind: "spin", axis: [0, 1, 0], rateHz: 9 } }),
      ], { rot: [0, a, 0] })),
      ball(0.03, { at: [0, -0.06, 0.08], c: BLACK, role: "glass" }),
      ball(0.012, { at: [0, 0.03, 0.11], c: RED, role: "emissive", glow: 2 }),
    ], { at: [0, 0.6, 0], mech: { kind: "bob", amplitude: 0.05, rateHz: 0.5 } }),
  ], { role: "metal" }),
  k("engine", "laboratory", ["engine", "car engine", "motor engine", "combustion engine", "diesel engine", "steam engine block", "electric motor", "generator", "turbine engine"], ["mesin", "mesin mobil", "motor listrik", "generator", "mesin diesel", "mesin uap"], 0x6b7480, () => [
    box([0.8, 0.5, 0.5], { at: [0, 0.35, 0], role: "metal" }),
    ...[-0.27, -0.09, 0.09, 0.27].map((x) => cyl(0.08, 0.08, 0.22, { at: [x, 0.71, 0], c: STEEL, role: "metal" })),
    box([0.84, 0.08, 0.3], { at: [0, 0.84, 0], c: RED, role: "metal" }),
    group([cyl(0.14, 0.14, 0.05, { rot: [0, 0, 90], c: DARK_METAL, role: "metal" }), box([0.055, 0.26, 0.03], { c: GREY, role: "metal" })], { at: [0.43, 0.3, 0], mech: { kind: "spin", axis: [1, 0, 0], rateHz: 2 } }),
    box([0.6, 0.12, 0.44], { at: [0, 0.06, 0], c: DARK_METAL, role: "metal" }),
    ...[-0.2, 0.2].map((x) => cyl(0.03, 0.03, 0.3, { at: [x, 0.5, 0.32], rot: [90, 0, 0], c: COPPER, role: "metal" })),
  ], { role: "metal" }),
  k("piston", "laboratory", ["piston", "engine cylinder", "cylinder", "crankshaft", "connecting rod", "combustion chamber"], ["piston", "silinder", "poros engkol", "ruang bakar", "batang piston"], STEEL, () => [
    cyl(0.13, 0.13, 0.5, { at: [0, 0.65, 0], c: GLASS, role: "glass", op: 0.25 }),
    cyl(0.14, 0.14, 0.04, { at: [0, 0.92, 0], c: DARK_METAL, role: "metal" }),
    cyl(0.012, 0.012, 0.08, { at: [0, 0.97, 0], c: 0xd9d9d9, role: "metal" }),
    group([
      cyl(0.12, 0.12, 0.14, { role: "metal" }),
      ...[0.03, -0.01].map((y) => ring(0.121, 0.005, { at: [0, y, 0], rot: [90, 0, 0], c: DARK_METAL, role: "metal" })),
      box([0.04, 0.32, 0.03], { at: [0, -0.2, 0], c: GREY, role: "metal" }),
    ], { at: [0, 0.58, 0], mech: { kind: "bob", amplitude: 0.09, rateHz: 0.8 } }),
    group([
      box([0.06, 0.18, 0.06], { at: [0, 0.06, 0], c: DARK_METAL, role: "metal" }),
      cyl(0.11, 0.11, 0.05, { rot: [90, 0, 0], c: DARK_METAL, role: "metal" }),
    ], { at: [0, 0.18, 0], mech: { kind: "spin", axis: [0, 0, 1], rateHz: 0.8 } }),
    box([0.5, 0.04, 0.3], { at: [0, 0.02, 0], c: DARK_METAL, role: "metal" }),
    group([ball(0.05, { c: 0xffa53a, role: "emissive", glow: 2, op: 0.7 })], { at: [0, 0.86, 0], mech: { kind: "bob", amplitude: 0.02, rateHz: 0.8 } }),
  ], { role: "metal" }),
  k("spark-plug", "laboratory", ["spark plug", "sparkplug", "igniter", "ignition"], ["busi", "pemantik api", "pengapian"], WHITE, () => [
    cyl(0.012, 0.012, 0.05, { at: [0, 0.025, 0], c: STEEL, role: "metal" }),
    cyl(0.028, 0.028, 0.03, { at: [0, 0.065, 0], c: STEEL, role: "metal" }, 6),
    cyl(0.018, 0.022, 0.12, { at: [0, 0.14, 0], role: "stone" }),
    cyl(0.006, 0.006, 0.03, { at: [0, 0.215, 0], c: STEEL, role: "metal" }),
    ball(0.006, { at: [0, 0.0, 0], c: 0x8ad0ff, role: "emissive", glow: 2.5 }),
  ], { role: "stone" }),
  k("gear", "laboratory", ["gear", "cog", "gearwheel", "gears", "cogwheel", "clockwork", "gearbox", "sprocket", "mechanism"], ["roda gigi", "gir", "gigi roda", "jarum jam mesin", "mekanisme"], BRASS, () => [
    gearParts(0.22, 14, 0.06, 0.12, [0, 0.24, 0]),
    gearParts(0.13, 9, 0.06, -0.12 * (14 / 9), [0.38, 0.24, 0], STEEL),
    box([0.75, 0.04, 0.2], { at: [0.18, 0.02, 0], c: DARK_WOOD, role: "wood" }),
  ], { role: "metal" }),
  k("pulley", "laboratory", ["pulley", "block and tackle", "winch", "crane hook", "hoist"], ["katrol", "takal", "derek", "kerekan"], DARK_WOOD, () => [
    box([0.7, 0.06, 0.06], { at: [0, 1.4, 0], role: "wood" }),
    group([cyl(0.12, 0.12, 0.05, { rot: [90, 0, 0], c: BRASS, role: "metal" }), ring(0.12, 0.012, { c: 0xc9a66b, role: "fabric" })], { at: [0, 1.24, 0], mech: { kind: "spin", axis: [0, 0, 1], rateHz: 0.2 } }),
    cyl(0.008, 0.008, 1.0, { at: [-0.12, 0.74, 0], c: 0xc9a66b, role: "fabric" }),
    cyl(0.008, 0.008, 0.6, { at: [0.12, 0.94, 0], c: 0xc9a66b, role: "fabric" }),
    box([0.22, 0.22, 0.22], { at: [0.12, 0.54, 0], c: STONE, role: "stone" }),
    ...[-0.33, 0.33].map((x) => box([0.06, 1.4, 0.06], { at: [x, 0.7, 0], role: "wood" })),
  ], { role: "wood" }),
  k("lever", "laboratory", ["lever", "seesaw", "fulcrum", "teeter-totter", "see-saw"], ["tuas", "pengungkit", "jungkat-jungkit", "jungkat jungkit", "titik tumpu"], WOOD, () => [
    cyl(0.18, 0.2, 0.3, { at: [0, 0.15, 0], c: RED, role: "metal" }, 3),
    group([
      box([2.4, 0.06, 0.3], { role: "wood" }),
      ...[-1.1, 1.1].map((x) => box([0.06, 0.2, 0.06], { at: [x, 0.12, 0], c: DARK_METAL, role: "metal" })),
    ], { at: [0, 0.33, 0], mech: { kind: "swing", axis: [0, 0, 1], amplitudeDeg: 12, rateHz: 0.3 } }),
  ], { role: "wood" }),
  k("spring", "laboratory", ["spring", "coil", "coil spring", "slinky"], ["pegas", "per", "kumparan", "per spiral"], STEEL, () =>
    Array.from({ length: 10 }, (_, i) => ring(0.07, 0.008, { at: [0, 0.02 + i * 0.03, 0], rot: [84, 0, 0], role: "metal" })), { role: "metal" }),
  k("pendulum", "laboratory", ["pendulum", "newton's cradle", "swinging pendulum", "foucault pendulum", "metronome"], ["bandul", "pendulum", "ayunan bandul", "metronom"], BRASS, () => [
    box([0.6, 0.04, 0.2], { at: [0, 0.02, 0], c: DARK_WOOD, role: "wood" }),
    ...[-0.26, 0.26].map((x) => box([0.04, 0.8, 0.04], { at: [x, 0.42, 0], c: DARK_WOOD, role: "wood" })),
    box([0.56, 0.04, 0.04], { at: [0, 0.82, 0], c: DARK_WOOD, role: "wood" }),
    group([cyl(0.003, 0.003, 0.6, { at: [0, -0.3, 0], c: GREY, role: "metal" }), ball(0.06, { at: [0, -0.62, 0], role: "metal" })], { at: [0, 0.8, 0], mech: { kind: "swing", axis: [0, 0, 1], amplitudeDeg: 28, rateHz: 0.6 } }),
  ], { role: "metal" }),
  k("padlock", "artifact", ["padlock", "lock", "pin tumbler lock", "door lock", "cylinder lock", "combination lock", "deadbolt", "keyhole"], ["gembok", "kunci gembok", "kunci pintu", "lubang kunci", "slot kunci"], BRASS, () => [
    rbox([0.12, 0.1, 0.045], { at: [0, 0.05, 0], role: "metal" }, 0.015),
    ring(0.04, 0.009, { at: [0, 0.1, 0], c: STEEL, role: "metal" }, 180),
    ...[-0.04, 0.04].map((x) => cyl(0.009, 0.009, 0.02, { at: [x, 0.105, 0], c: STEEL, role: "metal" })),
    cyl(0.009, 0.009, 0.005, { at: [0, 0.055, 0.024], rot: [90, 0, 0], c: BLACK, role: "metal" }),
    box([0.006, 0.02, 0.005], { at: [0, 0.042, 0.024], c: BLACK, role: "metal" }),
  ], { role: "metal" }),
  k("key", "artifact", ["key", "door key", "golden key", "skeleton key", "car key", "keys", "key ring", "keyring", "keychain", "bunch of keys"], ["kunci", "anak kunci", "kunci emas", "kunci mobil", "gantungan kunci", "serenceng kunci"], GOLD, () => [
    group([
      ring(0.025, 0.007, { role: "metal" }),
      rodX(0.006, 0.12, { at: [0.085, 0, 0], role: "metal" }),
      box([0.012, 0.025, 0.004], { at: [0.13, -0.014, 0], role: "metal" }),
      box([0.012, 0.018, 0.004], { at: [0.11, -0.012, 0], role: "metal" }),
    ], { at: [-0.05, 0.005, 0], rot: [-90, 0, 0] }),
  ], { role: "metal" }),
  k("printing-press", "furniture", ["printing press", "press", "gutenberg press", "printing machine", "printer", "letterpress"], ["mesin cetak", "alat cetak", "percetakan", "printer"], DARK_WOOD, () => [
    ...[-0.5, 0.5].map((x) => box([0.12, 1.8, 0.12], { at: [x, 0.9, 0], role: "wood" })),
    box([1.12, 0.14, 0.2], { at: [0, 1.75, 0], role: "wood" }),
    box([1.12, 0.12, 0.6], { at: [0, 0.7, 0], role: "wood" }),
    group([
      cyl(0.04, 0.04, 0.5, { at: [0, 0.25, 0], c: DARK_METAL, role: "metal" }),
      box([0.6, 0.06, 0.4], { c: 0x5a3a22, role: "wood" }),
      rodX(0.02, 0.8, { at: [0, 0.42, 0], c: DARK_METAL, role: "metal" }),
    ], { at: [0, 1.05, 0], mech: { kind: "bob", amplitude: 0.05, rateHz: 0.35 } }),
    box([0.5, 0.01, 0.36], { at: [0, 0.77, 0], c: PAPER, role: "paper" }),
    box([1.4, 0.06, 0.4], { at: [0, 0.03, 0], role: "wood" }),
  ], { role: "wood" }),
  k("metal-type", "artifact", ["metal type", "movable type", "type block", "letter block", "letter blocks", "type", "typewriter"], ["huruf cetak", "huruf timah", "balok huruf", "mesin ketik"], 0x7d8790, () => [
    box([0.3, 0.03, 0.18], { at: [0, 0.015, 0], c: DARK_WOOD, role: "wood" }),
    ...Array.from({ length: 15 }, (_, i) => box([0.03, 0.04 + (i % 3) * 0.003, 0.03], { at: [-0.1 + (i % 5) * 0.05, 0.05, -0.05 + Math.floor(i / 5) * 0.05], role: "metal" })),
  ], { role: "metal" }),
  k("periscope", "vehicle", ["periscope", "submarine periscope", "viewing tube"], ["periskop", "teropong kapal selam"], 0x4a5058, () => [
    cyl(0.06, 0.06, 1.2, { at: [0, 0.6, 0], role: "metal" }),
    box([0.14, 0.18, 0.22], { at: [0, 1.25, 0.06], role: "metal" }),
    box([0.1, 0.1, 0.02], { at: [0, 1.25, 0.175], c: 0x223344, role: "glass" }),
    ...[-0.12, 0.12].map((x) => rodX(0.02, 0.14, { at: [x, 0.3, 0], c: BLACK, role: "metal" })),
  ], { role: "metal" }),
  k("torpedo", "vehicle", ["torpedo", "missile", "rocket missile", "warhead", "projectile", "bomb"], ["torpedo", "rudal", "peluru kendali", "bom", "proyektil"], 0x6e7680, () => [
    group([
      capsule(0.12, 1.4, { rot: [90, 0, 0], role: "metal" }),
      cyl(0.121, 0.121, 0.3, { at: [0, 0, 0.6], rot: [90, 0, 0], c: "accent", role: "metal" }),
      ...[0, 90, 180, 270].map((a) => box([0.3, 0.012, 0.18], { at: [0, 0, -0.75], rot: [0, 0, a], c: DARK_METAL, role: "metal" })),
      group([...[0, 120, 240].map((a) => box([0.2, 0.01, 0.04], { rot: [0, 0, a], c: BRASS, role: "metal" }))], { at: [0, 0, -0.86], mech: { kind: "spin", axis: [0, 0, 1], rateHz: 4 } }),
    ], { at: [0, 0.2, 0] }),
  ], { accent: RED, role: "metal" }),
  k("propeller", "vehicle", ["propeller", "screw propeller", "ship propeller", "boat propeller", "rotor blade", "impeller"], ["baling-baling", "propeler", "baling baling", "kipas kapal"], BRASS, () => [
    cyl(0.04, 0.04, 0.6, { at: [0, 0.55, -0.3], rot: [90, 0, 0], c: STEEL, role: "metal" }),
    group([
      ball(0.08, { scale: [1, 1, 1.3], role: "metal" }),
      ...[0, 120, 240].map((a) => box([0.42, 0.02, 0.16], { at: [0.22 * Math.cos(rad(a)), 0.22 * Math.sin(rad(a)), 0], rot: [25, 0, a], role: "metal" })),
    ], { at: [0, 0.55, 0.02], mech: { kind: "spin", axis: [0, 0, 1], rateHz: 1.5 } }),
    box([0.2, 0.5, 0.2], { at: [0, 0.25, -0.5], c: DARK_METAL, role: "metal" }),
  ], { role: "metal" }),
  k("fan", "artifact", ["fan", "electric fan", "desk fan", "ceiling fan", "standing fan", "cooling fan", "ventilator"], ["kipas", "kipas angin", "kipas meja", "kipas langit-langit", "ventilasi"], WHITE, () => [
    cyl(0.16, 0.18, 0.04, { at: [0, 0.02, 0], c: "accent", role: "metal" }),
    cyl(0.02, 0.02, 0.9, { at: [0, 0.47, 0], c: GREY, role: "metal" }),
    box([0.14, 0.14, 0.2], { at: [0, 0.95, -0.06], c: "accent", role: "metal" }),
    ring(0.25, 0.008, { at: [0, 0.95, 0.06], c: GREY, role: "metal" }),
    ...[-30, 30, 90].map((a) => ring(0.25, 0.004, { at: [0, 0.95, 0.06], rot: [0, a, 0], scale: [1, 1, 0.25], c: GREY, role: "metal" })),
    group([
      ball(0.04, { scale: [1, 1, 0.8], c: "accent", role: "metal" }),
      ...[0, 120, 240].map((a) => ball(0.1, { at: [0.12 * Math.cos(rad(a)), 0.12 * Math.sin(rad(a)), 0], rot: [0, 0, a], scale: [1.2, 0.6, 0.08], role: "metal" })),
    ], { at: [0, 0.95, 0.06], mech: { kind: "spin", axis: [0, 0, 1], rateHz: 4 } }),
  ], { accent: 0x5aa8d8, role: "metal" }),
  k("windmill", "street", ["windmill", "dutch windmill", "grain mill", "mill", "flour mill"], ["kincir angin", "penggilingan", "kincir"], 0xe6dccb, () => [
    cyl(0.9, 1.3, 4.0, { at: [0, 2.0, 0], role: "stone" }, 8),
    cone(1.05, 1.0, { at: [0, 4.5, 0], c: 0x8a4a2e, role: "wood" }, 8),
    box([0.6, 1.0, 0.1], { at: [0, 0.5, 1.22], c: DARK_WOOD, role: "wood" }),
    group([
      ball(0.18, { c: DARK_WOOD, role: "wood" }),
      ...[0, 90, 180, 270].map((a) => group([
        box([0.08, 2.2, 0.06], { at: [0, 1.15, 0], c: DARK_WOOD, role: "wood" }),
        box([0.5, 1.8, 0.03], { at: [0.27, 1.25, -0.01], c: 0xf2efe8, role: "fabric" }),
      ], { rot: [0, 0, a] })),
    ], { at: [0, 4.0, 1.05], mech: { kind: "spin", axis: [0, 0, 1], rateHz: 0.15 } }),
  ], { role: "stone" }),
  k("wind-turbine", "street", ["wind turbine", "turbine", "wind generator", "wind farm", "wind power"], ["turbin angin", "turbin", "pembangkit listrik tenaga angin", "kincir listrik"], WHITE, () => [
    cyl(0.12, 0.22, 6.0, { at: [0, 3.0, 0], role: "metal" }),
    capsule(0.18, 0.5, { at: [0, 6.1, -0.1], rot: [90, 0, 0], role: "metal" }),
    group([
      ball(0.16, { scale: [1, 1, 1.4], role: "metal" }),
      ...[0, 120, 240].map((a) => group([box([0.24, 2.6, 0.05], { at: [0, 1.4, 0], scale: [1, 1, 1], role: "metal" })], { rot: [0, 0, a] })),
    ], { at: [0, 6.1, 0.35], mech: { kind: "spin", axis: [0, 0, 1], rateHz: 0.25 } }),
  ], { role: "metal" }),
  k("water-wheel", "street", ["water wheel", "waterwheel", "mill wheel", "paddle wheel", "noria"], ["kincir air", "roda air", "kincir sawah"], WOOD, () => [
    ...[-0.4, 0.4].map((x) => box([0.12, 1.4, 0.2], { at: [x, 0.7, 0], c: DARK_WOOD, role: "wood" })),
    group([
      ...[-0.25, 0.25].map((x) => ring(1.0, 0.05, { at: [x, 0, 0], rot: [0, 90, 0], role: "wood" })),
      cyl(0.12, 0.12, 0.7, { rot: [0, 0, 90], c: DARK_WOOD, role: "wood" }),
      ...Array.from({ length: 10 }, (_, i) => group([box([0.55, 0.05, 0.24], { at: [0, 1.02, 0], role: "wood" }), box([0.05, 1.0, 0.05], { at: [0, 0.5, 0], c: DARK_WOOD, role: "wood" })], { rot: [i * 36, 0, 0] })),
    ], { at: [0, 1.35, 0], mech: { kind: "spin", axis: [1, 0, 0], rateHz: -0.12 } }),
    box([0.4, 0.08, 1.8], { at: [0, 2.5, -0.9], c: DARK_WOOD, role: "wood" }),
    box([0.36, 0.02, 1.8], { at: [0, 2.55, -0.9], c: WATER, role: "liquid", op: 0.8 }),
  ], { role: "wood" }),
  k("clock-tower", "street", ["clock tower", "big ben", "bell tower", "town clock", "clocktower"], ["menara jam", "jam gadang", "menara lonceng"], 0xc9b89a, () => [
    box([1.4, 5.0, 1.4], { at: [0, 2.5, 0], role: "stone" }),
    box([1.6, 0.2, 1.6], { at: [0, 5.1, 0], c: 0xa8987a, role: "stone" }),
    cyl(1.1, 0.01, 1.6, { at: [0, 6.0, 0], rot: [0, 45, 0], c: 0x3a5a4a, role: "metal" }, 4),
    ...[0, 90, 180, 270].map((a) => group([
      cyl(0.5, 0.5, 0.06, { rot: [90, 0, 0], c: WHITE, role: "paper" }),
      ring(0.5, 0.04, { c: GOLD, role: "metal" }),
      group([box([0.05, 0.4, 0.02], { at: [0, 0.18, 0], c: BLACK, role: "metal" })], { at: [0, 0, 0.04], mech: { kind: "spin", axis: [0, 0, -1], rateHz: 0.04 } }),
      group([box([0.07, 0.28, 0.02], { at: [0, 0.12, 0], c: BLACK, role: "metal" })], { at: [0, 0, 0.05], mech: { kind: "spin", axis: [0, 0, -1], rateHz: 0.004 } }),
    ], { at: [0.72 * Math.sin(rad(a)), 4.2, 0.72 * Math.cos(rad(a))], rot: [0, a, 0] })),
    box([0.5, 0.9, 0.1], { at: [0, 0.45, 0.71], c: DARK_WOOD, role: "wood" }),
  ], { role: "stone" }),
];
