import { z } from "zod";
import { TimeAnchorSchema } from "./time-anchor.js";

export const PipelineStageIdSchema = z.enum([
  "story",
  "world",
  "assets",
  "scene",
  "voice",
  "qa",
]);
export type PipelineStageId = z.infer<typeof PipelineStageIdSchema>;

export const WorldSignboardSpecSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/).optional(),
  text: z.string().min(1).max(80),
  subtext: z.string().max(80).optional(),
  position: z.tuple([z.number(), z.number(), z.number()]),
  rotationDeg: z.tuple([z.number(), z.number(), z.number()]).default([0, 0, 0]),
  widthM: z.number().positive().max(16).default(2.6),
  heightM: z.number().positive().max(8).default(0.76),
  bgHex: z.number().int().min(0).max(0xffffff).default(0x52341e),
  textHex: z.number().int().min(0).max(0xffffff).default(0xfbf5e6),
  borderHex: z.number().int().min(0).max(0xffffff).default(0xd9a74a),
  postStyle: z.enum(["hanging_wood", "twin_post", "wall_plaque", "metal_sign"]).default("hanging_wood"),
});
export type WorldSignboardSpec = z.infer<typeof WorldSignboardSpecSchema>;

export const WorldWeatherKindSchema = z.enum([
  "none",
  "drizzle_rain",
  "autumn_leaves",
  "snow",
  "embers",
  "overcast",
  "storm",
  "blizzard",
  "fog",
  "heat",
]);
export type WorldWeatherKind = z.infer<typeof WorldWeatherKindSchema>;

export const WorldGodRaysSpecSchema = z.object({
  enabled: z.boolean().default(false),
  intensity: z.number().min(0.05).max(2).default(0.65),
  colorHex: z.number().int().min(0).max(0xffffff).default(0xfff1c9),
  origin: z.tuple([z.number(), z.number(), z.number()]).default([-12, 16, -8]),
  target: z.tuple([z.number(), z.number(), z.number()]).default([0, 1.5, 0]),
  beamCount: z.number().int().min(1).max(8).default(4),
});
export type WorldGodRaysSpec = z.infer<typeof WorldGodRaysSpecSchema>;

export const WorldTerrainSpecSchema = z.object({
  sizeM: z.number().positive().max(400).default(150),
  hillAmplitudeM: z.number().min(0).max(32).default(7.5),
  hillFrequency: z.number().positive().max(0.25).default(0.048),
  valleyClearHalfWidthM: z.number().min(0).max(30).default(6.5),
  meadowHex: z.number().int().min(0).max(0xffffff).default(0x6e8544),
  ridgeHex: z.number().int().min(0).max(0xffffff).default(0x4c623a),
  soilHex: z.number().int().min(0).max(0xffffff).default(0x7c6852),
  snowCapHex: z.number().int().min(0).max(0xffffff).optional(),
});
export type WorldTerrainSpec = z.infer<typeof WorldTerrainSpecSchema>;

export const WorldGradeSplineSpecSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  kind: z.enum(["rail", "road", "river", "path"]).default("path"),
  points: z.array(z.tuple([z.number(), z.number(), z.number()])).min(2),
  widthM: z.number().positive().max(24).default(1.72),
  ballastHex: z.number().int().min(0).max(0xffffff).default(0x6c655c),
  surfaceHex: z.number().int().min(0).max(0xffffff).default(0x475569),
  sleeperSpacingM: z.number().positive().max(3).default(0.58),
  fallenLeaves: z.boolean().default(false),
});
export type WorldGradeSplineSpec = z.infer<typeof WorldGradeSplineSpecSchema>;

export const WorldInteriorFinishSpecSchema = z.object({
  enabled: z.boolean().default(false),
  roomSize: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]).default([9, 4.2, 8]),
  floorPattern: z.enum(["checkered", "timber_planks", "stone_tile"]).default("checkered"),
  floorPrimaryHex: z.number().int().min(0).max(0xffffff).default(0xe5dfd1),
  floorSecondaryHex: z.number().int().min(0).max(0xffffff).default(0x2f343d),
  wallPattern: z.enum(["striped_wallpaper", "plaster", "wood_panel"]).default("striped_wallpaper"),
  wallPrimaryHex: z.number().int().min(0).max(0xffffff).default(0x889982),
  wallSecondaryHex: z.number().int().min(0).max(0xffffff).default(0x768770),
  wainscotHex: z.number().int().min(0).max(0xffffff).default(0x4f3422),
  windowSunbeam: z.boolean().default(true),
  doorwayOpen: z.boolean().default(true),
  /**
   * What kind of room this is. When set, the Set Dresser furnishes the walls the way such a room
   * is furnished (counters and cabinets, benches and glassware, bookcases, boards, windows).
   */
  roomType: z
    .enum(["kitchen", "lab", "study", "classroom", "workshop", "cafe", "bedroom", "living", "office", "generic"])
    .optional(),
  /** Accent colour for textiles and details (curtains, rug, lamp shades). */
  accentHex: z.number().int().min(0).max(0xffffff).optional(),
  /** Varies the dressing layout and clutter between films. */
  dressingSeed: z.number().int().optional(),
});
export type WorldInteriorFinishSpec = z.infer<typeof WorldInteriorFinishSpecSchema>;

