import { z } from "zod";
import {
  InfographicHudWidgetSchema,
  PropDecalSpecSchema,
  WorldGodRaysSpecSchema,
  WorldKitV1Schema,
  WorldSignboardSpecSchema,
  WorldWeatherKindSchema,
} from "./pipeline-stages.schema.js";
import { TimeAnchorSchema } from "./time-anchor.js";
import type { EpisodeWordMap } from "./word-map.schema.js";

export const SemanticPlacementSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("ground"),
    x: z.number(),
    z: z.number(),
    yawDeg: z.number().default(0),
  }),
  z.object({
    mode: z.literal("surface"),
    targetId: z.string().min(1),
    socket: z.string().min(1).optional(),
    align: z.enum(["center", "left", "right", "front", "back"]).default("center"),
    offsetXZ: z.tuple([z.number(), z.number()]).default([0, 0]),
  }),
  z.object({
    mode: z.literal("hold"),
    actorId: z.string().min(1),
    hand: z.enum(["left", "right"]),
  }),
  z.object({
    mode: z.literal("manual"),
    position: z.tuple([z.number(), z.number(), z.number()]),
    rotationDeg: z.tuple([z.number(), z.number(), z.number()]),
    scale: z.number().positive().default(1),
  }),
]);

export type SemanticPlacement = z.infer<typeof SemanticPlacementSchema>;

const HexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/**
 * Derived light plan (written by the Look Resolver from the intent's time, weather and
 * setting; never hand-authored). When present the engine applies it to any style pack's rig:
 * sun direction, intensity per light role, exposure, fog and ground tint.
 */
export const LightPlanSchema = z.object({
  sunElevationDeg: z.number().min(-20).max(90),
  sunAzimuthDeg: z.number().min(-180).max(180),
  key: z.number().min(0).max(12),
  fill: z.number().min(0).max(8),
  hemi: z.number().min(0).max(8),
  rim: z.number().min(0).max(8),
  practical: z.number().min(0).max(12),
  keyColorHex: HexColorSchema.optional(),
  practicalColorHex: HexColorSchema.optional(),
  exposure: z.number().min(0.2).max(3),
  /** Soft eye light carried with the camera (falls off with distance: lifts close-ups only). */
  cameraFill: z.number().min(0).max(4).optional(),
  /** Props that are light sources (candle, lamp, lantern): each gets a practical light inside it. */
  practicalEntityIds: z.array(z.string()).max(4).optional(),
  fogColorHex: HexColorSchema.optional(),
  fogDensity: z.number().min(0).max(0.2).optional(),
  groundTintHex: HexColorSchema.optional(),
  /** Sky dome palette for outdoor sets (time of day blended toward the weather's grey). */
  sky: z
    .object({
      zenithHex: HexColorSchema,
      midHex: HexColorSchema,
      horizonHex: HexColorSchema,
      groundHex: HexColorSchema,
      ridgeFarHex: HexColorSchema,
      ridgeNearHex: HexColorSchema,
      sunHex: HexColorSchema,
      cloudHex: HexColorSchema,
      intensity: z.number().min(0.1).max(3),
      clouds: z.boolean(),
      /** Star field strength (night skies, space). */
      stars: z.number().min(0).max(1).optional(),
      /** Distant ridges on the horizon (false under water and in space). */
      ridges: z.boolean().optional(),
      /** No ground below the horizon and no haze belt: open space all round. */
      void: z.boolean().optional(),
      /** A planet or moon hanging in the sky. */
      planet: z
        .object({
          colorHex: HexColorSchema,
          rimHex: HexColorSchema,
          /** Angular radius in degrees. */
          sizeDeg: z.number().min(1).max(70),
          elevationDeg: z.number().min(-60).max(85),
          azimuthDeg: z.number().min(-180).max(180),
        })
        .optional(),
    })
    .optional(),
  indoor: z.boolean().default(false),
});
export type LightPlan = z.infer<typeof LightPlanSchema>;

export const EnvironmentSpecSchema = z.object({
  builder: z.enum([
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
  ]),
  params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
  lightMood: z.enum([
    "daylight",
    "golden_hour",
    "overcast_storm",
    "dusk",
    "tense_lab",
    "practical_night",
    "foggy_blue",
    "ember",
    "studio_bright",
  ]),
  timeOfDay01: z.number().min(0).max(1).default(0.35),
  weather: WorldWeatherKindSchema.optional(),
  keyFillRatio: z.number().min(1).max(8).optional(),
  signboards: z.array(WorldSignboardSpecSchema).optional(),
  godRays: WorldGodRaysSpecSchema.optional(),
  worldKit: WorldKitV1Schema.optional(),
  lightPlan: LightPlanSchema.optional(),
});

export type EnvironmentSpec = z.infer<typeof EnvironmentSpecSchema>;

export const AssetAssemblyPolicySchema = z.enum([
  "local_only",
  "smart_hybrid",
  "custom_code",
]);

export type AssetAssemblyPolicy = z.infer<typeof AssetAssemblyPolicySchema>;

