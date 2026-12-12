import { FoundryRigContractSchema, type MaterialRole } from "@mehan-studio/schema";
import { z } from "zod";

export {
  CHARACTER_MOTION_CATEGORIES,
  CHARACTER_MOTION_PRESETS,
  type CharacterMotionCategory,
  type CharacterMotionCategoryMeta,
  type CharacterMotionPreset,
  findCharacterMotionPreset,
  formatCompactMotionPromptIndex,
  OBJECT_ACTION_MOTIONS,
  OBJECT_IDLE_MOTIONS,
  type ObjectActionMotionDescriptor,
  type ObjectIdleMotionDescriptor,
  resolveCharacterMotionClipId,
  resolveObjectActionMotion,
} from "./motionBank.js";
export {
  clearCustomMotionClips,
  findMotionClipById,
  getAllAvailableMotionClips,
  getCompatibleMotionClipsForAsset,
  getCustomMotionClips,
  isHumanoidAssetMetadata,
  isMotionClipCompatibleWithAsset,
  normalizeAssetIdSlug,
  registerCustomMotionClips,
  registerCustomMotionLibraries,
  removeCustomMotionClip,
  STARTER_MOTION_CLIPS,
  STARTER_MOTION_LIBRARY,
} from "./starterMotionLibrary.js";

export const CatalogSocketSchema = z.object({
  position: z.tuple([z.number(), z.number(), z.number()]),
  rotationDeg: z.tuple([z.number(), z.number(), z.number()]).default([0, 0, 0]),
});

export const CatalogPropEntrySchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  titleEn: z.string().min(1),
  titleId: z.string().min(1),
  category: z.enum(["furniture", "laboratory", "nature", "street", "vehicle", "artifact"]),
  license: z.enum(["PROCEDURAL-CLEANROOM", "CC0-1.0", "APACHE-2.0", "CC-BY-4.0"]),
  dimensions: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]),
  primaryRole: z.string(),
  secondaryRole: z.string().optional(),
  primaryTintHex: z.number().int().optional(),
  secondaryTintHex: z.number().int().optional(),
  rig: FoundryRigContractSchema.optional(),
  sockets: z.record(z.string(), CatalogSocketSchema).default({}),
  joints: z.array(z.string()).optional(),
  parts: z.array(z.string()).optional(),
  nJoints: z.number().int().nonnegative().optional(),
  frontYawOffsetDeg: z.number().optional(),
  stageRole: z.enum(["prop", "vignette"]).optional(),
  isBaked: z.boolean().optional(),
  vaultDomain: z.string().optional(),
  recommendedMotions: z.array(z.string()).optional(),
  sourceOrigin: z.enum(["builtin", "local_bank", "sand3d_shard", "noun_kit"]).optional(),
  attribution: z.string().optional(),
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

const BUILTIN_GLB_JOINT_MAP: Readonly<Record<string, readonly string[]>> = {
  "aqua-regia-jar": ["medal_spin", "lid_lift"],
  "brass-telescope": ["tube_pitch"],
  "camera-tripod": ["pan_head"],
  "coastal-lighthouse": ["beacon_spin"],
  "desktop-monitor": ["screen_tilt"],
  "ergonomic-chair": ["seat_swivel"],
  "explosive-barrel": ["bung_cap"],
  "first-aid-kit": ["lid_hinge"],
  "glass-display-case": ["hood_lift"],
  "gold-medal": ["case_lid", "medal_tilt"],
  "kitchen-stove": ["oven_door"],
  "lab-shelf": ["top_flask_tilt"],
  "luggage-suitcase": ["handle_extend"],
  "microscope": ["mirror_tilt", "focus_rack", "turret_spin"],
  "modern-laptop": ["lid_open"],
  "oak-tree": ["canopy_sway"],
  "parcel-box": ["flap_open"],
  "pendulum-clock": ["pendulum_swing"],
  "playground-swing": ["swing_arc"],
  "rage-sedan": ["door_left", "wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr"],
  "standing-mic": ["boom_tilt"],
  "steel-toolbox": ["lid_open"],
  "suspension-bridge": ["deck_bounce"],
  "treasure-chest": ["lid_hinge"],
  "vintage-bicycle": ["wheel_spin", "handlebar_turn"],
  "washing-machine": ["drawer_slide", "dial_turn", "drum_spin", "door_hinge"],
  "wooden-door": ["door_hinge"],
  "wooden-sailboat": ["sail_trim"],
  "wooden-workbench": ["drawer_left", "drawer_slide", "lamp_arm"],
  "world-globe": ["globe_spin"],
  "sand-locomotive-blue": [
    "wheel_axle_0",
    "wheel_axle_1",
    "wheel_axle_2",
    "wheel_axle_3",
    "wheel_axle_4",
    "cab_throttle_lever",
  ],
  "rival-locomotive-red": [
    "wheel_axle_0",
    "wheel_axle_1",
    "wheel_axle_2",
    "wheel_axle_3",
    "wheel_axle_4",
    "cab_throttle_lever",
  ],
  "freight-boxcar": ["wheel_axle_0", "wheel_axle_1"],
};

