import {
  BLACK, BROWN, CREAM, DARK_GREEN, DARK_WOOD, FLAME, GREEN, GREY, type KitPart, type KitRecipe, LEAF, ORANGE, 
  PURPLE, RED, STONE, WATER, WHITE, WOOD, YELLOW,
  ball, box, capsule, cone, cyl, gem, group, lathe, panel, rbox, ring, rodX, rodZ,
} from "./dsl.js";
import { k } from "./recipesHome.js";

const rad = (d: number): number => (d * Math.PI) / 180;

const flower = (petal: number | "main", h: number, r: number, x = 0, z = 0): KitPart[] => [
  cyl(0.008, 0.01, h, { at: [x, h / 2, z], c: LEAF, role: "fabric" }),
  ball(0.04, { at: [x + 0.03, h * 0.45, z], scale: [1.2, 0.2, 0.6], rot: [0, 0, 25], c: LEAF, role: "fabric" }),
  ...Array.from({ length: 6 }, (_, i) =>
    ball(r, { at: [x + r * 1.1 * Math.cos(rad(i * 60)), h + 0.005, z + r * 1.1 * Math.sin(rad(i * 60))], scale: [1, 0.3, 0.6], rot: [0, -i * 60, 0], c: petal, role: "fabric" })),
  ball(r * 0.7, { at: [x, h + 0.01, z], scale: [1, 0.5, 1], c: YELLOW, role: "fabric" }),
];

export interface Beast {
  body: [number, number, number];
  legH: number;
  legR: number;
  head: number;
  neck?: number;
  coat: number | "main";
  belly?: number;
  snout?: number;
  ears?: "up" | "floppy" | "round" | "horn" | "antler";
  tail?: "short" | "long" | "fluffy" | "tuft";
  extra?: (bodyY: number) => KitPart[];
}

/** A four-legged animal standing still (its tail and head move a little). */
export function beast(b: Beast): KitPart[] {
  const [bw, bh, bl] = b.body;
  const bodyY = b.legH + bh / 2;
  const headZ = bl / 2 + b.head * 0.5;
  const headY = bodyY + bh * 0.3 + (b.neck ?? 0);
  const legs = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) =>
    cyl(b.legR, b.legR * 0.85, b.legH + bh * 0.2, { at: [sx! * bw * 0.32, (b.legH + bh * 0.2) / 2, sz! * bl * 0.34], c: b.coat, role: "fabric" }));
  const ears: KitPart[] =
    b.ears === "up"
      ? [-1, 1].map((s) => cone(b.head * 0.22, b.head * 0.5, { at: [s * b.head * 0.45, b.head * 0.75, -b.head * 0.1], rot: [0, 0, -s * 12], c: b.coat, role: "fabric" }))
      : b.ears === "floppy"
        ? [-1, 1].map((s) => ball(b.head * 0.28, { at: [s * b.head * 0.85, b.head * 0.1, -b.head * 0.1], scale: [0.35, 1, 0.7], c: BROWN, role: "fabric" }))
        : b.ears === "round"
          ? [-1, 1].map((s) => ball(b.head * 0.25, { at: [s * b.head * 0.6, b.head * 0.7, -b.head * 0.1], scale: [1, 1, 0.5], c: b.coat, role: "fabric" }))
          : b.ears === "horn"
            ? [-1, 1].map((s) => cone(b.head * 0.12, b.head * 0.6, { at: [s * b.head * 0.5, b.head * 0.85, -b.head * 0.1], rot: [-15, 0, -s * 25], c: CREAM, role: "stone" }))
            : b.ears === "antler"
              ? [-1, 1].flatMap((s) => [
                  cyl(0.015, 0.02, b.head * 1.4, { at: [s * b.head * 0.45, b.head * 1.2, -b.head * 0.1], rot: [0, 0, -s * 25], c: 0xc8a878, role: "wood" }),
                  cyl(0.012, 0.015, b.head * 0.6, { at: [s * b.head * 0.85, b.head * 1.6, 0.05], rot: [30, 0, -s * 50], c: 0xc8a878, role: "wood" }),
                ])
              : [];
  const tail: KitPart[] = b.tail
    ? [
        group(
          [
            b.tail === "fluffy"
              ? ball(bh * 0.3, { at: [0, 0, -bh * 0.25], scale: [0.8, 0.8, 1.4], c: b.coat, role: "fabric" })
              : b.tail === "tuft"
                ? ball(bh * 0.14, { at: [0, -bh * 0.4, -0.02], c: BLACK, role: "fabric" })
                : cyl(bh * 0.06, bh * 0.03, b.tail === "long" ? bl * 0.6 : bl * 0.2, { at: [0, -(b.tail === "long" ? bl * 0.3 : bl * 0.1), 0], rot: [b.tail === "long" ? -25 : -40, 0, 0], c: b.coat, role: "fabric" }),
            ...(b.tail === "tuft" ? [cyl(0.012, 0.008, bh * 0.4, { at: [0, -bh * 0.2, 0], c: b.coat, role: "fabric" })] : []),
          ],
          { at: [0, bodyY + bh * 0.25, -bl / 2], mech: { kind: "swing", axis: [0, 0, 1], amplitudeDeg: 16, rateHz: 0.9 } },
        ),
      ]
    : [];
  return [
    capsule(Math.min(bw, bh) / 2, Math.max(0.01, bl - Math.min(bw, bh)), { at: [0, bodyY, 0], rot: [90, 0, 0], scale: [bw / Math.min(bw, bh), 1, bh / Math.min(bw, bh)], c: b.coat, role: "fabric" }),
    ...(b.belly ? [capsule(Math.min(bw, bh) / 2.2, Math.max(0.01, bl * 0.7 - Math.min(bw, bh)), { at: [0, bodyY - bh * 0.12, 0], rot: [90, 0, 0], scale: [bw / Math.min(bw, bh) * 0.9, 1, bh / Math.min(bw, bh) * 0.8], c: b.belly, role: "fabric" })] : []),
    ...legs,
    ...(b.neck ? [cyl(b.head * 0.35, b.head * 0.45, b.neck + bh * 0.3, { at: [0, bodyY + (b.neck + bh * 0.3) / 2, bl / 2 - b.head * 0.1], rot: [20, 0, 0], c: b.coat, role: "fabric" })] : []),
    group(
      [
        ball(b.head * 0.6, { c: b.coat, role: "fabric" }),
        ...(b.snout ? [capsule(b.head * 0.3, b.snout, { at: [0, -b.head * 0.15, b.head * 0.45 + b.snout / 2], rot: [90, 0, 0], c: b.belly ?? b.coat, role: "fabric" })] : []),
        ball(b.head * 0.08, { at: [0, -b.head * 0.05, b.head * 0.55 + (b.snout ?? 0)], c: BLACK, role: "fabric" }),
        ...[-1, 1].map((s) => ball(b.head * 0.1, { at: [s * b.head * 0.3, b.head * 0.18, b.head * 0.48], c: BLACK, role: "glass" })),
        ...ears,
      ],
      { at: [0, headY, headZ], mech: { kind: "swing", axis: [0, 1, 0], amplitudeDeg: 8, rateHz: 0.2 } },
    ),
    ...tail,
    ...(b.extra ? b.extra(bodyY) : []),
  ];
}

const finFish = (len: number, c: number | "main", fin: number, swim = true): KitPart[] => [
  group([
    lathe([[0, -len / 2], [len * 0.16, -len * 0.3], [len * 0.2, 0], [len * 0.14, len * 0.3], [0, len / 2]], { rot: [90, 0, 0], scale: [0.6, 1, 1], c, role: "fabric" }, 16),
    cyl(len * 0.22, 0.001, len * 0.25, { at: [0, 0, -len * 0.55], rot: [90, 0, 0], scale: [0.15, 1, 1], c: fin, role: "fabric" }, 4),
    cone(len * 0.12, len * 0.2, { at: [0, len * 0.18, 0], scale: [0.15, 1, 1.4], c: fin, role: "fabric" }, 4),
    ...[-1, 1].map((s) => ball(len * 0.03, { at: [s * len * 0.09, len * 0.04, len * 0.32], c: BLACK, role: "glass" })),
  ], { at: [0, len * 0.6, 0], ...(swim ? { mech: { kind: "swing" as const, axis: [0, 1, 0] as [number, number, number], amplitudeDeg: 10, rateHz: 1.2 } } : {}) }),
];

