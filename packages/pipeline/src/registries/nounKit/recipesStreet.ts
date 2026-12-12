import {BRASS, CREAM, DARK_METAL, DARK_WOOD, GLASS, GOLD, GREY, type KitPart, type KitRecipe, type KitVariant, LEAF, METAL,
  ORANGE, RED, STEEL, STONE, WATER, WHITE, WOOD, YELLOW,
  ball, box, cone, cyl, gem, group, lathe, panel, rbox, ring, rodX, rodZ,
} from "./dsl.js";
import { k } from "./recipesHome.js";

const rad = (d: number): number => (d * Math.PI) / 180;

/** Flags by nation (stripes from the pole outwards or top down). */
export const FLAG_DESIGNS: Record<string, { stripes: number[]; vertical?: boolean; disc?: number; words: string[] }> = {
  indonesia: { stripes: [0xd8262e, 0xf6f6f6], words: ["indonesia", "indonesian", "merah putih", "sang saka"] },
  monaco: { stripes: [0xd8262e, 0xf6f6f6], words: ["monaco"] },
  poland: { stripes: [0xf6f6f6, 0xd8262e], words: ["poland", "polish", "polandia"] },
  germany: { stripes: [0x1a1a1a, 0xd8262e, 0xf2c230], words: ["germany", "german", "jerman"] },
  netherlands: { stripes: [0xc8262e, 0xf6f6f6, 0x22408a], words: ["netherlands", "dutch", "holland", "belanda"] },
  russia: { stripes: [0xf6f6f6, 0x2050b0, 0xd8262e], words: ["russia", "russian", "rusia"] },
  austria: { stripes: [0xd8262e, 0xf6f6f6, 0xd8262e], words: ["austria", "austrian"] },
  france: { stripes: [0x2050b0, 0xf6f6f6, 0xd8262e], vertical: true, words: ["france", "french", "prancis", "perancis"] },
  italy: { stripes: [0x1f8a4a, 0xf6f6f6, 0xd8262e], vertical: true, words: ["italy", "italian", "italia"] },
  ireland: { stripes: [0x1f8a4a, 0xf6f6f6, 0xf08a2e], vertical: true, words: ["ireland", "irish", "irlandia"] },
  belgium: { stripes: [0x1a1a1a, 0xf2c230, 0xd8262e], vertical: true, words: ["belgium", "belgian", "belgia"] },
  japan: { stripes: [0xf6f6f6], disc: 0xd8262e, words: ["japan", "japanese", "jepang"] },
  bangladesh: { stripes: [0x1f6a3a], disc: 0xd8262e, words: ["bangladesh"] },
  ukraine: { stripes: [0x2a5ab0, 0xf2c230], words: ["ukraine", "ukrainian", "ukraina"] },
  white: { stripes: [0xf6f6f6], words: ["white flag", "surrender flag", "bendera putih"] },
  pirate: { stripes: [0x1a1a1a], disc: 0xf6f6f6, words: ["pirate flag", "jolly roger", "bendera bajak laut"] },
  checkered: { stripes: [0xf6f6f6, 0x1a1a1a, 0xf6f6f6, 0x1a1a1a], vertical: true, words: ["checkered flag", "racing flag", "finish flag", "bendera finis"] },
  marker: { stripes: [0xf08a2e], words: ["marker flag", "survey flag", "warning flag", "orange flag", "bendera penanda"] },
  red: { stripes: [0xd8262e], words: ["red flag", "bendera merah"] },
};

function flagCloth(v: KitVariant, w: number, h: number): KitPart[] {
  const design = FLAG_DESIGNS[v.param ?? ""] ?? { stripes: [v.main, v.accent], words: [] };
  const n = design.stripes.length;
  const wave = { kind: "wave" as const, amplitude: 0.13, rateHz: 0.9 };
  const stripes = design.stripes.map((c, i) =>
    design.vertical
      ? panel([w / n, h, 0.012], { at: [w / n / 2 + (i * w) / n, 0, 0], c, role: "fabric" }, [6, 8])
      : panel([w, h / n, 0.012], { at: [w / 2, h / 2 - h / n / 2 - (i * h) / n, 0], c, role: "fabric" }, [16, 4]),
  );
  const disc = design.disc ? [cyl(h * 0.24, h * 0.24, 0.016, { at: [w / 2, 0, 0.002], rot: [90, 0, 0], c: design.disc, role: "fabric" }, 24)] : [];
  return [group([...stripes, ...disc], { mech: wave })];
}