const RAW_UPSTREAM_PROPS: readonly CatalogPropEntry[] = [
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
  // --- 9 Real Bundled Sandflow/sand3d (`Apache-2.0`) Offline `.glb` Assets ---
  {
    id: "sand3d-chair",
    titleEn: "Sand3D Sculpted Dining & Study Chair",
    titleId: "Kursi Kayu Lengkung Sand3D",
    category: "furniture",
    license: "APACHE-2.0",
    dimensions: [0.45, 0.88, 0.42],
    primaryRole: "wood",
    primaryTintHex: 0x8b5a2b,
    sockets: {
      top_surface: { position: [0, 0.45, 0], rotationDeg: [0, 0, 0] },
      seat: { position: [0, 0.45, 0.02], rotationDeg: [0, 0, 0] },
    },
    tags: ["sand3d", "chair", "seat", "dining", "study", "cafe", "furniture", "kursi"],
  },
  {
    id: "sand3d-lamp",
    titleEn: "Sand3D Architectural Table Lamp",
    titleId: "Lampu Meja Arsitektural Sand3D",
    category: "artifact",
    license: "APACHE-2.0",
    dimensions: [0.19, 0.46, 0.19],
    primaryRole: "metal",
    secondaryRole: "emissive",
    primaryTintHex: 0xd97706,
    sockets: {
      grip_point: { position: [0, 0.2, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["sand3d", "lamp", "desk-lamp", "table-lamp", "lampu-meja"],
  },
  {
    id: "sand3d-gate",
    titleEn: "Sand3D Courtyard Timber Gate",
    titleId: "Gerbang Kayu Taman Sand3D",
    category: "street",
    license: "APACHE-2.0",
    dimensions: [1.65, 1.46, 0.71],
    primaryRole: "wood",
    primaryTintHex: 0x6b4423,
    sockets: {},
    tags: ["sand3d", "gate", "fence", "entrance", "courtyard-gate", "gerbang", "pagar"],
  },
  {
    id: "sand3d-rack",
    titleEn: "Sand3D Slotted Workshop Rack",
    titleId: "Rak Bengkel Besi Sand3D",
    category: "furniture",
    license: "APACHE-2.0",
    dimensions: [1.35, 0.28, 0.45],
    primaryRole: "metal",
    primaryTintHex: 0x475569,
    sockets: {
      top_surface: { position: [0, 0.28, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["sand3d", "rack", "stand", "organizer", "workshop", "garage", "rak"],
  },
  {
    id: "sand3d-pond",
    titleEn: "Sand3D Garden Lawn & Water Pond",
    titleId: "Kolam Taman & Rumput Sand3D",
    category: "nature",
    license: "APACHE-2.0",
    dimensions: [2.4, 0.4, 2.4],
    primaryRole: "fabric",
    secondaryRole: "liquid",
    primaryTintHex: 0x3f7d20,
    secondaryTintHex: 0x0284c7,
    sockets: {
      top_surface: { position: [0, 0.12, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["sand3d", "pond", "pool", "fountain-pond", "kolam"],
  },
  {
    id: "sand3d-boulder",
    titleEn: "Sand3D Weathered River Stone",
    titleId: "Batu Sungai Alami Sand3D",
    category: "nature",
    license: "APACHE-2.0",
    dimensions: [1.15, 0.78, 0.79],
    primaryRole: "stone",
    primaryTintHex: 0x64748b,
    sockets: {
      top_surface: { position: [0, 0.74, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["sand3d", "stone", "rock", "river-rock", "nature", "batu"],
  },
  {
    id: "sand3d-crystals",
    titleEn: "Sand3D Prismatic Crystal Cluster",
    titleId: "Gugus Kristal Kaca Sand3D",
    category: "artifact",
    license: "APACHE-2.0",
    dimensions: [0.62, 0.36, 0.34],
    primaryRole: "glass",
    primaryTintHex: 0x38bdf8,
    sockets: {},
    tags: ["sand3d", "crystal", "gem", "mineral", "spark", "kristal"],
  },
  {
    id: "sand3d-campfire",
    titleEn: "Sand3D Stone Hearth & Campfire",
    titleId: "Api Unggun & Tungku Batu Sand3D",
    category: "nature",
    license: "APACHE-2.0",
    dimensions: [0.72, 0.52, 0.59],
    primaryRole: "emissive",
    secondaryRole: "stone",
    primaryTintHex: 0xf97316,
    sockets: {},
    tags: ["sand3d", "fire", "campfire", "bonfire", "hearth", "flame", "api", "unggun"],
  },
  {
    id: "sand3d-moss-mound",
    titleEn: "Sand3D Mossy Forest Knoll",
    titleId: "Gundukan Lumut Hutan Sand3D",
    category: "nature",
    license: "APACHE-2.0",
    dimensions: [1.45, 0.1, 1.44],
    primaryRole: "fabric",
    primaryTintHex: 0x228b22,
    sockets: {
      top_surface: { position: [0, 0.08, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["sand3d", "moss", "grass", "lawn", "meadow", "rumput", "lumut"],
  },
  // --- 15 Universal Everyday Multi-Scene Articulated Story Props ---
  {
    id: "cozy-bed",
    titleEn: "Timber Frame Cozy Bed",
    titleId: "Tempat Tidur Kayu & Selimut",
    category: "furniture",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [1.26, 0.86, 2.04],
    primaryRole: "wood",
    secondaryRole: "fabric",
    primaryTintHex: 0x6b4423,
    secondaryTintHex: 0x2563eb,
    sockets: {
      top_surface: { position: [0, 0.52, 0.1], rotationDeg: [0, 0, 0] },
      seat: { position: [0, 0.52, 0.25], rotationDeg: [0, 0, 0] },
    },
    tags: ["bed", "bedroom", "sleep", "mattress", "pillow", "room", "home", "kasur", "ranjang", "kamar"],
  },
  {
    id: "wooden-door",
    titleEn: "Articulated Four-Panel Door",
    titleId: "Pintu Kayu Berengsel",
    category: "furniture",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [1.04, 2.12, 0.18],
    primaryRole: "wood",
    secondaryRole: "metal",
    primaryTintHex: 0x7c4d2b,
    sockets: {},
    tags: ["door", "doorway", "entrance", "exit", "room", "house", "pintu"],
  },
  {
    id: "washing-machine",
    titleEn: "Articulated Front-Load Washer",
    titleId: "Mesin Cuci Bukaan Depan",
    category: "furniture",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.64, 0.86, 0.62],
    primaryRole: "paper",
    secondaryRole: "glass",
    primaryTintHex: 0xf8fafc,
    sockets: {
      top_surface: { position: [0, 0.86, 0], rotationDeg: [0, 0, 0] },
      interior: { position: [0, 0.21, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["washer", "washing-machine", "laundry", "appliance", "home", "mesin-cuci"],
  },
  {
    id: "cafe-round-table",
    titleEn: "Bistro Pedestal Cafe Table",
    titleId: "Meja Bundar Kafe Bistro",
    category: "furniture",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.88, 0.75, 0.88],
    primaryRole: "wood",
    secondaryRole: "metal",
    primaryTintHex: 0x8b5a2b,
    sockets: {
      top_surface: { position: [0, 0.75, 0], rotationDeg: [0, 0, 0] },
      center: { position: [0, 0.75, 0], rotationDeg: [0, 0, 0] },
      left: { position: [-0.22, 0.75, 0], rotationDeg: [0, 0, 0] },
      right: { position: [0.22, 0.75, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["cafe", "bistro", "round-table", "dining", "coffee-shop", "restaurant", "meja-kafe"],
  },
  {
    id: "park-bench",
    titleEn: "Slatted Timber & Cast-Iron Park Bench",
    titleId: "Bangku Taman Kayu & Besi",
    category: "street",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [1.64, 0.84, 0.64],
    primaryRole: "wood",
    secondaryRole: "metal",
    primaryTintHex: 0x8b5a2b,
    sockets: {
      top_surface: { position: [0, 0.45, 0.04], rotationDeg: [0, 0, 0] },
      seat: { position: [0, 0.45, 0.05], rotationDeg: [0, 0, 0] },
    },
    tags: ["bench", "park-bench", "wooden-bench", "bangku"],
  },
  {
    id: "playground-swing",
    titleEn: "Twin-Rope Timber Playground Swing",
    titleId: "Ayunan Taman Dua Tali",
    category: "street",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [2.16, 2.24, 1.44],
    primaryRole: "wood",
    secondaryRole: "metal",
    primaryTintHex: 0x7c4d2b,
    secondaryTintHex: 0xdc2626,
    sockets: {
      seat: { position: [0, 0.54, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["swing", "playground", "swing-set", "ayunan"],
  },
  {
    id: "street-lamp",
    titleEn: "Warm Cast-Iron Street Lamp",
    titleId: "Lampu Jalan Besi Klasik",
    category: "street",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.52, 3.12, 0.52],
    primaryRole: "metal",
    secondaryRole: "emissive",
    primaryTintHex: 0x1e293b,
    secondaryTintHex: 0xfbbf24,
    sockets: {},
    tags: ["street-lamp", "lamppost", "streetlight", "streetlamp", "lampu-jalan"],
  },
  {
    id: "suspension-bridge",
    titleEn: "Stone-Tower Iron Suspension Bridge",
    titleId: "Jembatan Gantung Besi & Kayu",
    category: "street",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [2.4, 2.18, 4.8],
    primaryRole: "stone",
    secondaryRole: "wood",
    primaryTintHex: 0x94a3b8,
    secondaryTintHex: 0x8b5a2b,
    sockets: {
      top_surface: { position: [0, 0.65, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["bridge", "suspension-bridge", "crossing", "river", "march", "jembatan"],
  },
  {
    id: "vintage-bicycle",
    titleEn: "Crimson Diamond-Frame Bicycle",
    titleId: "Sepeda Klasik Merah",
    category: "vehicle",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.48, 1.04, 1.74],
    primaryRole: "metal",
    secondaryRole: "wood",
    primaryTintHex: 0xdc2626,
    sockets: {
      seat: { position: [0, 0.91, -0.28], rotationDeg: [0, 0, 0] },
    },
    tags: ["bicycle", "bike", "cycle", "sepeda"],
  },
  {
    id: "wooden-signpost",
    titleEn: "Directional Timber Rule Signpost",
    titleId: "Papan Petunjuk & Aturan Kayu",
    category: "street",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.78, 1.78, 0.32],
    primaryRole: "wood",
    secondaryRole: "paper",
    primaryTintHex: 0x5c371e,
    sockets: {},
    tags: ["sign", "signpost", "notice", "rule", "direction", "board", "papan", "rambu"],
  },
  {
    id: "standing-whiteboard",
    titleEn: "Rolling Studio Strategy Whiteboard",
    titleId: "Papan Tulis Putih Studio",
    category: "furniture",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [1.24, 1.72, 0.54],
    primaryRole: "paper",
    secondaryRole: "metal",
    primaryTintHex: 0xffffff,
    sockets: {},
    tags: ["whiteboard", "chalkboard", "board", "presentation", "plan", "teaching", "class", "papan-tulis"],
  },
  {
    id: "camera-tripod",
    titleEn: "Pan-Tilt Cinema Camera on Tripod",
    titleId: "Kamera Sinema dengan Tripod",
    category: "artifact",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.68, 1.48, 0.68],
    primaryRole: "metal",
    secondaryRole: "glass",
    primaryTintHex: 0x0f172a,
    sockets: {},
    tags: ["camera", "tripod", "film", "cinema", "video", "lens", "kamera"],
  },
  {
    id: "acoustic-guitar",
    titleEn: "Spruce Acoustic Guitar on Stand",
    titleId: "Gitar Akustik Kayu",
    category: "artifact",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.42, 1.02, 0.24],
    primaryRole: "wood",
    primaryTintHex: 0xd97706,
    sockets: {
      grip_point: { position: [0, 0.52, 0], rotationDeg: [0, 0, 0] },
    },
    tags: ["guitar", "music", "instrument", "acoustic", "song", "hobby", "gitar"],
  },
  {
    id: "house-cottage",
    titleEn: "Warm Plaster & Terracotta Cottage",
    titleId: "Rumah Atap Terakota Hangat",
    category: "street",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [2.8, 2.95, 2.4],
    primaryRole: "paper",
    secondaryRole: "stone",
    primaryTintHex: 0xf5ebd6,
    secondaryTintHex: 0xb45309,
    sockets: {},
    tags: ["house", "home", "cottage", "cabin", "rumah", "pondok"],
  },
  {
    id: "bus-stop-shelter",
    titleEn: "City Glass Transit Bus Stop",
    titleId: "Halte Bus Kota Kaca",
    category: "street",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [2.24, 2.32, 1.22],
    primaryRole: "metal",
    secondaryRole: "glass",
    primaryTintHex: 0x1e293b,
    sockets: {
      seat: { position: [0, 0.48, -0.22], rotationDeg: [0, 0, 0] },
    },
    tags: ["bus-stop", "bus-shelter", "shelter", "halte"],
  },
  // --- 25 V3 Local Asset Bank Expansion Everyday Props (50 -> 75 Offline `.glb` Assets) ---
  {
    id: "living-sofa",
    titleEn: "Two-Seater Mid-Century Living Sofa",
    titleId: "Sofa Ruang Tamu Dua Dudukan",
    category: "furniture",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [1.92, 0.84, 0.86],
    primaryRole: "fabric",
    secondaryRole: "wood",
    primaryTintHex: 0x334155,
    secondaryTintHex: 0x7c4d2b,
    sockets: {
      seat: { position: [0, 0.44, 0.06], rotationDeg: [0, 0, 0] },
      top_surface: { position: [0, 0.44, 0.06], rotationDeg: [0, 0, 0] },
      left: { position: [-0.48, 0.44, 0.06], rotationDeg: [0, 0, 0] },
      right: { position: [0.48, 0.44, 0.06], rotationDeg: [0, 0, 0] },
    },
    recommendedMotions: ["pop_in", "drop_bounce"],
    tags: ["sofa", "couch", "settee", "living-room", "lounge", "sofa-tamu", "ruang-tamu"],
  },
  {
    id: "dining-plate",
    titleEn: "Ceramic Dining Plate & Meal",
    titleId: "Piring Keramik & Hidangan",
    category: "artifact",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.28, 0.06, 0.28],
    primaryRole: "paper",
    secondaryRole: "wood",
    primaryTintHex: 0xf8fafc,
    secondaryTintHex: 0xd97706,
    sockets: {
      top_surface: { position: [0, 0.04, 0], rotationDeg: [0, 0, 0] },
      grip_point: { position: [0, 0.03, 0], rotationDeg: [0, 0, 0] },
    },
    recommendedMotions: ["slide_in", "pop_in", "spin_once"],
    tags: ["plate", "dish", "meal", "food", "dinner", "lunch", "breakfast", "piring", "makanan"],
  },
  {
    id: "kitchen-stove",
    titleEn: "Four-Burner Kitchen Range & Oven",
    titleId: "Kompor Empat Tungku & Oven",
    category: "furniture",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.66, 0.9, 0.64],
    primaryRole: "metal",
    secondaryRole: "glass",
    primaryTintHex: 0xe2e8f0,
    secondaryTintHex: 0x1e293b,
    sockets: {
      top_surface: { position: [0, 0.9, 0], rotationDeg: [0, 0, 0] },
      left: { position: [-0.16, 0.9, 0], rotationDeg: [0, 0, 0] },
      right: { position: [0.16, 0.9, 0], rotationDeg: [0, 0, 0] },
    },
    joints: ["oven_door"],
    recommendedMotions: ["shake_impact", "wobble_alert"],
    tags: ["stove", "oven", "kitchen", "cook", "cooking", "chef", "burner", "kompor", "dapur"],
  },
  {
    id: "travel-backpack",
    titleEn: "Canvas Explorer Daypack",
    titleId: "Tas Ransel Kanvas Petualang",
    category: "artifact",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.34, 0.46, 0.22],
    primaryRole: "fabric",
    secondaryRole: "metal",
    primaryTintHex: 0xb45309,
    secondaryTintHex: 0xd97706,
    sockets: {
      grip_point: { position: [0, 0.42, 0], rotationDeg: [0, 0, 0] },
    },
    recommendedMotions: ["drop_bounce", "hop_attention", "pop_in"],
    tags: ["backpack", "bag", "rucksack", "school-bag", "hiking", "tas", "ransel"],
  },
  {
    id: "desktop-monitor",
    titleEn: "Ultrawide Studio Display Monitor",
    titleId: "Monitor Layar Lebar Studio",
    category: "artifact",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.58, 0.44, 0.18],
    primaryRole: "metal",
    secondaryRole: "emissive",
    primaryTintHex: 0x1e293b,
    secondaryTintHex: 0x38bdf8,
    sockets: {
      grip_point: { position: [0, 0.22, 0], rotationDeg: [0, 0, 0] },
    },
    joints: ["screen_tilt"],
    recommendedMotions: ["pop_in", "wobble_alert", "tilt_reveal"],
    tags: ["monitor", "screen", "display", "pc", "desktop", "dashboard", "tv", "layar", "komputer"],
  },
  {
    id: "tall-bookshelf",
    titleEn: "Walnut Four-Tier Study Bookshelf",
    titleId: "Rak Buku Kayu Empat Tingkat",
    category: "furniture",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [1.12, 1.88, 0.36],
    primaryRole: "wood",
    secondaryRole: "fabric",
    primaryTintHex: 0x6b4423,
    secondaryTintHex: 0x2563eb,
    sockets: {
      top_surface: { position: [0, 1.88, 0], rotationDeg: [0, 0, 0] },
      tier_1: { position: [0, 0.46, 0], rotationDeg: [0, 0, 0] },
      tier_2: { position: [0, 0.92, 0], rotationDeg: [0, 0, 0] },
      tier_3: { position: [0, 1.38, 0], rotationDeg: [0, 0, 0] },
    },
    recommendedMotions: ["shake_impact", "pop_in"],
    tags: ["bookshelf", "bookcase", "library", "archive", "study-shelf", "rak-buku", "perpustakaan"],
  },
  {
    id: "standing-mic",
    titleEn: "Stage Boom Broadcast Microphone",
    titleId: "Mikrofon Panggung & Podcast",
    category: "artifact",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.36, 1.46, 0.36],
    primaryRole: "metal",
    secondaryRole: "fabric",
    primaryTintHex: 0x334155,
    secondaryTintHex: 0x0f172a,
    sockets: {
      grip_point: { position: [0, 1.36, 0], rotationDeg: [0, 0, 0] },
    },
    joints: ["boom_tilt"],
    recommendedMotions: ["pop_in", "wobble_alert"],
    tags: ["microphone", "mic", "podcast", "stage", "singer", "speech", "standup", "mikrofon", "panggung"],
  },
  {
    id: "art-easel",
    titleEn: "Beechwood Studio Painting Easel",
    titleId: "Penyangga Kanvas Lukis Kayu",
    category: "furniture",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.68, 1.56, 0.62],
    primaryRole: "wood",
    secondaryRole: "paper",
    primaryTintHex: 0x9c673b,
    secondaryTintHex: 0xfefce8,
    sockets: {
      top_surface: { position: [0, 0.96, 0.08], rotationDeg: [0, 0, 0] },
    },
    recommendedMotions: ["tilt_reveal", "pop_in"],
    tags: ["easel", "canvas", "painting", "art", "artist", "gallery", "design", "kanvas", "lukisan"],
  },
  {
    id: "first-aid-kit",
    titleEn: "Emergency Cross First-Aid Case",
    titleId: "Kotak Obat P3K Darurat",
    category: "artifact",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.32, 0.24, 0.14],
    primaryRole: "paper",
    secondaryRole: "emissive",
    primaryTintHex: 0xf8fafc,
    secondaryTintHex: 0xdc2626,
    sockets: {
      grip_point: { position: [0, 0.24, 0], rotationDeg: [0, 0, 0] },
      top_surface: { position: [0, 0.24, 0], rotationDeg: [0, 0, 0] },
    },
    joints: ["lid_hinge"],
    recommendedMotions: ["drop_bounce", "wobble_alert", "hop_attention"],
    tags: ["first-aid", "medical", "health", "hospital", "doctor", "medicine", "emergency", "p3k", "obat", "medis"],
  },
  {
    id: "soccer-ball",
    titleEn: "Classic Panel Match Soccer Ball",
    titleId: "Bola Sepak Klasik",
    category: "artifact",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.24, 0.24, 0.24],
    primaryRole: "paper",
    secondaryRole: "fabric",
    primaryTintHex: 0xf8fafc,
    secondaryTintHex: 0x0f172a,
    sockets: {
      grip_point: { position: [0, 0.12, 0], rotationDeg: [0, 0, 0] },
    },
    recommendedMotions: ["drop_bounce", "hop_attention", "spin_once"],
    tags: ["ball", "soccer", "football", "sport", "game", "goal", "play", "bola", "olahraga"],
  },
  {
    id: "trophy-cup",
    titleEn: "Golden Championship Trophy Cup",
    titleId: "Piala Emas Kejuaraan",
    category: "artifact",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.24, 0.38, 0.2],
    primaryRole: "metal",
    secondaryRole: "wood",
    primaryTintHex: 0xfbbf24,
    secondaryTintHex: 0x451a03,
    sockets: {
      grip_point: { position: [0, 0.18, 0], rotationDeg: [0, 0, 0] },
    },
    recommendedMotions: ["rise_up", "tilt_reveal", "spin_once"],
    tags: ["trophy", "award", "champion", "winner", "prize", "cup", "victory", "piala", "juara"],
  },
  {
    id: "potted-cactus",
    titleEn: "Terracotta Ribbed Desert Cactus",
    titleId: "Kaktus Pot Terakota",
    category: "nature",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.28, 0.44, 0.28],
    primaryRole: "fabric",
    secondaryRole: "stone",
    primaryTintHex: 0x15803d,
    secondaryTintHex: 0xc2410c,
    sockets: {
      grip_point: { position: [0, 0.14, 0], rotationDeg: [0, 0, 0] },
    },
    recommendedMotions: ["pop_in", "wobble_alert"],
    tags: ["cactus", "succulent", "desert", "desk-plant", "kaktus", "tanaman-meja"],
  },
  {
    id: "wooden-crate",
    titleEn: "Slatted Warehouse Cargo Crate",
    titleId: "Peti Kayu Kargo Gudang",
    category: "furniture",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.58, 0.58, 0.58],
    primaryRole: "wood",
    secondaryRole: "metal",
    primaryTintHex: 0x8b5a2b,
    secondaryTintHex: 0x334155,
    sockets: {
      top_surface: { position: [0, 0.58, 0], rotationDeg: [0, 0, 0] },
      grip_point: { position: [0, 0.29, 0], rotationDeg: [0, 0, 0] },
    },
    recommendedMotions: ["drop_bounce", "shake_impact", "tip_over"],
    tags: ["crate", "cargo", "warehouse", "shipping", "supply", "wood-box", "peti-kayu", "kargo"],
  },
  {
    id: "traffic-cone",
    titleEn: "Reflective Orange Safety Cone",
    titleId: "Kerucut Lalu Lintas Oranye",
    category: "street",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.38, 0.68, 0.38],
    primaryRole: "emissive",
    secondaryRole: "paper",
    primaryTintHex: 0xf97316,
    secondaryTintHex: 0xf8fafc,
    sockets: {
      grip_point: { position: [0, 0.52, 0], rotationDeg: [0, 0, 0] },
    },
    recommendedMotions: ["drop_bounce", "tip_over", "wobble_alert"],
    tags: ["cone", "traffic-cone", "warning", "construction", "safety", "roadwork", "kerucut", "rambu-jalan"],
  },
  {
    id: "camping-tent",
    titleEn: "A-Frame Alpine Expedition Tent",
    titleId: "Tenda Kemah Segitiga",
    category: "nature",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [1.86, 1.32, 2.1],
    primaryRole: "fabric",
    secondaryRole: "wood",
    primaryTintHex: 0xd97706,
    secondaryTintHex: 0x5c371e,
    sockets: {
      top_surface: { position: [0, 1.32, 0], rotationDeg: [0, 0, 0] },
    },
    recommendedMotions: ["pop_in", "wobble_alert"],
    tags: ["tent", "camp", "camping", "outdoor", "expedition", "adventure", "tenda", "kemah"],
  },
  {
    id: "wooden-rowboat",
    titleEn: "Clinker-Planked Timber Rowboat",
    titleId: "Perahu Dayung Kayu Danau",
    category: "vehicle",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [1.06, 0.52, 2.36],
    primaryRole: "wood",
    secondaryRole: "metal",
    primaryTintHex: 0x7c4d2b,
    secondaryTintHex: 0x475569,
    sockets: {
      seat: { position: [0, 0.32, 0], rotationDeg: [0, 0, 0] },
      top_surface: { position: [0, 0.32, 0], rotationDeg: [0, 0, 0] },
    },
    recommendedMotions: ["slide_in", "tilt_reveal"],
    tags: ["rowboat", "canoe", "skiff", "dinghy", "river-boat", "lake", "sampan", "perahu-dayung"],
  },
  {
    id: "classroom-desk",
    titleEn: "Tubular Steel Student Desk",
    titleId: "Meja Belajar Siswa Kelas",
    category: "furniture",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.76, 0.74, 0.56],
    primaryRole: "wood",
    secondaryRole: "metal",
    primaryTintHex: 0x9c673b,
    secondaryTintHex: 0x334155,
    sockets: {
      top_surface: { position: [0, 0.74, 0], rotationDeg: [0, 0, 0] },
      center: { position: [0, 0.74, 0], rotationDeg: [0, 0, 0] },
    },
    recommendedMotions: ["pop_in", "slide_in"],
    tags: ["school-desk", "classroom", "student", "education", "exam", "lesson", "meja-sekolah", "kelas"],
  },
  {
    id: "espresso-machine",
    titleEn: "Chrome Cafe Espresso Brewer",
    titleId: "Mesin Kopi Espresso Kafe",
    category: "artifact",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.34, 0.4, 0.36],
    primaryRole: "metal",
    secondaryRole: "emissive",
    primaryTintHex: 0xcbd5e1,
    secondaryTintHex: 0xdc2626,
    sockets: {
      top_surface: { position: [0, 0.4, 0], rotationDeg: [0, 0, 0] },
      grip_point: { position: [0, 0.2, 0], rotationDeg: [0, 0, 0] },
    },
    recommendedMotions: ["wobble_alert", "shake_impact", "pop_in"],
    tags: ["coffee-machine", "espresso", "barista", "cafe-machine", "brew", "mesin-kopi"],
  },
  {
    id: "framed-picture",
    titleEn: "Gallery Oak Framed Artwork",
    titleId: "Bingkai Lukisan & Foto Kayu",
    category: "artifact",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.56, 0.44, 0.06],
    primaryRole: "wood",
    secondaryRole: "paper",
    primaryTintHex: 0x5c371e,
    secondaryTintHex: 0xe0f2fe,
    sockets: {
      grip_point: { position: [0, 0.22, 0], rotationDeg: [0, 0, 0] },
    },
    recommendedMotions: ["tilt_reveal", "pop_in", "wobble_alert"],
    tags: ["frame", "picture", "photo", "portrait", "certificate", "poster", "bingkai", "foto"],
  },
  {
    id: "shopping-cart",
    titleEn: "Wire Mesh Supermarket Trolley",
    titleId: "Troli Keranjang Belanja",
    category: "vehicle",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.58, 0.96, 0.88],
    primaryRole: "metal",
    secondaryRole: "emissive",
    primaryTintHex: 0x94a3b8,
    secondaryTintHex: 0xdc2626,
    sockets: {
      top_surface: { position: [0, 0.52, 0.06], rotationDeg: [0, 0, 0] },
      grip_point: { position: [0, 0.92, -0.4], rotationDeg: [0, 0, 0] },
    },
    recommendedMotions: ["slide_in", "shake_impact"],
    tags: ["cart", "shopping", "trolley", "market", "grocery", "retail", "store", "troli", "belanja"],
  },
  {
    id: "parcel-box",
    titleEn: "Taped Kraft Delivery Parcel",
    titleId: "Kotak Kardus Paket Kurir",
    category: "artifact",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.38, 0.32, 0.34],
    primaryRole: "paper",
    secondaryRole: "wood",
    primaryTintHex: 0xc89d6c,
    secondaryTintHex: 0x92400e,
    sockets: {
      top_surface: { position: [0, 0.32, 0], rotationDeg: [0, 0, 0] },
      grip_point: { position: [0, 0.16, 0], rotationDeg: [0, 0, 0] },
    },
    joints: ["flap_open"],
    recommendedMotions: ["drop_bounce", "hop_attention", "shake_impact"],
    tags: ["parcel", "cardboard", "package", "delivery", "unboxing", "courier", "paket", "kardus"],
  },
  {
    id: "steel-toolbox",
    titleEn: "Red Cantilever Mechanic Toolbox",
    titleId: "Kotak Perkakas Besi Merah",
    category: "artifact",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.46, 0.24, 0.22],
    primaryRole: "metal",
    secondaryRole: "metal",
    primaryTintHex: 0xdc2626,
    secondaryTintHex: 0x94a3b8,
    sockets: {
      top_surface: { position: [0, 0.24, 0], rotationDeg: [0, 0, 0] },
      grip_point: { position: [0, 0.24, 0], rotationDeg: [0, 0, 0] },
    },
    joints: ["lid_open"],
    recommendedMotions: ["drop_bounce", "shake_impact"],
    tags: ["toolbox", "tools", "repair", "wrench", "mechanic", "engineer", "fix", "kotak-perkakas", "bengkel"],
  },
  {
    id: "watering-can",
    titleEn: "Galvanized Garden Watering Can",
    titleId: "Penyiram Tanaman Taman",
    category: "artifact",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.38, 0.3, 0.2],
    primaryRole: "metal",
    secondaryRole: "wood",
    primaryTintHex: 0x16a34a,
    secondaryTintHex: 0xd97706,
    sockets: {
      grip_point: { position: [-0.06, 0.26, 0], rotationDeg: [0, 0, 0] },
    },
    recommendedMotions: ["tilt_reveal", "pop_in"],
    tags: ["watering-can", "garden", "grow", "water-plant", "farming", "penyiram", "kebun"],
  },
  {
    id: "luggage-suitcase",
    titleEn: "Hard-Shell Rolling Travel Suitcase",
    titleId: "Koper Roda Perjalanan",
    category: "artifact",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.44, 0.68, 0.26],
    primaryRole: "metal",
    secondaryRole: "fabric",
    primaryTintHex: 0x0284c7,
    secondaryTintHex: 0x1e293b,
    sockets: {
      grip_point: { position: [0, 0.68, 0], rotationDeg: [0, 0, 0] },
      top_surface: { position: [0, 0.62, 0], rotationDeg: [0, 0, 0] },
    },
    joints: ["handle_extend"],
    recommendedMotions: ["slide_in", "drop_bounce", "tip_over"],
    tags: ["suitcase", "luggage", "airport", "trip", "vacation", "journey", "koper", "liburan"],
  },
  {
    id: "park-bench-lamp",
    titleEn: "Promenade Bench & Warm Lantern Post",
    titleId: "Bangku & Lampu Taman Kota",
    category: "street",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [1.68, 2.45, 0.68],
    primaryRole: "wood",
    secondaryRole: "emissive",
    primaryTintHex: 0x7c4d2b,
    secondaryTintHex: 0xfbbf24,
    sockets: {
      seat: { position: [0, 0.45, 0.06], rotationDeg: [0, 0, 0] },
      top_surface: { position: [0, 0.45, 0.06], rotationDeg: [0, 0, 0] },
    },
    recommendedMotions: ["pop_in"],
    tags: ["street-bench", "promenade", "plaza", "evening-park", "avenue", "taman-kota"],
  },
  // --- Built-in Alamehan Character Family & Filmic Railway Heroes (Promoted v3) ---
  {
    id: "alamehan-character",
    titleEn: "Alamehan Hero Character (2.5D Expressive)",
    titleId: "Karakter Utama Alamehan (Ekspresif 2.5D)",
    category: "artifact",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.56, 1.54, 0.34],
    primaryRole: "fabric",
    secondaryRole: "skin",
    primaryTintHex: 0x2563eb,
    secondaryTintHex: 0xf4cfa8,
    rig: {
      contract: "mehan-rig/v1",
      kind: "humanoid",
    },
    sockets: {
      hand_r: { position: [-0.26, 0.88, 0.08], rotationDeg: [0, 0, 0] },
      hand_l: { position: [0.26, 0.88, 0.08], rotationDeg: [0, 0, 0] },
      head_top: { position: [0, 1.54, 0], rotationDeg: [0, 0, 0] },
    },
    joints: [
      "hips_height",
      "spine_pitch",
      "spine_yaw",
      "head_pitch",
      "head_yaw",
      "shoulder_l_pitch",
      "shoulder_l_abduct",
      "elbow_l_flex",
      "shoulder_r_pitch",
      "shoulder_r_abduct",
      "elbow_r_flex",
      "hip_l_pitch",
      "knee_l_flex",
      "hip_r_pitch",
      "knee_r_flex",
    ],
    sourceOrigin: "builtin",
    tags: ["alamehan", "character", "hero", "humanoid", "protagonist", "host", "expressive"],
  },
  {
    id: "alamehan-npc",
    titleEn: "Alamehan Neutral NPC (Modular Cast)",
    titleId: "Karakter NPC Netral Alamehan (Modular)",
    category: "artifact",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [0.54, 1.48, 0.34],
    primaryRole: "fabric",
    secondaryRole: "skin",
    primaryTintHex: 0x475569,
    secondaryTintHex: 0xf4cfa8,
    rig: {
      contract: "mehan-rig/v1",
      kind: "humanoid",
    },
    sockets: {
      hand_r: { position: [-0.25, 0.85, 0.08], rotationDeg: [0, 0, 0] },
      hand_l: { position: [0.25, 0.85, 0.08], rotationDeg: [0, 0, 0] },
      head_top: { position: [0, 1.48, 0], rotationDeg: [0, 0, 0] },
    },
    joints: [
      "hips_height",
      "spine_pitch",
      "spine_yaw",
      "head_pitch",
      "head_yaw",
      "shoulder_l_pitch",
      "shoulder_l_abduct",
      "elbow_l_flex",
      "shoulder_r_pitch",
      "shoulder_r_abduct",
      "elbow_r_flex",
      "hip_l_pitch",
      "knee_l_flex",
      "hip_r_pitch",
      "knee_r_flex",
    ],
    sourceOrigin: "builtin",
    tags: ["npc", "alamehan", "character", "humanoid", "modular", "engineer", "cast", "supporting"],
  },
  {
    id: "sand-locomotive-blue",
    titleEn: "Prussian Blue Sand Locomotive",
    titleId: "Lokomotif Pasir Biru Prusia",
    category: "vehicle",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [1.82, 2.86, 8.7],
    frontYawOffsetDeg: 180,
    primaryRole: "paper",
    secondaryRole: "metal",
    primaryTintHex: 0x1c5d85,
    secondaryTintHex: 0xd9a74a,
    sockets: {
      cab_window: { position: [-0.36, 0.74, 1.66], rotationDeg: [0, -86, 0] },
      cab_window_right: { position: [0.36, 0.74, 1.66], rotationDeg: [0, 86, 0] },
      lever_grip: { position: [-0.18, 1.88, 1.16], rotationDeg: [0, 0, 0] },
      top_deck: { position: [0, 2.6, 1.68], rotationDeg: [0, 0, 0] },
    },
    sourceOrigin: "builtin",
    tags: ["locomotive", "train", "railway", "sand-dome", "tender", "spoked-wheels", "vehicle"],
  },
  {
    id: "rival-locomotive-red",
    titleEn: "Barn-Crimson Mountain Locomotive",
    titleId: "Lokomotif Gunung Merah Tua",
    category: "vehicle",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [1.82, 2.86, 8.7],
    frontYawOffsetDeg: 180,
    primaryRole: "paper",
    secondaryRole: "metal",
    primaryTintHex: 0x942c24,
    secondaryTintHex: 0xd9a74a,
    sockets: {
      cab_window: { position: [-0.36, 0.74, 1.66], rotationDeg: [0, -86, 0] },
      cab_window_right: { position: [0.36, 0.74, 1.66], rotationDeg: [0, 86, 0] },
      top_deck: { position: [0, 2.6, 1.68], rotationDeg: [0, 0, 0] },
    },
    sourceOrigin: "builtin",
    tags: ["locomotive", "train", "railway", "crimson", "tender", "spoked-wheels", "vehicle"],
  },
  {
    id: "freight-boxcar",
    titleEn: "Weathered Timber Freight Boxcar",
    titleId: "Gerbong Kargo Kayu Klasik",
    category: "vehicle",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [1.72, 2.55, 5.18],
    primaryRole: "paper",
    secondaryRole: "wood",
    primaryTintHex: 0x784f34,
    secondaryTintHex: 0x8f4030,
    sockets: {
      top_deck: { position: [0, 2.55, 0], rotationDeg: [0, 0, 0] },
    },
    sourceOrigin: "builtin",
    tags: ["boxcar", "freight", "train", "wagon", "railway", "cargo", "vehicle"],
  },
  {
    id: "depot-sand-tower",
    titleEn: "Timber Sand-Supply Depot Tower",
    titleId: "Menara Pasokan Pasir Stasiun",
    category: "street",
    license: "PROCEDURAL-CLEANROOM",
    dimensions: [2.2, 3.92, 1.55],
    primaryRole: "paper",
    secondaryRole: "wood",
    primaryTintHex: 0x1c5d85,
    secondaryTintHex: 0x7a5130,
    sockets: {
      top_surface: { position: [0, 2.15, 0], rotationDeg: [0, 0, 0] },
    },
    sourceOrigin: "builtin",
    tags: ["sand-tower", "depot", "station", "railway", "silo", "timber"],
  },
];

