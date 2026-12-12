import {
  BLACK, BRASS, BROWN, CREAM, DARK_METAL, DARK_WOOD, GREY, type KitRecipe, LEAF, METAL, ORANGE, RED, SAND, STEEL,
  STONE, WATER, WHITE, WOOD, YELLOW,
  ball, box, capsule, cone, cyl, gem, group, lathe, panel, rbox, ring, rodX, rodZ,
} from "./dsl.js";
import { k } from "./recipesHome.js";
import { beast } from "./recipesNature.js";

const LIGHT_TAN = 0xd9b47a;
const rad = (d: number): number => (d * Math.PI) / 180;

/** Small insects, places, weather and things that the first benchmark showed were missing. */
export const EXTRA_RECIPES: KitRecipe[] = [
  k("ant", "nature", ["ant", "ants", "queen ant", "worker ant", "termite", "termites", "army ant"], ["semut", "ratu semut", "semut pekerja", "rayap", "semut merah"], 0x3a2418, () => [
    ball(0.035, { at: [0, 0.05, 0.08], role: "fabric" }),
    ball(0.03, { at: [0, 0.05, 0.02], scale: [0.9, 0.9, 1.2], role: "fabric" }),
    ball(0.05, { at: [0, 0.055, -0.07], scale: [0.9, 0.85, 1.3], role: "fabric" }),
    ...[-1, 1].map((s) => cyl(0.002, 0.002, 0.07, { at: [s * 0.02, 0.1, 0.13], rot: [40, 0, s * 25], role: "fabric" })),
    ...[-1, 1].flatMap((s) => [-0.03, 0.02, 0.07].map((z, i) => group([cyl(0.003, 0.003, 0.08, { at: [0, -0.03, 0], role: "fabric" })], { at: [s * 0.03, 0.05, z - 0.02], rot: [0, 0, s * 55], mech: { kind: "swing", axis: [1, 0, 0], amplitudeDeg: 14, rateHz: 2.4 + i * 0.1 } }))),
  ], { role: "fabric" }),
  k("beetle", "nature", ["beetle", "ladybug", "ladybird", "bug", "scarab", "stag beetle", "cockroach"], ["kumbang", "kepik", "kumbang tanduk", "kecoak", "kutu"], 0xd23a32, () => [
    ball(0.06, { at: [0, 0.05, 0], scale: [1, 0.7, 1.2], role: "fabric" }),
    box([0.004, 0.045, 0.14], { at: [0, 0.075, 0], c: BLACK, role: "fabric" }),
    ...[[0.025, 0.08, 0.02], [-0.03, 0.08, -0.03], [0.03, 0.07, -0.04], [-0.025, 0.075, 0.03]].map((p) => ball(0.012, { at: p as [number, number, number], scale: [1, 0.4, 1], c: BLACK, role: "fabric" })),
    ball(0.03, { at: [0, 0.04, 0.075], c: BLACK, role: "fabric" }),
    ...[-1, 1].flatMap((s) => [-0.03, 0, 0.03].map((z) => cyl(0.003, 0.003, 0.06, { at: [s * 0.055, 0.02, z], rot: [0, 0, s * 60], c: BLACK, role: "fabric" }))),
  ], { role: "fabric" }),
  k("spider", "nature", ["spider", "tarantula", "spider web", "cobweb", "web"], ["laba-laba", "tarantula", "sarang laba-laba", "jaring laba-laba"], 0x2a2420, () => [
    ball(0.05, { at: [0, 0.07, -0.03], scale: [1, 0.85, 1.2], role: "fabric" }),
    ball(0.03, { at: [0, 0.06, 0.04], role: "fabric" }),
    ...[-1, 1].flatMap((s) => [-45, -15, 15, 45].map((a, i) => group([
      cyl(0.004, 0.004, 0.08, { at: [s * 0.03, 0.03, 0], rot: [0, 0, s * -50], role: "fabric" }),
      cyl(0.003, 0.003, 0.08, { at: [s * 0.075, -0.02, 0], rot: [0, 0, s * 30], role: "fabric" }),
    ], { at: [s * 0.02, 0.06, 0.03], rot: [0, a, 0], mech: { kind: "swing", axis: [1, 0, 0], amplitudeDeg: 8, rateHz: 1.5 + i * 0.1 } }))),
  ], { role: "fabric" }),
  k("squirrel", "nature", ["squirrel", "chipmunk", "red squirrel", "raccoon", "meerkat", "otter"], ["tupai", "bajing", "rakun", "meerkat", "berang-berang"], 0xb0602a, () => [
    ...beast({ body: [0.12, 0.14, 0.22], legH: 0.05, legR: 0.018, head: 0.11, coat: "main", belly: CREAM, snout: 0.02, ears: "up" }),
    group([
      ball(0.08, { at: [0, 0.1, -0.03], scale: [0.7, 1.6, 0.7], c: "main", role: "fabric" }),
      ball(0.06, { at: [0, 0.22, 0.02], scale: [0.7, 0.9, 0.9], c: "main", role: "fabric" }),
    ], { at: [0, 0.1, -0.12], mech: { kind: "swing", axis: [0, 0, 1], amplitudeDeg: 10, rateHz: 1.1 } }),
  ], { role: "fabric" }),
  k("pumpkin", "artifact", ["pumpkin", "pumpkins", "squash", "gourd", "jack-o-lantern", "jack o lantern"], ["labu", "labu kuning", "labu parang", "waluh"], 0xe2802a, () => [
    ...Array.from({ length: 8 }, (_, i) => ball(0.15, { at: [0.07 * Math.cos(rad(i * 45)), 0.15, 0.07 * Math.sin(rad(i * 45))], scale: [0.65, 0.85, 0.65], role: "fabric" })),
    cyl(0.018, 0.025, 0.08, { at: [0, 0.31, 0], rot: [0, 0, 10], c: 0x5a6a2a, role: "wood" }),
    ball(0.05, { at: [0.08, 0.3, 0], scale: [1.3, 0.15, 0.8], c: LEAF, role: "fabric" }),
  ], { role: "fabric" }),
  k("bubbles", "nature", ["bubble", "bubbles", "soap bubble", "soap bubbles", "air bubbles", "foam", "fizz"], ["gelembung", "gelembung sabun", "gelembung udara", "busa", "buih"], 0xcfeeff, () =>
    [[0, 0.5, 0, 0.12], [0.18, 0.75, 0.05, 0.08], [-0.14, 0.85, -0.04, 0.07], [0.05, 1.05, 0.06, 0.05], [-0.06, 0.3, 0.08, 0.05], [0.12, 0.4, -0.1, 0.04]].map(([x, y, z, r], i) =>
      group([ball(r!, { role: "glass", op: 0.35, glow: 0.3 }, 16), ball(r! * 0.25, { at: [r! * 0.45, r! * 0.45, r! * 0.6], c: WHITE, role: "emissive", glow: 1.2, op: 0.8 })],
        { at: [x!, y!, z!], mech: { kind: "bob", amplitude: 0.05 + i * 0.01, rateHz: 0.3 + i * 0.07 } })), { role: "glass" }),
  k("lock-pins", "laboratory", ["metal pins", "lock pins", "pins", "pin tumbler", "tumblers", "pin", "nails and pins"], ["pin kunci", "pin logam", "jarum pentul"], BRASS, () =>
    Array.from({ length: 5 }, (_, i) => group([
      cyl(0.008, 0.008, 0.05 + (i % 3) * 0.015, { at: [0, 0.03, 0], role: "metal" }, 12),
      cyl(0.008, 0.008, 0.03, { at: [0, 0.085 + (i % 3) * 0.008, 0], c: STEEL, role: "metal" }, 12),
      capsule(0.003, 0.03, { at: [0, 0.14, 0], c: GREY, role: "metal" }),
    ], { at: [-0.06 + i * 0.03, 0, 0], mech: { kind: "bob", amplitude: 0.006, rateHz: 0.5 + i * 0.1 } })), { role: "metal" }),
  k("safe", "furniture", ["safe", "strongbox", "vault", "vault door", "bank vault", "safe box", "lockbox"], ["brankas", "lemari besi", "kotak besi", "pintu brankas"], 0x3a4a3e, () => [
    rbox([0.6, 0.7, 0.6], { at: [0, 0.35, 0], role: "metal" }, 0.04),
    group([
      box([0.5, 0.6, 0.04], { at: [0.25, 0, 0], role: "metal" }),
      group([cyl(0.07, 0.07, 0.03, { rot: [90, 0, 0], c: METAL, role: "metal" }), box([0.01, 0.05, 0.01], { at: [0, 0.045, 0.02], c: WHITE, role: "metal" })], { at: [0.25, 0.08, 0.035], mech: { kind: "swing", axis: [0, 0, 1], amplitudeDeg: 60, rateHz: 0.2 } }),
      rodX(0.012, 0.12, { at: [0.25, -0.12, 0.05], c: METAL, role: "metal" }),
    ], { at: [-0.25, 0.37, 0.31], joint: { id: "door_hinge", type: "revolute", axis: [0, 1, 0], min: 0, max: 1.7 } }),
    ...[-0.22, 0.22].flatMap((x) => [-0.22, 0.22].map((z) => ball(0.03, { at: [x, 0.015, z], c: BLACK, role: "metal" }))),
  ], { role: "metal" }),
  k("station-platform", "street", ["railway station", "train station", "station", "platform", "train platform", "station platform", "subway station", "depot"], ["stasiun", "stasiun kereta", "peron", "stasiun kereta api", "stasiun mrt"], 0x9a3a2e, () => [
    box([8.0, 0.9, 3.0], { at: [0, 0.45, 0], c: STONE, role: "stone" }),
    box([8.0, 0.06, 0.3], { at: [0, 0.93, 1.35], c: YELLOW, role: "stone" }),
    ...[-3.5, -1.2, 1.2, 3.5].map((x) => cyl(0.08, 0.08, 2.8, { at: [x, 2.3, -0.6], c: DARK_METAL, role: "metal" })),
    box([8.6, 0.12, 2.8], { at: [0, 3.75, 0.2], rot: [-6, 0, 0], role: "metal" }),
    box([1.6, 0.4, 0.06], { at: [0, 3.2, 0.9], c: WHITE, role: "paper" }),
    group([cyl(0.25, 0.25, 0.08, { rot: [90, 0, 0], c: WHITE, role: "metal" }), ring(0.25, 0.03, { c: BLACK, role: "metal" }), box([0.02, 0.18, 0.01], { at: [0, 0.07, 0.05], c: BLACK, role: "metal" })], { at: [2.4, 3.1, -0.5] }),
    ...[-2.2, 2.2].map((x) => box([1.4, 0.06, 0.45], { at: [x, 1.35, -0.9], c: WOOD, role: "wood" })),
    ...[-2.2, 2.2].flatMap((x) => [-0.6, 0.6].map((dx) => box([0.06, 0.45, 0.4], { at: [x + dx, 1.12, -0.9], c: DARK_METAL, role: "metal" }))),
  ], { role: "metal" }),
  k("tunnel", "street", ["tunnel", "railway tunnel", "tunnel entrance", "mine entrance", "mine shaft", "cave entrance", "cave", "portal"], ["terowongan", "mulut terowongan", "pintu tambang", "gua", "mulut gua"], 0x8a8278, () => [
    box([6.0, 5.0, 1.2], { at: [0, 2.5, 0], role: "stone" }),
    cyl(1.9, 1.9, 1.3, { at: [0, 2.2, 0.02], rot: [90, 0, 0], c: 0x14161a, role: "stone" }, 24),
    box([3.8, 2.2, 1.3], { at: [0, 1.1, 0.02], c: 0x14161a, role: "stone" }),
    ring(1.95, 0.22, { at: [0, 2.2, 0.62], c: 0xa89e90, role: "stone" }, 180),
    ...[-1, 1].map((s) => box([0.44, 2.2, 0.3], { at: [s * 1.95, 1.1, 0.62], c: 0xa89e90, role: "stone" })),
    ...Array.from({ length: 6 }, (_, i) => gem(0.5, { at: [-3.4 + i * 1.36, 5.1 + (i % 2) * 0.2, -0.2], c: 0x6b8a4a, role: "fabric" }, "dodeca")),
  ], { role: "stone" }),
  k("old-telephone", "artifact", ["field telephone", "old telephone", "rotary phone", "landline", "telephone booth", "phone booth", "payphone", "candlestick phone"], ["telepon kuno", "telepon jadul", "telepon putar", "telepon umum", "wartel"], 0x2a2a2e, () => [
    rbox([0.22, 0.1, 0.18], { at: [0, 0.05, 0], role: "metal" }, 0.03),
    cyl(0.06, 0.06, 0.012, { at: [0, 0.104, 0.03], c: WHITE, role: "metal" }),
    ...Array.from({ length: 10 }, (_, i) => cyl(0.008, 0.008, 0.014, { at: [0.042 * Math.cos(rad(i * 30 + 30)), 0.106, 0.03 + 0.042 * Math.sin(rad(i * 30 + 30))], c: BLACK, role: "metal" }, 8)),
    group([rodX(0.015, 0.2, { role: "metal" }), ...[-1, 1].map((s) => ball(0.03, { at: [s * 0.1, -0.015, 0], scale: [1, 0.7, 1], role: "metal" }))], { at: [0, 0.14, -0.05] }),
    ring(0.04, 0.004, { at: [0.13, 0.05, 0], rot: [0, 90, 0], c: BLACK, role: "fabric" }, 300),
  ], { role: "metal" }),
  k("planks", "street", ["duckboard", "duckboards", "planks", "plank", "wooden planks", "boards", "pallet", "boardwalk", "plank walkway", "lumber pile"], ["papan kayu", "papan", "bilah kayu", "palet", "titian kayu", "jalan papan"], 0x8a6a42, () => [
    ...Array.from({ length: 9 }, (_, i) => box([0.9, 0.035, 0.12], { at: [0, 0.1, -0.6 + i * 0.15], rot: [0, (i % 3) - 1, 0], role: "wood" })),
    ...[-0.35, 0.35].map((x) => box([0.08, 0.08, 1.4], { at: [x, 0.04, 0], c: DARK_WOOD, role: "wood" })),
  ], { role: "wood" }),
  k("coat", "artifact", ["coat", "raincoat", "jacket", "overcoat", "trench coat", "lab coat", "uniform", "shirt", "clothes", "dress", "sweater", "hoodie", "cloak", "cape", "robe", "costume"], ["mantel", "jas hujan", "jaket", "jas", "jas lab", "seragam", "kemeja", "baju", "pakaian", "gaun", "sweter", "jubah", "kostum"], 0xe2b43a, () => [
    cyl(0.025, 0.04, 1.7, { at: [0, 0.85, 0], c: DARK_WOOD, role: "wood" }),
    ...[0, 120, 240].map((a) => cyl(0.02, 0.02, 0.4, { at: [0.15 * Math.cos(rad(a)), 0.1, 0.15 * Math.sin(rad(a))], rot: [Math.sin(rad(a)) * 70, 0, -Math.cos(rad(a)) * 70], c: DARK_WOOD, role: "wood" })),
    group([
      box([0.42, 0.06, 0.04], { at: [0, 0, 0], c: DARK_WOOD, role: "wood" }),
      lathe([[0, 0], [0.2, -0.02], [0.24, -0.4], [0.27, -0.95], [0, -0.95]], { scale: [1, 1, 0.45], role: "fabric" }, 16),
      ...[-1, 1].map((s) => capsule(0.06, 0.5, { at: [s * 0.24, -0.38, 0], rot: [0, 0, s * 8], role: "fabric" })),
      ...[-0.25, -0.45, -0.65].map((y) => ball(0.015, { at: [0, y, 0.12], c: BLACK, role: "metal" })),
      cone(0.13, 0.25, { at: [0, 0.1, -0.02], rot: [-20, 0, 0], scale: [1, 1, 0.6], role: "fabric" }),
    ], { at: [0, 1.62, 0], mech: { kind: "swing", axis: [0, 0, 1], amplitudeDeg: 2, rateHz: 0.4 } }),
  ], { role: "fabric" }),
  k("scarf", "artifact", ["scarf", "muffler", "shawl", "knitted scarf", "bandana", "neckerchief"], ["syal", "selendang", "slayer", "kain leher", "bandana"], 0xc8323a, () => [
    ring(0.14, 0.045, { at: [0, 0.05, 0], rot: [90, 0, 0], scale: [1, 0.8, 1], role: "fabric" }),
    ...[-1, 1].map((s) => panel([0.12, 0.5, 0.03], { at: [s * 0.08, 0.02, 0.32], rot: [-88, s * 8, 0], role: "fabric" }, [2, 6])),
    ...[0, 1, 2].map((i) => box([0.13, 0.02, 0.031], { at: [0.08, 0.04, 0.2 + i * 0.12], c: WHITE, role: "fabric" })),
  ], { role: "fabric" }),
  k("pier", "street", ["pier", "jetty", "dock", "wharf", "quay", "harbour pier", "harbor dock", "fishing pier", "landing stage"], ["dermaga", "pelabuhan kecil", "jeti", "tambatan perahu", "pangkalan"], 0x8a6a42, () => [
    ...Array.from({ length: 16 }, (_, i) => box([2.6, 0.06, 0.28], { at: [0, 1.2, -3.6 + i * 0.48], role: "wood" })),
    ...[-1.2, 1.2].flatMap((x) => [-3.4, -1.1, 1.2, 3.5].map((z) => cyl(0.12, 0.13, 2.0, { at: [x, 0.3, z], c: DARK_WOOD, role: "wood" }))),
    ...[-1.2, 1.2].map((x) => box([0.08, 0.08, 7.8], { at: [x, 1.6, 0], c: DARK_WOOD, role: "wood" })),
    ...[-1.2, 1.2].flatMap((x) => [-3.4, 0, 3.4].map((z) => box([0.08, 0.5, 0.08], { at: [x, 1.42, z], c: DARK_WOOD, role: "wood" }))),
    cyl(0.12, 0.14, 0.3, { at: [1.0, 1.38, 3.4], c: DARK_METAL, role: "metal" }),
    ...Array.from({ length: 4 }, (_, i) => ring(0.15, 0.025, { at: [1.0, 1.35 + i * 0.05, 3.4], rot: [90, 0, 0], c: 0xc9a66b, role: "fabric" })),
  ], { role: "wood" }),
  k("crane", "street", ["crane", "harbour crane", "harbor crane", "dock crane", "construction crane", "tower crane", "cargo crane", "derrick"], ["derek", "derek pelabuhan", "derek konstruksi", "crane", "menara derek"], 0xe2a02a, () => [
    box([2.0, 0.4, 2.0], { at: [0, 0.2, 0], c: GREY, role: "stone" }),
    ...Array.from({ length: 8 }, (_, i) => group([
      ...[[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]].map(([x, z]) => box([0.08, 1.0, 0.08], { at: [x!, 0, z!], role: "metal" })),
      box([0.06, 1.15, 0.06], { at: [0, 0, 0.4], rot: [0, 0, 44], role: "metal" }),
      box([0.06, 1.15, 0.06], { at: [0.4, 0, 0], rot: [44, 0, 0], role: "metal" }),
    ], { at: [0, 0.9 + i * 1.0, 0] })),
    group([
      box([0.5, 0.4, 7.0], { at: [0, 0, 1.8], role: "metal" }),
      box([1.2, 1.0, 1.4], { at: [0, -0.6, -1.0], c: WHITE, role: "metal" }),
      box([1.4, 0.8, 1.2], { at: [0, 0, -2.0], c: STONE, role: "stone" }),
      cyl(0.008, 0.008, 3.0, { at: [0, -1.5, 4.8], c: DARK_METAL, role: "metal" }),
      ring(0.12, 0.03, { at: [0, -3.1, 4.8], c: DARK_METAL, role: "metal" }, 270),
      box([0.6, 0.5, 0.6], { at: [0, -3.5, 4.8], c: 0x3a6fd0, role: "metal" }),
    ], { at: [0, 8.6, 0], mech: { kind: "swing", axis: [0, 1, 0], amplitudeDeg: 25, rateHz: 0.05 } }),
  ], { role: "metal" }),
  k("water-pump", "street", ["pump", "water pump", "hand pump", "village pump", "well pump", "pump handle", "fire pump"], ["pompa", "pompa air", "pompa tangan", "pompa sumur", "pompa dragon"], 0x3f6a4a, () => [
    cyl(0.1, 0.12, 1.0, { at: [0, 0.5, 0], role: "metal" }),
    cyl(0.12, 0.12, 0.06, { at: [0, 1.03, 0], role: "metal" }),
    rodZ(0.03, 0.3, { at: [0, 0.75, 0.2], rot: [70, 0, 0], role: "metal" }),
    group([rodZ(0.02, 0.7, { at: [0, 0, -0.32], rot: [90, 0, 0], role: "metal" }), ball(0.04, { at: [0, 0, -0.68], c: BLACK, role: "fabric" })], { at: [0, 1.08, 0], mech: { kind: "swing", axis: [1, 0, 0], amplitudeDeg: 18, rateHz: 0.6 } }),
    box([0.5, 0.15, 0.4], { at: [0, 0.075, 0.45], c: STONE, role: "stone" }),
    lathe([[0, 0], [0.14, 0], [0.18, 0.16], [0, 0.16]], { at: [0, 0.15, 0.45], c: GREY, role: "metal" }),
  ], { role: "metal" }),
  k("snowball", "nature", ["snowball", "snowballs", "pile of snowballs", "snow pile", "snowdrift", "snow mound", "snow"], ["bola salju", "tumpukan salju", "gundukan salju", "timbunan salju"], 0xf4f8fc, () => [
    lathe([[0, 0.35], [0.4, 0.28], [0.8, 0.1], [0.95, 0]], { role: "stone" }, 20),
    ...[[0.4, 0.4, 0.3], [0.55, 0.38, 0.05], [0.47, 0.52, 0.18], [-0.5, 0.2, 0.5]].map(([x, y, z]) => ball(0.1, { at: [x!, y!, z!], role: "stone" })),
  ], { role: "stone" }),
  k("sand-dune", "nature", ["sand dune", "dune", "dunes", "sand pile", "pile of sand", "mound of sand", "sandhill", "hill of sand"], ["bukit pasir", "gundukan pasir", "tumpukan pasir", "pasir", "gumuk pasir"], SAND, () => [
    lathe([[0, 1.4], [0.8, 1.3], [1.8, 0.8], [3.0, 0.2], [3.6, 0]], { scale: [1.4, 1, 0.8], role: "stone" }, 28),
    lathe([[0, 0.7], [0.8, 0.5], [1.6, 0.1], [1.9, 0]], { at: [3.4, 0, 1.2], role: "stone" }, 20),
    ...[0.4, 0.9].map((y) => ring(3.2 * (1 - y / 1.6), 0.02, { at: [0, y, 0], rot: [90, 0, 0], scale: [1.4, 0.8, 1], c: 0xc9a870, role: "stone" })),
  ], { role: "stone" }),
  k("canteen", "artifact", ["canteen", "water canteen", "water bottle", "flask bottle", "thermos", "drinking bottle", "hip flask", "gourd bottle", "waterskin"], ["termos", "botol minum", "tempat minum", "kantong air", "veldples"], 0x5f6b3a, () => [
    cyl(0.1, 0.1, 0.05, { at: [0, 0.11, 0], rot: [90, 0, 0], scale: [1, 1, 1.6], role: "metal" }, 24),
    cyl(0.02, 0.02, 0.04, { at: [0, 0.22, 0], c: DARK_METAL, role: "metal" }),
    cyl(0.024, 0.024, 0.02, { at: [0, 0.245, 0], c: BLACK, role: "metal" }),
    ring(0.12, 0.008, { at: [0, 0.11, 0], rot: [0, 0, 0], c: BROWN, role: "fabric" }, 260),
  ], { role: "fabric" }),
  k("gauge", "laboratory", ["gauge", "pressure gauge", "dial", "meter", "speedometer", "barometer", "voltmeter", "dashboard dial"], ["pengukur tekanan", "manometer", "meteran", "speedometer", "barometer", "voltmeter", "jarum penunjuk"], BRASS, () => [
    cyl(0.12, 0.12, 0.05, { at: [0, 0.16, 0], rot: [90, 0, 0], role: "metal" }, 28),
    cyl(0.105, 0.105, 0.052, { at: [0, 0.16, 0.002], rot: [90, 0, 0], c: CREAM, role: "paper" }, 28),
    ...Array.from({ length: 9 }, (_, i) => box([0.004, 0.018, 0.004], { at: [0.085 * Math.cos(rad(-30 + i * 30)), 0.16 + 0.085 * Math.sin(rad(-30 + i * 30)), 0.028], rot: [0, 0, -120 + i * 30], c: i > 6 ? RED : BLACK, role: "paper" })),
    group([box([0.006, 0.08, 0.004], { at: [0, 0.035, 0], c: RED, role: "metal" }), ball(0.01, { c: BLACK, role: "metal" })], { at: [0, 0.16, 0.032], mech: { kind: "swing", axis: [0, 0, 1], amplitudeDeg: 50, rateHz: 0.15 } }),
    cyl(0.02, 0.02, 0.1, { at: [0, 0.05, 0], c: BRASS, role: "metal" }),
    cyl(0.12, 0.13, 0.02, { at: [0, 0.01, 0], c: DARK_METAL, role: "metal" }),
  ], { role: "metal" }),
  k("skyscraper", "street", ["skyscraper", "office building", "building", "tall building", "apartment block", "tower block", "high rise", "city building", "hotel", "hospital", "factory", "school building", "office"], ["gedung", "gedung pencakar langit", "gedung tinggi", "apartemen", "kantor", "hotel", "rumah sakit", "pabrik", "gedung sekolah"], 0x8a9aaa, () => [
    box([4.0, 12.0, 4.0], { at: [0, 6.0, 0], role: "stone" }),
    ...Array.from({ length: 11 }, (_, i) => [-1, 1].flatMap((s) => [box([3.6, 0.55, 0.02], { at: [0, 1.1 + i * 1.0, s * 2.01], c: 0x3a5a7a, role: "glass", glow: i % 3 === 0 ? 0.4 : 0.05 }), box([0.02, 0.55, 3.6], { at: [s * 2.01, 1.1 + i * 1.0, 0], c: 0x3a5a7a, role: "glass", glow: i % 4 === 1 ? 0.4 : 0.05 })])).flat(),
    box([2.0, 1.0, 2.0], { at: [0, 12.5, 0], role: "stone" }),
    cyl(0.05, 0.05, 2.0, { at: [0.6, 14.0, 0.6], c: DARK_METAL, role: "metal" }),
    ball(0.1, { at: [0.6, 15.0, 0.6], c: RED, role: "emissive", glow: 2 }),
    box([1.2, 1.6, 0.06], { at: [0, 0.8, 2.03], c: 0x2a3a4a, role: "glass" }),
  ], { role: "stone" }),
  k("footprints", "nature", ["footprint", "footprints", "tracks", "paw prints", "boot prints", "trail of footprints", "animal tracks", "trail"], ["jejak kaki", "jejak", "bekas kaki", "jejak hewan", "tapak kaki"], 0x5a4632, () =>
    Array.from({ length: 6 }, (_, i) => ball(0.07, { at: [(i % 2 ? 0.12 : -0.12), 0.003, -1.0 + i * 0.4], scale: [0.6, 0.03, 1.2], role: "stone", op: 0.7 })), { role: "stone" }),
  k("rolling-pin", "artifact", ["rolling pin", "roller", "ink roller", "paint roller", "dough roller", "brayer"], ["penggiling adonan", "rol adonan", "gilingan", "rol cat", "rol tinta"], LIGHT_TAN, () => [
    rodX(0.035, 0.3, { at: [0, 0.035, 0], role: "wood" }, 18),
    ...[-1, 1].map((s) => rodX(0.014, 0.1, { at: [s * 0.2, 0.035, 0], c: DARK_WOOD, role: "wood" })),
  ], { role: "wood" }),
  k("tornado", "nature", ["tornado", "twister", "whirlwind", "dust devil", "waterspout", "cyclone", "hurricane", "vortex"], ["tornado", "puting beliung", "angin puting beliung", "angin topan", "badai", "pusaran angin", "siklon"], 0x8a8f96, () => [
    group([
      ...Array.from({ length: 9 }, (_, i) => ring(0.3 + i * i * 0.05, 0.12 + i * 0.03, { at: [Math.sin(i * 0.7) * 0.2, 0.3 + i * 0.7, 0], rot: [90, 0, 0], role: "fabric", op: 0.75 - i * 0.04 })),
      ...Array.from({ length: 6 }, (_, i) => gem(0.08, { at: [(0.6 + i * 0.35) * Math.cos(rad(i * 75)), 1.0 + i * 0.8, (0.6 + i * 0.35) * Math.sin(rad(i * 75))], c: BROWN, role: "wood" }, "tetra")),
    ], { mech: { kind: "spin", axis: [0, 1, 0], rateHz: 0.6 } }),
    lathe([[0, 0.2], [0.8, 0.1], [1.4, 0]], { c: 0xa89070, role: "fabric", op: 0.6 }, 20),
  ], { role: "fabric" }),
  k("pancake", "artifact", ["pancake", "pancakes", "stack of pancakes", "crepe", "waffle", "tortilla", "omelette", "omelet"], ["panekuk", "serabi", "dadar", "telur dadar", "wafel", "kue dadar", "martabak manis"], 0xe0a85a, () => [
    cyl(0.14, 0.14, 0.012, { at: [0, 0.006, 0], c: WHITE, role: "stone" }),
    ...Array.from({ length: 5 }, (_, i) => cyl(0.1 - (i % 2) * 0.004, 0.1, 0.018, { at: [0.003 * (i % 3), 0.022 + i * 0.019, 0], role: "fabric" }, 24)),
    box([0.04, 0.012, 0.04], { at: [0, 0.122, 0], c: 0xf6e8a8, role: "fabric" }),
    ball(0.07, { at: [0, 0.112, 0], scale: [1, 0.06, 1], c: 0xa85a1a, role: "liquid", op: 0.85 }),
  ], { role: "fabric" }),
  k("aquarium", "furniture", ["aquarium", "fish tank", "fishbowl", "fish bowl", "terrarium", "tank of water", "water tank glass"], ["akuarium", "toples ikan", "kolam kaca", "terarium"], 0x9fd8f0, () => [
    box([0.8, 0.5, 0.4], { at: [0, 0.27, 0], role: "glass", op: 0.3 }),
    box([0.76, 0.42, 0.36], { at: [0, 0.24, 0], c: WATER, role: "liquid", op: 0.45 }),
    box([0.82, 0.03, 0.42], { at: [0, 0.015, 0], c: BLACK, role: "metal" }),
    box([0.82, 0.03, 0.42], { at: [0, 0.535, 0], c: BLACK, role: "metal" }),
    box([0.76, 0.04, 0.36], { at: [0, 0.05, 0], c: SAND, role: "stone" }),
    ...[[-0.2, 0.3, 0], [0.15, 0.2, 0.08]].map(([x, y, z], i) => group([ball(0.035, { scale: [0.5, 0.8, 1.4], c: i ? YELLOW : ORANGE, role: "fabric" }), cone(0.03, 0.04, { at: [0, 0, -0.06], rot: [-90, 0, 0], scale: [0.2, 1, 1], c: i ? YELLOW : ORANGE, role: "fabric" }, 4)], { at: [x!, y!, z!], rot: [0, i ? 90 : -90, 0], mech: { kind: "bob", amplitude: 0.02, rateHz: 0.4 + i * 0.15 } })),
    ...[-0.25, 0.25].map((x) => panel([0.04, 0.3, 0.01], { at: [x, 0.22, -0.1], c: LEAF, role: "fabric", mech: { kind: "wave", amplitude: 0.05, rateHz: 0.4 } }, [6, 2])),
  ], { role: "glass" }),
  k("pipe", "artifact", ["pipe", "pipes", "exhaust pipe", "drain pipe", "water pipe", "tube", "pipeline", "sewer pipe", "chimney pipe", "smokestack"], ["pipa", "knalpot", "pipa air", "saluran pipa", "selang besi", "cerobong"], 0x8d9096, () => [
    rodZ(0.06, 1.0, { at: [0, 0.06, 0], role: "metal" }, 18),
    ring(0.2, 0.06, { at: [0, 0.26, 0.5], rot: [0, 90, 0], role: "metal" }, 90),
    cyl(0.06, 0.06, 0.6, { at: [0, 0.56, 0.7], role: "metal" }, 18),
    ...[-0.4, 0.2, 0.75].map((z, i) => (i < 2 ? cyl(0.075, 0.075, 0.04, { at: [0, 0.06, z], rot: [90, 0, 0], c: DARK_METAL, role: "metal" }) : cyl(0.075, 0.075, 0.04, { at: [0, 0.75, 0.7], c: DARK_METAL, role: "metal" }))),
  ], { role: "metal" }),
  k("temple", "street", ["temple", "greek temple", "roman temple", "shrine", "parthenon", "pantheon", "ancient temple", "sanctuary", "palace"], ["kuil", "candi", "pura", "klenteng", "vihara", "istana", "kuil kuno"], 0xe8e0d0, () => [
    ...[0, 1, 2].map((i) => box([6.0 - i * 0.4, 0.25, 4.0 - i * 0.4], { at: [0, 0.125 + i * 0.25, 0], role: "stone" })),
    ...[-2.4, -1.2, 0, 1.2, 2.4].flatMap((x) => [-1.4, 1.4].map((z) => cyl(0.22, 0.25, 3.0, { at: [x, 2.25, z], role: "stone" }, 14))),
    box([5.6, 0.4, 3.6], { at: [0, 3.95, 0], role: "stone" }),
    cyl(1.9, 1.9, 5.8, { at: [0, 4.15, 0], rot: [0, 0, 90], scale: [0.4, 1, 1], role: "stone" }, 3),
    box([2.0, 2.4, 2.0], { at: [0, 1.95, 0], c: 0xc8c0b0, role: "stone" }),
    box([0.9, 1.8, 0.04], { at: [0, 1.65, 1.01], c: 0x3a2a1a, role: "wood" }),
  ], { role: "stone" }),
  k("city-wall", "street", ["city wall", "wall", "stone wall", "castle wall", "fortress wall", "rampart", "brick wall", "fort", "fortress", "castle", "great wall"], ["tembok", "tembok kota", "dinding batu", "tembok kastil", "benteng", "kastil", "tembok bata", "tembok besar"], 0xa8a294, () => [
    box([8.0, 3.0, 1.2], { at: [0, 1.5, 0], role: "stone" }),
    ...Array.from({ length: 10 }, (_, i) => box([0.5, 0.5, 1.2], { at: [-3.6 + i * 0.8, 3.25, 0], role: "stone" })),
    ...[-4.2, 4.2].map((x) => cyl(1.0, 1.1, 4.2, { at: [x, 2.1, 0], role: "stone" }, 14)),
    ...[-4.2, 4.2].map((x) => cone(1.2, 1.4, { at: [x, 4.9, 0], c: 0x8a3a2e, role: "wood" }, 14)),
    ...Array.from({ length: 5 }, (_, i) => box([0.12, 0.5, 0.04], { at: [-2.4 + i * 1.2, 2.2, 0.61], c: 0x2a2620, role: "stone" })),
  ], { role: "stone" }),
  k("galaxy", "nature", ["galaxy", "milky way", "spiral galaxy", "nebula", "star cluster", "universe", "cosmos", "black hole"], ["galaksi", "bima sakti", "nebula", "gugus bintang", "alam semesta", "kosmos", "lubang hitam"], 0xb8a0ff, () => [
    group([
      ball(0.35, { c: 0xfff0c8, role: "emissive", glow: 2.5 }),
      ...Array.from({ length: 2 }, (_, arm) => Array.from({ length: 22 }, (_, i) => {
        const a = arm * 180 + i * 22;
        const r = 0.35 + i * 0.1;
        return ball(0.05 + (i % 3) * 0.02, { at: [r * Math.cos(rad(a)), (i % 2 ? 0.03 : -0.03), r * Math.sin(rad(a))], c: i % 4 === 0 ? 0x9ad0ff : "main", role: "emissive", glow: 1.8 - i * 0.05 }, 8);
      })).flat(),
      cyl(2.4, 2.4, 0.02, { c: 0x5a3a9a, role: "emissive", glow: 0.25, op: 0.25 }, 32),
    ], { at: [0, 1.5, 0], rot: [20, 0, 0], mech: { kind: "spin", axis: [0, 1, 0], rateHz: 0.04 } }),
  ], { role: "emissive" }),
  k("comet", "nature", ["comet", "meteor", "shooting star", "fireball", "falling star", "halley's comet"], ["komet", "meteor", "bintang jatuh", "bintang berekor", "bola api"], 0xcfeeff, () => [
    group([
      gem(0.25, { c: 0x6e6862, role: "stone" }, "dodeca"),
      ball(0.32, { c: "main", role: "emissive", glow: 1.6, op: 0.45 }),
      ...Array.from({ length: 6 }, (_, i) => cone(0.28 - i * 0.03, 1.6 + i * 0.3, { at: [0, 0, -(0.8 + i * 0.15)], rot: [-90, 0, 0], c: "main", role: "emissive", glow: 1.2 - i * 0.15, op: 0.4 - i * 0.05 })),
    ], { at: [0, 2.0, 0], rot: [-15, 30, 0], light: { colorHex: 0xcfeeff, intensity: 1.2, distance: 6 }, mech: { kind: "bob", amplitude: 0.1, rateHz: 0.2 } }),
  ], { role: "emissive" }),
];