/** Plants, rocks, the sea, the body and single animals. */
export const NATURE_RECIPES: KitRecipe[] = [
  k("pine-tree", "nature", ["pine tree", "pine", "fir", "fir tree", "spruce", "conifer", "evergreen", "cedar"], ["pohon pinus", "pinus", "cemara", "pohon cemara", "pohon cedar"], DARK_GREEN, () => [
    cyl(0.12, 0.16, 1.0, { at: [0, 0.5, 0], c: DARK_WOOD, role: "wood" }),
    ...[0, 1, 2, 3].map((i) => cone(1.1 - i * 0.22, 1.3, { at: [0, 1.2 + i * 0.75, 0], role: "fabric" }, 12)),
  ], { role: "fabric" }),
  k("christmas-tree", "nature", ["christmas tree", "xmas tree", "decorated tree"], ["pohon natal", "pohon terang"], DARK_GREEN, () => [
    cyl(0.1, 0.12, 0.5, { at: [0, 0.25, 0], c: DARK_WOOD, role: "wood" }),
    ...[0, 1, 2].map((i) => cone(0.9 - i * 0.25, 1.0, { at: [0, 0.9 + i * 0.6, 0], role: "fabric" }, 12)),
    ...Array.from({ length: 12 }, (_, i) => ball(0.06, { at: [(0.7 - (i % 4) * 0.12) * Math.cos(rad(i * 97)), 0.7 + (i % 4) * 0.45, (0.7 - (i % 4) * 0.12) * Math.sin(rad(i * 97))], c: [RED, 0xf2c230, 0x3a6fd0][i % 3]!, role: "metal" })),
    gem(0.14, { at: [0, 2.75, 0], c: 0xf2c230, role: "emissive", glow: 2 }),
  ], { role: "fabric" }),
  k("palm-tree", "nature", ["palm tree", "palm", "coconut tree", "coconut palm", "date palm", "oasis palm"], ["pohon kelapa", "pohon palem", "palem", "nyiur", "pohon kurma"], LEAF, () => [
    ...[0, 1, 2, 3, 4, 5].map((i) => cyl(0.13 - i * 0.008, 0.14 - i * 0.008, 0.62, { at: [i * i * 0.012, 0.3 + i * 0.6, 0], rot: [0, 0, -i * 2.5], c: 0x9a7a4e, role: "wood" })),
    group(
      Array.from({ length: 7 }, (_, i) => group([box([0.3, 0.02, 1.5], { at: [0, -0.25, 0.75], rot: [25, 0, 0], role: "fabric" })], { rot: [0, i * 51, 0] })),
      { at: [0.32, 3.7, 0], mech: { kind: "swing", axis: [0, 0, 1], amplitudeDeg: 4, rateHz: 0.3 } },
    ),
    ...[0, 120, 240].map((a) => ball(0.1, { at: [0.32 + 0.14 * Math.cos(rad(a)), 3.55, 0.14 * Math.sin(rad(a))], c: 0x7a5232, role: "wood" })),
  ], { role: "fabric" }),
  k("maple-tree", "nature", ["maple tree", "autumn tree", "fall tree", "red tree", "birch", "birch tree", "cherry tree", "cherry blossom", "sakura", "apple tree", "fruit tree"], ["pohon maple", "pohon musim gugur", "pohon sakura", "pohon apel", "pohon buah"], 0xd9542e, () => [
    cyl(0.14, 0.2, 1.8, { at: [0, 0.9, 0], c: 0x6b4a32, role: "wood" }),
    ...[[0, 2.4, 0, 1.0], [0.6, 2.1, 0.2, 0.7], [-0.6, 2.2, -0.1, 0.75], [0.1, 2.9, -0.3, 0.7], [-0.2, 2.0, 0.55, 0.6]].map(([x, y, z, r], i) =>
      ball(r!, { at: [x!, y!, z!], c: i % 2 ? "accent" : "main", role: "fabric" }, 14)),
  ], { accent: 0xe9932e, role: "fabric" }),
  k("bamboo", "nature", ["bamboo", "bamboo grove", "bamboo stalk", "reed", "reeds", "sugarcane"], ["bambu", "rumpun bambu", "buluh", "tebu", "alang-alang"], 0x7fae4a, () =>
    [[0, 0], [0.2, 0.1], [-0.15, 0.15], [0.08, -0.18], [-0.22, -0.1]].flatMap(([x, z], i) => [
      cyl(0.04, 0.045, 2.6 + i * 0.3, { at: [x!, 1.3 + i * 0.15, z!], role: "wood" }),
      ...[0.6, 1.2, 1.8].map((y) => ring(0.045, 0.008, { at: [x!, y + i * 0.1, z!], rot: [90, 0, 0], c: DARK_GREEN, role: "wood" })),
      ball(0.16, { at: [x! + 0.1, 2.5 + i * 0.3, z!], scale: [1.4, 0.3, 0.5], c: LEAF, role: "fabric" }),
    ]), { role: "wood" }),
  k("bush", "nature", ["bush", "shrub", "hedge", "shrubs", "undergrowth", "thicket"], ["semak", "semak-semak", "perdu", "pagar tanaman", "belukar"], 0x4f8a3a, () =>
    [[0, 0.35, 0, 0.42], [0.35, 0.28, 0.1, 0.32], [-0.35, 0.3, 0.05, 0.34], [0.1, 0.3, 0.32, 0.3], [-0.1, 0.25, -0.3, 0.3]].map(([x, y, z, r]) => ball(r!, { at: [x!, y!, z!], role: "fabric" }, 14)), { role: "fabric" }),
  k("grass-tuft", "nature", ["grass", "tuft of grass", "grass clump", "weeds", "lawn patch", "tall grass"], ["rumput", "rumput liar", "ilalang", "gulma"], 0x6aa84a, () =>
    Array.from({ length: 14 }, (_, i) => cone(0.025, 0.3 + (i % 3) * 0.08, { at: [0.12 * Math.cos(rad(i * 47)), 0.15, 0.12 * Math.sin(rad(i * 47))], rot: [(i % 5) * 4 - 8, 0, (i % 7) * 3 - 9], role: "fabric" }, 4)), { role: "fabric" }),
  k("flower", "nature", ["flower", "flowers", "rose", "tulip", "daisy", "blossom", "bloom", "lily", "orchid", "jasmine", "lotus", "bouquet", "lavender", "flower bouquet", "wildflowers"], ["bunga", "mawar", "tulip", "kembang", "anggrek", "melati", "teratai", "buket bunga", "seikat bunga"], 0xe23a5a, () => [
    ...flower("main", 0.32, 0.04),
    ...flower("main", 0.26, 0.035, 0.1, 0.06),
    ...flower(0xf2f2f2, 0.22, 0.03, -0.09, 0.05),
  ], { role: "fabric" }),
  k("sunflower", "nature", ["sunflower", "sunflowers", "sun flower"], ["bunga matahari"], 0xf2c230, () => [
    cyl(0.02, 0.025, 1.3, { at: [0, 0.65, 0], c: LEAF, role: "fabric" }),
    ...[0.5, 0.85].map((y, i) => ball(0.1, { at: [i ? -0.1 : 0.1, y, 0], scale: [1.3, 0.15, 0.7], rot: [0, 0, i ? 25 : -25], c: LEAF, role: "fabric" })),
    group([
      ...Array.from({ length: 14 }, (_, i) => ball(0.08, { at: [0.15 * Math.cos(rad(i * 25.7)), 0.15 * Math.sin(rad(i * 25.7)), 0], rot: [0, 0, i * 25.7], scale: [1, 0.4, 0.1], role: "fabric" })),
      cyl(0.11, 0.11, 0.04, { rot: [90, 0, 0], c: 0x5a3a1e, role: "fabric" }),
    ], { at: [0, 1.36, 0.02], rot: [-15, 0, 0], mech: { kind: "swing", axis: [0, 0, 1], amplitudeDeg: 4, rateHz: 0.35 } }),
  ], { role: "fabric" }),
  k("flower-pot", "nature", ["flower pot", "potted flower", "potted plant flower", "planter", "plant pot"], ["pot bunga", "pot tanaman", "tanaman pot"], 0xc06a3a, () => [
    lathe([[0, 0], [0.1, 0], [0.13, 0.18], [0.14, 0.2], [0, 0.2]], { role: "stone" }),
    cyl(0.12, 0.12, 0.02, { at: [0, 0.19, 0], c: 0x4a3222, role: "stone" }),
    ...flower(0xe23a5a, 0.44, 0.035, 0, 0),
    ...flower(0xf2c230, 0.38, 0.03, 0.06, 0.03),
  ], { role: "stone" }),
  k("mushroom", "nature", ["mushroom", "mushrooms", "toadstool", "fungus", "fungi", "mushroom garden"], ["jamur", "cendawan", "kulat", "kebun jamur"], RED, () => [
    cyl(0.04, 0.05, 0.16, { at: [0, 0.08, 0], c: CREAM, role: "fabric" }),
    lathe([[0, 0.24], [0.08, 0.22], [0.13, 0.17], [0.14, 0.15], [0, 0.15]], { role: "fabric" }),
    ...[[0.05, 0.215, 0.05], [-0.06, 0.2, 0.06], [0.02, 0.235, -0.06], [-0.05, 0.21, -0.05]].map((p) => ball(0.018, { at: p as [number, number, number], scale: [1, 0.4, 1], c: WHITE, role: "fabric" })),
    cyl(0.025, 0.03, 0.09, { at: [0.14, 0.045, 0.05], c: CREAM, role: "fabric" }),
    lathe([[0, 0.13], [0.05, 0.11], [0.07, 0.085], [0, 0.085]], { at: [0.14, 0, 0.05], role: "fabric" }),
  ], { role: "fabric" }),
  k("leaf", "nature", ["leaf", "leaves", "green leaf", "falling leaf", "fallen leaf", "dry leaf", "palm leaf", "banana leaf"], ["daun", "dedaunan", "daun hijau", "daun kering", "daun pisang", "daun gugur"], LEAF, () => [
    group([
      ball(0.1, { scale: [0.6, 0.04, 1], role: "fabric" }),
      box([0.004, 0.006, 0.22], { at: [0, 0.004, 0.02], c: DARK_GREEN, role: "fabric" }),
    ], { at: [0, 0.03, 0], rot: [10, 20, 0], mech: { kind: "swing", axis: [0, 0, 1], amplitudeDeg: 8, rateHz: 0.6 } }),
  ], { role: "fabric" }),
  k("maple-leaf", "nature", ["maple leaf", "autumn leaf", "red leaf", "orange leaf", "fall leaf"], ["daun maple", "daun musim gugur", "daun merah"], 0xd9542e, () => [
    group([
      ...[-70, -35, 0, 35, 70].map((a, i) => ball(i === 2 ? 0.07 : 0.055, { at: [0.06 * Math.sin(rad(a)), 0, 0.06 * Math.cos(rad(a))], rot: [0, a, 0], scale: [0.45, 0.06, 1], role: "fabric" })),
      box([0.004, 0.006, 0.12], { at: [0, 0, -0.05], c: BROWN, role: "fabric" }),
    ], { at: [0, 0.03, 0], rot: [8, 0, 0], mech: { kind: "swing", axis: [0, 0, 1], amplitudeDeg: 8, rateHz: 0.6 } }),
  ], { role: "fabric" }),
  k("leaf-pile", "nature", ["leaf pile", "pile of leaves", "heap of leaves", "fallen leaves", "compost"], ["tumpukan daun", "timbunan daun", "kompos"], 0xd9742e, () => [
    lathe([[0, 0.3], [0.35, 0.22], [0.6, 0.06], [0.65, 0]], { role: "fabric" }, 16),
    ...Array.from({ length: 16 }, (_, i) => ball(0.07, { at: [0.5 * Math.cos(rad(i * 67)) * ((i % 3) / 3 + 0.3), 0.12 + (2 - (i % 3)) * 0.06, 0.5 * Math.sin(rad(i * 67)) * ((i % 3) / 3 + 0.3)], rot: [i * 13, i * 31, 0], scale: [0.6, 0.06, 1], c: [0xd9542e, 0xe9a22e, 0xb8442a, 0xe2c23a][i % 4]!, role: "fabric" })),
  ], { role: "fabric" }),
  k("seed", "nature", ["seed", "seeds", "bean", "kernel", "grain of rice", "pollen", "spore"], ["biji", "benih", "kacang", "bibit", "serbuk sari", "spora"], 0x8a5a2e, () => [
    ball(0.03, { at: [0, 0.02, 0], scale: [0.7, 0.6, 1], role: "wood" }),
    ball(0.025, { at: [0.05, 0.016, 0.02], scale: [0.7, 0.6, 1], rot: [0, 50, 0], role: "wood" }),
    ball(0.028, { at: [-0.04, 0.018, 0.03], scale: [0.7, 0.6, 1], rot: [0, -30, 0], role: "wood" }),
  ], { role: "wood" }),
  k("sprout", "nature", ["sprout", "seedling", "sapling", "young plant", "shoot", "germinating seed", "plant"], ["tunas", "kecambah", "bibit tanaman", "tanaman muda", "tanaman"], LEAF, () => [
    ball(0.08, { at: [0, 0.03, 0], scale: [1, 0.4, 1], c: 0x5a3a22, role: "stone" }),
    cyl(0.006, 0.008, 0.14, { at: [0, 0.12, 0], role: "fabric" }),
    ...[-1, 1].map((s) => ball(0.035, { at: [s * 0.035, 0.19, 0], rot: [0, 0, s * 30], scale: [1.2, 0.2, 0.7], role: "fabric" })),
  ], { role: "fabric" }),
  k("acorn", "nature", ["acorn", "acorns", "hazelnut", "chestnut", "walnut"], ["biji ek", "kenari", "kastanye", "kemiri"], 0xa86a32, () => [
    ball(0.025, { at: [0, 0.03, 0], scale: [1, 1.3, 1], role: "wood" }),
    lathe([[0, 0.065], [0.027, 0.055], [0.028, 0.045], [0, 0.05]], { c: 0x6b4426, role: "wood" }),
    cyl(0.003, 0.003, 0.015, { at: [0, 0.07, 0], c: 0x6b4426, role: "wood" }),
  ], { role: "wood" }),
  k("log", "nature", ["log", "logs", "timber", "tree trunk", "firewood", "wood pile", "lumber", "woodpile", "wooden log"], ["batang kayu", "kayu", "kayu bakar", "gelondongan", "balok kayu", "tumpukan kayu", "batang pohon"], 0x7a5232, () =>
    [[0, 0.12, 0], [0.25, 0.12, 0.02], [0.12, 0.33, 0.01]].flatMap((p) => [
      rodZ(0.12, 1.0, { at: p as [number, number, number], role: "wood" }),
      ...[-0.5, 0.5].map((dz) => cyl(0.1, 0.1, 0.005, { at: [p[0]!, p[1]!, (p[2] ?? 0) + dz], rot: [90, 0, 0], c: 0xd9b07a, role: "wood" })),
    ]), { role: "wood" }),
  k("stick", "nature", ["stick", "branch", "twig", "sticks", "wooden stick", "walking stick", "staff"], ["ranting", "tongkat kayu", "dahan", "cabang", "tongkat"], 0x7a5232, () => [
    cyl(0.02, 0.025, 1.0, { at: [0, 0.5, 0], rot: [0, 0, 8], role: "wood" }),
    cyl(0.01, 0.014, 0.25, { at: [0.08, 0.7, 0], rot: [0, 0, -35], role: "wood" }),
  ], { role: "wood" }),
  k("stone", "nature", ["stone", "stones", "pebble", "pebbles", "small rock", "rock pile", "cobblestone", "stone tool", "hand axe"], ["batu", "kerikil", "batu kecil", "tumpukan batu", "kapak batu", "alat batu"], STONE, () => [
    gem(0.16, { at: [0, 0.12, 0], scale: [1.3, 0.75, 1], role: "stone" }, "icosa"),
    gem(0.09, { at: [0.22, 0.07, 0.08], scale: [1.2, 0.8, 1], role: "stone" }, "dodeca"),
    gem(0.07, { at: [-0.2, 0.05, 0.1], role: "stone" }, "dodeca"),
  ], { role: "stone" }),
  k("flint", "nature", ["flint", "flint stone", "obsidian", "arrowhead", "flint knife", "sharp stone", "spearhead"], ["batu api", "obsidian", "mata panah", "mata tombak", "pisau batu"], 0x3e3a3a, () => [
    gem(0.08, { at: [0, 0.035, 0], scale: [1.6, 0.4, 0.9], role: "stone" }, "octa"),
    gem(0.06, { at: [0.15, 0.025, 0.05], scale: [1.5, 0.4, 0.7], rot: [0, 30, 0], role: "stone" }, "tetra"),
  ], { role: "stone" }),
  k("coal", "nature", ["coal", "coal pile", "lump of coal", "charcoal", "pile of coal", "coal lumps", "ore", "iron ore"], ["batu bara", "arang", "tumpukan batu bara", "bijih", "bijih besi"], 0x26262a, () =>
    Array.from({ length: 12 }, (_, i) => gem(0.09 - (i % 3) * 0.015, { at: [0.3 * Math.cos(rad(i * 67)) * (i < 6 ? 1 : 0.5), 0.06 + (i < 6 ? 0 : 0.1), 0.3 * Math.sin(rad(i * 67)) * (i < 6 ? 1 : 0.5)], rot: [i * 20, i * 40, 0], role: "stone" }, "dodeca")), { role: "stone" }),
  k("crystal", "nature", ["crystal", "crystals", "gem", "gemstone", "diamond", "jewel", "ruby", "emerald", "sapphire", "amethyst", "quartz"], ["kristal", "permata", "berlian", "intan", "batu mulia", "rubi", "zamrud", "safir", "kecubung"], 0x9b6ae0, () => [
    gem(0.1, { at: [0, 0.18, 0], scale: [0.6, 1.8, 0.6], role: "glass", op: 0.85, glow: 0.4 }, "octa"),
    gem(0.07, { at: [0.1, 0.11, 0.03], scale: [0.6, 1.6, 0.6], rot: [0, 0, -25], role: "glass", op: 0.85, glow: 0.4 }, "octa"),
    gem(0.06, { at: [-0.09, 0.09, 0.04], scale: [0.6, 1.5, 0.6], rot: [0, 0, 28], role: "glass", op: 0.85, glow: 0.4 }, "octa"),
    gem(0.12, { at: [0, 0.03, 0], scale: [1.4, 0.4, 1.2], c: GREY, role: "stone" }, "dodeca"),
  ], { role: "glass" }),
  k("gold-nugget", "artifact", ["gold", "gold nugget", "gold bar", "gold bars", "gold ingot", "bullion", "treasure gold", "silver bar"], ["emas", "emas batangan", "batangan emas", "bongkahan emas", "perak batangan"], 0xe2b43a, () =>
    [[0, 0.03, 0], [0.13, 0.03, 0], [0.065, 0.09, 0]].map((p) => cyl(0.06, 0.08, 0.06, { at: p as [number, number, number], rot: [90, 0, 0], scale: [1, 1, 1.6], role: "metal" }, 4)), { role: "metal" }),
  k("stone-block", "street", ["stone block", "block", "blocks", "limestone block", "building block", "cube", "brick", "bricks", "masonry", "boulder block"], ["balok batu", "balok", "batu bata", "kubus", "bata", "batu kapur"], 0xd2b98a, () => [
    rbox([0.9, 0.55, 0.6], { at: [0, 0.275, 0], role: "stone" }, 0.03),
    ...[0.15, 0.3, 0.45].map((y) => box([0.905, 0.006, 0.605], { at: [0, y, 0], c: 0xb89e70, role: "stone" })),
  ], { role: "stone" }),
  k("wooden-sled", "vehicle", ["sled", "sledge", "sleigh", "toboggan", "wooden sled", "dog sled"], ["kereta luncur", "giring", "eretan", "kereta salju"], WOOD, () => [
    ...[-0.25, 0.25].map((x) => group([
      box([0.04, 0.04, 1.4], { at: [0, 0, 0], c: DARK_WOOD, role: "wood" }),
      ring(0.12, 0.02, { at: [0, 0.12, 0.7], rot: [0, 90, 0], c: DARK_WOOD, role: "wood" }, 180),
    ], { at: [x, 0.03, 0] })),
    ...[-0.4, 0, 0.4].map((z) => box([0.04, 0.16, 0.04], { at: [-0.25, 0.1, z], c: DARK_WOOD, role: "wood" })),
    ...[-0.4, 0, 0.4].map((z) => box([0.04, 0.16, 0.04], { at: [0.25, 0.1, z], c: DARK_WOOD, role: "wood" })),
    ...Array.from({ length: 6 }, (_, i) => box([0.6, 0.03, 0.18], { at: [0, 0.2, -0.55 + i * 0.22], role: "wood" })),
  ], { role: "wood" }),
  k("coral", "nature", ["coral", "corals", "coral reef", "brain coral", "staghorn coral", "reef"], ["karang", "terumbu karang", "koral", "karang otak"], 0xf07a8a, () => [
    ...Array.from({ length: 7 }, (_, i) => cyl(0.03, 0.045, 0.4 + (i % 3) * 0.12, { at: [0.12 * Math.cos(rad(i * 51)), 0.22, 0.12 * Math.sin(rad(i * 51))], rot: [Math.cos(rad(i * 51)) * 25, 0, -Math.sin(rad(i * 51)) * 25], role: "stone" })),
    ball(0.22, { at: [0.4, 0.15, 0.1], scale: [1, 0.7, 1], c: "accent", role: "stone" }, 16),
    ...[0, 1, 2].map((i) => ring(0.12 + i * 0.05, 0.015, { at: [0.4, 0.26 - i * 0.04, 0.1], rot: [90, 0, 0], c: 0xc99a3a, role: "stone" })),
    ball(0.12, { at: [-0.32, 0.08, 0.15], scale: [1, 0.6, 1], c: PURPLE, role: "stone" }),
  ], { accent: 0xe9b84a, role: "stone" }),
  k("seaweed", "nature", ["seaweed", "kelp", "sea grass", "seagrass", "algae", "water plant"], ["rumput laut", "ganggang", "lamun", "alga", "tanaman air"], 0x3f8a4a, () =>
    [[0, 0], [0.15, 0.08], [-0.12, 0.1], [0.05, -0.14]].map(([x, z], i) => panel([0.08, 0.9 + i * 0.15, 0.01], { at: [x!, 0.45 + i * 0.075, z!], rot: [0, i * 40, 90], mech: { kind: "wave", amplitude: 0.15, rateHz: 0.5 + i * 0.1 }, role: "fabric" }, [12, 2])), { role: "fabric" }),
  k("starfish", "nature", ["starfish", "sea star", "starfishes"], ["bintang laut"], 0xe9732e, () => [
    ball(0.04, { at: [0, 0.02, 0], scale: [1, 0.4, 1], role: "fabric" }),
    ...Array.from({ length: 5 }, (_, i) => cone(0.032, 0.14, { at: [0.07 * Math.sin(rad(i * 72)), 0.018, 0.07 * Math.cos(rad(i * 72))], rot: [90, i * 72, 0], scale: [1, 1, 0.45], role: "fabric" })),
  ], { role: "fabric" }),
  k("seashell", "nature", ["shell", "seashell", "clam", "clam shell", "oyster", "scallop", "conch", "mussel", "snail shell"], ["kerang", "cangkang", "tiram", "kerang laut", "keong laut", "remis"], 0xf2d6c0, () => [
    ball(0.1, { at: [0, 0.03, 0], scale: [1, 0.3, 0.85], role: "stone" }),
    ...Array.from({ length: 7 }, (_, i) => box([0.006, 0.01, 0.16], { at: [0, 0.055, 0], rot: [0, -45 + i * 15, 0], c: 0xd9a88a, role: "stone" })),
    ball(0.1, { at: [0, 0.1, -0.05], rot: [-55, 0, 0], scale: [1, 0.3, 0.85], role: "stone" }),
    ball(0.025, { at: [0, 0.05, 0.02], c: WHITE, role: "glass" }),
  ], { role: "stone" }),
  k("anemone", "nature", ["sea anemone", "anemone", "polyp", "jellyfish", "jelly fish"], ["anemon", "anemon laut", "ubur-ubur", "polip"], 0xe86aa8, () => [
    cyl(0.1, 0.12, 0.12, { at: [0, 0.06, 0], c: 0xc04a7a, role: "fabric" }),
    ...Array.from({ length: 16 }, (_, i) => group([capsule(0.012, 0.18, { at: [0, 0.1, 0], role: "fabric" })], { at: [0.07 * Math.cos(rad(i * 22.5)), 0.12, 0.07 * Math.sin(rad(i * 22.5))], rot: [Math.sin(rad(i * 22.5)) * 25, 0, -Math.cos(rad(i * 22.5)) * 25], mech: { kind: "swing", axis: [1, 0, 0], amplitudeDeg: 12, rateHz: 0.6 } })),
  ], { role: "fabric" }),
  k("puddle", "nature", ["puddle", "pool of water", "water puddle", "rain puddle", "spill", "water", "flood water", "wet floor"], ["genangan", "genangan air", "kubangan", "tumpahan", "air", "banjir kecil", "lantai basah"], WATER, () => [
    ball(0.6, { at: [0, 0.006, 0], scale: [1, 0.012, 0.7], role: "liquid", op: 0.75 }),
    ball(0.25, { at: [0.55, 0.006, 0.2], scale: [1, 0.012, 0.6], role: "liquid", op: 0.75 }),
    ...[0.15, 0.3].map((r) => ring(r, 0.005, { at: [-0.1, 0.012, 0], rot: [90, 0, 0], c: WHITE, role: "liquid", op: 0.5 })),
  ], { role: "liquid" }),
  k("pond", "nature", ["pond", "oasis", "pool", "lake", "small lake", "watering hole", "fish pond", "spring water"], ["kolam", "oase", "danau kecil", "kolam ikan", "telaga", "mata air"], 0x3f9ad0, () => [
    cyl(1.4, 1.4, 0.04, { at: [0, 0.02, 0], scale: [1, 1, 0.75], role: "liquid", op: 0.85 }, 28),
    ...Array.from({ length: 14 }, (_, i) => gem(0.16 + (i % 3) * 0.04, { at: [1.5 * Math.cos(rad(i * 25.7)), 0.08, 1.12 * Math.sin(rad(i * 25.7))], rot: [i * 10, i * 33, 0], c: STONE, role: "stone" }, "dodeca")),
    ...[[0.5, 0.3], [-0.4, -0.2]].map(([x, z]) => cyl(0.14, 0.14, 0.01, { at: [x!, 0.045, z!], c: LEAF, role: "fabric" })),
  ], { role: "liquid" }),
  k("flame", "nature", ["flame", "flames", "fire flame", "blaze", "torch fire", "inferno"], ["nyala api", "kobaran api", "lidah api", "api"], FLAME, () => [
    group([
      lathe([[0, 0], [0.15, 0.08], [0.18, 0.25], [0.08, 0.55], [0, 0.75]], { role: "emissive", glow: 2.6, op: 0.9 }, 16),
      lathe([[0, 0.02], [0.08, 0.08], [0.1, 0.2], [0.04, 0.38], [0, 0.48]], { c: 0xfff08a, role: "emissive", glow: 3 }, 16),
    ], { light: { colorHex: 0xffa040, intensity: 2, distance: 4 }, mech: { kind: "swing", axis: [0, 0, 1], amplitudeDeg: 5, rateHz: 1.8 } }),
  ], { role: "emissive" }),
  k("snowman", "nature", ["snowman", "snow man", "frosty"], ["manusia salju", "boneka salju"], 0xf6f9fc, () => [
    ball(0.4, { at: [0, 0.36, 0], role: "stone" }),
    ball(0.3, { at: [0, 0.92, 0], role: "stone" }),
    ball(0.21, { at: [0, 1.36, 0], role: "stone" }),
    cone(0.035, 0.18, { at: [0, 1.36, 0.28], rot: [90, 0, 0], c: ORANGE, role: "fabric" }),
    ...[-0.07, 0.07].map((x) => ball(0.025, { at: [x, 1.42, 0.18], c: BLACK, role: "stone" })),
    ...[0.85, 0.98, 1.1].map((y) => ball(0.025, { at: [0, y, 0.29], c: BLACK, role: "stone" })),
    cyl(0.15, 0.15, 0.2, { at: [0, 1.62, 0], c: BLACK, role: "fabric" }),
    cyl(0.24, 0.24, 0.02, { at: [0, 1.52, 0], c: BLACK, role: "fabric" }),
    ring(0.2, 0.05, { at: [0, 1.17, 0], rot: [90, 0, 0], c: RED, role: "fabric" }),
    ...[-1, 1].map((s) => cyl(0.012, 0.018, 0.55, { at: [s * 0.45, 1.05, 0], rot: [0, 0, s * 55], c: BROWN, role: "wood" })),
  ], { role: "stone" }),
  k("snowflake", "nature", ["snowflake", "snowflakes", "snow crystal", "ice crystal", "frost crystal", "hexagon"], ["kepingan salju", "butiran salju", "kristal es", "salju", "kristal salju", "segi enam"], 0xdff2ff, () => [
    group(
      Array.from({ length: 6 }, (_, i) => group([
        box([0.04, 0.5, 0.02], { at: [0, 0.25, 0], role: "glass", glow: 0.6 }),
        ...[0.2, 0.34].map((y) => box([0.03, 0.16, 0.02], { at: [0.05, y, 0], rot: [0, 0, -45], role: "glass", glow: 0.6 })),
        ...[0.2, 0.34].map((y) => box([0.03, 0.16, 0.02], { at: [-0.05, y, 0], rot: [0, 0, 45], role: "glass", glow: 0.6 })),
      ], { rot: [0, 0, i * 60] })),
      { at: [0, 0.6, 0], mech: { kind: "spin", axis: [0, 1, 0], rateHz: 0.1 } },
    ),
  ], { role: "glass" }),
  k("ice-block", "nature", ["ice", "ice cube", "ice block", "iceberg", "ice cubes", "glacier", "glacier chunk", "frozen block", "ice sheet"], ["es", "es batu", "bongkahan es", "gunung es", "balok es", "es beku"], 0xcfeeff, () => [
    gem(0.6, { at: [0, 0.45, 0], scale: [1.1, 0.8, 0.9], role: "glass", op: 0.8 }, "dodeca"),
    rbox([0.4, 0.35, 0.4], { at: [0.7, 0.175, 0.2], role: "glass", op: 0.8 }, 0.04),
  ], { role: "glass" }),
  k("cloud", "nature", ["cloud", "clouds", "storm cloud", "rain cloud", "puff of smoke", "smoke", "steam cloud"], ["awan", "mendung", "awan hujan", "asap", "kepulan asap", "uap"], 0xf6f8fb, () => [
    group(
      [[0, 0, 0, 0.42], [0.42, -0.08, 0, 0.32], [-0.42, -0.08, 0.05, 0.34], [0.15, 0.22, -0.05, 0.32], [-0.2, 0.18, 0.08, 0.28]].map(([x, y, z, r]) => ball(r!, { at: [x!, y!, z!], role: "fabric" }, 16)),
      { at: [0, 1.4, 0], mech: { kind: "bob", amplitude: 0.06, rateHz: 0.15 } },
    ),
  ], { role: "fabric" }),
  k("rainbow", "nature", ["rainbow", "rainbows", "arc of light"], ["pelangi", "bianglala"], RED, () =>
    [RED, ORANGE, YELLOW, GREEN, 0x3a8fe0, PURPLE].map((c, i) => ring(1.6 - i * 0.12, 0.06, { at: [0, 0, 0], c, role: "emissive", glow: 0.9, op: 0.85 }, 180)), { role: "emissive" }),
  k("skull", "artifact", ["skull", "cow skull", "human skull", "cranium", "skeleton head", "dinosaur skull"], ["tengkorak", "tengkorak sapi", "tengkorak manusia", "tengkorak dinosaurus"], 0xeee6d2, () => [
    ball(0.1, { at: [0, 0.13, 0], scale: [0.9, 1, 1.05], role: "stone" }),
    box([0.12, 0.07, 0.1], { at: [0, 0.045, 0.05], role: "stone" }),
    ...[-0.038, 0.038].map((x) => ball(0.028, { at: [x, 0.12, 0.085], c: BLACK, role: "stone" })),
    cone(0.014, 0.03, { at: [0, 0.075, 0.1], rot: [180, 0, 0], c: BLACK, role: "stone" }, 3),
    ...Array.from({ length: 6 }, (_, i) => box([0.012, 0.02, 0.008], { at: [-0.035 + i * 0.014, 0.035, 0.1], c: WHITE, role: "stone" })),
  ], { role: "stone" }),
  k("bone", "artifact", ["bone", "bones", "dog bone", "femur", "skeleton", "rib", "dinosaur bone"], ["tulang", "tulang belulang", "kerangka", "tulang dinosaurus", "tulang rusuk"], 0xeee6d2, () => [
    rodX(0.025, 0.36, { at: [0, 0.04, 0], role: "stone" }),
    ...[[-0.18, -0.03], [-0.18, 0.03], [0.18, -0.03], [0.18, 0.03]].map(([x, z]) => ball(0.04, { at: [x!, 0.04, z!], role: "stone" })),
  ], { role: "stone" }),
  k("fossil", "nature", ["fossil", "ammonite", "fossils", "trilobite", "imprint", "cave painting", "rock painting", "petroglyph"], ["fosil", "amonit", "lukisan gua", "lukisan dinding gua", "prasasti batu"], 0xb8a88a, () => [
    rbox([0.7, 0.5, 0.12], { at: [0, 0.25, 0], rot: [-8, 0, 0], role: "stone" }, 0.04),
    ...[0.12, 0.08, 0.045].map((r, i) => ring(r, 0.012, { at: [-0.1 + i * 0.015, 0.27, 0.07], rot: [-8, 0, 0], c: 0x8a6a4a, role: "stone" })),
    ...[[0.18, 0.32], [0.24, 0.2], [0.12, 0.16]].map(([x, y]) => ball(0.04, { at: [x!, y!, 0.065], rot: [-8, 0, 30], scale: [1.4, 0.5, 0.2], c: 0xa0482e, role: "stone" })),
  ], { role: "stone" }),
  k("tusk", "artifact", ["tusk", "ivory", "mammoth tusk", "elephant tusk", "horn", "antler"], ["gading", "gading gajah", "gading mamut", "tanduk"], 0xf0e6cc, () => [
    ring(0.4, 0.05, { at: [0, 0.05, 0], rot: [90, 0, 0], role: "stone" }, 110),
    cone(0.045, 0.15, { at: [0.4 * Math.cos(rad(110)), 0.05, -0.4 * Math.sin(rad(110)) + 0.03], rot: [90, 0, 20], role: "stone" }),
  ], { role: "stone" }),
  k("feather", "nature", ["feather", "feathers", "plume", "bird feather"], ["bulu", "bulu burung", "bulu ayam", "helai bulu"], 0xf2efe8, () => [
    group([
      ball(0.04, { at: [0, 0.14, 0], scale: [0.8, 3.2, 0.1], role: "fabric" }),
      cyl(0.003, 0.002, 0.3, { at: [0, 0.12, 0], c: 0xd9d0bc, role: "fabric" }),
    ], { at: [0, 0.01, 0], rot: [80, 0, 15], mech: { kind: "swing", axis: [0, 0, 1], amplitudeDeg: 6, rateHz: 0.7 } }),
  ], { role: "fabric" }),
  k("nest", "nature", ["nest", "bird nest", "bird's nest", "eggs in a nest"], ["sarang", "sarang burung"], 0x8a6a3e, () => [
    ...[0, 1, 2].map((i) => ring(0.13 - i * 0.01, 0.03, { at: [0, 0.03 + i * 0.025, 0], rot: [90, i * 25, 0], role: "wood" }, 340)),
    cyl(0.1, 0.08, 0.03, { at: [0, 0.02, 0], role: "wood" }),
    ...[[0, 0.06, 0.02], [0.04, 0.06, -0.02], [-0.04, 0.06, -0.01]].map((p) => ball(0.025, { at: p as [number, number, number], scale: [1, 1.3, 1], c: 0xbfe0ea, role: "stone" })),
  ], { role: "wood" }),
  k("beehive", "nature", ["beehive", "hive", "bee hive", "skep", "wasp nest", "hornet nest"], ["sarang lebah", "rumah lebah", "sarang tawon", "stup"], 0xd9a84a, () => [
    ...[0, 1, 2, 3, 4].map((i) => ring(0.24 - i * 0.035 - (i > 2 ? (i - 2) * 0.03 : 0), 0.05, { at: [0, 0.05 + i * 0.09, 0], rot: [90, 0, 0], role: "fabric" })),
    ball(0.12, { at: [0, 0.45, 0], scale: [1, 0.7, 1], role: "fabric" }),
    ball(0.04, { at: [0, 0.07, 0.24], scale: [1.2, 0.8, 0.5], c: 0x3a2a1a, role: "fabric" }),
    box([0.5, 0.04, 0.5], { at: [0, 0.0, 0], c: DARK_WOOD, role: "wood" }),
  ], { role: "fabric" }),
  k("anthill", "nature", ["ant hill", "anthill", "ant nest", "ant colony", "termite mound", "mound", "burrow"], ["sarang semut", "bukit semut", "gundukan tanah", "sarang rayap", "liang"], 0x9a6a3e, () => [
    lathe([[0, 0.5], [0.12, 0.47], [0.35, 0.3], [0.6, 0.08], [0.7, 0]], { role: "stone" }, 20),
    cyl(0.06, 0.06, 0.04, { at: [0, 0.48, 0], c: 0x3a2a1a, role: "stone" }),
    ...Array.from({ length: 10 }, (_, i) => gem(0.03, { at: [0.5 * Math.cos(rad(i * 36)), 0.04 + (i % 2) * 0.05, 0.5 * Math.sin(rad(i * 36))], c: 0x7a5232, role: "stone" }, "dodeca")),
  ], { role: "stone" }),
  k("heart-organ", "laboratory", ["heart", "human heart", "heart organ", "beating heart", "heart pump", "valve", "heart valve"], ["jantung", "jantung manusia", "katup jantung", "hati"], 0xc8323a, () => [
    group([
      ball(0.13, { at: [-0.05, 0.03, 0], scale: [1, 1.1, 0.9], role: "fabric" }),
      ball(0.12, { at: [0.07, 0.04, 0], scale: [1, 1.1, 0.9], role: "fabric" }),
      cone(0.13, 0.18, { at: [0.0, -0.14, 0], rot: [180, 0, 10], scale: [1, 1, 0.8], role: "fabric" }),
      cyl(0.04, 0.045, 0.16, { at: [0.0, 0.17, 0], c: 0xd9505a, role: "fabric" }),
      ring(0.07, 0.035, { at: [0.06, 0.24, 0], rot: [0, 90, 0], c: 0xd9505a, role: "fabric" }, 180),
      cyl(0.035, 0.035, 0.14, { at: [-0.08, 0.17, -0.02], c: 0x4a6ad0, role: "fabric" }),
    ], { at: [0, 0.3, 0], mech: { kind: "bob", amplitude: 0.01, rateHz: 1.2 } }),
  ], { role: "fabric" }),
  k("brain", "laboratory", ["brain", "human brain", "mind", "cerebrum"], ["otak", "otak manusia", "pikiran"], 0xe8a2b0, () => [
    ...[-1, 1].map((s) => ball(0.12, { at: [s * 0.065, 0.14, 0], scale: [0.85, 0.85, 1.25], role: "fabric" })),
    ...Array.from({ length: 6 }, (_, i) => ring(0.1, 0.012, { at: [(i % 2 ? 1 : -1) * 0.07, 0.15, -0.1 + Math.floor(i / 2) * 0.1], rot: [0, 90, 0], scale: [1, 0.8, 1], c: 0xd98a9a, role: "fabric" }, 180)),
    cyl(0.03, 0.025, 0.1, { at: [0, 0.04, -0.05], rot: [20, 0, 0], c: 0xd98a9a, role: "fabric" }),
  ], { role: "fabric" }),
  k("lungs", "laboratory", ["lungs", "lung", "human lungs", "trachea", "breathing"], ["paru-paru", "paru paru", "paru", "tenggorokan"], 0xe88a96, () => [
    ...[-1, 1].map((s) => ball(0.12, { at: [s * 0.1, 0.18, 0], scale: [0.75, 1.3, 0.6], role: "fabric", mech: { kind: "bob", amplitude: 0.006, rateHz: 0.3 } })),
    cyl(0.025, 0.025, 0.16, { at: [0, 0.38, 0], c: 0xd9c0c0, role: "fabric" }),
    ...[-1, 1].map((s) => cyl(0.018, 0.018, 0.1, { at: [s * 0.04, 0.29, 0], rot: [0, 0, s * 40], c: 0xd9c0c0, role: "fabric" })),
  ], { role: "fabric" }),
  k("blood-cell", "laboratory", ["blood cell", "red blood cell", "cell", "white blood cell", "blood cells", "erythrocyte", "platelet", "bacterium", "bacteria", "germ", "virus", "microbe"], ["sel darah", "sel darah merah", "sel", "sel darah putih", "trombosit", "bakteri", "kuman", "virus", "mikroba"], 0xc8323a, () => [
    group([
      ring(0.1, 0.06, { rot: [90, 0, 0], role: "fabric" }, 360),
      cyl(0.1, 0.1, 0.05, { c: 0x9a222a, role: "fabric" }),
    ], { at: [0, 0.16, 0], rot: [60, 0, 0], mech: { kind: "spin", axis: [0, 1, 0], rateHz: 0.1 } }),
  ], { role: "fabric" }),
  k("blood-vessel", "laboratory", ["blood vessel", "vein", "artery", "capillary", "blood stream", "bloodstream", "intestine"], ["pembuluh darah", "vena", "arteri", "kapiler", "aliran darah", "usus"], 0xd9505a, () => [
    rodZ(0.35, 3.0, { at: [0, 0.35, 0], role: "fabric", op: 0.35 }, 24),
    ...[-1.2, -0.4, 0.4, 1.2].map((z) => ring(0.35, 0.02, { at: [0, 0.35, z], c: 0xb8343e, role: "fabric" })),
    ...[[0.1, 0.3, -0.8], [-0.12, 0.42, 0.1], [0.05, 0.25, 0.9]].map((p) => group([ring(0.06, 0.035, { rot: [90, 0, 0], c: 0xc8323a, role: "fabric" }), cyl(0.06, 0.06, 0.03, { c: 0x9a222a, role: "fabric" })], { at: p as [number, number, number], rot: [70, 30, 0], mech: { kind: "bob", amplitude: 0.03, rateHz: 0.5 } })),
  ], { role: "fabric" }),
  k("tooth", "laboratory", ["tooth", "teeth", "molar", "fang", "dentures"], ["gigi", "geraham", "taring", "gigi palsu"], 0xf6f2e8, () => [
    rbox([0.12, 0.1, 0.1], { at: [0, 0.16, 0], role: "stone" }, 0.035),
    ...[-0.035, 0.035].map((x) => cone(0.03, 0.12, { at: [x, 0.06, 0], rot: [180, 0, x * 200], role: "stone" })),
  ], { role: "stone" }),
  k("eye", "laboratory", ["eye", "eyeball", "human eye", "eyes", "pupil"], ["mata", "bola mata", "pupil"], WHITE, () => [
    group([
      ball(0.12, { role: "stone" }, 28),
      ball(0.06, { at: [0, 0, 0.09], scale: [1, 1, 0.5], c: 0x3a7ad0, role: "stone" }),
      ball(0.03, { at: [0, 0, 0.115], scale: [1, 1, 0.4], c: BLACK, role: "glass" }),
    ], { at: [0, 0.14, 0], mech: { kind: "swing", axis: [0, 1, 0], amplitudeDeg: 18, rateHz: 0.3 } }),
  ], { role: "stone" }),
  k("dog", "nature", ["dog", "puppy", "rescue dog", "hound", "pet dog", "search dog", "wolf", "fox", "doggy"], ["anjing", "anak anjing", "anjing penyelamat", "serigala", "rubah", "anjing pelacak"], 0xb07a42, () =>
    beast({ body: [0.26, 0.26, 0.6], legH: 0.26, legR: 0.04, head: 0.24, neck: 0.04, coat: "main", belly: 0xe8d2b0, snout: 0.1, ears: "floppy", tail: "long" }), { role: "fabric" }),
  k("cat", "nature", ["cat", "kitten", "kitty", "pet cat", "tiger", "lion", "leopard", "cheetah"], ["kucing", "anak kucing", "harimau", "singa", "macan", "macan tutul"], 0xe0954a, () =>
    beast({ body: [0.2, 0.2, 0.46], legH: 0.18, legR: 0.03, head: 0.2, coat: "main", belly: 0xf2e6d0, snout: 0.02, ears: "up", tail: "long" }), { role: "fabric" }),
  k("cow", "nature", ["cow", "cattle", "bull", "ox", "calf", "buffalo", "water buffalo", "bison"], ["sapi", "lembu", "banteng", "kerbau", "anak sapi", "bison"], 0xf2efe8, () =>
    beast({ body: [0.6, 0.6, 1.5], legH: 0.6, legR: 0.07, head: 0.36, coat: "main", snout: 0.12, belly: 0xf0c0c0, ears: "horn", tail: "tuft",
      extra: (y) => [[0.2, 0.15, 0.3], [-0.25, 0.05, -0.2], [0.1, -0.05, -0.55]].map(([x, dy, z]) => ball(0.2, { at: [x! > 0 ? 0.28 : -0.28, y + dy!, z!], scale: [0.25, 1, 1.2], c: BLACK, role: "fabric" })) }), { role: "fabric" }),
  k("horse", "nature", ["horse", "pony", "stallion", "mare", "donkey", "mule", "zebra", "foal"], ["kuda", "kuda poni", "keledai", "bagal", "zebra", "anak kuda"], 0x8a5a32, () =>
    beast({ body: [0.42, 0.5, 1.4], legH: 0.85, legR: 0.055, head: 0.32, neck: 0.5, coat: "main", snout: 0.22, ears: "up", tail: "long",
      extra: (y) => [box([0.06, 0.55, 0.22], { at: [0, y + 0.55, 0.68], rot: [20, 0, 0], c: 0x3a2618, role: "fabric" })] }), { role: "fabric" }),
  k("sheep", "nature", ["sheep", "lamb", "ram", "goat", "llama", "alpaca"], ["domba", "biri-biri", "anak domba", "kambing", "lama", "alpaka"], 0xf2efe6, () =>
    beast({ body: [0.46, 0.44, 0.8], legH: 0.34, legR: 0.035, head: 0.2, coat: 0x3a3a3a, snout: 0.06, ears: "floppy", tail: "short",
      extra: (y) => Array.from({ length: 9 }, (_, i) => ball(0.2, { at: [((i % 3) - 1) * 0.14, y + 0.05 + (i % 2) * 0.06, (Math.floor(i / 3) - 1) * 0.24], c: "main", role: "fabric" })) }), { role: "fabric" }),
  k("pig", "nature", ["pig", "piglet", "hog", "boar", "warthog"], ["babi", "anak babi", "babi hutan", "celeng"], 0xf2aab4, () =>
    beast({ body: [0.42, 0.42, 0.8], legH: 0.18, legR: 0.045, head: 0.26, coat: "main", snout: 0.06, ears: "up", tail: "short",
      extra: () => [] }), { role: "fabric" }),
  k("deer", "nature", ["deer", "reindeer", "elk", "moose", "stag", "antelope", "gazelle", "fawn"], ["rusa", "kijang", "menjangan", "rusa kutub", "antelop", "anak rusa"], 0xa8763e, () =>
    beast({ body: [0.34, 0.38, 1.0], legH: 0.75, legR: 0.035, head: 0.24, neck: 0.35, coat: "main", belly: 0xf2e6d0, snout: 0.14, ears: "antler", tail: "short" }), { role: "fabric" }),
  k("camel", "nature", ["camel", "dromedary", "camels"], ["unta", "onta"], 0xd2a86a, () =>
    beast({ body: [0.5, 0.55, 1.3], legH: 1.0, legR: 0.06, head: 0.28, neck: 0.55, coat: "main", snout: 0.2, ears: "round", tail: "tuft",
      extra: (y) => [ball(0.32, { at: [0, y + 0.35, -0.05], scale: [0.9, 0.9, 1.1], c: "main", role: "fabric" })] }), { role: "fabric" }),
  k("elephant", "nature", ["elephant", "mammoth", "woolly mammoth", "rhino", "rhinoceros", "hippo", "hippopotamus"], ["gajah", "mamut", "badak", "kuda nil"], 0x8d8f96, () =>
    beast({ body: [1.1, 1.1, 2.0], legH: 0.9, legR: 0.2, head: 0.7, coat: "main", ears: "round", tail: "short",
      extra: (y) => [
        group([cyl(0.12, 0.07, 1.1, { at: [0, -0.5, 0.1], rot: [10, 0, 0], c: "main", role: "fabric" })], { at: [0, y + 0.25, 1.55], mech: { kind: "swing", axis: [1, 0, 0], amplitudeDeg: 8, rateHz: 0.3 } }),
        ...[-1, 1].map((s) => ring(0.35, 0.05, { at: [s * 0.25, y - 0.1, 1.55], rot: [0, 90, 0], c: CREAM, role: "stone" }, 120)),
      ] }), { role: "fabric" }),
  k("bear", "nature", ["bear", "polar bear", "brown bear", "grizzly", "panda", "teddy bear", "teddy"], ["beruang", "beruang kutub", "panda", "boneka beruang", "beruang madu"], 0x7a5232, () =>
    beast({ body: [0.7, 0.7, 1.2], legH: 0.42, legR: 0.12, head: 0.42, coat: "main", belly: 0xb8916a, snout: 0.1, ears: "round", tail: "short" }), { role: "fabric" }),
  k("rabbit", "nature", ["rabbit", "bunny", "hare", "mouse", "rat", "hamster", "guinea pig"], ["kelinci", "tikus", "hamster", "marmut"], 0xe8e2d8, () =>
    beast({ body: [0.2, 0.2, 0.3], legH: 0.06, legR: 0.03, head: 0.18, coat: "main", belly: WHITE, snout: 0.02, ears: "up", tail: "fluffy",
      extra: () => [] }), { role: "fabric" }),
  k("turtle", "nature", ["turtle", "tortoise", "sea turtle", "terrapin"], ["kura-kura", "penyu", "kura kura", "bulus"], 0x5f8a4a, () => [
    lathe([[0, 0.28], [0.2, 0.25], [0.34, 0.12], [0.38, 0.06], [0.3, 0.05], [0, 0.05]], { role: "stone" }, 16),
    ...Array.from({ length: 6 }, (_, i) => cyl(0.08, 0.08, 0.01, { at: [0.17 * Math.cos(rad(i * 60)), 0.24 - 0.02, 0.17 * Math.sin(rad(i * 60))], rot: [Math.sin(rad(i * 60)) * 30, 0, -Math.cos(rad(i * 60)) * 30], c: 0x3f6a32, role: "stone" }, 6)),
    group([ball(0.09, { scale: [0.9, 0.8, 1.2], c: 0x8ab86a, role: "fabric" }), ...[-1, 1].map((s) => ball(0.015, { at: [s * 0.05, 0.03, 0.08], c: BLACK, role: "glass" }))], { at: [0, 0.1, 0.42], mech: { kind: "swing", axis: [0, 1, 0], amplitudeDeg: 10, rateHz: 0.2 } }),
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => ball(0.07, { at: [sx! * 0.3, 0.05, sz! * 0.25], scale: [1.4, 0.5, 0.8], c: 0x8ab86a, role: "fabric" })),
  ], { role: "stone" }),
  k("frog", "nature", ["frog", "toad", "tree frog", "tadpole"], ["katak", "kodok", "berudu", "kecebong"], 0x5fb04a, () => [
    ball(0.1, { at: [0, 0.08, 0], scale: [1.2, 0.8, 1.2], role: "fabric" }),
    ...[-1, 1].map((s) => ball(0.035, { at: [s * 0.05, 0.16, 0.07], role: "fabric" })),
    ...[-1, 1].map((s) => ball(0.018, { at: [s * 0.05, 0.175, 0.095], c: BLACK, role: "glass" })),
    ...[-1, 1].map((s) => ball(0.06, { at: [s * 0.11, 0.04, -0.06], scale: [0.8, 0.6, 1.4], role: "fabric" })),
    ...[-1, 1].map((s) => ball(0.035, { at: [s * 0.08, 0.02, 0.1], scale: [1, 0.5, 1.2], role: "fabric" })),
    ball(0.08, { at: [0, 0.05, 0.03], scale: [1.1, 0.5, 1], c: 0xd8e8a0, role: "fabric" }),
  ], { role: "fabric" }),
  k("bird", "nature", ["bird", "sparrow", "robin", "pigeon", "dove", "parrot", "crow", "owl", "eagle", "hawk", "seagull", "gull", "canary", "chick", "chicken", "hen", "rooster", "duck", "penguin", "swan", "flamingo"], ["burung", "pipit", "merpati", "burung dara", "beo", "kakatua", "gagak", "burung hantu", "elang", "camar", "kenari", "anak ayam", "ayam", "ayam jago", "bebek", "itik", "penguin", "angsa", "flamingo"], 0x8a6a4a, () => [
    ball(0.08, { at: [0, 0.12, 0], scale: [0.9, 0.9, 1.3], role: "fabric" }),
    ball(0.06, { at: [0, 0.2, 0.08], role: "fabric" }),
    cone(0.02, 0.05, { at: [0, 0.2, 0.155], rot: [90, 0, 0], c: ORANGE, role: "fabric" }),
    ...[-1, 1].map((s) => ball(0.012, { at: [s * 0.03, 0.215, 0.125], c: BLACK, role: "glass" })),
    ...[-1, 1].map((s) => group([ball(0.06, { at: [s * 0.02, 0, -0.02], scale: [0.25, 0.7, 1.3], c: "accent", role: "fabric" })], { at: [s * 0.07, 0.13, 0], mech: { kind: "swing", axis: [0, 0, s], amplitudeDeg: 10, rateHz: 0.8 } })),
    cone(0.04, 0.1, { at: [0, 0.12, -0.13], rot: [-110, 0, 0], scale: [1, 1, 0.3], c: "accent", role: "fabric" }),
    ...[-1, 1].map((s) => cyl(0.006, 0.006, 0.06, { at: [s * 0.025, 0.03, 0], c: ORANGE, role: "fabric" })),
  ], { accent: 0x5a4632, role: "fabric" }),
  k("fish", "nature", ["fish", "goldfish", "clownfish", "tuna", "salmon", "carp", "catfish", "trout", "fish food"], ["ikan", "ikan mas", "ikan badut", "tuna", "salmon", "lele", "ikan goreng", "ikan hias"], ORANGE, () =>
    finFish(0.36, "main", WHITE), { role: "fabric" }),
  k("shark", "nature", ["shark", "great white shark", "whale", "dolphin", "orca", "killer whale"], ["hiu", "ikan hiu", "paus", "lumba-lumba", "lumba lumba", "orca"], 0x6f8296, () =>
    finFish(2.4, "main", 0x5a6a7a), { role: "fabric" }),
  k("octopus", "nature", ["octopus", "squid", "kraken", "cuttlefish"], ["gurita", "cumi-cumi", "cumi", "sotong"], 0xd2605a, () => [
    ball(0.22, { at: [0, 0.45, 0], scale: [1, 1.25, 1], role: "fabric" }),
    ...[-1, 1].map((s) => ball(0.05, { at: [s * 0.1, 0.42, 0.18], c: WHITE, role: "fabric" })),
    ...[-1, 1].map((s) => ball(0.025, { at: [s * 0.1, 0.42, 0.22], c: BLACK, role: "glass" })),
    ...Array.from({ length: 8 }, (_, i) => group([capsule(0.04, 0.42, { at: [0, -0.2, 0], role: "fabric" })], { at: [0.14 * Math.cos(rad(i * 45)), 0.25, 0.14 * Math.sin(rad(i * 45))], rot: [Math.sin(rad(i * 45)) * 50, 0, -Math.cos(rad(i * 45)) * 50], mech: { kind: "swing", axis: [Math.sin(rad(i * 45)), 0, -Math.cos(rad(i * 45))], amplitudeDeg: 14, rateHz: 0.5 + (i % 3) * 0.1 } })),
  ], { role: "fabric" }),
  k("crab", "nature", ["crab", "lobster", "shrimp", "prawn", "crayfish", "scorpion"], ["kepiting", "lobster", "udang", "rajungan", "kalajengking"], 0xd9402e, () => [
    ball(0.13, { at: [0, 0.12, 0], scale: [1.3, 0.55, 1], role: "fabric" }),
    ...[-1, 1].map((s) => cyl(0.008, 0.008, 0.05, { at: [s * 0.05, 0.2, 0.08], c: "main", role: "fabric" })),
    ...[-1, 1].map((s) => ball(0.018, { at: [s * 0.05, 0.23, 0.08], c: BLACK, role: "glass" })),
    ...[-1, 1].map((s) => group([cyl(0.015, 0.015, 0.12, { at: [0, 0, 0.05], rot: [90, 0, 0], role: "fabric" }), ball(0.05, { at: [0, 0, 0.13], scale: [1, 0.7, 1.3], role: "fabric" })], { at: [s * 0.14, 0.12, 0.08], rot: [0, s * 30, 0], mech: { kind: "swing", axis: [1, 0, 0], amplitudeDeg: 12, rateHz: 0.6 } })),
    ...[-1, 1].flatMap((s) => [-0.05, 0, 0.05].map((z) => cyl(0.01, 0.008, 0.14, { at: [s * 0.18, 0.07, z - 0.03], rot: [0, 0, s * 55], role: "fabric" }))),
  ], { role: "fabric" }),
  k("snake", "nature", ["snake", "serpent", "cobra", "python", "worm", "earthworm", "eel"], ["ular", "kobra", "ular sanca", "cacing", "belut"], 0x5f9a3a, () => [
    ...[0, 1, 2].map((i) => ring(0.18 - i * 0.04, 0.04 - i * 0.004, { at: [0, 0.04 + i * 0.06, 0], rot: [90, 0, 0], role: "fabric" }, 330)),
    group([ball(0.05, { scale: [1, 0.7, 1.3], role: "fabric" }), ...[-1, 1].map((s) => ball(0.01, { at: [s * 0.025, 0.02, 0.045], c: BLACK, role: "glass" })), box([0.004, 0.002, 0.04], { at: [0, -0.01, 0.08], c: RED, role: "fabric" })],
      { at: [0.06, 0.24, 0.04], mech: { kind: "swing", axis: [0, 1, 0], amplitudeDeg: 16, rateHz: 0.4 } }),
    cyl(0.03, 0.035, 0.12, { at: [0.05, 0.18, 0.02], role: "fabric" }),
  ], { role: "fabric" }),
  k("bee-figure", "nature", ["bee", "honeybee", "bumblebee", "wasp", "hornet", "fly", "insect", "mosquito"], ["lebah", "tawon", "lalat", "serangga", "nyamuk"], 0xf2c230, () => [
    group([
      ball(0.1, { scale: [0.9, 0.85, 1.3], role: "fabric" }),
      ...[-0.04, 0.03].map((z) => ball(0.101, { at: [0, 0, z], scale: [0.91, 0.86, 0.25], c: BLACK, role: "fabric" })),
      ball(0.07, { at: [0, 0.02, 0.14], c: BLACK, role: "fabric" }),
      ...[-1, 1].map((s) => cyl(0.004, 0.004, 0.08, { at: [s * 0.03, 0.08, 0.18], rot: [30, 0, s * 20], c: BLACK, role: "fabric" })),
      ...[-1, 1].map((s) => group([ball(0.09, { at: [s * 0.08, 0, 0], scale: [1, 0.1, 0.5], c: 0xdff4ff, role: "glass", op: 0.5 })], { at: [s * 0.03, 0.08, 0], mech: { kind: "swing", axis: [0, 0, 1], amplitudeDeg: 30, rateHz: 8 } })),
      cone(0.012, 0.04, { at: [0, 0, -0.15], rot: [-90, 0, 0], c: BLACK, role: "fabric" }),
    ], { at: [0, 0.4, 0], mech: { kind: "bob", amplitude: 0.04, rateHz: 0.7 } }),
  ], { role: "fabric" }),
  k("butterfly", "nature", ["butterfly", "moth", "butterflies", "dragonfly"], ["kupu-kupu", "kupu kupu", "ngengat", "capung"], 0x3a8fe0, () => [
    group([
      capsule(0.012, 0.08, { rot: [90, 0, 0], c: BLACK, role: "fabric" }),
      ...[-1, 1].map((s) => group([
        ball(0.08, { at: [s * 0.075, 0, 0.03], scale: [1, 0.06, 0.8], role: "fabric" }),
        ball(0.055, { at: [s * 0.06, 0, -0.05], scale: [1, 0.06, 0.8], c: "accent", role: "fabric" }),
      ], { mech: { kind: "swing", axis: [0, 0, s], amplitudeDeg: 35, rateHz: 2.2 } })),
    ], { at: [0, 0.5, 0], mech: { kind: "bob", amplitude: 0.05, rateHz: 0.5 } }),
  ], { accent: 0xf2c230, role: "fabric" }),
  k("snail", "nature", ["snail", "slug", "garden snail"], ["siput", "bekicot", "keong"], 0xd9a86a, () => [
    capsule(0.03, 0.16, { at: [0, 0.03, 0.02], rot: [90, 0, 0], c: 0xc8b8a0, role: "fabric" }),
    ...[0, 1, 2].map((i) => ring(0.07 - i * 0.02, 0.025 - i * 0.005, { at: [0, 0.1 + i * 0.01, -0.02 + i * 0.008], rot: [0, 90, 0], role: "stone" })),
    ...[-1, 1].map((s) => cyl(0.004, 0.004, 0.06, { at: [s * 0.015, 0.08, 0.11], rot: [-20, 0, s * 15], c: 0xc8b8a0, role: "fabric" })),
  ], { role: "stone" }),
  k("dinosaur", "nature", ["dinosaur", "t-rex", "tyrannosaurus", "dino", "raptor", "triceratops", "brontosaurus", "dragon", "lizard", "crocodile", "alligator", "komodo"], ["dinosaurus", "dino", "naga", "kadal", "buaya", "komodo", "biawak"], 0x5f9a4a, () => [
    capsule(0.3, 0.8, { at: [0, 1.1, 0], rot: [70, 0, 0], role: "fabric" }),
    group([ball(0.26, { scale: [0.9, 0.85, 1.4], role: "fabric" }), box([0.3, 0.06, 0.3], { at: [0, -0.12, 0.2], c: WHITE, role: "stone" }), ...[-1, 1].map((s) => ball(0.04, { at: [s * 0.14, 0.1, 0.18], c: YELLOW, role: "glass" }))],
      { at: [0, 1.75, 0.45], mech: { kind: "swing", axis: [1, 0, 0], amplitudeDeg: 6, rateHz: 0.3 } }),
    ...[-1, 1].map((s) => capsule(0.12, 0.6, { at: [s * 0.22, 0.45, -0.1], role: "fabric" })),
    ...[-1, 1].map((s) => box([0.16, 0.06, 0.3], { at: [s * 0.22, 0.03, 0.0], role: "fabric" })),
    ...[-1, 1].map((s) => capsule(0.04, 0.2, { at: [s * 0.25, 1.2, 0.35], rot: [60, 0, 0], role: "fabric" })),
    group([cone(0.24, 1.6, { at: [0, 0, -0.8], rot: [-90, 0, 0], role: "fabric" })], { at: [0, 0.95, -0.35], rot: [-12, 0, 0], mech: { kind: "swing", axis: [0, 1, 0], amplitudeDeg: 10, rateHz: 0.35 } }),
    ...[0, 1, 2, 3].map((i) => cone(0.07, 0.16, { at: [0, 1.38 - i * 0.12, 0.05 - i * 0.18], c: "accent", role: "fabric" }, 4)),
  ], { accent: 0x3a6a2e, role: "fabric" }),
];