/**
 * 12 legacy rough crash-test / placeholder prototype props pruned from active creator UI & `UPSTREAM_PROPS`.
 * Legacy episode JSON referencing any of these IDs gracefully resolves via `LEGACY_PROP_ALIASES` in `findCatalogProp`.
 */
export const PRUNED_LEGACY_PROP_IDS: ReadonlySet<string> = new Set([
  "rage-sedan",
  "explosive-barrel",
  "street-barrier",
  "traffic-cone",
  "sand3d-moss-mound",
  "sand3d-boulder",
  "sand3d-pond",
  "sand3d-crystals",
  "sand3d-gate",
  "sand3d-rack",
  "first-aid-kit",
  "shopping-cart",
]);

const LEGACY_PROP_ALIASES: Readonly<Record<string, string>> = {
  "rage-sedan": "sand-locomotive-blue",
  "explosive-barrel": "steel-toolbox",
  "street-barrier": "park-bench-lamp",
  "traffic-cone": "vintage-lantern",
  "sand3d-moss-mound": "oak-tree",
  "sand3d-boulder": "boulder-formation",
  "sand3d-pond": "wooden-sailboat",
  "sand3d-crystals": "aqua-regia-jar",
  "sand3d-gate": "wooden-door",
  "sand3d-rack": "lab-shelf",
  "first-aid-kit": "steel-toolbox",
  "shopping-cart": "luggage-suitcase",
  "bank-alamehan-character": "alamehan-character",
  "bank-alamehan-npc": "alamehan-npc",
  "bank-sand-locomotive-blue": "sand-locomotive-blue",
  "bank-rival-locomotive-red": "rival-locomotive-red",
  "bank-freight-boxcar": "freight-boxcar",
  "bank-depot-sand-tower": "depot-sand-tower",
};

