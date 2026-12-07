import type { MaterialRole } from "@mehan-studio/schema";
import { z } from "zod";

export const CatalogSocketSchema = z.object({
  position: z.tuple([z.number(), z.number(), z.number()]),
  rotationDeg: z.tuple([z.number(), z.number(), z.number()]).default([0, 0, 0]),
});

export const CatalogPropEntrySchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  titleEn: z.string().min(1),
  titleId: z.string().min(1),
  category: z.enum(["furniture", "laboratory", "nature", "street", "vehicle", "artifact"]),
  license: z.enum(["PROCEDURAL-CLEANROOM", "CC0-1.0"]),
  dimensions: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]),
  primaryRole: z.string(),
  secondaryRole: z.string().optional(),
  primaryTintHex: z.number().int().optional(),
  secondaryTintHex: z.number().int().optional(),
  sockets: z.record(z.string(), CatalogSocketSchema).default({}),
  tags: z.array(z.string()).min(1),
});

export type CatalogPropEntry = z.infer<typeof CatalogPropEntrySchema> & {
  primaryRole: MaterialRole;
  secondaryRole?: MaterialRole;
};

export interface CatalogCostumeEntry {
  id: string;
  titleEn: string;
  titleId: string;
  torsoRole: MaterialRole;
  legsRole: MaterialRole;
  torsoTintHex: number;
  legsTintHex: number;
  hasCoatSkirt?: boolean;
  hasHelmetVisor?: boolean;
  tags: string[];
}

export interface CatalogStemPackEntry {
  id: string;
  titleEn: string;
  titleId: string;
  bpm: number;
  license: "PROCEDURAL-CLEANROOM" | "CC0-1.0";
  layers: readonly ["bed", "pulse", "climax"];
  tags: string[];
}

export interface CatalogSfxEntry {
  id: string;
  category: "foley" | "transition" | "impact" | "vehicle" | "destruction";
  durationSec: number;
  license: "PROCEDURAL-CLEANROOM" | "CC0-1.0";
  tags: string[];
}

export interface CatalogIndexV1 {
  schemaVersion: 1;
  props: CatalogPropEntry[];
  costumes: CatalogCostumeEntry[];
  stemPacks: CatalogStemPackEntry[];
  sfx: CatalogSfxEntry[];
}

export const UPSTREAM_COSTUMES: readonly CatalogCostumeEntry[] = [
  {
    id: "lab-coat-1940",
    titleEn: "1940 Chemist Lab Coat",
    titleId: "Jas Laboratorium Kimia 1940",
    torsoRole: "paper",
    legsRole: "fabric",
    torsoTintHex: 0xf1f5f9,
    legsTintHex: 0x334155,
    hasCoatSkirt: true,
    tags: ["lab", "scientist", "chemist", "nobel", "coat"],
  },
  {
    id: "tactical-jacket",
    titleEn: "Tactical Field Jacket",
    titleId: "Jaket Taktis Lapangan",
    torsoRole: "fabric",
    legsRole: "fabric",
    torsoTintHex: 0x3f4e4f,
    legsTintHex: 0x1e293b,
    tags: ["military", "soldier", "guard", "tactical"],
  },
  {
    id: "casual-hoodie",
    titleEn: "Modern Creator Hoodie",
    titleId: "Hoodie Kreator Modern",
    torsoRole: "fabric",
    legsRole: "fabric",
    torsoTintHex: 0x2563eb,
    legsTintHex: 0x1e293b,
    tags: ["casual", "host", "modern", "hoodie"],
  },
  {
    id: "scholar-suit",
    titleEn: "Classic Wool Suit",
    titleId: "Setelan Jas Klasik",
    torsoRole: "fabric",
    legsRole: "fabric",
    torsoTintHex: 0x27272a,
    legsTintHex: 0x18181b,
    tags: ["formal", "professor", "history", "suit"],
  },
  {
    id: "crash-test-suit",
    titleEn: "RAGE Telemetry Dummy Suit",
    titleId: "Kostum Uji Tabrak Telemetri",
    torsoRole: "fabric",
    legsRole: "metal",
    torsoTintHex: 0xff4d00,
    legsTintHex: 0x475569,
    hasHelmetVisor: true,
    tags: ["whitebox", "ragdoll", "stunt", "dummy"],
  },
  {
    id: "street-driver",
    titleEn: "Street Stunt Jacket",
    titleId: "Jaket Pengemudi Stunt",
    torsoRole: "fabric",
    legsRole: "fabric",
    torsoTintHex: 0xdc2626,
    legsTintHex: 0x0f172a,
    tags: ["driver", "vehicle", "action", "street"],
  },
];