export const CaptionStyleSchema = z.enum([
  "auto",
  "cinema_clean",
  "karaoke_pill",
  "none",
]);

export type CaptionStyle = z.infer<typeof CaptionStyleSchema>;

export const ObjectIdleMotionSchema = z.enum([
  "none",
  "float_hover",
  "gentle_bob",
  "spin_turntable",
  "pendulum_sway",
  "breathe_pulse",
  "engine_chug",
]);

export type ObjectIdleMotion = z.infer<typeof ObjectIdleMotionSchema>;

export const ObjectActionMotionSchema = z.enum([
  "pop_in",
  "drop_bounce",
  "slide_in",
  "wobble_alert",
  "shake_impact",
  "tilt_reveal",
  "hop_attention",
  "spin_once",
  "tip_over",
  "rise_up",
  /** Physics events (closed-form gravity, ground bounces): drop from above; hop and settle; burst apart. */
  "fall",
  "bounce",
  "shatter",
]);

export type ObjectActionMotion = z.infer<typeof ObjectActionMotionSchema>;

export const PropSourceSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("catalog"), assetId: z.string().min(1) }),
  z.object({
    type: z.literal("parametric"),
    modulePath: z.string().regex(/^(props|custom-props)\/[a-z0-9-]+\.ts$/),
  }),
  z.object({
    type: z.literal("sand3d"),
    query: z.string().min(1),
    dataset: z.string().min(1).optional(),
    entryId: z.string().min(1).optional(),
    fallbackAssetId: z.string().min(1).optional(),
    /**
     * Largest dimension (metres) the fetched model is scaled to, uniformly. The Director sets it
     * from the stand-in it planned the shots with, so a model authored at any scale lands at the
     * size the framing was solved for.
     */
    fitMaxDimM: z.number().positive().max(200).optional(),
  }),
  z.object({
    /**
     * A model the film's AI wrote as a Sculta-Pipe script (Z-up metres, named parts with `mat`
     * colours), compiled on this device by the Sculta WASM engine. No network; the stand-in
     * shows until it compiles, and a script that does not compile stays a visible stand-in.
     */
    type: z.literal("sculta"),
    /** What the thing is (the intent's noun), for the stand-in and for search. */
    name: z.string().min(1).max(100),
    script: z.string().min(1).max(12000),
    fallbackAssetId: z.string().min(1).optional(),
    fitMaxDimM: z.number().positive().max(200).optional(),
  }),
]);

export type PropSource = z.infer<typeof PropSourceSchema>;

export const WorldSplineSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  kind: z.enum(["road", "rail", "river", "path", "camera"]).default("path"),
  points: z.array(z.tuple([z.number(), z.number(), z.number()])).min(2),
  closed: z.boolean().default(false),
});

export type WorldSpline = z.infer<typeof WorldSplineSchema>;

export const PropPathTravelSchema = z.object({
  splineId: z.string().regex(/^[a-z0-9-]+$/),
  startSec: z.number().min(0).default(0),
  durationSec: z.number().positive().max(180).default(8),
  t0: z.number().min(0).max(1).default(0),
  t1: z.number().min(0).max(1).default(1),
  ease: z.enum(["linear", "easeInOut", "easeOut", "easeIn"]).default("easeInOut"),
  alignYaw: z.boolean().default(true),
  alignPitch: z.boolean().default(true),
  /**
   * Arc-length offset in meters along the spline (`< 0` trails behind a lead locomotive as coupled freight cars).
   */
  followOffsetM: z.number().min(-80).max(80).default(0),
  lateralOffsetM: z.number().min(-20).max(20).optional(),
  chugBounce: z.boolean().optional(),
  speedBlur: z.boolean().optional(),
  wheelJointPattern: z.string().min(1).optional(),
  wheelRadiusM: z.number().positive().default(0.45),
});

export type PropPathTravel = z.infer<typeof PropPathTravelSchema>;

export const PropXrayBoundsSchema = z.object({
  min: z.tuple([z.number(), z.number(), z.number()]),
  max: z.tuple([z.number(), z.number(), z.number()]),
  boxGlowHex: z.number().int().min(0).max(0xffffff).default(0x38bdf8),
  solidOutsideBounds: z.boolean().default(true),
});
export type PropXrayBounds = z.infer<typeof PropXrayBoundsSchema>;

export const PropXraySpecSchema = z.object({
  enabled: z.boolean().default(false),
  colorHex: z.number().int().min(0).max(0xffffff).default(0x22d3ee),
  opacity: z.number().min(0.05).max(0.95).default(0.26),
  highlightParts: z.array(z.string().min(1)).default([]),
  bounds: PropXrayBoundsSchema.optional(),
});

export type PropXraySpec = z.infer<typeof PropXraySpecSchema>;