/** Streets, buildings, signs, flags, barriers, doors and ramps. */
export const STREET_RECIPES: KitRecipe[] = [
  k("flag", "street", ["flag", "flagpole", "flag pole", "national flag", "banner flag", "pennant", "standard", "victory flag"], ["bendera", "tiang bendera", "bendera nasional", "panji", "umbul-umbul", "bendera kemenangan"], 0xd8262e, (v) => [
    cyl(0.03, 0.04, 3.0, { at: [0, 1.5, 0], c: METAL, role: "metal" }),
    ball(0.06, { at: [0, 3.04, 0], c: GOLD, role: "metal" }),
    cyl(0.25, 0.3, 0.12, { at: [0, 0.06, 0], c: STONE, role: "stone" }),
    group(flagCloth(v, 1.2, 0.8), { at: [0.03, 2.55, 0] }),
  ], { accent: 0xf6f6f6, role: "fabric" }),
  k("hand-flag", "artifact", ["small flag", "hand flag", "marker flag", "flag on a stick", "paper flag"], ["bendera kecil", "bendera tangan", "bendera penanda", "bendera kertas"], 0xf08a2e, (v) => [
    cyl(0.008, 0.008, 0.9, { at: [0, 0.45, 0], c: v.param === "marker" ? DARK_METAL : DARK_WOOD, role: "wood" }),
    group(flagCloth(v.param ? v : { ...v, param: "marker" }, 0.3, 0.2), { at: [0.008, 0.78, 0] }),
  ], { accent: 0xf6f6f6, role: "fabric" }),
  k("signboard", "street", ["signboard", "sign board", "notice board", "shop sign", "board sign", "placard", "name board", "welcome sign", "noticeboard", "bulletin board"], ["papan nama", "papan tanda", "papan pengumuman", "plang", "papan petunjuk", "papan selamat datang", "papan informasi"], 0xf2ead8, () => [
    ...[-0.75, 0.75].map((x) => box([0.08, 1.8, 0.08], { at: [x, 0.9, 0], c: DARK_WOOD, role: "wood" })),
    box([1.7, 0.8, 0.06], { at: [0, 1.4, 0.03], c: "accent", role: "wood" }),
    box([1.56, 0.66, 0.02], { at: [0, 1.4, 0.065], role: "paper" }),
  ], { accent: DARK_WOOD, role: "paper", textPanel: { at: [0, 1.4, 0.077], size: [1.56, 0.66] } }),
  k("banner", "street", ["banner", "cloth banner", "streamer", "festival banner", "protest banner"], ["spanduk", "baliho kain", "umbul-umbul kain", "spanduk demo"], 0xd8262e, () => [
    ...[-1.3, 1.3].map((x) => cyl(0.04, 0.04, 2.6, { at: [x, 1.3, 0], c: DARK_WOOD, role: "wood" })),
    group([panel([2.5, 0.7, 0.01], { at: [1.25, 0, 0], role: "fabric" }, [20, 4])], { at: [-1.25, 2.1, 0], mech: { kind: "wave", amplitude: 0.03, rateHz: 0.7 } }),
  ], { role: "fabric" }),
  k("billboard", "street", ["billboard", "advertisement", "advertising board", "poster board", "big screen", "hoarding"], ["papan reklame", "baliho", "papan iklan", "videotron"], WHITE, () => [
    ...[-1.5, 1.5].map((x) => box([0.2, 3.0, 0.2], { at: [x, 1.5, 0], c: STEEL, role: "metal" })),
    box([4.4, 2.2, 0.15], { at: [0, 4.0, 0], c: DARK_METAL, role: "metal" }),
    box([4.2, 2.0, 0.02], { at: [0, 4.0, 0.085], role: "paper" }),
    box([4.4, 0.1, 0.6], { at: [0, 2.85, 0.3], c: DARK_METAL, role: "metal" }),
  ], { role: "paper", textPanel: { at: [0, 4.0, 0.097], size: [4.2, 2.0] } }),
  k("traffic-light", "street", ["traffic light", "traffic lights", "stop light", "stoplight", "traffic signal", "crossing light", "pedestrian light"], ["lampu lalu lintas", "lampu merah", "lampu stopan", "lampu setopan", "lampu penyeberangan"], 0x2a2c31, () => [
    cyl(0.06, 0.07, 3.0, { at: [0, 1.5, 0], c: GREY, role: "metal" }),
    rbox([0.35, 1.0, 0.3], { at: [0, 3.4, 0], role: "metal" }, 0.05),
    ...[[RED, 3.72, 2.2], [YELLOW, 3.4, 0.25], [0x3ad06a, 3.08, 0.25]].map(([c, y, g]) => cyl(0.11, 0.11, 0.04, { at: [0, y as number, 0.16], rot: [90, 0, 0], c: c as number, role: "emissive", glow: g as number })),
    ...[3.72, 3.4, 3.08].map((y) => cyl(0.14, 0.14, 0.12, { at: [0, y + 0.06, 0.2], rot: [90, 0, 0], scale: [1, 1, 1], c: "main", role: "metal" }, 12)),
  ], { role: "metal" }),
  k("railway-signal", "street", ["railway signal", "semaphore", "train signal", "rail signal", "signal post", "signal"], ["sinyal kereta", "semboyan", "tiang sinyal", "sinyal"], WHITE, () => [
    box([0.12, 4.0, 0.12], { at: [0, 2.0, 0], c: GREY, role: "metal" }),
    group([
      box([1.2, 0.18, 0.04], { at: [0.6, 0, 0], c: RED, role: "metal" }),
      box([0.12, 0.2, 0.05], { at: [1.05, 0, 0], c: WHITE, role: "metal" }),
    ], { at: [0.06, 3.6, 0.08], joint: { id: "arm_hinge", type: "revolute", axis: [0, 0, 1], min: 0, max: 0.8 } }),
    ...[[RED, 3.1], [0x3ad06a, 2.85]].map(([c, y]) => cyl(0.07, 0.07, 0.04, { at: [0, y!, 0.08], rot: [90, 0, 0], c: c!, role: "emissive", glow: 1.6 })),
    ladderParts(0.1, 2.8, -0.2),
  ].flat(), { role: "metal" }),
  k("traffic-cone", "street", ["traffic cone", "cone", "pylon", "safety cone", "road cone"], ["kerucut lalu lintas", "kerucut", "cone jalan", "kerucut pengaman"], ORANGE, () => [
    box([0.38, 0.04, 0.38], { at: [0, 0.02, 0], c: "main", role: "fabric" }),
    cone(0.15, 0.6, { at: [0, 0.34, 0], role: "fabric" }),
    ...[0.24, 0.4].map((y) => cyl(0.15 - (y - 0.04) * 0.25, 0.15 - (y - 0.1) * 0.25, 0.06, { at: [0, y, 0], c: WHITE, role: "fabric" })),
  ], { role: "fabric" }),
  k("fence", "street", ["fence", "picket fence", "railing", "wooden fence", "garden fence", "paling"], ["pagar", "pagar kayu", "pagar taman", "pagar besi", "langkan"], WHITE, () => [
    ...Array.from({ length: 9 }, (_, i) => group([box([0.1, 0.9, 0.04], { at: [0, 0.45, 0], role: "wood" }), cone(0.07, 0.1, { at: [0, 0.95, 0], rot: [0, 45, 0], role: "wood" }, 4)], { at: [-1.0 + i * 0.25, 0, 0] })),
    ...[0.25, 0.7].map((y) => box([2.2, 0.08, 0.04], { at: [0, y, -0.04], role: "wood" })),
  ], { role: "wood" }),
  k("barbed-wire", "street", ["barbed wire", "barbed wire fence", "wire fence", "razor wire", "barbed-wire", "trench wire", "chain-link fence"], ["kawat berduri", "pagar kawat", "kawat duri", "pagar kawat berduri"], 0x6b6e72, () => [
    ...[-1.2, 0, 1.2].map((x) => cyl(0.04, 0.05, 1.2, { at: [x, 0.6, 0], rot: [0, 0, (x * 4) % 7], c: DARK_WOOD, role: "wood" })),
    ...Array.from({ length: 10 }, (_, i) => ring(0.3, 0.008, { at: [-1.2 + i * 0.27, 0.65, 0], rot: [0, 90, i * 15], role: "metal" })),
    ...[0.35, 0.95].map((y) => box([2.4, 0.01, 0.01], { at: [0, y, 0], role: "metal" })),
  ], { role: "metal" }),
  k("gate", "street", ["gate", "garden gate", "farm gate", "iron gate", "wooden gate", "castle gate", "portcullis"], ["gerbang", "pintu gerbang", "pintu pagar", "gerbang besi", "gerbang kastil"], DARK_WOOD, () => [
    ...[-1.1, 1.1].map((x) => box([0.18, 2.0, 0.18], { at: [x, 1.0, 0], c: STONE, role: "stone" })),
    ...[-1.1, 1.1].map((x) => ball(0.12, { at: [x, 2.1, 0], c: STONE, role: "stone" })),
    group([
      ...[0.15, 0.75, 1.35].map((y) => box([1.0, 0.1, 0.05], { at: [0.5, y, 0], role: "wood" })),
      ...[0.05, 0.5, 0.95].map((x) => box([0.08, 1.5, 0.05], { at: [x, 0.75, 0.02], role: "wood" })),
    ], { at: [-1.0, 0.1, 0], joint: { id: "gate_left_hinge", type: "revolute", axis: [0, 1, 0], min: 0, max: 1.6 } }),
    group([
      ...[0.15, 0.75, 1.35].map((y) => box([1.0, 0.1, 0.05], { at: [-0.5, y, 0], role: "wood" })),
      ...[-0.05, -0.5, -0.95].map((x) => box([0.08, 1.5, 0.05], { at: [x, 0.75, 0.02], role: "wood" })),
    ], { at: [1.0, 0.1, 0], joint: { id: "gate_right_hinge", type: "revolute", axis: [0, -1, 0], min: 0, max: 1.6 } }),
  ], { role: "wood" }),
  k("barrier", "street", ["barrier", "boom gate", "boom barrier", "level crossing", "checkpoint", "toll gate", "parking barrier", "railroad crossing", "crossing gate", "border gate"], ["palang", "palang pintu", "portal", "palang kereta", "pos pemeriksaan", "gerbang tol", "palang parkir", "perlintasan kereta"], RED, () => [
    rbox([0.4, 1.0, 0.4], { at: [0, 0.5, 0], c: GREY, role: "metal" }, 0.04),
    group([
      ...Array.from({ length: 8 }, (_, i) => box([0.45, 0.1, 0.08], { at: [0.25 + i * 0.45, 0, 0], c: i % 2 ? WHITE : "main", role: "metal" })),
      ball(0.06, { at: [3.6, 0, 0.05], c: RED, role: "emissive", glow: 1.6 }),
    ], { at: [0.15, 0.9, 0.22], joint: { id: "barrier_hinge", type: "revolute", axis: [0, 0, 1], min: 0, max: 1.45 } }),
    cyl(0.04, 0.04, 0.9, { at: [3.7, 0.45, 0.22], c: GREY, role: "metal" }),
  ], { role: "metal" }),
  k("road-barrier", "street", ["road block", "roadblock", "road barrier", "barricade", "sawhorse", "jersey barrier", "blockade"], ["penghalang jalan", "barikade", "blokade", "pembatas jalan"], ORANGE, () => [
    ...[-0.8, 0.8].map((x) => group([box([0.06, 1.0, 0.06], { at: [0, 0, 0.2], rot: [15, 0, 0], c: GREY, role: "metal" }), box([0.06, 1.0, 0.06], { at: [0, 0, -0.2], rot: [-15, 0, 0], c: GREY, role: "metal" })], { at: [x, 0.48, 0] })),
    ...[0.55, 0.85].map((y) => group(Array.from({ length: 6 }, (_, i) => box([0.32, 0.18, 0.04], { at: [-0.8 + i * 0.32, 0, 0], c: i % 2 ? WHITE : "main", role: "metal" })), { at: [0, y, 0.0] })),
  ], { role: "metal" }),
  k("ramp", "street", ["ramp", "loading ramp", "drawbridge", "gangway", "gangplank", "slope", "wheelchair ramp", "boarding ramp"], ["ramp", "tanjakan", "jembatan angkat", "jembatan gantung kayu", "papan titian", "lereng"], STEEL, () => [
    box([2.2, 0.6, 1.2], { at: [0, 0.3, -0.6], c: GREY, role: "stone" }),
    group([
      box([2.0, 0.08, 2.4], { at: [0, 0, 1.2], role: "metal" }),
      ...Array.from({ length: 8 }, (_, i) => box([2.0, 0.02, 0.06], { at: [0, 0.05, 0.2 + i * 0.28], c: YELLOW, role: "metal" })),
      ...[-1, 1].map((s) => box([0.04, 0.12, 2.4], { at: [s * 1.0, 0.06, 1.2], c: DARK_METAL, role: "metal" })),
    ], { at: [0, 0.6, 0], rot: [14, 0, 0], joint: { id: "ramp_hinge", type: "revolute", axis: [1, 0, 0], min: -1.4, max: 0 } }),
  ], { role: "metal" }),
  k("window", "furniture", ["window", "windows", "porthole", "skylight", "shop window", "stained glass", "glass window"], ["jendela", "tingkap", "jendela kaca", "lubang jendela", "kaca patri"], DARK_WOOD, () => [
    box([1.2, 1.4, 0.1], { at: [0, 1.5, 0], role: "wood" }),
    ...[-0.28, 0.28].flatMap((x) => [1.8, 1.2].map((y) => box([0.5, 0.52, 0.02], { at: [x, y, 0.03], c: GLASS, role: "glass", op: 0.45 }))),
    box([1.3, 0.08, 0.25], { at: [0, 0.78, 0.08], role: "wood" }),
  ], { role: "wood" }),
  k("ladder", "furniture", ["ladder", "stepladder", "rope ladder", "wooden ladder", "step ladder"], ["tangga", "tangga kayu", "tangga lipat", "tangga tali", "anak tangga kayu"], WOOD, () => ladderParts(0.5, 3.0, 0), { role: "wood" }),
  k("stairs", "street", ["stairs", "staircase", "steps", "stairway", "stone steps", "temple steps"], ["anak tangga", "undakan", "tangga batu", "tangga candi", "undak-undakan"], STONE, () =>
    Array.from({ length: 6 }, (_, i) => box([1.6, 0.18, 0.32], { at: [0, 0.09 + i * 0.18, -i * 0.3], role: "stone" })), { role: "stone" }),
  k("fire-hydrant", "street", ["fire hydrant", "hydrant", "water hydrant", "fireplug"], ["hidran", "hidran kebakaran", "keran pemadam"], RED, () => [
    cyl(0.13, 0.13, 0.55, { at: [0, 0.3, 0], role: "metal" }),
    lathe([[0, 0.55], [0.14, 0.55], [0.12, 0.66], [0.06, 0.72], [0, 0.73]], { role: "metal" }),
    ...[-1, 1].map((s) => rodX(0.05, 0.12, { at: [s * 0.18, 0.4, 0], role: "metal" })),
    rodZ(0.065, 0.12, { at: [0, 0.4, 0.17], role: "metal" }),
    cyl(0.17, 0.17, 0.06, { at: [0, 0.03, 0], role: "metal" }),
  ], { role: "metal" }),
  k("mailbox", "street", ["mailbox", "postbox", "letterbox", "post box", "mail box"], ["kotak pos", "kotak surat", "bis surat"], 0xd8262e, () => [
    box([0.08, 1.0, 0.08], { at: [0, 0.5, 0], c: DARK_WOOD, role: "wood" }),
    box([0.4, 0.3, 0.55], { at: [0, 1.15, 0], role: "metal" }),
    cyl(0.2, 0.2, 0.55, { at: [0, 1.3, 0], rot: [90, 0, 0], role: "metal" }),
    group([box([0.03, 0.2, 0.05], { at: [0, 0.1, 0], c: YELLOW, role: "metal" })], { at: [0.22, 1.2, -0.1], joint: { id: "flag_hinge", type: "revolute", axis: [1, 0, 0], min: -1.5, max: 0 } }),
  ], { role: "metal" }),
  k("trash-can", "street", ["trash can", "bin", "garbage can", "dustbin", "rubbish bin", "trash bin", "waste bin", "recycling bin", "dumpster"], ["tempat sampah", "tong sampah", "bak sampah", "kotak sampah", "tempat sampah daur ulang"], 0x3f7a4a, () => [
    cyl(0.28, 0.24, 0.85, { at: [0, 0.425, 0], role: "metal" }),
    ...[0.25, 0.6].map((y) => ring(0.27, 0.012, { at: [0, y, 0], rot: [90, 0, 0], role: "metal" })),
    group([cyl(0.3, 0.3, 0.06, { role: "metal" }), box([0.14, 0.04, 0.03], { at: [0, 0.05, 0], c: DARK_METAL, role: "metal" })], { at: [0, 0.88, 0], joint: { id: "lid_hinge", type: "revolute", axis: [1, 0, 0], min: -1.6, max: 0 } }),
  ], { role: "metal" }),
  k("market-stall", "street", ["market stall", "stall", "fruit stall", "kiosk", "booth", "market stand", "vendor stall", "food stall", "street stall", "shop stand", "awning", "market awning", "canopy"], ["lapak", "kios", "warung", "gerai", "los pasar", "kedai", "lapak buah", "warung makan", "gerobak jualan"], 0xd8262e, () => [
    box([2.2, 0.9, 1.0], { at: [0, 0.45, 0], c: DARK_WOOD, role: "wood" }),
    ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => box([0.07, 2.2, 0.07], { at: [sx * 1.05, 1.1, sz * 0.45], c: DARK_WOOD, role: "wood" }))),
    ...Array.from({ length: 6 }, (_, i) => box([0.38, 0.05, 1.4], { at: [-0.95 + i * 0.38, 2.2, 0.15], rot: [-12, 0, 0], c: i % 2 ? WHITE : "main", role: "fabric" })),
    ...Array.from({ length: 10 }, (_, i) => ball(0.1, { at: [-0.8 + (i % 5) * 0.4, 0.98 + Math.floor(i / 5) * 0.08, -0.15 + Math.floor(i / 5) * 0.3], c: [RED, ORANGE, YELLOW, LEAF, 0x7c4bc0][i % 5]!, role: "fabric" })),
    ...[-0.6, 0.6].map((x) => box([0.6, 0.12, 0.4], { at: [x, 0.96, 0.25], c: 0xb98a4e, role: "wood" })),
  ], { role: "fabric" }),
  k("well", "street", ["well", "water well", "wishing well", "village well"], ["sumur", "sumur timba", "perigi"], STONE, () => [
    cyl(0.7, 0.75, 0.8, { at: [0, 0.4, 0], role: "stone" }, 16),
    cyl(0.6, 0.6, 0.82, { at: [0, 0.42, 0], c: 0x1f2a33, role: "stone" }, 16),
    ...[-0.7, 0.7].map((x) => box([0.1, 1.6, 0.1], { at: [x, 1.5, 0], c: DARK_WOOD, role: "wood" })),
    cyl(1.0, 1.0, 1.7, { at: [0, 2.4, 0], rot: [0, 0, 90], scale: [0.55, 1, 1], c: 0x8a4a2e, role: "wood" }, 3),
    group([rodX(0.06, 1.3, { c: DARK_WOOD, role: "wood" }), ring(0.08, 0.02, { at: [0.5, 0, 0], rot: [0, 90, 0], c: DARK_WOOD, role: "wood" })], { at: [0, 1.95, 0], mech: { kind: "spin", axis: [1, 0, 0], rateHz: 0.1 } }),
    cyl(0.01, 0.01, 0.6, { at: [0, 1.6, 0], c: 0xc9a66b, role: "fabric" }),
    lathe([[0, 0], [0.12, 0], [0.15, 0.2], [0, 0.2]], { at: [0, 1.15, 0], c: DARK_WOOD, role: "wood" }),
  ], { role: "stone" }),
  k("fountain", "street", ["fountain", "water fountain", "town fountain", "drinking fountain", "aqueduct fountain"], ["air mancur", "pancuran", "kolam air mancur", "pancuran air"], 0xd8cfc0, () => [
    cyl(1.4, 1.5, 0.5, { at: [0, 0.25, 0], role: "stone" }, 24),
    cyl(1.25, 1.25, 0.52, { at: [0, 0.27, 0], c: WATER, role: "liquid", op: 0.85 }, 24),
    cyl(0.15, 0.2, 1.2, { at: [0, 0.9, 0], role: "stone" }),
    lathe([[0, 1.4], [0.6, 1.45], [0.7, 1.6], [0.6, 1.6], [0, 1.5]], { role: "stone" }),
    group([lathe([[0, 0], [0.1, 0.1], [0.05, 0.5], [0, 0.6]], { c: 0xcfeeff, role: "glass", glow: 0.6, op: 0.6 })], { at: [0, 1.55, 0], mech: { kind: "bob", amplitude: 0.05, rateHz: 1.2 } }),
  ], { role: "stone" }),
  k("statue", "street", ["statue", "sculpture", "monument", "bust", "memorial", "idol", "figurine", "pharaoh statue", "sphinx"], ["patung", "monumen", "arca", "tugu peringatan", "patung dada", "sfinks", "candi kecil"], 0xc8c2b4, () => [
    box([1.0, 1.0, 1.0], { at: [0, 0.5, 0], c: 0xa8a294, role: "stone" }),
    box([1.1, 0.1, 1.1], { at: [0, 1.05, 0], c: 0xa8a294, role: "stone" }),
    cyl(0.25, 0.32, 1.2, { at: [0, 1.7, 0], role: "stone" }),
    ball(0.2, { at: [0, 2.5, 0], role: "stone" }),
    cyl(0.07, 0.07, 0.6, { at: [0.33, 2.3, 0], rot: [0, 0, -25], role: "stone" }),
    cyl(0.07, 0.07, 0.55, { at: [-0.3, 1.85, 0.05], rot: [0, 0, 10], role: "stone" }),
    cone(0.25, 0.08, { at: [0, 2.7, 0], role: "stone" }),
  ], { role: "stone" }),
  k("column", "street", ["column", "pillar", "roman column", "greek column", "colonnade", "temple pillar", "post"], ["pilar", "tiang", "kolom", "tiang batu", "tiang kuil", "tiang candi"], 0xe8e0d0, () => [
    box([0.9, 0.2, 0.9], { at: [0, 0.1, 0], role: "stone" }),
    cyl(0.35, 0.35, 0.15, { at: [0, 0.27, 0], role: "stone" }),
    cyl(0.3, 0.33, 3.2, { at: [0, 1.95, 0], role: "stone" }, 16),
    ...Array.from({ length: 12 }, (_, i) => box([0.04, 3.2, 0.04], { at: [0.31 * Math.cos(rad(i * 30)), 1.95, 0.31 * Math.sin(rad(i * 30))], c: 0xd0c8b8, role: "stone" })),
    cyl(0.42, 0.33, 0.2, { at: [0, 3.65, 0], role: "stone" }),
    box([0.95, 0.18, 0.95], { at: [0, 3.84, 0], role: "stone" }),
  ], { role: "stone" }),
  k("arch", "street", ["arch", "archway", "stone arch", "gateway", "triumphal arch", "torii", "aqueduct", "roman aqueduct", "viaduct"], ["lengkungan", "gapura", "akuaduk", "saluran air romawi", "gerbang batu", "jembatan batu"], 0xc9b490, () => [
    ...[-1.6, 0, 1.6].map((x) => box([0.6, 2.4, 0.8], { at: [x, 1.2, 0], role: "stone" })),
    ...[-0.8, 0.8].map((x) => ring(0.5, 0.2, { at: [x, 2.4, 0], scale: [1, 1, 2], role: "stone" }, 180)),
    box([3.8, 0.7, 0.8], { at: [0, 3.05, 0], role: "stone" }),
    box([3.8, 0.12, 0.5], { at: [0, 3.46, 0], c: WATER, role: "liquid", op: 0.85 }),
    ...[-1, 1].map((s) => box([3.8, 0.25, 0.12], { at: [0, 3.5, s * 0.33], role: "stone" })),
  ], { role: "stone" }),
  k("obelisk", "street", ["obelisk", "monolith", "standing stone", "menhir", "tall monument"], ["obelisk", "tugu", "menhir", "batu tegak", "monolit"], 0xd2b98a, () => [
    box([1.0, 0.3, 1.0], { at: [0, 0.15, 0], role: "stone" }),
    cyl(0.3, 0.45, 4.0, { at: [0, 2.3, 0], rot: [0, 45, 0], role: "stone" }, 4),
    cone(0.3, 0.45, { at: [0, 4.52, 0], rot: [0, 45, 0], c: GOLD, role: "metal" }, 4),
  ], { role: "stone" }),
  k("pyramid", "street", ["pyramid", "pyramids", "great pyramid", "ziggurat", "step pyramid"], ["piramida", "piramid", "zigurat", "punden berundak"], 0xd9bf8c, () => [
    cyl(2.9, 0.02, 3.0, { at: [0, 1.5, 0], rot: [0, 45, 0], role: "stone" }, 4),
    ...[0.6, 1.2, 1.8, 2.4].map((y) => cyl(2.9 * (1 - y / 3) + 0.01, 2.9 * (1 - y / 3) + 0.01, 0.02, { at: [0, y, 0], rot: [0, 45, 0], c: 0xc2a878, role: "stone" }, 4)),
  ], { role: "stone" }),
  k("gravestone", "street", ["gravestone", "tombstone", "headstone", "grave", "tomb", "cross", "memorial stone"], ["batu nisan", "nisan", "kuburan", "makam", "salib"], 0x9a9a9a, () => [
    rbox([0.6, 0.9, 0.15], { at: [0, 0.45, 0], role: "stone" }, 0.06),
    cyl(0.3, 0.3, 0.15, { at: [0, 0.9, 0], rot: [90, 0, 0], role: "stone" }),
    box([0.8, 0.1, 1.4], { at: [0, 0.05, 0.6], c: 0x7a6a52, role: "stone" }),
    box([0.04, 0.24, 0.02], { at: [0, 0.75, 0.08], c: 0x6a6a6a, role: "stone" }),
    box([0.16, 0.04, 0.02], { at: [0, 0.8, 0.08], c: 0x6a6a6a, role: "stone" }),
  ], { role: "stone" }),
  k("barn", "street", ["barn", "shed", "farmhouse", "stable", "warehouse", "hut", "shack", "cabin", "hangar", "garage", "workshop"], ["lumbung", "gudang", "kandang", "gubuk", "pondok", "kandang kuda", "garasi", "bengkel", "hanggar"], 0xa8322a, () => [
    box([4.0, 2.6, 5.0], { at: [0, 1.3, 0], role: "wood" }),
    cyl(2.9, 2.9, 5.2, { at: [0, 2.6, 0], rot: [90, 0, 0], scale: [1, 0.48, 1], c: 0x5a3a2a, role: "wood" }, 3),
    box([1.8, 2.0, 0.06], { at: [0, 1.0, 2.52], c: WHITE, role: "wood" }),
    ...[45, -45].map((r) => box([0.1, 2.6, 0.08], { at: [0, 1.0, 2.56], rot: [0, 0, r], c: WHITE, role: "wood" })),
    box([0.8, 0.8, 0.06], { at: [0, 3.0, 2.53], c: WHITE, role: "wood" }),
  ], { role: "wood" }),
  k("tower", "street", ["tower", "watchtower", "watch tower", "castle tower", "turret", "minaret", "lookout tower", "keep"], ["menara", "menara pengawas", "menara kastil", "menara masjid", "menara intai"], 0xa8a294, () => [
    cyl(1.1, 1.3, 6.0, { at: [0, 3.0, 0], role: "stone" }, 16),
    cyl(1.4, 1.4, 0.6, { at: [0, 6.3, 0], role: "stone" }, 16),
    ...Array.from({ length: 8 }, (_, i) => box([0.45, 0.5, 0.35], { at: [1.25 * Math.cos(rad(i * 45)), 6.85, 1.25 * Math.sin(rad(i * 45))], rot: [0, -i * 45, 0], role: "stone" })),
    cone(1.5, 2.0, { at: [0, 8.1, 0], c: 0x3a4a7a, role: "wood" }, 16),
    ...[2, 4].map((y) => box([0.3, 0.6, 0.1], { at: [0, y, 1.15], c: 0x1a1a1a, role: "stone" })),
  ], { role: "stone" }),
  k("water-tower", "street", ["water tower", "water tank", "railway water tower", "storage tank", "silo", "grain silo"], ["menara air", "tangki air", "toren", "silo", "tandon air"], 0x9a7a5a, () => [
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => box([0.18, 4.0, 0.18], { at: [x! * 0.9, 2.0, z! * 0.9], c: DARK_WOOD, role: "wood" })),
    ...[1.2, 2.6].map((y) => box([2.0, 0.1, 0.1], { at: [0, y, 0.9], rot: [0, 0, 20], c: DARK_WOOD, role: "wood" })),
    cyl(1.4, 1.4, 2.2, { at: [0, 5.1, 0], role: "wood" }, 20),
    ...[4.3, 5.1, 5.9].map((y) => ring(1.41, 0.04, { at: [0, y, 0], rot: [90, 0, 0], c: DARK_METAL, role: "metal" })),
    cone(1.55, 0.8, { at: [0, 6.6, 0], c: 0x5a4a3a, role: "wood" }, 20),
    group([cyl(0.12, 0.12, 1.4, { at: [0, -0.7, 0], c: DARK_METAL, role: "metal" })], { at: [1.4, 4.4, 0], rot: [0, 0, 70] }),
  ], { role: "wood" }),
  k("bench-simple", "furniture", ["stool", "wooden stool", "bar stool", "milking stool", "footstool", "ottoman"], ["bangku kecil", "dingklik", "kursi kecil", "jengkok", "kursi bar"], WOOD, () => [
    cyl(0.18, 0.18, 0.05, { at: [0, 0.5, 0], role: "wood" }),
    ...[0, 120, 240].map((a) => cyl(0.025, 0.02, 0.5, { at: [0.12 * Math.cos(rad(a)), 0.25, 0.12 * Math.sin(rad(a))], rot: [Math.sin(rad(a)) * 8, 0, -Math.cos(rad(a)) * 8], role: "wood" })),
  ], { role: "wood" }),
  k("wardrobe", "furniture", ["wardrobe", "cabinet", "cupboard", "closet", "locker", "armoire", "dresser", "chest of drawers", "drawer"], ["lemari", "lemari pakaian", "kabinet", "loker", "laci", "lemari laci", "bufet"], 0x8a5a32, () => [
    box([1.2, 2.0, 0.6], { at: [0, 1.0, 0], role: "wood" }),
    ...[-1, 1].map((s) => group([
      box([0.58, 1.8, 0.04], { at: [-s * 0.29, 0, 0.02], role: "wood" }),
      cyl(0.02, 0.02, 0.12, { at: [-s * 0.5, 0, 0.06], c: BRASS, role: "metal" }),
    ], { at: [s * 0.59, 1.02, 0.3], joint: { id: s < 0 ? "door_left_hinge" : "door_right_hinge", type: "revolute", axis: [0, -s, 0], min: 0, max: 1.6 } })),
    box([1.26, 0.08, 0.64], { at: [0, 2.04, 0], c: DARK_WOOD, role: "wood" }),
  ], { role: "wood" }),
  k("rug", "furniture", ["rug", "carpet", "mat", "doormat", "prayer mat", "persian rug", "tapestry", "blanket", "quilt", "towel", "animal skin", "animal hide", "hide", "pelt", "fur", "fur blanket", "fur rug", "bearskin"], ["karpet", "permadani", "tikar", "keset", "sajadah", "selimut", "handuk", "babut"], 0xa8322a, () => [
    box([2.0, 0.02, 1.4], { at: [0, 0.01, 0], role: "fabric" }),
    box([1.7, 0.022, 1.1], { at: [0, 0.012, 0], c: "accent", role: "fabric" }),
    cyl(0.35, 0.35, 0.024, { at: [0, 0.013, 0], c: "main", role: "fabric" }, 8),
    ...[-1, 1].map((s) => box([0.06, 0.01, 1.4], { at: [s * 1.04, 0.006, 0], c: CREAM, role: "fabric" })),
  ], { accent: 0x2a4a7a, role: "fabric" }),
  k("pillow", "furniture", ["pillow", "cushion", "pillows", "beanbag"], ["bantal", "guling", "bantal kursi", "bean bag"], 0xf2efe8, () => [
    rbox([0.6, 0.15, 0.4], { at: [0, 0.075, 0], role: "fabric" }, 0.07),
    rbox([0.5, 0.14, 0.4], { at: [0.08, 0.2, 0], rot: [0, 12, 0], c: "accent", role: "fabric" }, 0.07),
  ], { accent: 0x5a8ad0, role: "fabric" }),
  k("throne", "furniture", ["throne", "royal chair", "king's chair", "armchair"], ["singgasana", "takhta", "kursi raja", "kursi berlengan"], 0xa8222a, () => [
    box([1.0, 0.5, 0.8], { at: [0, 0.25, 0], c: GOLD, role: "metal" }),
    box([0.86, 0.12, 0.7], { at: [0, 0.55, 0.02], role: "fabric" }),
    box([1.0, 1.6, 0.14], { at: [0, 1.25, -0.36], c: GOLD, role: "metal" }),
    box([0.8, 1.3, 0.04], { at: [0, 1.2, -0.28], role: "fabric" }),
    ...[-1, 1].map((s) => box([0.12, 0.35, 0.8], { at: [s * 0.5, 0.75, 0], c: GOLD, role: "metal" })),
    ...[-1, 1].map((s) => ball(0.08, { at: [s * 0.45, 2.1, -0.36], c: GOLD, role: "metal" })),
    gem(0.08, { at: [0, 1.95, -0.28], c: 0x3a8fe0, role: "glass", glow: 0.6 }),
  ], { role: "fabric" }),
];

function ladderParts(w: number, h: number, z: number): KitPart[] {
  return [
    ...[-w / 2, w / 2].map((x) => box([0.06, h, 0.06], { at: [x, h / 2, z], rot: [-8, 0, 0], role: "wood" })),
    ...Array.from({ length: Math.floor(h / 0.3) }, (_, i) => rodX(0.022, w, { at: [0, 0.25 + i * 0.3, z - (0.25 + i * 0.3) * 0.14 + h * 0.07], role: "wood" })),
  ];
}