export const WorldFoliageScatterSpecSchema = z.object({
  enabled: z.boolean().default(true),
  treeCount: z.number().int().min(0).max(260).default(96),
  bushCount: z.number().int().min(0).max(220).default(70),
  rockCount: z.number().int().min(0).max(120).default(36),
  seed: z.number().int().default(42),
  minClearanceFromSplineM: z.number().min(1).max(20).default(3.6),
  palette: z.enum(["meadow_olive", "autumn_amber", "alpine_pine", "coastal_sage"]).default("meadow_olive"),
  /** Nothing grows within this distance of the stage centre (the action and its cameras). */
  clearRadiusM: z.number().min(0).max(60).default(0),
  /** Snow lies on rocks and bushes. */
  snowCover: z.boolean().default(false),
});
export type WorldFoliageScatterSpec = z.infer<typeof WorldFoliageScatterSpecSchema>;

export const WorldStructurePieceSpecSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  kind: z.enum(["station_shelter", "stone_cottage", "wooden_fence", "timber_bridge", "water_tank", "lamp_post"]),
  position: z.tuple([z.number(), z.number(), z.number()]),
  yawDeg: z.number().default(0),
  scale: z.number().positive().max(8).default(1),
  primaryHex: z.number().int().min(0).max(0xffffff).optional(),
  roofHex: z.number().int().min(0).max(0xffffff).optional(),
  label: z.string().max(48).optional(),
});
export type WorldStructurePieceSpec = z.infer<typeof WorldStructurePieceSpecSchema>;

export const WorldKitV1Schema = z.object({
  schema: z.literal("mehan.world_kit/v1").default("mehan.world_kit/v1"),
  worldId: z.string().regex(/^[a-z0-9-]+$/).default("custom-world"),
  title: z.string().min(1).max(120).default("Custom Storybook World"),
  baseBuilder: z
    .enum([
      "interior_room",
      "exterior_trench",
      "exterior_road",
      "diorama_island",
      "whitebox_arena",
      "open_horizon",
      "coastal_water",
      "planet_surface",
      "forest_clearing",
      "editorial_cyclorama",
      "valley_corridor",
      "railway_pass",
      "underwater_reef",
      "space_void",
      "micro_world",
      "cross_section",
    ])
    .default("open_horizon"),
  lightMood: z
    .enum([
      "daylight",
      "golden_hour",
      "overcast_storm",
      "dusk",
      "tense_lab",
      "practical_night",
      "foggy_blue",
      "ember",
      "studio_bright",
    ])
    .default("daylight"),
  timeOfDay01: z.number().min(0).max(1).default(0.42),
  keyFillRatio: z.number().min(1).max(8).default(4.5),
  weather: WorldWeatherKindSchema.default("none"),
  fogColorHex: z.number().int().min(0).max(0xffffff).optional(),
  fogDensity: z.number().min(0).max(0.08).optional(),
  terrain: WorldTerrainSpecSchema.optional(),
  gradeSplines: z.array(WorldGradeSplineSpecSchema).default([]),
  interiorFinish: WorldInteriorFinishSpecSchema.optional(),
  signboards: z.array(WorldSignboardSpecSchema).default([]),
  foliage: WorldFoliageScatterSpecSchema.optional(),
  structures: z.array(WorldStructurePieceSpecSchema).default([]),
  godRays: WorldGodRaysSpecSchema.optional(),
  notes: z.string().max(600).optional(),
});
export type WorldKitV1 = z.infer<typeof WorldKitV1Schema>;

export const StoryBriefBeatOutlineSchema = z.object({
  id: z.string().regex(/^b\d{2,3}$/),
  sceneId: z.string().regex(/^s\d{2,3}$/).default("s01"),
  speaker: z.string().regex(/^(narrator|actor:[a-z0-9-]+)$/).default("narrator"),
  rawScript: z.string().min(1).max(400),
  visualBeat: z.string().min(1).max(320),
  cameraIdea: z.string().max(180).optional(),
  hudIdea: z.string().max(180).optional(),
  sfxIdea: z.string().max(120).optional(),
});
export type StoryBriefBeatOutline = z.infer<typeof StoryBriefBeatOutlineSchema>;