export const PropVfxKindSchema = z.enum([
  "none",
  "wheel_sparks",
  "impact_dust",
  "chimney_steam",
  "smoke_ribbon",
  "mechanical_vibrate",
  "sand_stream",
  "drizzle_spray",
  "speed_lines",
  /** Shards thrown out by an object that bursts (glass, pottery, ice), bouncing to rest. */
  "shatter_burst",
  /** Licking flames over a fire, a torch or a burning thing. */
  "fire_flames",
  /** A fireball that swells and rolls into dark smoke (an explosion, a blast). */
  "explosion_burst",
  /** Twinkling glints around a precious, magic or brand-new thing. */
  "sparkle_glints",
]);

export type PropVfxKind = z.infer<typeof PropVfxKindSchema>;

export const PropSpecSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  source: PropSourceSchema,
  placement: SemanticPlacementSchema,
  scale: z.number().positive().default(1),
  idleMotion: ObjectIdleMotionSchema.optional(),
  idleClip: z.string().min(1).optional(),
  pathTravel: PropPathTravelSchema.optional(),
  xray: PropXraySpecSchema.optional(),
  decals: z.array(PropDecalSpecSchema).optional(),
  cutaway: z
    .object({
      enabled: z.boolean().default(false),
      axis: z.enum(["x", "y", "z"]).default("z"),
      offset: z.number().min(-2).max(2).default(0),
    })
    .optional(),
  explode01: z.number().min(0).max(1).default(0),
  /** A cartoon face on the object; it lip-syncs while its character (`speakerId`) speaks. */
  face: z
    .object({
      speakerId: z.string().regex(/^[a-z0-9-]+$/).optional(),
      expression: z.enum(["happy", "neutral", "surprised", "worried", "sleepy"]).default("happy"),
      /** Height of the eyes on the object (fraction of its height). */
      heightFrac: z.number().min(0.1).max(0.95).default(0.62),
    })
    .optional(),
});

export type PropSpec = z.infer<typeof PropSpecSchema>;


export const FaceExpressionSchema = z.enum([
  "neutral",
  "happy",
  "laugh",
  "shock",
  "panic_sweat",
  "angry",
  "smug",
  "focused",
  "idea",
  "tired",
]);

export type FaceExpression = z.infer<typeof FaceExpressionSchema>;

export const CastRigStyleSchema = z.enum([
  "alamehan",
  "alamehan_npc",
  "stickman",
  "mannequin",
  "custom_glb",
]);
export type CastRigStyle = z.infer<typeof CastRigStyleSchema>;

export const CastAccessorySchema = z.enum([
  "none",
  "glasses",
  "cap",
  "tie",
  "headband",
  "hardhat",
  "moustache",
  "beard",
  "top_hat",
  "straw_hat",
  "crown",
  "chef_hat",
  "helmet",
  "space_helmet",
  "scarf",
]);
export type CastAccessory = z.infer<typeof CastAccessorySchema>;

export const CastMemberSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  displayName: z.string().min(1).max(60).optional(),
  rigStyle: CastRigStyleSchema.default("stickman"),
  /**
   * Optional custom catalog / local asset-bank `.glb` id (e.g. `"bank-alamehan-character"`)
   * used when `rigStyle === "custom_glb"`.
   */
  assetId: z.string().min(1).optional(),
  accentColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  accessory: CastAccessorySchema.default("none"),
  costumeId: z.string().min(1).default("casual-hoodie"),
  bodyBuild: z.enum(["slim", "regular", "stocky"]).default("regular"),
  voiceProfileId: z.string().optional(),
  /** This character is an object (a prop id): it has no body, the prop's face speaks its lines. */
  embodiedPropId: z.string().regex(/^[a-z0-9-]+$/).optional(),
  initialPlacement: SemanticPlacementSchema.default({
    mode: "ground",
    x: -0.65,
    z: -0.25,
    yawDeg: 14,
  }),
});

export type CastMember = z.infer<typeof CastMemberSchema>;

/** Figures a crowd or herd is made of: people, or one kind of animal. */
export const CrowdSpeciesSchema = z.enum([
  "person",
  "dog",
  "cat",
  "horse",
  "cow",
  "sheep",
  "pig",
  "deer",
  "elephant",
  "mammoth",
  "camel",
  "bear",
  "rabbit",
  "chicken",
  "bird",
  "eagle",
  "duck",
  "penguin",
  "fish",
  "shark",
  "ant",
  "bee",
  "butterfly",
]);
export type CrowdSpecies = z.infer<typeof CrowdSpeciesSchema>;

/**
 * A crowd, herd, flock, school or swarm: many light figures drawn together (one draw call per body
 * part for all of them), arranged in a formation inside an area of the act, each moving on its own.
 */
