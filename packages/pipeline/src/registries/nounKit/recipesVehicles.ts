import {
  BLACK, BLUE, BRASS, DARK_METAL, DARK_WOOD, GOLD, GREY, type KitPart, type KitRecipe, METAL, OLIVE, ORANGE, RED, RUBBER,
  STEEL, WHITE, WOOD, YELLOW,
  ball, box, capsule, cone, cyl, group, lathe, rbox, ring, rodX, rodZ,
} from "./dsl.js";
import { k } from "./recipesHome.js";

const rad = (d: number): number => (d * Math.PI) / 180;

/** A wheel on an x axle that turns with the distance the vehicle travels. */
function wheel(r: number, w: number, at: [number, number, number], opts: { hub?: number; spokes?: number; tire?: number; always?: number } = {}): KitPart {
  return group(
    [
      cyl(r, r, w, { rot: [0, 0, 90], c: opts.tire ?? RUBBER, role: "fabric" }, 24),
      cyl(r * 0.55, r * 0.55, w * 1.04, { rot: [0, 0, 90], c: opts.hub ?? METAL, role: "metal" }, 18),
      ...Array.from({ length: opts.spokes ?? 0 }, (_, i) => box([w * 1.06, r * 1.7, r * 0.1], { rot: [(i * 180) / (opts.spokes ?? 1), 0, 0], c: opts.hub ?? METAL, role: "metal" })),
      box([w * 1.08, r * 0.12, r * 0.12], { at: [0, r * 0.35, 0], c: DARK_METAL, role: "metal" }),
    ],
    {
      at,
      mech: opts.always
        ? { kind: "spin", axis: [1, 0, 0], rateHz: opts.always, drive: "always" }
        : { kind: "spin", axis: [1, 0, 0], rateHz: 0, drive: "travel", wheelRadiusM: r },
    },
  );
}

const glassWin = (size: [number, number, number], at: [number, number, number], rot?: [number, number, number]): KitPart =>
  box(size, { at, ...(rot ? { rot } : {}), c: 0x2a3a4a, role: "glass", op: 0.85 });

function car(o: { body: number | "main"; roof?: boolean; extra?: KitPart[] }): KitPart[] {
  return [
    rbox([1.75, 0.6, 4.1], { at: [0, 0.6, 0], c: o.body, role: "metal" }, 0.12),
    rbox([1.55, 0.55, 2.1], { at: [0, 1.15, -0.25], c: o.body, role: "metal" }, 0.14),
    glassWin([1.4, 0.42, 0.02], [0, 1.15, 0.81], [-22, 0, 0]),
    glassWin([1.4, 0.4, 0.02], [0, 1.15, -1.31], [20, 0, 0]),
    ...[-1, 1].map((s) => glassWin([0.02, 0.38, 1.8], [s * 0.78, 1.16, -0.25])),
    ...[-0.6, 0.6].map((x) => ball(0.1, { at: [x, 0.68, 2.03], scale: [1, 0.7, 0.3], c: 0xfff4c8, role: "emissive", glow: 1.2 })),
    ...[-0.65, 0.65].map((x) => box([0.25, 0.1, 0.04], { at: [x, 0.7, -2.04], c: RED, role: "emissive", glow: 0.8 })),
    box([1.8, 0.16, 0.12], { at: [0, 0.38, 2.04], c: GREY, role: "metal" }),
    box([1.8, 0.16, 0.12], { at: [0, 0.38, -2.04], c: GREY, role: "metal" }),
    ...[-1.35, 1.35].flatMap((z) => [-0.82, 0.82].map((x) => wheel(0.34, 0.24, [x, 0.34, z]))),
    ...(o.extra ?? []),
  ];
}

function truck(o: { cab: number | "main"; bed: "box" | "open" | "tank" | "canvas"; bedColor?: number }): KitPart[] {
  return [
    rbox([2.2, 1.5, 1.8], { at: [0, 1.5, 2.3], c: o.cab, role: "metal" }, 0.1),
    glassWin([1.9, 0.6, 0.02], [0, 1.85, 3.21]),
    box([2.2, 0.3, 0.3], { at: [0, 0.75, 3.1], c: GREY, role: "metal" }),
    ...[-0.75, 0.75].map((x) => ball(0.12, { at: [x, 0.95, 3.22], scale: [1, 1, 0.3], c: 0xfff4c8, role: "emissive", glow: 1.2 })),
    box([2.3, 0.2, 5.0], { at: [0, 0.75, -0.6], c: DARK_METAL, role: "metal" }),
    ...(o.bed === "box"
      ? [rbox([2.4, 2.2, 4.4], { at: [0, 1.95, -0.9], c: o.bedColor ?? WHITE, role: "metal" }, 0.06)]
      : o.bed === "tank"
        ? [capsule(1.0, 2.6, { at: [0, 1.95, -0.9], rot: [90, 0, 0], c: o.bedColor ?? STEEL, role: "metal" })]
        : o.bed === "canvas"
          ? [box([2.3, 0.6, 4.3], { at: [0, 1.15, -0.9], c: o.cab, role: "metal" }), cyl(1.15, 1.15, 4.3, { at: [0, 1.45, -0.9], rot: [90, 0, 0], scale: [1, 1, 0.75], c: o.bedColor ?? 0x6b6a4a, role: "fabric" }, 12)]
          : [box([2.3, 0.6, 4.3], { at: [0, 1.15, -0.9], c: o.bedColor ?? o.cab, role: "metal" }), box([2.1, 0.62, 4.1], { at: [0, 1.2, -0.9], c: DARK_METAL, role: "metal" })]),
    ...[2.4, -1.2, -2.5].flatMap((z) => [-1.05, 1.05].map((x) => wheel(0.5, 0.36, [x, 0.5, z]))),
  ];
}