export const UPSTREAM_PROPS: readonly CatalogPropEntry[] = [
  {
    id: "wooden-workbench",
    titleEn: "Oak Laboratory Workbench",
    titleId: "Meja Kerja Kayu Laboratorium",
    category: "furniture",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [1.8, 0.86, 0.8],
    primaryRole: "wood",
    secondaryRole: "metal",
    sockets: {
      top_surface: { position: [0, 0.86, 0], rotationDeg: [0, 0, 0] },
      center: { position: [0, 0.86, 0], rotationDeg: [0, 0, 0] },
      left: { position: [-0.46, 0.86, 0], rotationDeg: [0, 0, 0] },
      right: { position: [0.48, 0.86, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["table", "desk", "workbench", "lab", "surface"],
  },
  {
    id: "lab-shelf",
    titleEn: "Tall Reagent Shelf",
    titleId: "Rak Botol Reagen Tinggi",
    category: "furniture",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [1.4, 2.0, 0.42],
    primaryRole: "wood",
    secondaryRole: "glass",
    sockets: {
      top_surface: { position: [0, 1.32, 0], rotationDeg: [0, 0, 0] },
      tier_1: { position: [0, 0.4, 0], rotationDeg: [0, 0, 0] },
      tier_2: { position: [0, 0.86, 0], rotationDeg: [0, 0, 0] },
      tier_3: { position: [0, 1.32, 0], rotationDeg: [0, 0, 0] },
      tier_4: { position: [0, 1.78, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["shelf", "bookcase", "lab", "bottles"],
  },
  {
    id: "aqua-regia-jar",
    titleEn: "Glass Jar of Aqua Regia",
    titleId: "Stoples Kaca Larutan Aqua Regia",
    category: "laboratory",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.24, 0.34, 0.24],
    primaryRole: "glass",
    secondaryRole: "liquid",
    secondaryTintHex: 0xea580c,
    sockets: {
      grip_point: { position: [0, 0.17, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["jar", "beaker", "acid", "liquid", "glass", "nobel"],
  },
  {
    id: "gold-medal",
    titleEn: "23-Karat Prize Medal",
    titleId: "Medali Emas 23 Karat",
    category: "artifact",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.14, 0.03, 0.14],
    primaryRole: "metal",
    primaryTintHex: 0xfbbf24,
    sockets: {
      grip_point: { position: [0, 0.015, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["gold", "medal", "coin", "nobel", "treasure"],
  },
  {
    id: "microscope",
    titleEn: "Brass Optical Microscope",
    titleId: "Mikroskop Optik Kuningan",
    category: "laboratory",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.26, 0.42, 0.28],
    primaryRole: "metal",
    secondaryRole: "glass",
    primaryTintHex: 0xd97706,
    sockets: {
      grip_point: { position: [0, 0.22, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["science", "microscope", "optics", "lab"],
  },
  {
    id: "glass-display-case",
    titleEn: "Breakable Tempered Display Case",
    titleId: "Etalase Kaca Tempered",
    category: "furniture",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [1.1, 1.5, 0.7],
    primaryRole: "glass",
    secondaryRole: "metal",
    sockets: {
      top_surface: { position: [0, 0.9, 0], rotationDeg: [0, 0, 0] },
      pedestal: { position: [0, 0.9, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["glass", "case", "breakable", "museum"],
  },
  {
    id: "street-barrier",
    titleEn: "Concrete Jersey Barrier",
    titleId: "Pembatas Jalan Beton",
    category: "street",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [2.0, 0.85, 0.55],
    primaryRole: "stone",
    secondaryRole: "emissive",
    secondaryTintHex: 0xff4d00,
    sockets: {
      top_surface: { position: [0, 0.85, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["barrier", "concrete", "road", "crash"],
  },
  {
    id: "explosive-barrel",
    titleEn: "Hazard Steel Drum",
    titleId: "Drum Baja Berbahaya",
    category: "street",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.62, 0.92, 0.62],
    primaryRole: "metal",
    secondaryRole: "emissive",
    primaryTintHex: 0xdc2626,
    secondaryTintHex: 0xfbbf24,
    sockets: {
      top_surface: { position: [0, 0.92, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["barrel", "drum", "hazard", "physics"],
  },
  {
    id: "oak-tree",
    titleEn: "Wind-Animated Oak Tree",
    titleId: "Pohon Ek Beranimasi Angin",
    category: "nature",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [2.6, 4.2, 2.6],
    primaryRole: "wood",
    secondaryRole: "fabric",
    secondaryTintHex: 0x15803d,
    sockets: {},
    tags: ["tree", "nature", "exterior", "foliage"],
  },
  {
    id: "rage-sedan",
    titleEn: "Clearcoat Stunt Sedan",
    titleId: "Sedan Stunt Clearcoat",
    category: "vehicle",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [1.9, 1.42, 4.4],
    primaryRole: "metal",
    secondaryRole: "glass",
    primaryTintHex: 0x2563eb,
    sockets: {
      top_surface: { position: [0, 1.42, -0.15], rotationDeg: [0, 0, 0] },
      hood: { position: [0, 0.86, 1.35], rotationDeg: [0, 0, 0] },
    },
    tags: ["car", "sedan", "vehicle", "rage", "stunt"],
  },
];

export const UPSTREAM_STEM_PACKS: readonly CatalogStemPackEntry[] = [
  {
    id: "acoustic-tension-01",
    titleEn: "Cello & Prepared Piano Tension",
    titleId: "Ketegangan Cello & Piano",
    bpm: 96,
    license: "PROCEDURAL-CLEANROOM",
    layers: ["bed", "pulse", "climax"],
    tags: ["tension", "history", "mystery", "science"],
  },
  {
    id: "kinetic-pulse-01",
    titleEn: "Tactical Sub & Percussion Drive",
    titleId: "Sub Taktis & Perkusi Cepat",
    bpm: 124,
    license: "PROCEDURAL-CLEANROOM",
    layers: ["bed", "pulse", "climax"],
    tags: ["action", "simulation", "stunt", "tech"],
  },
  {
    id: "storybook-warm-01",
    titleEn: "Warm Acoustic Pluck & Woodwind",
    titleId: "Petikan Akustik Hangat",
    bpm: 88,
    license: "PROCEDURAL-CLEANROOM",
    layers: ["bed", "pulse", "climax"],
    tags: ["storybook", "warm", "editorial", "folklore"],
  },
  {
    id: "whitebox-telemetry-01",
    titleEn: "Minimal Lab Synth & Click Grid",
    titleId: "Synth Minimalis Laboratorium",
    bpm: 112,
    license: "PROCEDURAL-CLEANROOM",
    layers: ["bed", "pulse", "climax"],
    tags: ["whitebox", "clean", "explainer", "engineering"],
  },
];

export const UPSTREAM_SFX_CUES: readonly CatalogSfxEntry[] = [
  { id: "glass-clink", category: "foley", durationSec: 0.35, license: "PROCEDURAL-CLEANROOM", tags: ["glass", "jar", "lab"] },
  { id: "acid-fizz", category: "foley", durationSec: 1.2, license: "PROCEDURAL-CLEANROOM", tags: ["liquid", "chemistry", "dissolve"] },
  { id: "footstep-wood", category: "foley", durationSec: 0.22, license: "PROCEDURAL-CLEANROOM", tags: ["step", "walk", "room"] },
  { id: "whoosh-fast", category: "transition", durationSec: 0.4, license: "PROCEDURAL-CLEANROOM", tags: ["camera", "whip", "cut"] },
  { id: "sub-drop", category: "impact", durationSec: 0.9, license: "PROCEDURAL-CLEANROOM", tags: ["reveal", "climax", "bass"] },
  { id: "glass-shatter", category: "destruction", durationSec: 0.85, license: "PROCEDURAL-CLEANROOM", tags: ["glass", "break", "shards"] },
  { id: "tire-screech", category: "vehicle", durationSec: 0.95, license: "PROCEDURAL-CLEANROOM", tags: ["car", "drift", "brake"] },
  { id: "impact-heavy", category: "impact", durationSec: 0.65, license: "PROCEDURAL-CLEANROOM", tags: ["crash", "hit", "physics"] },
];

export function buildCatalogIndex(): CatalogIndexV1 {
  return {
    schemaVersion: 1,
    props: [...UPSTREAM_PROPS],
    costumes: [...UPSTREAM_COSTUMES],
    stemPacks: [...UPSTREAM_STEM_PACKS],
    sfx: [...UPSTREAM_SFX_CUES],
  };
}

export function findCatalogProp(propId: string): CatalogPropEntry | undefined {
  return UPSTREAM_PROPS.find((p) => p.id === propId);
}

export function findCatalogCostume(costumeId: string): CatalogCostumeEntry | undefined {
  return UPSTREAM_COSTUMES.find((c) => c.id === costumeId);
}

export function queryCatalog(query: string): {
  props: CatalogPropEntry[];
  costumes: CatalogCostumeEntry[];
  stemPacks: CatalogStemPackEntry[];
  sfx: CatalogSfxEntry[];
} {
  const q = query.trim().toLowerCase();
  if (!q) {
    const full = buildCatalogIndex();
    return {
      props: full.props,
      costumes: full.costumes,
      stemPacks: full.stemPacks,
      sfx: full.sfx,
    };
  }
  const matches = (id: string, tags: readonly string[], title = "") =>
    id.toLowerCase().includes(q) ||
    title.toLowerCase().includes(q) ||
    tags.some((t) => t.toLowerCase().includes(q));

  return {
    props: UPSTREAM_PROPS.filter((p) => matches(p.id, p.tags, p.titleEn)),
    costumes: UPSTREAM_COSTUMES.filter((c) => matches(c.id, c.tags, c.titleEn)),
    stemPacks: UPSTREAM_STEM_PACKS.filter((s) => matches(s.id, s.tags, s.titleEn)),
    sfx: UPSTREAM_SFX_CUES.filter((x) => matches(x.id, x.tags)),
  };
}