export const CrowdSpecSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  /** The act it belongs to; omitted: every act. */
  sceneId: z.string().regex(/^s\d{2,3}$/).optional(),
  species: CrowdSpeciesSchema,
  count: z.number().int().min(1).max(240),
  formation: z.enum(["cluster", "line", "rows", "ring", "scatter", "march", "swarm"]).default("cluster"),
  activity: z.enum(["idle", "walk", "work", "cheer", "graze", "fly", "swim"]).default("idle"),
  /** Ground rectangle (metres): centre x, z and its size. */
  area: z.object({ x: z.number(), z: z.number(), width: z.number().positive().max(120), depth: z.number().positive().max(120) }),
  /** Height band for flying and swimming swarms (metres above the ground). */
  altitude: z.tuple([z.number().min(0).max(60), z.number().min(0).max(80)]).optional(),
  /** Which way the figures face (degrees; 0 faces +z, toward the usual cameras). */
  facingDeg: z.number().min(-180).max(180).default(0),
  /** Size multiplier (an ant is drawn hand-sized; in an insect's world it is far bigger). */
  sizeScale: z.number().min(0.05).max(40).default(1),
  /** Outfit colours for people (one per figure, cycled); animals keep their own colours. */
  palette: z.array(z.number().int().min(0).max(0xffffff)).max(8).optional(),
  accessory: CastAccessorySchema.optional(),
  seed: z.number().int().default(1),
});
export type CrowdSpec = z.infer<typeof CrowdSpecSchema>;

export const ActorWalkTargetSchema = z.object({
  x: z.number(),
  z: z.number(),
  yawDeg: z.number().optional(),
  durationSec: z.number().positive().max(30).default(2.4),
  delaySec: z.number().min(0).max(30).default(0),
  splineId: z.string().regex(/^[a-z0-9-]+$/).optional(),
  t0: z.number().min(0).max(1).optional(),
  t1: z.number().min(0).max(1).optional(),
});

export type ActorWalkTarget = z.infer<typeof ActorWalkTargetSchema>;

export const ActorStageBlockSchema = z.object({
  actorId: z.string().regex(/^[a-z0-9-]+$/),
  placement: SemanticPlacementSchema,
  walkTo: ActorWalkTargetSchema.optional(),
  visible: z.boolean().default(true),
});

export type ActorStageBlock = z.infer<typeof ActorStageBlockSchema>;

export const StorySceneActSchema = z.object({
  id: z.string().regex(/^s\d{2,3}$/),
  title: z.string().min(1).max(120),
  transition: z.enum(["cut", "crossfade", "whip_pan", "flash_cut"]).default("cut"),
  environment: EnvironmentSpecSchema,
  splines: z.array(WorldSplineSchema).default([]),
  castPlacements: z.array(ActorStageBlockSchema).default([]),
  props: z.array(PropSpecSchema).default([]),
});

export type StorySceneAct = z.infer<typeof StorySceneActSchema>;

/**
 * A film's look, applied in the final pass: colour saturation and contrast, a warm or cool
 * cast, a tilt-shift band (miniature look), distance haze and the edge vignette.
 */
export const FilmLookSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/).optional(),
  saturation: z.number().min(0).max(2).default(1),
  contrast: z.number().min(0.6).max(1.5).default(1),
  /** -1 cool (blue) … +1 warm (amber). */
  warmth: z.number().min(-1).max(1).default(0),
  /** Strength of the tilt-shift blur at the top and bottom of the frame. */
  tiltShift01: z.number().min(0).max(1).default(0),
  haze01: z.number().min(0).max(1).default(0),
  vignette01: z.number().min(0).max(1).optional(),
});
export type FilmLook = z.infer<typeof FilmLookSchema>;

export const CameraKeyframeSchema = z.object({
  id: z.string().min(1),
  at: TimeAnchorSchema,
  framing: z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("preset"),
      shot: z.enum([
        "establishing_wide",
        "medium_two_shot",
        "over_shoulder",
        "low_angle_close_up",
        "macro_prop",
        "top_down",
        "isometric_telephoto",
        "follow_spline",
        "telephoto_chase",
        "crane_reveal",
        "valley_aerial",
        // F8 shot recipes
        "extreme_close_up",
        "bird_eye",
        "worm_eye",
        "profile_side",
        "wheel_height",
        "pov",
        "first_person",
        "aerial_flyover",
      ]),
      subjectId: z.string().min(1),
      orbitDeg: z.number().min(-180).max(180).default(0),
      fovDeg: z.number().min(8).max(82).default(38),
      /**
       * Continuous camera move across the shot (fitted solver): `arc` circles the subject,
       * `push_in` / `pull_out` change distance with a gentle arc. Speed is set so the background
       * moves about as fast as in the reference films; `moveSpeed` scales it (energy).
       * Omitted: the legacy slow push-in.
       */
      move: z.enum(["arc", "push_in", "pull_out", "crash_zoom", "dolly_zoom", "tilt_up", "truck"]).optional(),
      moveSpeed: z.number().min(0).max(2).optional(),
      /** A frame over the image: seen through binoculars, a keyhole, a rifle scope or a camera viewfinder. */
      mask: z.enum(["none", "binocular", "keyhole", "scope", "viewfinder"]).optional(),
      /** Whose eyes a `pov` or `first_person` shot looks through (cast or prop id). */
      fromId: z.string().min(1).optional(),
      /** Rack focus: the shot opens focused on this entity, then pulls focus to `focusTargetId`. */
      rackFromId: z.string().min(1).optional(),
      /** Dutch angle: the frame rolled by this many degrees (tension, unease). */
      dutchDeg: z.number().min(-25).max(25).optional(),
    }),
    z.object({
      kind: z.literal("manual"),
      position: z.tuple([z.number(), z.number(), z.number()]),
      target: z.tuple([z.number(), z.number(), z.number()]),
      fovDeg: z.number().min(8).max(82),
    }),
  ]),
  focusTargetId: z.string().optional(),
  /**
   * How the camera arrives at this keyframe from the previous one inside the same act:
   * `cut` (instant), or `glide` (0.85 s ease). Omitted: legacy films glide, fitted films cut.
   */
  transition: z.enum(["cut", "glide", "whip", "flash", "match", "time"]).optional(),
  shakePreset: z
    .enum(["none", "handheld_subtle", "tense_pulse", "impact"])
    .default("handheld_subtle"),
});