export const StoryBriefV1Schema = z.object({
  schema: z.literal("mehan.story_brief/v1").default("mehan.story_brief/v1"),
  episodeSlug: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1).max(140),
  episodeLang: z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/).default("en"),
  storyGenre: z.enum(["factual", "fiction", "promo", "simulation_take"]).default("factual"),
  canvasFormat: z.enum(["16:9", "9:16", "1:1"]).default("16:9"),
  speechSpeed: z.number().min(0.8).max(1.5).default(1.18),
  hook: z.string().min(1).max(240),
  logline: z.string().min(1).max(500),
  visualDirection: z.string().max(500).default("2.5D inked storybook gouache over rich tactile 3D miniature world"),
  castPlan: z
    .array(
      z.object({
        id: z.string().regex(/^[a-z0-9-]+$/),
        displayName: z.string().min(1).max(60),
        rigStyle: z.enum(["alamehan", "alamehan_npc", "custom_glb"]).default("alamehan"),
        accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
        accessory: z
          .enum(["none", "glasses", "cap", "tie", "headband", "hardhat", "moustache", "beard", "top_hat", "straw_hat", "crown", "chef_hat", "helmet", "space_helmet", "scarf"])
          .default("none"),
        role: z.string().max(140),
      }),
    )
    .default([]),
  requiredProps: z
    .array(
      z.object({
        id: z.string().regex(/^[a-z0-9-]+$/),
        name: z.string().min(1).max(100),
        method: z.enum(["builtin_catalog", "sculta_hero", "foundry_json"]).default("builtin_catalog"),
        notes: z.string().max(240).optional(),
      }),
    )
    .default([]),
  beats: z.array(StoryBriefBeatOutlineSchema).min(1),
  sources: z
    .array(
      z.object({
        claim: z.string().min(1),
        title: z.string().min(1),
        urlOrCitation: z.string().min(1),
      }),
    )
    .default([]),
});
export type StoryBriefV1 = z.infer<typeof StoryBriefV1Schema>;

export const InfographicRaceTrackPinSchema = z.object({
  id: z.string().min(1),
  label: z.string().max(32).optional(),
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  progressStart01: z.number().min(0).max(1),
  progressEnd01: z.number().min(0).max(1),
  icon: z.enum(["train", "pin", "dot"]).default("pin"),
});

export const InfographicHudWidgetSchema = z.object({
  id: z.string().min(1),
  at: TimeAnchorSchema,
  durationSec: z.number().positive().max(120),
  kind: z.enum([
    "elevation_race_map",
    "hero_stage_pill",
    "gauge_meter",
    "versus_bar",
    "floating_counter",
    // F8 graphics
    "badge",
    "stamp_check",
    "stamp_cross",
    "mini_chart",
    "archival_photo",
    "calendar",
    "clock",
    "map_route",
  ]),
  title: z.string().max(64).optional(),
  subtitle: z.string().max(80).optional(),
  accentHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  position: z.enum(["top_center", "top_left", "top_right", "bottom_left", "bottom_right", "center_top"]).default("top_center"),
  // elevation_race_map fields
  hills: z.array(z.string().max(24)).optional(),
  elevationProfile: z.array(z.number().min(0).max(1)).optional(),
  tracks: z.array(InfographicRaceTrackPinSchema).optional(),
  // gauge_meter / versus_bar fields
  valueStart01: z.number().min(0).max(1).optional(),
  valueEnd01: z.number().min(0).max(1).optional(),
  unit: z.string().max(24).optional(),
  leftLabel: z.string().max(32).optional(),
  rightLabel: z.string().max(32).optional(),
  leftColorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  rightColorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  // floating_counter fields
  counterText: z.string().max(32).optional(),
  // mini_chart: bars that grow in; the last one is highlighted
  chartValues: z.array(z.object({ label: z.string().max(16), value: z.number().min(0) })).max(6).optional(),
  // calendar: the date (or year) shown; it flips from `dateFromText` when given
  dateText: z.string().max(24).optional(),
  dateFromText: z.string().max(24).optional(),
  // clock: the hands sweep from one hour to another (0-24, decimals for minutes)
  clockFromH: z.number().min(0).max(24).optional(),
  clockToH: z.number().min(0).max(24).optional(),
  screenAnchor: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]).optional(),
  popSfx: z.boolean().default(true),
});
export type InfographicHudWidget = z.infer<typeof InfographicHudWidgetSchema>;

export const PropDecalSpecSchema = z.object({
  text: z.string().min(1).max(64),
  subtext: z.string().max(64).optional(),
  position: z.tuple([z.number(), z.number(), z.number()]),
  rotationDeg: z.tuple([z.number(), z.number(), z.number()]).default([0, 90, 0]),
  widthM: z.number().positive().max(8).default(1.6),
  heightM: z.number().positive().max(4).default(0.45),
  bgHex: z.number().int().min(0).max(0xffffff).optional(),
  textHex: z.number().int().min(0).max(0xffffff).default(0xfbf5e6),
  borderHex: z.number().int().min(0).max(0xffffff).optional(),
});
export type PropDecalSpec = z.infer<typeof PropDecalSpecSchema>;