export const UPSTREAM_PROPS: readonly CatalogPropEntry[] = RAW_UPSTREAM_PROPS.filter(
  (prop) => !PRUNED_LEGACY_PROP_IDS.has(prop.id),
).map((prop) => {
  const glbJoints = BUILTIN_GLB_JOINT_MAP[prop.id];
  if (!glbJoints || glbJoints.length === 0) return prop;
  const mergedJoints = Array.from(new Set([...(prop.joints ?? []), ...glbJoints]));
  return {
    ...prop,
    joints: mergedJoints,
    nJoints: mergedJoints.length,
  };
});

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
  // reference-short Mechanical, Weather & Infographic UI Foley Pack
  { id: "steam-chug", category: "vehicle", durationSec: 0.9, license: "PROCEDURAL-CLEANROOM", tags: ["train", "locomotive", "steam", "chug", "railway"] },
  { id: "wheel-screech", category: "vehicle", durationSec: 0.85, license: "PROCEDURAL-CLEANROOM", tags: ["rail", "train", "slip", "metal", "sparks", "friction"] },
  { id: "sand-hiss", category: "foley", durationSec: 0.8, license: "PROCEDURAL-CLEANROOM", tags: ["sand", "grit", "spray", "air", "valve", "traction"] },
  { id: "lever-clank", category: "foley", durationSec: 0.28, license: "PROCEDURAL-CLEANROOM", tags: ["lever", "switch", "clank", "cab", "metal", "mechanism"] },
  { id: "ui-pop", category: "transition", durationSec: 0.16, license: "PROCEDURAL-CLEANROOM", tags: ["hud", "badge", "ui", "pop", "infographic", "counter"] },
  { id: "rain-drizzle", category: "foley", durationSec: 1.4, license: "PROCEDURAL-CLEANROOM", tags: ["rain", "drizzle", "weather", "storm", "wet"] },
];