export type CameraKeyframe = z.infer<typeof CameraKeyframeSchema>;

export const BakedTrackRefSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  binPath: z.string().regex(/^takes\/[a-z0-9-]+\.f32\.bin$/),
  startAt: TimeAnchorSchema,
});

export type BakedTrackRef = z.infer<typeof BakedTrackRefSchema>;

export const PropActionSchema = z
  .object({
    at: TimeAnchorSchema,
    propId: z.string().min(1),
    joint: z.string().min(1).optional(),
    target: z.number().optional(),
    part: z.string().min(1).optional(),
    rotateDeg: z.tuple([z.number(), z.number(), z.number()]).optional(),
    translate: z.tuple([z.number(), z.number(), z.number()]).optional(),
    scale: z.number().positive().max(8).optional(),
    visible: z.boolean().optional(),
    tintHex: z.number().int().min(0).max(0xffffff).optional(),
    motion: ObjectActionMotionSchema.optional(),
    clip: z.string().min(1).optional(),
    clipSpeed: z.number().positive().max(4).optional(),
    xray: z.boolean().optional(),
    xrayBounds: PropXrayBoundsSchema.optional(),
    highlightParts: z.array(z.string().min(1)).optional(),
    vfx: PropVfxKindSchema.optional(),
    durationSec: z.number().positive().default(0.6),
  })
  .refine(
    (val) =>
      Boolean(val.clip) ||
      Boolean(val.motion) ||
      val.xray !== undefined ||
      (val.vfx !== undefined && val.vfx !== "none") ||
      (Boolean(val.joint) && typeof val.target === "number") ||
      (Boolean(val.part) &&
        (val.rotateDeg !== undefined ||
          val.translate !== undefined ||
          val.scale !== undefined ||
          val.visible !== undefined ||
          val.tintHex !== undefined)),
    {
      message:
        "propActions entry requires 'clip', 'motion', 'xray', 'vfx', both 'joint' and numeric 'target', or 'part' with a transform/visibility/tint property.",
    },
  );

export type PropAction = z.infer<typeof PropActionSchema>;

export const BeatSchema = z.object({
  id: z.string().regex(/^b\d{2,3}$/),
  sceneId: z.string().regex(/^s\d{2,3}$/).optional(),
  speaker: z.string().regex(/^(narrator|actor:[a-z0-9-]+)$/),
  rawScript: z.string(),
  recordedAudioPath: z.string().regex(/^audio\/[a-z0-9-]+\.(opus|wav)$/).optional(),
  fallbackDurationSec: z.number().positive().max(60).optional(),
  actions: z
    .array(
      z.object({
        at: TimeAnchorSchema,
        actorId: z.string().min(1),
        clip: z.string().min(1),
        lookAtId: z.string().optional(),
        expression: FaceExpressionSchema.optional(),
        /** A symbol that pops up over the head: surprise, a question, an idea, love... */
        emote: z.enum(["exclaim", "question", "idea", "love", "angry", "sweat", "sparkle", "music", "sleep"]).optional(),
      }),
    )
    .default([]),
  hudOverlays: z
    .array(
      z.object({
        at: TimeAnchorSchema,
        durationSec: z.number().positive(),
        kind: z.enum([
          "year_stamp",
          "formula_card",
          "metric_callout",
          "pointer_arrow",
          "sketch_circle",
          "highlight_box",
        ]),
        content: z.string().min(1),
        targetId: z.string().optional(),
      }),
    )
    .default([]),
  propActions: z.array(PropActionSchema).default([]),
  stageTitle: z.string().max(120).optional(),
  sfxCues: z
    .array(
      z.object({
        at: TimeAnchorSchema,
        sfxId: z.string().min(1),
        gainDb: z.number().min(-24).max(6).default(0),
      }),
    )
    .default([]),
  sfxMode: z.enum(["auto", "manual", "muted"]).optional(),
  silenceDropBeforeWordIndex: z.number().int().min(0).optional(),
  customBeatModule: z.string().regex(/^beats\/[a-z0-9-]+\.ts$/).optional(),
});

export type SceneBeat = z.infer<typeof BeatSchema>;

