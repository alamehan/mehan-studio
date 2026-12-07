import { z } from "zod";
import { TimeAnchorSchema } from "./time-anchor.js";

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
      ]),
      subjectId: z.string().min(1),
      orbitDeg: z.number().min(-180).max(180).default(0),
      fovDeg: z.number().min(8).max(82).default(38),
    }),
    z.object({
      kind: z.literal("manual"),
      position: z.tuple([z.number(), z.number(), z.number()]),
      target: z.tuple([z.number(), z.number(), z.number()]),
      fovDeg: z.number().min(8).max(82),
    }),
  ]),
  focusTargetId: z.string().optional(),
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

export const BeatSchema = z.object({
  id: z.string().regex(/^b\d{2,3}$/),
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
  propActions: z
    .array(
      z.object({
        at: TimeAnchorSchema,
        propId: z.string().min(1),
        joint: z.string().min(1),
        target: z.number(),
        durationSec: z.number().positive().default(0.6),
      }),
    )
    .default([]),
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
  episodeLang: z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/).default("en"),
  storyGenre: z.enum(["factual", "fiction", "promo", "simulation_take"]).default("factual"),
  canvasFormat: z.enum(["9:16", "16:9", "1:1"]).default("9:16"),
  durationMode: z.enum(["test8s", "short15s", "standard"]).default("standard"),
  maxDurationSec: z.number().positive().max(180).default(90),
  styleId: z.string().regex(/^[a-z0-9-]+$/).default("cinema-3d"),
  styleParams: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
  seed: z.number().int(),
  introTransition: z.enum(["none", "clay_drop"]).default("none"),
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
  environment: z.object({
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
  }),
  cast: z
    .array(
      z.object({
        id: z.string().regex(/^[a-z0-9-]+$/),
        costumeId: z.string().min(1),
        bodyBuild: z.enum(["slim", "regular", "stocky"]).default("regular"),
        voiceProfileId: z.string().optional(),
        initialPlacement: SemanticPlacementSchema,
      }),
    )
    .default([]),
  props: z
    .array(
      z.object({
        id: z.string().regex(/^[a-z0-9-]+$/),
        source: z.discriminatedUnion("type", [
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
          }),
        ]),
        placement: SemanticPlacementSchema,
        scale: z.number().positive().default(1),
        cutaway: z
          .object({
            enabled: z.boolean().default(false),
            axis: z.enum(["x", "y", "z"]).default("z"),
            offset: z.number().min(-2).max(2).default(0),
          })
          .optional(),
        explode01: z.number().min(0).max(1).default(0),
      }),
    )
    .default([]),
  bakedTracks: z.array(BakedTrackRefSchema).default([]),
  beats: z.array(BeatSchema).default([]),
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

  const propIds = new Set<string>();
  for (let i = 0; i < doc.props.length; i += 1) {
    const id = doc.props[i]!.id;
    if (propIds.has(id) || castIds.has(id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["props", i, "id"],
        message: `Duplicate prop/entity id '${id}'.`,
      });
    }
    propIds.add(id);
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
      if (!propIds.has(pa.propId)) {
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
    // When no bakedTracks are present, preset subjectId must match a declared cast or prop entity
    if (
      doc.bakedTracks.length === 0 &&
      cam.framing.kind === "preset" &&
      !castIds.has(cam.framing.subjectId) &&
      !propIds.has(cam.framing.subjectId)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cameraTrack", c, "framing", "subjectId"],
        message: `Unknown camera subjectId '${cam.framing.subjectId}'.`,
      });
    }
  }

  if (doc.music.climaxAt && doc.music.climaxAt.kind === "word" && !beatIds.has(doc.music.climaxAt.beatId)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["music", "climaxAt", "beatId"],
      message: `Unknown beatId '${doc.music.climaxAt.beatId}' in music.climaxAt.`,
    });
  }
});

export type SceneDocumentV1 = z.infer<typeof SceneDocumentV1Schema>;