const customBankPropsMap = new Map<string, CatalogPropEntry>();

/**
 * Registers user-pinned `custom-library/asset-bank/` `.glb` prop metadata at runtime
 * so `findCatalogProp`, `buildCatalogIndex`, `matchUniversalCatalogArchetype`, and `queryCatalog`
 * treat Local Asset Bank entries as first-class offline catalog props.
 */
export function registerCustomCatalogProps(entries: readonly CatalogPropEntry[]): void {
  for (const entry of entries) {
    customBankPropsMap.set(entry.id, {
      ...entry,
      sourceOrigin: entry.sourceOrigin ?? "local_bank",
    });
  }
}

export function getRegisteredCustomCatalogProps(): CatalogPropEntry[] {
  return [...customBankPropsMap.values()];
}

export function clearCustomCatalogProps(
  originFilter?: "local_bank" | "sand3d_shard",
): void {
  if (!originFilter) {
    customBankPropsMap.clear();
    return;
  }
  for (const [key, entry] of customBankPropsMap) {
    if ((entry.sourceOrigin ?? "local_bank") === originFilter) {
      customBankPropsMap.delete(key);
    }
  }
}

export function getAllAvailableCatalogProps(): CatalogPropEntry[] {
  if (customBankPropsMap.size === 0) {
    return [...UPSTREAM_PROPS];
  }
  const merged = new Map<string, CatalogPropEntry>();
  for (const p of UPSTREAM_PROPS) {
    merged.set(p.id, p);
  }
  for (const [id, entry] of customBankPropsMap) {
    merged.set(id, entry);
  }
  return [...merged.values()];
}