export const SceneDocumentBaseSchema = z.object({
  schemaVersion: z.literal(1),
  episodeSlug: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1).max(140).optional(),
  episodeLang: z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/).default("en"),
  storyGenre: z.enum(["factual", "fiction", "promo", "simulation_take"]).default("factual"),
  canvasFormat: z.enum(["9:16", "16:9", "1:1"]).default("16:9"),
  /**
   * Preset camera solver. `fit` sizes every shot to its subject and the real frame (any
   * aspect) and steers around props and people; omitted keeps the legacy fixed-distance rig.
   */
  cameraSolver: z.enum(["legacy", "fit"]).optional(),
  durationMode: z.enum(["test8s", "short15s", "standard"]).default("standard"),
  maxDurationSec: z.number().positive().max(180).default(90),
  speechSpeed: z.number().min(0.8).max(1.5).optional(),
  /** The narrator's voice (an engine voice id such as `id-ID-ArdiNeural` or `af_heart`); omitted picks by language. */
  narratorVoiceId: z.string().regex(/^[A-Za-z0-9_-]{2,60}$/).optional(),
  assetPolicy: AssetAssemblyPolicySchema.optional(),
  captionStyle: CaptionStyleSchema.default("auto"),
  styleId: z.string().regex(/^[a-z0-9-]+$/).default("cinema-3d"),
  styleParams: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
  seed: z.number().int(),
  introTransition: z.enum(["none", "clay_drop"]).default("none"),
  /** The film's look: a grade over the whole picture (omitted: the style's own). */
  look: FilmLookSchema.optional(),
  loopBridge: z.enum(["none", "whip_pan", "match_cut"]).default("whip_pan"),
  sources: z
    .array(
      z.object({
        claim: z.string().min(1),
        title: z.string().min(1),
        urlOrCitation: z.string().min(1),
      }),
    )
    .default([]),
  environment: EnvironmentSpecSchema,
  splines: z.array(WorldSplineSchema).default([]),
  cast: z.array(CastMemberSchema).default([]),
  props: z.array(PropSpecSchema).default([]),
  crowds: z.array(CrowdSpecSchema).max(12).default([]),
  scenes: z.array(StorySceneActSchema).default([]),
  bakedTracks: z.array(BakedTrackRefSchema).default([]),
  beats: z.array(BeatSchema).default([]),
  hudTrack: z.array(InfographicHudWidgetSchema).default([]),
  cameraTrack: z.array(CameraKeyframeSchema).min(1),
  music: z.object({
    stemPackId: z.string().min(1),
    climaxAt: TimeAnchorSchema.optional(),
    autoSfx: z.boolean().optional(),
    ambientTone: z.enum(["auto", "room", "wind", "night", "none"]).optional(),
  }),
  userLockedPaths: z.array(z.string()).default([]),
});

