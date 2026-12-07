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
  {
    id: "maritime-parka",
    titleEn: "Coastal Weatherproof Parka",
    titleId: "Jaket Parka Penjaga Pantai",
    torsoRole: "fabric",
    legsRole: "fabric",
    torsoTintHex: 0xeab308,
    legsTintHex: 0x1e293b,
    hasCoatSkirt: true,
    tags: ["sailor", "lighthouse", "coastal", "sea", "ocean", "adventure", "raincoat"],
  },
  {
    id: "astronaut-eva",
    titleEn: "Orbital EVA Explorer Suit",
    titleId: "Kostum Antariksawan EVA",
    torsoRole: "fabric",
    legsRole: "metal",
    torsoTintHex: 0xf8fafc,
    legsTintHex: 0x334155,
    hasHelmetVisor: true,
    tags: ["astronaut", "space", "mars", "rocket", "cosmos", "explorer"],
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
  {
    id: "coastal-lighthouse",
    titleEn: "Stone Harbor Lighthouse",
    titleId: "Mercusuar Batu Pelabuhan",
    category: "street",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [1.3, 3.8, 1.3],
    primaryRole: "stone",
    secondaryRole: "emissive",
    primaryTintHex: 0xf8fafc,
    secondaryTintHex: 0xfbbf24,
    sockets: {
      top_surface: { position: [0, 3.8, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["lighthouse", "tower", "beacon", "coast", "harbor", "sea", "ocean", "navigation"],
  },
  {
    id: "wooden-sailboat",
    titleEn: "Gaff-Rigged Wooden Sailboat",
    titleId: "Perahu Layar Kayu Klasik",
    category: "vehicle",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.95, 1.85, 2.2],
    primaryRole: "wood",
    secondaryRole: "fabric",
    primaryTintHex: 0x8b4513,
    secondaryTintHex: 0xfef3c7,
    sockets: {
      top_surface: { position: [0, 0.42, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["boat", "sailboat", "ship", "vessel", "paper-boat", "sea", "ocean", "sailing"],
  },
  {
    id: "space-rocket",
    titleEn: "Orbital Explorer Rocket",
    titleId: "Roket Penjelajah Orbit",
    category: "vehicle",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [1.1, 3.1, 1.1],
    primaryRole: "metal",
    secondaryRole: "emissive",
    primaryTintHex: 0xe2e8f0,
    secondaryTintHex: 0xf97316,
    sockets: {
      top_surface: { position: [0, 3.1, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["rocket", "spacecraft", "spaceship", "space", "launch", "mars", "moon", "orbit"],
  },
  {
    id: "brass-telescope",
    titleEn: "Observatory Brass Telescope",
    titleId: "Teleskop Kuningan Observatorium",
    category: "laboratory",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.75, 1.48, 0.85],
    primaryRole: "metal",
    secondaryRole: "wood",
    primaryTintHex: 0xd97706,
    secondaryTintHex: 0x5c371e,
    sockets: {
      grip_point: { position: [0, 1.15, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["telescope", "astronomy", "stars", "space", "cosmos", "observatory", "optics"],
  },
  {
    id: "modern-laptop",
    titleEn: "Aluminum Creator Laptop",
    titleId: "Laptop Aluminium Kreator",
    category: "artifact",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.36, 0.25, 0.26],
    primaryRole: "metal",
    secondaryRole: "emissive",
    primaryTintHex: 0x94a3b8,
    secondaryTintHex: 0x38bdf8,
    sockets: {
      grip_point: { position: [0, 0.04, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["laptop", "computer", "notebook", "code", "software", "ai", "tech", "screen"],
  },
  {
    id: "smartphone-stand",
    titleEn: "Docked Glass Smartphone",
    titleId: "Ponsel Pintar dengan Dudukan",
    category: "artifact",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.14, 0.24, 0.14],
    primaryRole: "metal",
    secondaryRole: "emissive",
    primaryTintHex: 0x1e293b,
    secondaryTintHex: 0x60a5fa,
    sockets: {
      grip_point: { position: [0, 0.12, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["phone", "smartphone", "mobile", "app", "device", "social", "message"],
  },
  {
    id: "studio-desk",
    titleEn: "Walnut Mid-Century Studio Desk",
    titleId: "Meja Kerja Kayu Studio Modern",
    category: "furniture",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [1.6, 0.76, 0.78],
    primaryRole: "wood",
    secondaryRole: "metal",
    primaryTintHex: 0x6b4423,
    secondaryTintHex: 0x1e293b,
    sockets: {
      top_surface: { position: [0, 0.76, 0], rotationDeg: [0, 0, 0] },
      center: { position: [0, 0.76, 0], rotationDeg: [0, 0, 0] },
      left: { position: [-0.46, 0.76, 0], rotationDeg: [0, 0, 0] },
      right: { position: [0.46, 0.76, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["desk", "office", "table", "workspace", "study", "home", "furniture"],
  },
  {
    id: "ergonomic-chair",
    titleEn: "Swivel Studio Task Chair",
    titleId: "Kursi Kerja Putar Ergonomis",
    category: "furniture",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.64, 0.98, 0.64],
    primaryRole: "fabric",
    secondaryRole: "metal",
    primaryTintHex: 0x334155,
    secondaryTintHex: 0x64748b,
    sockets: {
      top_surface: { position: [0, 0.48, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["chair", "seat", "stool", "office", "furniture"],
  },
  {
    id: "hardcover-books",
    titleEn: "Stacked Clothbound Books",
    titleId: "Tumpukan Buku Bersampul Kain",
    category: "artifact",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.32, 0.22, 0.24],
    primaryRole: "fabric",
    secondaryRole: "paper",
    primaryTintHex: 0x991b1b,
    secondaryTintHex: 0xfef3c7,
    sockets: {
      top_surface: { position: [0, 0.22, 0], rotationDeg: [0, 0, 0] },
      grip_point: { position: [0, 0.11, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["book", "books", "notebook", "journal", "library", "reading", "literature", "history"],
  },
  {
    id: "vintage-lantern",
    titleEn: "Brass Storm Lantern",
    titleId: "Lentera Badai Kuningan",
    category: "artifact",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.24, 0.42, 0.24],
    primaryRole: "metal",
    secondaryRole: "emissive",
    primaryTintHex: 0xb45309,
    secondaryTintHex: 0xfbbf24,
    sockets: {
      grip_point: { position: [0, 0.38, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["lantern", "lamp", "light", "candle", "torch", "flame", "night", "camp"],
  },
  {
    id: "treasure-chest",
    titleEn: "Iron-Bound Oak Chest",
    titleId: "Peti Kayu Berikat Besi",
    category: "furniture",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.78, 0.58, 0.52],
    primaryRole: "wood",
    secondaryRole: "metal",
    primaryTintHex: 0x78350f,
    secondaryTintHex: 0xd97706,
    sockets: {
      top_surface: { position: [0, 0.58, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["chest", "box", "crate", "vault", "treasure", "secret", "gift", "storage"],
  },
  {
    id: "world-globe",
    titleEn: "Brass Meridian World Globe",
    titleId: "Bola Dunia Meridian Kuningan",
    category: "artifact",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.34, 0.46, 0.34],
    primaryRole: "paper",
    secondaryRole: "metal",
    primaryTintHex: 0x0284c7,
    secondaryTintHex: 0xd97706,
    sockets: {
      grip_point: { position: [0, 0.24, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["globe", "earth", "world", "planet", "map", "geography", "climate", "travel"],
  },
  {
    id: "pendulum-clock",
    titleEn: "Walnut Regulator Pendulum Clock",
    titleId: "Jam Bandul Kayu Walnut",
    category: "furniture",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.44, 1.55, 0.28],
    primaryRole: "wood",
    secondaryRole: "metal",
    primaryTintHex: 0x451a03,
    secondaryTintHex: 0xf59e0b,
    sockets: {
      top_surface: { position: [0, 1.55, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["clock", "watch", "time", "timer", "pendulum", "history", "countdown"],
  },
  {
    id: "ceramic-mug",
    titleEn: "Stoneware Coffee Mug",
    titleId: "Cangkir Kopi Keramik",
    category: "artifact",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.13, 0.12, 0.11],
    primaryRole: "stone",
    secondaryRole: "liquid",
    primaryTintHex: 0xf1f5f9,
    secondaryTintHex: 0x451a03,
    sockets: {
      grip_point: { position: [0.06, 0.06, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["mug", "cup", "coffee", "tea", "drink", "cafe", "breakfast"],
  },
  {
    id: "potted-monstera",
    titleEn: "Terracotta Botanical Plant",
    titleId: "Tanaman Monstera Pot Terakota",
    category: "nature",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.56, 0.92, 0.56],
    primaryRole: "stone",
    secondaryRole: "fabric",
    primaryTintHex: 0xc2410c,
    secondaryTintHex: 0x15803d,
    sockets: {},
    tags: ["plant", "flower", "leaf", "botany", "photosynthesis", "biology", "garden", "pot"],
  },
  {
    id: "boulder-formation",
    titleEn: "Mossy Basalt Boulder Cluster",
    titleId: "Gugus Batu Basal Berlumut",
    category: "nature",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [1.65, 1.15, 1.35],
    primaryRole: "stone",
    secondaryRole: "fabric",
    primaryTintHex: 0x475569,
    secondaryTintHex: 0x166534,
    sockets: {
      top_surface: { position: [0, 1.05, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["rock", "stone", "boulder", "cliff", "mountain", "terrain", "crater", "asteroid"],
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
  { id: "whoosh", category: "transition", durationSec: 0.35, license: "PROCEDURAL-CLEANROOM", tags: ["camera", "cut", "motion", "swipe", "sound_kit"] },
  { id: "impact", category: "impact", durationSec: 0.36, license: "PROCEDURAL-CLEANROOM", tags: ["land", "drop", "thud", "contact", "sound_kit"] },
  { id: "riser", category: "transition", durationSec: 1.2, license: "PROCEDURAL-CLEANROOM", tags: ["build", "climax", "tension", "reveal", "sound_kit"] },
  { id: "shimmer", category: "foley", durationSec: 0.85, license: "PROCEDURAL-CLEANROOM", tags: ["sparkle", "magic", "glow", "discovery", "sound_kit"] },
  { id: "splash", category: "foley", durationSec: 0.5, license: "PROCEDURAL-CLEANROOM", tags: ["water", "sea", "liquid", "wave", "sound_kit"] },
  { id: "tick", category: "foley", durationSec: 0.04, license: "PROCEDURAL-CLEANROOM", tags: ["click", "ui", "hud", "clock", "mechanism", "sound_kit"] },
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

/**
 * Deterministically resolves any natural-language object noun or `sand3d` search query
 * to the closest built-in cleanroom `.glb` archetype for `0ms` offline fallback.
 */
export function matchUniversalCatalogArchetype(rawQuery: string): CatalogPropEntry {
  const tokens = rawQuery
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);

  let best: CatalogPropEntry = UPSTREAM_PROPS.find((p) => p.id === "studio-desk") ?? UPSTREAM_PROPS[0]!;
  let bestScore = -1;

  for (const prop of UPSTREAM_PROPS) {
    let score = 0;
    const idLower = prop.id.toLowerCase();
    const titleLower = `${prop.titleEn} ${prop.titleId}`.toLowerCase();
    for (const tok of tokens) {
      if (idLower === tok || prop.tags.includes(tok)) {
        score += 40;
      } else if (idLower.includes(tok) || prop.tags.some((tag) => tag.includes(tok) || tok.includes(tag))) {
        score += 22;
      } else if (titleLower.includes(tok)) {
        score += 12;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = prop;
    }
  }
  return best;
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