/** Road, rail, sea, air and space vehicles. */
export const VEHICLE_RECIPES: KitRecipe[] = [
  k("car", "vehicle", ["car", "automobile", "sedan", "sports car", "family car", "hatchback", "racing car", "race car", "vintage car", "convertible"], ["mobil", "sedan", "mobil sport", "mobil balap", "oto", "mobil keluarga", "mobil antik"], 0xd23a32, () => car({ body: "main" }), { role: "metal" }),
  k("taxi", "vehicle", ["taxi", "cab", "taxicab", "yellow cab"], ["taksi", "taxi"], 0xf2c230, () =>
    car({ body: "main", extra: [box([0.5, 0.18, 0.2], { at: [0, 1.52, -0.2], c: WHITE, role: "emissive", glow: 0.6 }), box([1.76, 0.08, 4.12], { at: [0, 0.7, 0], c: BLACK, role: "metal" })] }), { role: "metal" }),
  k("police-car", "vehicle", ["police car", "patrol car", "cop car", "squad car"], ["mobil polisi", "mobil patroli"], WHITE, () =>
    car({ body: "main", extra: [box([1.76, 0.3, 2.0], { at: [0, 0.6, 0.2], c: BLUE, role: "metal" }), box([0.25, 0.12, 0.2], { at: [-0.18, 1.48, -0.25], c: RED, role: "emissive", glow: 2 }), box([0.25, 0.12, 0.2], { at: [0.18, 1.48, -0.25], c: BLUE, role: "emissive", glow: 2 })] }), { role: "metal" }),
  k("truck", "vehicle", ["truck", "lorry", "supply truck", "delivery truck", "cargo truck", "box truck", "semi truck", "freight truck"], ["truk", "truk pengangkut", "truk barang", "truk kargo", "truk logistik"], 0x3a6fd0, () => truck({ cab: "main", bed: "box" }), { role: "metal" }),
  k("army-truck", "vehicle", ["army truck", "military truck", "troop truck", "supply convoy", "convoy"], ["truk tentara", "truk militer", "konvoi"], OLIVE, () => truck({ cab: "main", bed: "canvas" }), { role: "metal" }),
  k("pickup-truck", "vehicle", ["pickup truck", "pickup", "pick-up", "ute", "storm chaser truck", "farm truck"], ["mobil bak", "pikap", "mobil pikap", "mobil bak terbuka", "truk pikap", "mobil pemburu badai"], 0x8a8f96, () => truck({ cab: "main", bed: "open" }), { role: "metal" }),
  k("tanker-truck", "vehicle", ["tanker truck", "fuel truck", "oil tanker truck", "water truck"], ["truk tangki", "mobil tangki", "truk bbm"], WHITE, () => truck({ cab: RED, bed: "tank" }), { role: "metal" }),
  k("bus", "vehicle", ["bus", "school bus", "coach bus", "city bus", "double decker", "minibus"], ["bus", "bis", "bus sekolah", "bus kota", "angkot", "minibus"], 0xf2b230, () => [
    rbox([2.5, 2.6, 10], { at: [0, 1.7, 0], role: "metal" }, 0.18),
    ...Array.from({ length: 8 }, (_, i) => [-1, 1].map((s) => glassWin([0.02, 0.9, 0.9], [s * 1.26, 2.2, -3.8 + i * 1.05]))).flat(),
    glassWin([2.2, 1.2, 0.02], [0, 2.1, 5.01]),
    box([2.52, 0.12, 10.02], { at: [0, 1.4, 0], c: BLACK, role: "metal" }),
    ...[-0.9, 0.9].map((x) => ball(0.14, { at: [x, 0.9, 5.02], scale: [1, 1, 0.3], c: 0xfff4c8, role: "emissive", glow: 1.2 })),
    ...[3.2, -3.0].flatMap((z) => [-1.15, 1.15].map((x) => wheel(0.52, 0.34, [x, 0.52, z]))),
  ], { role: "metal" }),
  k("ambulance", "vehicle", ["ambulance", "van", "minivan", "delivery van", "camper van", "camper"], ["ambulans", "mobil van", "mobil ambulans", "mobil boks", "van"], WHITE, () => [
    rbox([2.1, 2.3, 5.2], { at: [0, 1.45, -0.3], role: "metal" }, 0.14),
    rbox([2.0, 1.2, 1.2], { at: [0, 0.95, 2.6], role: "metal" }, 0.14),
    glassWin([1.8, 0.7, 0.02], [0, 1.95, 2.3], [-30, 0, 0]),
    box([0.9, 0.3, 0.02], { at: [0, 1.6, 2.32], c: WHITE, role: "metal" }),
    ...[-1, 1].map((s) => group([box([0.02, 0.6, 0.18], { c: RED, role: "metal" }), box([0.02, 0.18, 0.6], { c: RED, role: "metal" })], { at: [s * 1.06, 1.7, -0.6] })),
    box([0.8, 0.14, 0.3], { at: [0, 2.67, 1.6], c: RED, role: "emissive", glow: 2 }),
    box([2.12, 0.2, 5.22], { at: [0, 1.0, -0.3], c: "accent", role: "metal" }),
    ...[1.9, -1.8].flatMap((z) => [-0.95, 0.95].map((x) => wheel(0.4, 0.28, [x, 0.4, z]))),
  ], { accent: RED, role: "metal" }),
  k("fire-truck", "vehicle", ["fire truck", "fire engine", "firetruck", "ladder truck"], ["mobil pemadam", "mobil pemadam kebakaran", "mobil damkar", "damkar"], 0xd2302a, () => [
    ...truck({ cab: "main", bed: "open", bedColor: 0xd2302a }),
    box([0.5, 0.25, 5.5], { at: [0, 2.0, -0.6], rot: [-6, 0, 0], c: METAL, role: "metal" }),
    ...Array.from({ length: 10 }, (_, i) => box([0.5, 0.04, 0.05], { at: [0, 2.13 - i * 0.055, -3.0 + i * 0.52], c: METAL, role: "metal" })),
    box([1.6, 0.15, 0.3], { at: [0, 2.33, 2.6], c: BLUE, role: "emissive", glow: 2 }),
    ...[-0.6, 0.6].map((z) => rodZ(0.1, 0.2, { at: [1.18, 1.1, z], rot: [0, 0, 90], c: WHITE, role: "fabric" })),
  ], { role: "metal" }),
  k("tractor", "vehicle", ["tractor", "farm tractor", "bulldozer", "excavator", "digger"], ["traktor", "buldoser", "ekskavator", "bego"], 0x3f8a3a, () => [
    rbox([1.2, 1.0, 2.4], { at: [0, 1.1, 0.5], role: "metal" }, 0.1),
    box([1.3, 1.4, 1.2], { at: [0, 2.1, -0.5], c: 0x2a2c31, role: "glass", op: 0.6 }),
    box([1.4, 0.08, 1.3], { at: [0, 2.82, -0.5], role: "metal" }),
    cyl(0.07, 0.07, 0.9, { at: [0.4, 2.0, 1.3], c: DARK_METAL, role: "metal" }),
    wheel(0.85, 0.55, [-1.0, 0.85, -0.6], { hub: YELLOW }),
    wheel(0.85, 0.55, [1.0, 0.85, -0.6], { hub: YELLOW }),
    wheel(0.45, 0.3, [-0.75, 0.45, 1.4], { hub: YELLOW }),
    wheel(0.45, 0.3, [0.75, 0.45, 1.4], { hub: YELLOW }),
  ], { role: "metal" }),
  k("tank", "vehicle", ["tank", "army tank", "battle tank", "panzer", "armored vehicle", "armoured car", "tank tracks", "tracked vehicle"], ["tank", "tank tempur", "panser", "kendaraan lapis baja", "tank baja"], 0x5f6b3a, () => {
    const L = 4.4;
    const R = 0.45;
    const count = 28;
    const tread = (x: number): KitPart =>
      group(
        Array.from({ length: count }, (_, i) => box([0.62, 0.07, 0.3], { c: 0x3a3a36, role: "metal", mech: { kind: "tread", index: i, count, length: L, radius: R, speedMps: 0, drive: "travel" } })),
        { at: [x, R + 0.05, 0] },
      );
    return [
      tread(-1.45),
      tread(1.45),
      ...[-1.45, 1.45].flatMap((x) => [-2.2, -1.1, 0, 1.1, 2.2].map((z) => wheel(R - 0.06, 0.5, [x, R + 0.05, z], { tire: 0x3a3a36, hub: 0x55603a }))),
      rbox([3.0, 0.9, 6.0], { at: [0, 1.25, 0], role: "metal" }, 0.1),
      group([
        rbox([2.2, 0.8, 2.6], { role: "metal" }, 0.18),
        rodZ(0.12, 3.6, { at: [0, 0.05, 2.9], c: "main", role: "metal" }),
        cyl(0.16, 0.16, 0.4, { at: [0, 0.05, 4.6], rot: [90, 0, 0], c: DARK_METAL, role: "metal" }),
        cyl(0.35, 0.35, 0.2, { at: [0.5, 0.5, -0.4], c: "main", role: "metal" }),
      ], { at: [0, 2.1, -0.4], mech: { kind: "swing", axis: [0, 1, 0], amplitudeDeg: 10, rateHz: 0.12 } }),
    ];
  }, { role: "metal" }),
  k("jeep", "vehicle", ["jeep", "military jeep", "off-road car", "suv", "land rover", "safari car"], ["jip", "jeep", "mobil jip", "mobil offroad", "mobil safari"], OLIVE, () => [
    rbox([1.8, 0.9, 3.6], { at: [0, 0.95, 0], role: "metal" }, 0.08),
    box([1.7, 0.08, 1.6], { at: [0, 1.85, -0.6], c: 0x6b6a4a, role: "fabric" }),
    ...[-0.8, 0.8].flatMap((x) => [0.15, -1.35].map((z) => box([0.06, 0.5, 0.06], { at: [x, 1.6, z], c: DARK_METAL, role: "metal" }))),
    glassWin([1.6, 0.45, 0.03], [0, 1.65, 0.4], [-10, 0, 0]),
    wheel(0.4, 0.3, [0, 1.1, -1.85], {}),
    ...[-1.2, 1.2].flatMap((z) => [-0.92, 0.92].map((x) => wheel(0.42, 0.3, [x, 0.42, z]))),
  ], { role: "metal" }),
  k("motorcycle", "vehicle", ["motorcycle", "motorbike", "scooter", "moped", "dirt bike", "vespa", "motor scooter"], ["sepeda motor", "motor", "skuter", "vespa", "motor bebek", "ojek"], 0xd23a32, () => [
    wheel(0.33, 0.12, [0, 0.33, 0.7]),
    wheel(0.33, 0.12, [0, 0.33, -0.7]),
    rbox([0.32, 0.4, 1.0], { at: [0, 0.65, -0.05], role: "metal" }, 0.1),
    rbox([0.3, 0.12, 0.6], { at: [0, 0.92, -0.25], c: BLACK, role: "fabric" }, 0.05),
    cyl(0.03, 0.03, 0.8, { at: [0, 0.75, 0.55], rot: [-25, 0, 0], c: METAL, role: "metal" }),
    rodX(0.025, 0.7, { at: [0, 1.12, 0.38], c: BLACK, role: "metal" }),
    ball(0.1, { at: [0, 0.95, 0.66], scale: [1, 1, 0.5], c: 0xfff4c8, role: "emissive", glow: 1.2 }),
    cyl(0.05, 0.05, 0.6, { at: [0.2, 0.4, -0.35], rot: [90, 0, 0], c: METAL, role: "metal" }),
  ], { role: "metal" }),
  k("cart", "vehicle", ["cart", "handcart", "wagon", "market cart", "pushcart", "food cart", "hand cart", "trolley", "barrow", "wheelbarrow", "horse cart", "oxcart", "ox cart", "cart of goods"], ["gerobak", "kereta dorong", "gerobak dorong", "pedati", "gerobak sapi", "troli", "angkong", "gerobak kayu", "gerobak pasar"], WOOD, () => [
    box([1.2, 0.5, 1.8], { at: [0, 0.85, 0], role: "wood" }),
    box([1.1, 0.42, 1.7], { at: [0, 0.9, 0], c: DARK_WOOD, role: "wood" }),
    ...[-0.75, 0.75].map((x) => wheel(0.5, 0.1, [x, 0.5, 0.1], { spokes: 4, tire: DARK_WOOD, hub: WOOD })),
    ...[-0.4, 0.4].map((x) => box([0.07, 0.07, 1.4], { at: [x, 0.75, 1.5], c: DARK_WOOD, role: "wood" })),
    ...[0, 1, 2].map((i) => ball(0.17, { at: [-0.3 + i * 0.3, 1.18, -0.3 + (i % 2) * 0.5], c: [RED, ORANGE, 0x4f9a3c][i]!, role: "fabric" })),
    box([0.08, 0.6, 0.08], { at: [0, 0.3, -0.85], c: DARK_WOOD, role: "wood" }),
  ], { role: "wood" }),
  k("carriage", "vehicle", ["carriage", "coach", "stagecoach", "horse carriage", "horse-drawn carriage", "buggy", "rickshaw", "pedicab"], ["kereta kuda", "delman", "andong", "dokar", "becak", "kereta kencana"], 0x5a2e2a, () => [
    rbox([1.5, 1.4, 2.2], { at: [0, 1.65, 0], role: "wood" }, 0.15),
    ...[-1, 1].map((s) => glassWin([0.02, 0.5, 0.7], [s * 0.76, 1.85, 0.3])),
    box([1.6, 0.08, 2.3], { at: [0, 2.39, 0], c: BLACK, role: "wood" }),
    ...[-1, 1].map((s) => box([0.02, 0.06, 2.2], { at: [s * 0.76, 1.3, 0], c: GOLD, role: "metal" })),
    wheel(0.7, 0.1, [-0.85, 0.7, -0.75], { spokes: 6, tire: DARK_WOOD, hub: GOLD }),
    wheel(0.7, 0.1, [0.85, 0.7, -0.75], { spokes: 6, tire: DARK_WOOD, hub: GOLD }),
    wheel(0.5, 0.1, [-0.85, 0.5, 0.95], { spokes: 6, tire: DARK_WOOD, hub: GOLD }),
    wheel(0.5, 0.1, [0.85, 0.5, 0.95], { spokes: 6, tire: DARK_WOOD, hub: GOLD }),
    box([0.9, 0.08, 0.6], { at: [0, 1.6, 1.35], c: BLACK, role: "wood" }),
    ...[-0.35, 0.35].map((x) => box([0.06, 0.06, 1.8], { at: [x, 0.9, 2.2], c: DARK_WOOD, role: "wood" })),
  ], { role: "wood" }),
  k("chariot", "vehicle", ["chariot", "war chariot", "roman chariot"], ["kereta perang", "kereta tempur kuno"], GOLD, () => [
    lathe([[0.6, 0], [0.6, 0.8], [0.5, 1.0], [0.48, 1.0], [0.58, 0.8], [0.58, 0.02]], { at: [0, 0.6, 0], scale: [1, 1, 0.8], role: "metal" }, 16),
    box([1.0, 0.06, 0.9], { at: [0, 0.6, 0], c: DARK_WOOD, role: "wood" }),
    wheel(0.6, 0.1, [-0.7, 0.6, -0.1], { spokes: 4, tire: DARK_WOOD, hub: GOLD }),
    wheel(0.6, 0.1, [0.7, 0.6, -0.1], { spokes: 4, tire: DARK_WOOD, hub: GOLD }),
    box([0.08, 0.08, 2.0], { at: [0, 0.7, 1.4], c: DARK_WOOD, role: "wood" }),
  ], { role: "metal" }),
  k("steam-locomotive", "vehicle", ["steam locomotive", "steam engine", "steam train", "old locomotive", "puffing billy", "coal locomotive"], ["lokomotif uap", "kereta uap", "lokomotif batu bara", "kereta api uap"], 0x2a2c31, () => {
    const wr = 0.62;
    const driving = [-0.1, 1.35, 2.8];
    const crankR = 0.22;
    const rod = (x: number): KitPart =>
      box([0.06, 0.1, 3.2], { at: [x, wr, 1.35], c: STEEL, role: "metal", mech: { kind: "crank", plane: "yz", radius: crankR, rateHz: 0, phaseDeg: 0, drive: "travel", wheelRadiusM: wr } });
    return [
      box([2.4, 0.3, 9.0], { at: [0, 1.05, 0.4], c: RED, role: "metal" }),
      cyl(0.85, 0.85, 5.4, { at: [0, 2.0, 2.0], rot: [90, 0, 0], role: "metal" }, 24),
      cyl(0.86, 0.86, 0.08, { at: [0, 2.0, 4.7], rot: [90, 0, 0], c: BRASS, role: "metal" }, 24),
      ...[0.4, 1.8, 3.2].map((z) => ring(0.86, 0.04, { at: [0, 2.0, z], c: BRASS, role: "metal" })),
      cyl(0.32, 0.26, 1.2, { at: [0, 3.25, 4.0], role: "metal" }),
      cyl(0.42, 0.42, 0.14, { at: [0, 3.85, 4.0], role: "metal" }),
      lathe([[0, 0], [0.35, 0], [0.35, 0.25], [0, 0.45]], { at: [0, 2.85, 2.4], c: BRASS, role: "metal" }),
      rbox([2.4, 2.4, 2.2], { at: [0, 2.4, -1.6], role: "metal" }, 0.08),
      box([2.6, 0.12, 2.6], { at: [0, 3.66, -1.6], c: BLACK, role: "metal" }),
      ...[-1, 1].map((s) => glassWin([0.02, 0.6, 0.7], [s * 1.21, 2.9, -1.3])),
      cone(1.0, 0.8, { at: [0, 0.75, 5.1], rot: [70, 0, 0], scale: [1.2, 1, 0.5], c: RED, role: "metal" }, 4),
      ball(0.22, { at: [0, 2.35, 4.75], scale: [1, 1, 0.4], c: 0xfff4c8, role: "emissive", glow: 1.6 }),
      ...[-1.25, 1.25].flatMap((x) => driving.map((z) => wheel(wr, 0.16, [x, wr, z], { spokes: 6, tire: DARK_METAL, hub: RED }))),
      ...[-1.25, 1.25].flatMap((x) => [4.1, -2.9].map((z) => wheel(0.38, 0.14, [x, 0.38, z], { spokes: 4, tire: DARK_METAL, hub: RED }))),
      rod(-1.36),
      rod(1.36),
      ...[-1.38, 1.38].map((x) => cyl(0.22, 0.22, 0.9, { at: [x, 1.3, 3.8], rot: [90, 0, 0], c: DARK_METAL, role: "metal" })),
      group([ball(0.35, { c: 0xe8e8ec, role: "fabric", op: 0.7 }), ball(0.28, { at: [0.2, 0.35, -0.2], c: 0xe8e8ec, role: "fabric", op: 0.6 })], { at: [0, 4.3, 4.0], mech: { kind: "bob", amplitude: 0.15, rateHz: 0.8 } }),
    ];
  }, { role: "metal" }),
  k("maglev-train", "vehicle", ["maglev", "maglev train", "bullet train", "high-speed train", "monorail", "shinkansen", "future train", "hyperloop", "subway train", "metro train", "tram", "streetcar", "electric train"], ["kereta maglev", "kereta cepat", "kereta peluru", "monorel", "kereta masa depan", "mrt", "krl", "trem", "kereta listrik"], WHITE, () => [
    group([
      capsule(1.3, 10, { rot: [90, 0, 0], scale: [1, 1, 0.9], role: "metal" }),
      box([2.62, 0.3, 11], { at: [0, -0.3, 0], c: "accent", role: "emissive", glow: 1.2 }),
      ...Array.from({ length: 8 }, (_, i) => [-1, 1].map((s) => glassWin([0.02, 0.5, 0.9], [s * 1.28, 0.3, -4.2 + i * 1.1]))).flat(),
      glassWin([1.6, 0.6, 0.02], [0, 0.5, 6.0], [-50, 0, 0]),
    ], { at: [0, 1.7, 0], mech: { kind: "bob", amplitude: 0.03, rateHz: 0.4 } }),
    box([1.4, 0.3, 13], { at: [0, 0.15, 0], c: GREY, role: "stone" }),
  ], { accent: 0x4fc3ff, role: "metal" }),
  k("ship", "vehicle", ["ship", "steamship", "cargo ship", "ocean liner", "ferry", "warship", "battleship", "boat ship", "merchant ship", "galley", "trireme", "trading ship", "freighter"], ["kapal", "kapal laut", "kapal uap", "kapal kargo", "feri", "kapal perang", "kapal dagang", "kapal pesiar", "kapal barang"], 0x2f3a4a, () => [
    lathe([[0, 0], [1.0, 0.1], [1.6, 0.9], [1.65, 1.4], [0, 1.4]], { rot: [90, 0, 0], at: [0, 0, 0], scale: [1, 4.5, 1], c: "main", role: "metal" }, 20),
    box([3.1, 0.12, 8.0], { at: [0, 1.38, 0], c: 0xb8916a, role: "wood" }),
    box([3.32, 0.2, 9.2], { at: [0, 0.7, 0], c: RED, role: "metal" }),
    rbox([2.2, 1.3, 2.8], { at: [0, 2.1, -1.0], c: WHITE, role: "metal" }, 0.1),
    ...Array.from({ length: 5 }, (_, i) => glassWin([2.22, 0.3, 0.3], [0, 2.3, -2.1 + i * 0.55])),
    cyl(0.45, 0.5, 1.6, { at: [0, 3.4, -1.2], c: "accent", role: "metal" }),
    cyl(0.46, 0.46, 0.25, { at: [0, 4.1, -1.2], c: BLACK, role: "metal" }),
    cyl(0.07, 0.07, 3.2, { at: [0, 3.0, 2.6], c: DARK_WOOD, role: "wood" }),
    group([ball(0.5, { c: 0xdadadf, role: "fabric", op: 0.6 })], { at: [0, 4.6, -1.3], mech: { kind: "bob", amplitude: 0.2, rateHz: 0.5 } }),
  ], { accent: 0xe2b43a, role: "metal" }),
  k("submarine", "vehicle", ["submarine", "sub", "u-boat", "uboat", "submersible", "bathyscaphe"], ["kapal selam", "kapal bawah laut"], 0x3a4a5a, () => [
    capsule(1.0, 7.0, { at: [0, 1.1, 0], rot: [90, 0, 0], role: "metal" }),
    rbox([0.9, 1.3, 2.0], { at: [0, 2.6, 0.8], role: "metal" }, 0.25),
    cyl(0.06, 0.06, 1.2, { at: [0.15, 3.8, 1.2], c: DARK_METAL, role: "metal" }),
    box([0.08, 0.14, 0.3], { at: [0.15, 4.38, 1.3], c: DARK_METAL, role: "metal" }),
    ...[-1, 1].map((s) => box([1.6, 0.06, 0.5], { at: [s * 0.9, 2.4, 1.0], c: DARK_METAL, role: "metal" })),
    ...[0, 90, 180, 270].map((a) => box([0.06, 1.2, 0.8], { at: [0, 1.1, -4.2], rot: [0, 0, a], c: DARK_METAL, role: "metal" })),
    group([ball(0.12, { c: BRASS, role: "metal" }), ...[0, 120, 240].map((a) => box([0.7, 0.04, 0.2], { at: [0.35 * Math.cos(rad(a)), 0.35 * Math.sin(rad(a)), 0], rot: [25, 0, a], c: BRASS, role: "metal" }))],
      { at: [0, 1.1, -4.75], mech: { kind: "spin", axis: [0, 0, 1], rateHz: 1.2 } }),
    ...[1.5, 0.5, -0.5, -1.5].map((z) => cyl(0.14, 0.14, 0.05, { at: [1.0, 1.25, z], rot: [0, 0, 90], c: 0xf5e6a8, role: "emissive", glow: 1 })),
  ], { role: "metal" }),
  k("airplane", "vehicle", ["airplane", "plane", "aeroplane", "aircraft", "propeller plane", "biplane", "jet", "jet plane", "airliner", "fighter jet", "glider", "seaplane", "bomber", "warplane"], ["pesawat", "pesawat terbang", "kapal terbang", "pesawat jet", "pesawat tempur", "pesawat baling-baling", "pesawat layang"], WHITE, () => [
    group([
      capsule(0.55, 5.5, { rot: [90, 0, 0], role: "metal" }),
      box([9.0, 0.12, 1.4], { at: [0, -0.1, 0.4], role: "metal" }),
      box([3.2, 0.08, 0.8], { at: [0, 0.1, -2.9], role: "metal" }),
      box([0.08, 1.4, 1.0], { at: [0, 0.75, -2.9], c: "accent", role: "metal" }),
      glassWin([0.9, 0.4, 0.8], [0, 0.4, 2.2], [-20, 0, 0]),
      ...Array.from({ length: 6 }, (_, i) => [-1, 1].map((s) => cyl(0.1, 0.1, 0.02, { at: [s * 0.54, 0.15, 1.0 - i * 0.6], rot: [0, 0, 90], c: 0x2a3a4a, role: "glass" }))).flat(),
      group([ball(0.18, { scale: [1, 1, 1.5], c: "accent", role: "metal" }), ...[0, 120, 240].map((a) => box([0.16, 1.8, 0.04], { at: [0.9 * Math.cos(rad(a + 90)) * 0, 0, 0], rot: [0, 0, a], c: DARK_METAL, role: "metal" }))],
        { at: [0, 0, 3.35], mech: { kind: "spin", axis: [0, 0, 1], rateHz: 8 } }),
      ...[-1, 1].map((s) => box([0.06, 0.8, 0.06], { at: [s * 0.6, -0.7, 0.6], c: DARK_METAL, role: "metal" })),
      ...[-1, 1].map((s) => wheel(0.22, 0.14, [s * 0.6, -1.1, 0.6], { always: 0 })),
    ], { at: [0, 1.4, 0] }),
  ], { accent: RED, role: "metal" }),
  k("helicopter", "vehicle", ["helicopter", "chopper", "copter", "rescue helicopter", "news helicopter"], ["helikopter", "heli"], 0xd2402a, () => [
    ball(1.0, { at: [0, 1.4, 0.4], scale: [1, 0.95, 1.5], role: "metal" }),
    glassWin([1.4, 0.9, 0.02], [0, 1.6, 1.85], [-35, 0, 0]),
    cyl(0.25, 0.1, 3.6, { at: [0, 1.6, -2.4], rot: [-88, 0, 0], role: "metal" }),
    box([0.06, 1.0, 0.7], { at: [0, 2.0, -4.1], c: "main", role: "metal" }),
    group([box([0.06, 1.0, 0.08], { c: DARK_METAL, role: "metal" }), box([0.06, 0.08, 1.0], { c: DARK_METAL, role: "metal" })], { at: [0.12, 2.0, -4.1], mech: { kind: "spin", axis: [1, 0, 0], rateHz: 9 } }),
    cyl(0.1, 0.1, 0.5, { at: [0, 2.5, 0.3], c: DARK_METAL, role: "metal" }),
    group([...[0, 90].map((a) => box([7.0, 0.05, 0.28], { rot: [0, a, 0], c: DARK_METAL, role: "metal" }))], { at: [0, 2.8, 0.3], mech: { kind: "spin", axis: [0, 1, 0], rateHz: 5 } }),
    ...[-1, 1].map((s) => box([0.08, 0.08, 2.4], { at: [s * 0.75, 0.2, 0.3], c: DARK_METAL, role: "metal" })),
    ...[-1, 1].flatMap((s) => [-0.4, 0.9].map((z) => box([0.06, 0.5, 0.06], { at: [s * 0.7, 0.45, z], c: DARK_METAL, role: "metal" }))),
  ], { role: "metal" }),
  k("hot-air-balloon", "vehicle", ["hot air balloon", "hot-air balloon", "air balloon", "blimp", "airship", "zeppelin"], ["balon udara", "balon terbang", "kapal udara", "zeppelin"], RED, () => [
    group([
      lathe([[0, -1.9], [0.6, -1.7], [1.5, -0.6], [1.8, 0.6], [1.6, 1.4], [1.0, 1.9], [0, 2.05]], { role: "fabric" }, 16),
      ...[0, 45, 90, 135].map((a) => lathe([[0.002, -1.9], [0.62, -1.7], [1.52, -0.6], [1.82, 0.6], [1.62, 1.4], [1.02, 1.9], [0.002, 2.05]], { rot: [0, a, 0], scale: [0.12, 1, 1], c: "accent", role: "fabric" }, 6)),
      ...[-0.35, 0.35].flatMap((x) => [-0.35, 0.35].map((z) => cyl(0.01, 0.01, 1.4, { at: [x, -2.55, z], c: DARK_WOOD, role: "fabric" }))),
      box([0.9, 0.6, 0.9], { at: [0, -3.5, 0], c: 0xb98a4e, role: "wood" }),
      group([ball(0.1, { c: 0xffa53a, role: "emissive", glow: 2 })], { at: [0, -2.2, 0], light: { colorHex: 0xffa040, intensity: 1.2, distance: 3 } }),
    ], { at: [0, 3.8, 0], mech: { kind: "bob", amplitude: 0.15, rateHz: 0.15 } }),
  ], { accent: YELLOW, role: "fabric" }),
  k("balloon", "artifact", ["balloon", "balloons", "party balloon", "helium balloon"], ["balon", "balon pesta", "balon gas"], RED, () => [
    group([
      ball(0.17, { scale: [1, 1.2, 1], role: "fabric" }),
      cone(0.03, 0.04, { at: [0, -0.21, 0], rot: [180, 0, 0], role: "fabric" }),
      cyl(0.002, 0.002, 1.0, { at: [0, -0.72, 0], c: WHITE, role: "fabric" }),
    ], { at: [0, 1.25, 0], mech: { kind: "bob", amplitude: 0.05, rateHz: 0.35 } }),
    group([ball(0.15, { scale: [1, 1.2, 1], c: "accent", role: "fabric" }), cyl(0.002, 0.002, 0.9, { at: [0, -0.62, 0], c: WHITE, role: "fabric" })], { at: [0.22, 1.1, 0.06], mech: { kind: "bob", amplitude: 0.05, rateHz: 0.42 } }),
    box([0.06, 0.04, 0.06], { at: [0.1, 0.02, 0.03], c: GREY, role: "stone" }),
  ], { accent: 0x3a8fe0, role: "fabric" }),
  k("ufo", "vehicle", ["ufo", "flying saucer", "alien ship", "alien spaceship", "spaceship", "starship", "spacecraft", "space ship"], ["piring terbang", "ufo", "pesawat alien", "pesawat luar angkasa", "kapal luar angkasa"], 0xb8c0c8, () => [
    group([
      lathe([[0, -0.3], [1.0, -0.2], [1.8, 0], [1.0, 0.25], [0, 0.3]], { role: "metal" }, 32),
      ball(0.7, { at: [0, 0.3, 0], scale: [1, 0.7, 1], c: 0x8af0d8, role: "glass", op: 0.55 }),
      ...Array.from({ length: 8 }, (_, i) => ball(0.08, { at: [1.5 * Math.cos(rad(i * 45)), 0, 1.5 * Math.sin(rad(i * 45))], c: i % 2 ? YELLOW : 0x5aff8a, role: "emissive", glow: 2 })),
      cone(0.9, 1.6, { at: [0, -1.1, 0], rot: [180, 0, 0], c: 0x8af0d8, role: "emissive", glow: 0.4, op: 0.2 }),
    ], { at: [0, 2.6, 0], mech: { kind: "spin", axis: [0, 1, 0], rateHz: 0.2 } }),
  ], { role: "metal" }),
  k("skateboard", "artifact", ["skateboard", "longboard", "roller skates", "scooter board", "surfboard"], ["papan luncur", "skateboard", "papan selancar"], 0x3a8fe0, () => [
    rbox([0.22, 0.02, 0.8], { at: [0, 0.1, 0], role: "wood" }, 0.01),
    ...[-0.28, 0.28].map((z) => box([0.18, 0.03, 0.04], { at: [0, 0.075, z], c: METAL, role: "metal" })),
    ...[-0.28, 0.28].flatMap((z) => [-0.09, 0.09].map((x) => wheel(0.03, 0.03, [x, 0.03, z], { tire: YELLOW }))),
  ], { role: "wood" }),
  k("cannon", "street", ["cannon", "artillery", "field gun", "howitzer", "mortar", "catapult", "siege engine"], ["meriam", "artileri", "mortir", "ketapel raksasa", "pelontar"], 0x3a3e44, () => [
    cyl(0.18, 0.24, 2.0, { at: [0, 0.9, 0.3], rot: [80, 0, 0], role: "metal" }),
    ring(0.2, 0.04, { at: [0, 1.06, 1.25], rot: [-10, 0, 0], role: "metal" }),
    box([0.5, 0.3, 1.4], { at: [0, 0.6, -0.2], c: DARK_WOOD, role: "wood" }),
    box([0.2, 0.15, 1.6], { at: [0, 0.2, -1.2], rot: [10, 0, 0], c: DARK_WOOD, role: "wood" }),
    wheel(0.55, 0.1, [-0.45, 0.55, 0], { spokes: 6, tire: DARK_WOOD, hub: DARK_WOOD }),
    wheel(0.55, 0.1, [0.45, 0.55, 0], { spokes: 6, tire: DARK_WOOD, hub: DARK_WOOD }),
    ...[[0.7, 0.12, 0.6], [0.95, 0.12, 0.55], [0.82, 0.32, 0.58]].map((p) => ball(0.12, { at: p as [number, number, number], c: BLACK, role: "metal" })),
  ], { role: "metal" }),
  k("wheel", "artifact", ["wheel", "tire", "tyre", "wagon wheel", "bicycle wheel", "car tire", "steering wheel"], ["roda", "ban", "roda kayu", "ban mobil", "setir", "kemudi"], RUBBER, () => [
    wheel(0.45, 0.25, [0, 0.45, 0], { always: 0.25, spokes: 5 }),
  ], { role: "fabric" }),
];