export const SceneDocumentV1Schema = SceneDocumentBaseSchema.superRefine((doc, ctx) => {
  if (doc.storyGenre !== "simulation_take" && doc.beats.length === 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["beats"],
      message: "Narrative episodes require >= 1 beat.",
    });
  }

  const castIds = new Set<string>();
  for (let i = 0; i < doc.cast.length; i += 1) {
    const id = doc.cast[i]!.id;
    if (castIds.has(id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cast", i, "id"],
        message: `Duplicate cast id '${id}'.`,
      });
    }
    castIds.add(id);
  }

  const rootPropIds = new Set<string>();
  const allPropIds = new Set<string>();
  for (let i = 0; i < doc.props.length; i += 1) {
    const id = doc.props[i]!.id;
    if (rootPropIds.has(id) || castIds.has(id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["props", i, "id"],
        message: `Duplicate prop/entity id '${id}'.`,
      });
    }
    rootPropIds.add(id);
    allPropIds.add(id);
  }

  const sceneActIds = new Set<string>();
  for (let s = 0; s < doc.scenes.length; s += 1) {
    const act = doc.scenes[s]!;
    if (sceneActIds.has(act.id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["scenes", s, "id"],
        message: `Duplicate scene act id '${act.id}'.`,
      });
    }
    sceneActIds.add(act.id);

    const actPropIds = new Set<string>();
    for (let p = 0; p < act.props.length; p += 1) {
      const pid = act.props[p]!.id;
      if (actPropIds.has(pid) || castIds.has(pid)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["scenes", s, "props", p, "id"],
          message: `Duplicate prop/entity id '${pid}' inside scene '${act.id}'.`,
        });
      }
      actPropIds.add(pid);
      allPropIds.add(pid);
    }

    const actCastIds = new Set<string>();
    for (let cp = 0; cp < act.castPlacements.length; cp += 1) {
      const aid = act.castPlacements[cp]!.actorId;
      if (!castIds.has(aid)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["scenes", s, "castPlacements", cp, "actorId"],
          message: `Unknown castPlacement actorId '${aid}' in scene '${act.id}'.`,
        });
      }
      if (actCastIds.has(aid)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["scenes", s, "castPlacements", cp, "actorId"],
          message: `Duplicate castPlacement actorId '${aid}' in scene '${act.id}'.`,
        });
      }
      actCastIds.add(aid);
    }
  }

  const beatIds = new Set<string>();
  for (let i = 0; i < doc.beats.length; i += 1) {
    const beat = doc.beats[i]!;
    if (beatIds.has(beat.id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["beats", i, "id"],
        message: `Duplicate beat id '${beat.id}'.`,
      });
    }
    beatIds.add(beat.id);
    if (beat.sceneId && doc.scenes.length > 0 && !sceneActIds.has(beat.sceneId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["beats", i, "sceneId"],
        message: `Unknown beat sceneId '${beat.sceneId}'.`,
      });
    }
  }

  for (let i = 0; i < doc.beats.length; i += 1) {
    const beat = doc.beats[i]!;
    if (beat.speaker.startsWith("actor:")) {
      const actorId = beat.speaker.slice("actor:".length);
      if (!castIds.has(actorId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["beats", i, "speaker"],
          message: `Unknown speaker actor:${actorId} (not in cast).`,
        });
      }
    }
    for (let a = 0; a < beat.actions.length; a += 1) {
      const act = beat.actions[a]!;
      if (!castIds.has(act.actorId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["beats", i, "actions", a, "actorId"],
          message: `Unknown action actorId '${act.actorId}'.`,
        });
      }
      if (act.at.kind === "word" && !beatIds.has(act.at.beatId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["beats", i, "actions", a, "at", "beatId"],
          message: `Unknown beatId '${act.at.beatId}'.`,
        });
      }
    }
    for (let h = 0; h < beat.hudOverlays.length; h += 1) {
      const hud = beat.hudOverlays[h]!;
      if (hud.at.kind === "word" && !beatIds.has(hud.at.beatId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["beats", i, "hudOverlays", h, "at", "beatId"],
          message: `Unknown beatId '${hud.at.beatId}'.`,
        });
      }
    }
    for (let p = 0; p < beat.propActions.length; p += 1) {
      const pa = beat.propActions[p]!;
      if (!allPropIds.has(pa.propId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["beats", i, "propActions", p, "propId"],
          message: `Unknown propAction propId '${pa.propId}'.`,
        });
      }
      if (pa.at.kind === "word" && !beatIds.has(pa.at.beatId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["beats", i, "propActions", p, "at", "beatId"],
          message: `Unknown beatId '${pa.at.beatId}'.`,
        });
      }
    }
    for (let s = 0; s < beat.sfxCues.length; s += 1) {
      const sfx = beat.sfxCues[s]!;
      if (sfx.at.kind === "word" && !beatIds.has(sfx.at.beatId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["beats", i, "sfxCues", s, "at", "beatId"],
          message: `Unknown beatId '${sfx.at.beatId}'.`,
        });
      }
    }
  }

  for (let c = 0; c < doc.cameraTrack.length; c += 1) {
    const cam = doc.cameraTrack[c]!;
    if (cam.at.kind === "word" && !beatIds.has(cam.at.beatId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cameraTrack", c, "at", "beatId"],
        message: `Unknown beatId '${cam.at.beatId}' in cameraTrack.`,
      });
    }
    if (
      doc.bakedTracks.length === 0 &&
      cam.framing.kind === "preset" &&
      !castIds.has(cam.framing.subjectId) &&
      !allPropIds.has(cam.framing.subjectId)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cameraTrack", c, "framing", "subjectId"],
        message: `Unknown camera subjectId '${cam.framing.subjectId}'.`,
      });
    }
  }

  if (
    doc.music.climaxAt &&
    doc.music.climaxAt.kind === "word" &&
    !beatIds.has(doc.music.climaxAt.beatId)
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["music", "climaxAt", "beatId"],
      message: `Unknown beatId '${doc.music.climaxAt.beatId}' in music.climaxAt.`,
    });
  }
});

export type SceneDocumentV1 = z.infer<typeof SceneDocumentV1Schema>;

export interface ResolvedStorySceneAct {
  index: number;
  id: string;
  title: string;
  isMultiScene: boolean;
  transition: StorySceneAct["transition"];
  environment: EnvironmentSpec;
  splines: readonly WorldSpline[];
  castBlocks: ReadonlyMap<string, ActorStageBlock>;
  props: readonly PropSpec[];
  beatIds: readonly string[];
  startSec: number;
  endSec: number;
}

/**
 * Normalizes both single-scene legacy `SceneDocumentV1` files and multi-scene (`scenes[]`) stories
 * into a single chronological list of `ResolvedStorySceneAct` chapters with exact `[startSec, endSec]` spans.
 */