export function buildCatalogIndex(): CatalogIndexV1 {
  return {
    schemaVersion: 1,
    props: getAllAvailableCatalogProps(),
    costumes: [...UPSTREAM_COSTUMES],
    stemPacks: [...UPSTREAM_STEM_PACKS],
    sfx: [...UPSTREAM_SFX_CUES],
  };
}

type CatalogEntryProvider = (propId: string) => CatalogPropEntry | undefined;
const entryProviders: CatalogEntryProvider[] = [];

/**
 * Adds a source of catalog entries made on demand (the Noun Kit's recipes): `findCatalogProp`
 * asks it for an id it does not know, and keeps what it gets.
 */
export function registerCatalogEntryProvider(provider: CatalogEntryProvider): void {
  if (!entryProviders.includes(provider)) entryProviders.push(provider);
}

export function findCatalogProp(propId: string): CatalogPropEntry | undefined {
  const direct = customBankPropsMap.get(propId) ?? UPSTREAM_PROPS.find((p) => p.id === propId);
  if (direct) return direct;
  for (const provide of entryProviders) {
    const made = provide(propId);
    if (made) {
      customBankPropsMap.set(made.id, made);
      return made;
    }
  }
  const alias = LEGACY_PROP_ALIASES[propId];
  if (alias) {
    return customBankPropsMap.get(alias) ?? UPSTREAM_PROPS.find((p) => p.id === alias);
  }
  return RAW_UPSTREAM_PROPS.find((p) => p.id === propId);
}