export function resolveEffectiveSceneActs(
  doc: SceneDocumentV1,
  wordMap?: EpisodeWordMap,
): ResolvedStorySceneAct[] {
  const totalSec = Math.max(1.0, wordMap?.totalDurationSec ?? Math.max(4, doc.beats.length * 3.2));

  if (doc.scenes.length === 0) {
    const castBlocks = new Map<string, ActorStageBlock>();
    for (const actor of doc.cast) {
      castBlocks.set(actor.id, {
        actorId: actor.id,
        placement: actor.initialPlacement,
        visible: true,
      });
    }
    return [
      {
        index: 0,
        id: "s01",
        title: doc.beats[0]?.stageTitle ?? doc.title ?? doc.episodeSlug,
        isMultiScene: false,
        transition: "cut",
        environment: doc.environment,
        splines: doc.splines ?? [],
        castBlocks,
        props: doc.props,
        beatIds: doc.beats.map((b) => b.id),
        startSec: 0,
        endSec: totalSec,
      },
    ];
  }

  const validActIds = new Set(doc.scenes.map((s) => s.id));
  const beatIdsByAct = new Map<string, string[]>(doc.scenes.map((s) => [s.id, []]));
  let currentActId = doc.scenes[0]!.id;

  for (const beat of doc.beats) {
    if (beat.sceneId && validActIds.has(beat.sceneId)) {
      currentActId = beat.sceneId;
    }
    beatIdsByAct.get(currentActId)?.push(beat.id);
  }

  const wordBeatById = new Map((wordMap?.beats ?? []).map((bm) => [bm.beatId, bm]));
  const rawStarts: Array<number | null> = doc.scenes.map((act) => {
    const bids = beatIdsByAct.get(act.id) ?? [];
    for (const bid of bids) {
      const wm = wordBeatById.get(bid);
      if (wm) return wm.startSec;
      const bIdx = doc.beats.findIndex((b) => b.id === bid);
      if (bIdx >= 0 && !wordMap) {
        return (bIdx / Math.max(1, doc.beats.length)) * totalSec;
      }
    }
    return null;
  });

  // Fill in monotonic start times even if an act has 0 beats yet (e.g. newly added scene in Studio)
  const resolvedStarts: number[] = [];
  for (let i = 0; i < doc.scenes.length; i += 1) {
    if (i === 0) {
      resolvedStarts.push(0);
      continue;
    }
    const explicit = rawStarts[i];
    const prevStart = resolvedStarts[i - 1]!;
    if (explicit !== null && explicit !== undefined && explicit > prevStart + 0.05) {
      resolvedStarts.push(explicit);
    } else {
      const remainingActs = doc.scenes.length - i;
      const remainingTime = Math.max(0.5, totalSec - prevStart);
      resolvedStarts.push(Number((prevStart + remainingTime / (remainingActs + 1)).toFixed(4)));
    }
  }

  return doc.scenes.map((act, idx) => {
    const startSec = resolvedStarts[idx]!;
    const endSec = idx + 1 < doc.scenes.length ? resolvedStarts[idx + 1]! : totalSec;

    const castBlocks = new Map<string, ActorStageBlock>();
    if (act.castPlacements.length === 0) {
      for (const actor of doc.cast) {
        castBlocks.set(actor.id, {
          actorId: actor.id,
          placement: actor.initialPlacement,
          visible: true,
        });
      }
    } else {
      const explicitMap = new Map(act.castPlacements.map((cp) => [cp.actorId, cp]));
      for (const actor of doc.cast) {
        const exp = explicitMap.get(actor.id);
        if (exp) {
          castBlocks.set(actor.id, exp);
        } else {
          castBlocks.set(actor.id, {
            actorId: actor.id,
            placement: actor.initialPlacement,
            visible: false,
          });
        }
      }
    }

    return {
      index: idx,
      id: act.id,
      title: act.title,
      isMultiScene: true,
      transition: act.transition,
      environment: act.environment,
      splines: act.splines && act.splines.length > 0 ? act.splines : (doc.splines ?? []),
      castBlocks,
      props: act.props,
      beatIds: beatIdsByAct.get(act.id) ?? [],
      startSec,
      endSec: Math.max(startSec + 0.1, endSec),
    };
  });
}

export function resolveActiveSceneActAtTime(
  doc: SceneDocumentV1,
  wordMap: EpisodeWordMap | undefined,
  timeSec: number,
): {
  activeAct: ResolvedStorySceneAct;
  actLocalSec: number;
  allActs: readonly ResolvedStorySceneAct[];
  transitionProgress01: number;
} {
  const allActs = resolveEffectiveSceneActs(doc, wordMap);
  const clamped = Math.max(0, timeSec);
  let activeAct = allActs[0]!;
  for (let i = 0; i < allActs.length; i += 1) {
    const candidate = allActs[i]!;
    if (clamped >= candidate.startSec - 1e-6) {
      activeAct = candidate;
    } else {
      break;
    }
  }
  const actLocalSec = Math.max(0, clamped - activeAct.startSec);
  const transWindowSec =
    activeAct.index === 0 || activeAct.transition === "cut" ? 0 : 0.24;
  const transitionProgress01 =
    transWindowSec > 0 ? Math.min(1, actLocalSec / transWindowSec) : 1;

  return {
    activeAct,
    actLocalSec,
    allActs,
    transitionProgress01,
  };
}