export function findCatalogCostume(costumeId: string): CatalogCostumeEntry | undefined {
  return UPSTREAM_COSTUMES.find((c) => c.id === costumeId);
}

/**
 * Deterministically resolves any natural-language object noun or `sand3d` search query
 * to the closest built-in or pinned Local Bank `.glb` archetype for `0ms` offline fallback.
 */
export function matchUniversalCatalogArchetype(rawQuery: string): CatalogPropEntry {
  const tokens = rawQuery
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);

  const allProps = getAllAvailableCatalogProps();
  let best: CatalogPropEntry = allProps.find((p) => p.id === "studio-desk") ?? allProps[0]!;
  let bestScore = -1;

  for (const prop of allProps) {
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
  const allProps = getAllAvailableCatalogProps();
  if (!q) {
    return {
      props: allProps,
      costumes: [...UPSTREAM_COSTUMES],
      stemPacks: [...UPSTREAM_STEM_PACKS],
      sfx: [...UPSTREAM_SFX_CUES],
    };
  }
  const matches = (id: string, tags: readonly string[], title = "") =>
    id.toLowerCase().includes(q) ||
    title.toLowerCase().includes(q) ||
    tags.some((t) => t.toLowerCase().includes(q));

  return {
    props: allProps.filter((p) => matches(p.id, p.tags, `${p.titleEn} ${p.titleId}`)),
    costumes: UPSTREAM_COSTUMES.filter((c) => matches(c.id, c.tags, `${c.titleEn} ${c.titleId}`)),
    stemPacks: UPSTREAM_STEM_PACKS.filter((s) => matches(s.id, s.tags, `${s.titleEn} ${s.titleId}`)),
    sfx: UPSTREAM_SFX_CUES.filter((x) => matches(x.id, x.tags)),
  };
}
