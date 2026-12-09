import type { CatalogPropEntry } from "@mehan-studio/assets-core";
import {
  type AssetAssemblyPolicy,
  type SceneDocumentV1,
  SceneDocumentV1Schema,
} from "@mehan-studio/schema";
import { buildUniversalSceneFromPrompt } from "./UniversalPromptDirector.js";

export interface ShowcaseEpisodeTemplate {
  slug: string;
  titleEn: string;
  titleId: string;
  styleBadge: string;
  scriptMd: string;
  scene: SceneDocumentV1;
}

/**
 * Single ~60-Second Gold Master Starter Film (`lakeside-to-horizon`):
 * A 6-scene widescreen (`16:9`) `cinema-3d` animated short built end-to-end on the universal
 * factory pipeline—opening with a cast-free lakeside moss washing-machine diorama and journeying
 * across five character-driven locations with articulated sovereign Sand3D Vault mechanisms,
 * spatial vertex-colored nature assets, 3-voice neural speech, and cinema camera direction.
 */
export function buildFlagshipShowcaseTemplates(options?: {
  includeRecordedWavPaths?: boolean;
}): ShowcaseEpisodeTemplate[] {
  const withWav = Boolean(options?.includeRecordedWavPaths);

  const lakesideToHorizonScene = SceneDocumentV1Schema.parse({
    schemaVersion: 1,
    episodeSlug: "lakeside-to-horizon",
    title: "Golden Lakeside Odyssey",
    episodeLang: "en",
    storyGenre: "fiction",
    canvasFormat: "16:9",
    durationMode: "standard",
    maxDurationSec: 90,
    captionStyle: "cinema_clean",
    styleId: "cinema-3d",
    seed: 2026,
    introTransition: "none",
    loopBridge: "match_cut",
    environment: {
      builder: "coastal_water",
      lightMood: "golden_hour",
      timeOfDay01: 0.78,
    },
    cast: [
      {
        id: "milo",
        displayName: "Milo",
        rigStyle: "stickman",
        accessory: "glasses",
        costumeId: "casual-hoodie",
        bodyBuild: "regular",
        voiceProfileId: "am_michael",
        initialPlacement: { mode: "ground", x: -0.68, z: -0.18, yawDeg: 22 },
      },
      {
        id: "nora",
        displayName: "Nora",
        rigStyle: "stickman",
        accessory: "cap",
        costumeId: "maritime-parka",
        bodyBuild: "regular",
        voiceProfileId: "bf_emma",
        initialPlacement: { mode: "ground", x: 0.74, z: -0.24, yawDeg: -22 },
      },
    ],
    props: [],
    scenes: [
      {
        id: "s01",
        title: "Scene 1 · Lakeside Moss Terrarium",
        transition: "cut",
        environment: {
          builder: "coastal_water",
          params: {},
          lightMood: "golden_hour",
          timeOfDay01: 0.78,
        },
        castPlacements: [
          {
            actorId: "milo",
            placement: { mode: "ground", x: -2.6, z: -1.8, yawDeg: 18 },
            visible: false,
          },
          {
            actorId: "nora",
            placement: { mode: "ground", x: 2.6, z: -1.8, yawDeg: -18 },
            visible: false,
          },
        ],
        props: [
          {
            id: "s01-washer",
            source: {
              type: "sand3d",
              query: "builtin undercounter washing machine",
              dataset: "sand3d-articraft",
              entryId: "articraft-rec_frontload_washing_machine_52b94a9988454debb281bd4533b853e3",
              fallbackAssetId: "washing-machine",
            },
            placement: { mode: "ground", x: -1.08, z: -0.18, yawDeg: -74 },
            scale: 1.08,
            explode01: 0,
          },
          {
            id: "s01-moss",
            source: {
              type: "sand3d",
              query: "moss mound",
              dataset: "sand3d-nature",
              entryId: "nature-4a3ea536d875e948adf7",
              fallbackAssetId: "sand3d-moss-mound",
            },
            placement: {
              mode: "surface",
              targetId: "s01-washer",
              socket: "top_surface",
              align: "center",
              offsetXZ: [0, 0],
            },
            scale: 1.38,
            explode01: 0,
          },
          {
            id: "s01-fern",
            source: {
              type: "sand3d",
              query: "oleander fern",
              dataset: "sand3d-nature",
              entryId: "nature-3d4f113e8275dbb4024e",
              fallbackAssetId: "potted-monstera",
            },
            placement: {
              mode: "surface",
              targetId: "s01-washer",
              socket: "interior",
              align: "center",
              offsetXZ: [0.12, 0],
            },
            scale: 0.52,
            idleMotion: "pendulum_sway",
            explode01: 0,
          },
          {
            id: "s01-lantern",
            source: { type: "catalog", assetId: "vintage-lantern" },
            placement: { mode: "ground", x: -0.34, z: 0.26, yawDeg: 18 },
            scale: 0.78,
            idleMotion: "breathe_pulse",
            explode01: 0,
          },
          {
            id: "s01-tree",
            source: { type: "catalog", assetId: "oak-tree" },
            placement: { mode: "ground", x: -2.36, z: -2.55, yawDeg: 14 },
            scale: 0.78,
            idleMotion: "pendulum_sway",
            explode01: 0,
          },
          {
            id: "s01-boulder-fg",
            source: {
              type: "sand3d",
              query: "boulder",
              dataset: "sand3d-objaverse",
              entryId: "objaverse-181b8f802fbb430e8e66e10eef3aa6d7",
              fallbackAssetId: "sand3d-boulder",
            },
            placement: { mode: "ground", x: 0.36, z: 0.74, yawDeg: 24 },
            scale: 0.52,
            explode01: 0,
          },
          {
            id: "s01-boulder-bank",
            source: {
              type: "sand3d",
              query: "boulder",
              dataset: "sand3d-objaverse",
              entryId: "objaverse-181b8f802fbb430e8e66e10eef3aa6d7",
              fallbackAssetId: "sand3d-boulder",
            },
            placement: { mode: "ground", x: -1.46, z: -1.02, yawDeg: -28 },
            scale: 0.88,
            explode01: 0,
          },
        ],
      },
      {
        id: "s02",
        title: "Scene 2 · Morning Workshop",
        transition: "crossfade",
        environment: {
          builder: "interior_room",
          params: {},
          lightMood: "daylight",
          timeOfDay01: 0.34,
        },
        castPlacements: [
          {
            actorId: "milo",
            placement: { mode: "ground", x: -0.68, z: -0.18, yawDeg: 22 },
            visible: true,
          },
          {
            actorId: "nora",
            placement: { mode: "ground", x: 2.2, z: -0.6, yawDeg: -20 },
            visible: false,
          },
        ],
        props: [
          {
            id: "s02-desk",
            source: { type: "catalog", assetId: "studio-desk" },
            placement: { mode: "ground", x: 0.74, z: -1.22, yawDeg: -12 },
          },
          {
            id: "s02-espresso",
            source: {
              type: "sand3d",
              query: "espresso machine",
              dataset: "sand3d-articraft",
              entryId:
                "articraft-rec_espresso_machine_with_articulated_components_b13cb1c95c0547cfb2740944e576e2ff",
              fallbackAssetId: "ceramic-mug",
            },
            placement: { mode: "surface", targetId: "s02-desk", align: "right" },
            scale: 0.72,
          },
          {
            id: "s02-lamp",
            source: {
              type: "sand3d",
              query: "articulated task lamp",
              dataset: "sand3d-articraft",
              entryId: "articraft-rec_articulated_task_lamp_855f4ebd01b74b2a9b84e03da7991596",
              fallbackAssetId: "sand3d-lamp",
            },
            placement: { mode: "surface", targetId: "s02-desk", align: "left" },
            scale: 0.88,
          },
          {
            id: "s02-chair",
            source: { type: "catalog", assetId: "sand3d-chair" },
            placement: { mode: "ground", x: -1.78, z: -1.42, yawDeg: 24 },
          },
          {
            id: "s02-door",
            source: { type: "catalog", assetId: "wooden-door" },
            placement: { mode: "ground", x: 2.26, z: -2.48, yawDeg: -16 },
          },
        ],
      },
      {
        id: "s03",
        title: "Scene 3 · Sunlit City Avenue",
        transition: "whip_pan",
        environment: {
          builder: "exterior_road",
          params: {},
          lightMood: "daylight",
          timeOfDay01: 0.44,
        },
        castPlacements: [
          {
            actorId: "milo",
            placement: { mode: "ground", x: -1.26, z: -0.22, yawDeg: 58 },
            walkTo: { x: 0.48, z: -0.16, yawDeg: 18 },
            visible: true,
          },
          {
            actorId: "nora",
            placement: { mode: "ground", x: 2.2, z: -0.6, yawDeg: -20 },
            visible: false,
          },
        ],
        props: [
          {
            id: "s03-shelter",
            source: { type: "catalog", assetId: "bus-stop-shelter" },
            placement: { mode: "ground", x: -1.35, z: -2.45, yawDeg: 8 },
          },
          {
            id: "s03-bike",
            source: { type: "catalog", assetId: "vintage-bicycle" },
            placement: { mode: "ground", x: 1.55, z: -1.45, yawDeg: -38 },
          },
          {
            id: "s03-streetlamp",
            source: { type: "catalog", assetId: "street-lamp" },
            placement: { mode: "ground", x: -3.22, z: -1.95, yawDeg: 0 },
          },
          {
            id: "s03-sign",
            source: { type: "catalog", assetId: "wooden-signpost" },
            placement: { mode: "ground", x: 2.35, z: -2.65, yawDeg: -18 },
          },
        ],
      },
      {
        id: "s04",
        title: "Scene 4 · Canopy Park Bench",
        transition: "crossfade",
        environment: {
          builder: "forest_clearing",
          params: {},
          lightMood: "daylight",
          timeOfDay01: 0.52,
        },
        castPlacements: [
          {
            actorId: "milo",
            placement: {
              mode: "surface",
              targetId: "s04-bench",
              socket: "seat",
              align: "center",
            },
            visible: true,
          },
          {
            actorId: "nora",
            placement: { mode: "ground", x: 0.82, z: -0.24, yawDeg: -24 },
            visible: true,
          },
        ],
        props: [
          {
            id: "s04-bench",
            source: { type: "catalog", assetId: "park-bench" },
            placement: { mode: "ground", x: -0.78, z: -0.88, yawDeg: 12 },
          },
          {
            id: "s04-guitar",
            source: { type: "catalog", assetId: "acoustic-guitar" },
            placement: { mode: "ground", x: 0.36, z: -1.14, yawDeg: -16 },
          },
          {
            id: "s04-pond",
            source: { type: "catalog", assetId: "sand3d-pond" },
            placement: { mode: "ground", x: 2.18, z: -2.55, yawDeg: 0 },
          },
          {
            id: "s04-boulder",
            source: {
              type: "sand3d",
              query: "boulder",
              dataset: "sand3d-objaverse",
              entryId: "objaverse-181b8f802fbb430e8e66e10eef3aa6d7",
              fallbackAssetId: "sand3d-boulder",
            },
            placement: { mode: "ground", x: -2.1, z: -2.25, yawDeg: 18 },
            scale: 0.78,
          },
        ],
      },
      {
        id: "s05",
        title: "Scene 5 · Golden Dusk Ridge",
        transition: "crossfade",
        environment: {
          builder: "open_horizon",
          params: {},
          lightMood: "golden_hour",
          timeOfDay01: 0.74,
        },
        castPlacements: [
          {
            actorId: "milo",
            placement: { mode: "ground", x: -0.76, z: -0.22, yawDeg: 20 },
            visible: true,
          },
          {
            actorId: "nora",
            placement: { mode: "ground", x: 0.78, z: -0.26, yawDeg: -22 },
            visible: true,
          },
        ],
        props: [
          {
            id: "s05-tripod",
            source: {
              type: "sand3d",
              query: "tripodmounted device",
              dataset: "sand3d-articraft",
              entryId: "articraft-rec_tripodmounted_device_a0b63454b90945138129d93d176264fc",
              fallbackAssetId: "camera-tripod",
            },
            placement: { mode: "ground", x: 0.02, z: -1.16, yawDeg: 180 },
            scale: 0.86,
          },
          {
            id: "s05-sign",
            source: { type: "catalog", assetId: "wooden-signpost" },
            placement: { mode: "ground", x: -2.12, z: -2.15, yawDeg: 22 },
          },
          {
            id: "s05-lantern",
            source: { type: "catalog", assetId: "vintage-lantern" },
            placement: { mode: "ground", x: 1.58, z: -1.42, yawDeg: -18 },
            idleMotion: "breathe_pulse",
          },
        ],
      },
      {
        id: "s06",
        title: "Scene 6 · Harbor Horizon Finale",
        transition: "crossfade",
        environment: {
          builder: "coastal_water",
          params: {},
          lightMood: "golden_hour",
          timeOfDay01: 0.84,
        },
        castPlacements: [
          {
            actorId: "milo",
            placement: { mode: "ground", x: -0.86, z: -0.22, yawDeg: 18 },
            visible: true,
          },
          {
            actorId: "nora",
            placement: { mode: "ground", x: 0.78, z: -0.26, yawDeg: -20 },
            visible: true,
          },
        ],
        props: [
          {
            id: "s06-lighthouse",
            source: { type: "catalog", assetId: "coastal-lighthouse" },
            placement: { mode: "ground", x: 1.65, z: -2.35, yawDeg: -18 },
          },
          {
            id: "s06-sailboat",
            source: { type: "catalog", assetId: "wooden-sailboat" },
            placement: { mode: "ground", x: -0.04, z: -4.65, yawDeg: 26 },
            idleMotion: "gentle_bob",
          },
          {
            id: "s06-campfire",
            source: { type: "catalog", assetId: "sand3d-campfire" },
            placement: { mode: "ground", x: -0.18, z: -1.36, yawDeg: 0 },
            idleMotion: "breathe_pulse",
          },
        ],
      },
    ],
    beats: [
      {
        id: "b01",
        sceneId: "s01",
        speaker: "narrator",
        rawScript:
          "By the golden lake, a forgotten washing machine slowly turns into a moss garden.",
        ...(withWav ? { recordedAudioPath: "audio/b01.wav" } : {}),
        hudOverlays: [
          {
            at: { kind: "word", beatId: "b01", wordIndex: 0 },
            durationSec: 2.2,
            kind: "year_stamp",
            content: "01 · LAKESIDE PIER",
          },
        ],
        propActions: [
          {
            at: { kind: "sec", sec: 0 },
            propId: "s01-boulder-fg",
            motion: "drop_bounce",
            durationSec: 0.72,
          },
          {
            at: { kind: "sec", sec: 0.14 },
            propId: "s01-lantern",
            motion: "drop_bounce",
            durationSec: 0.74,
          },
          {
            at: { kind: "sec", sec: 0.22 },
            propId: "s01-washer",
            joint: "body_to_door",
            target: 1.72,
            durationSec: 1.35,
          },
          {
            at: { kind: "word", beatId: "b01", wordIndex: 7 },
            propId: "s01-fern",
            motion: "tilt_reveal",
            durationSec: 1.65,
          },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b01", wordIndex: 4 }, sfxId: "shimmer", gainDb: -5 },
        ],
      },
      {
        id: "b02",
        sceneId: "s01",
        speaker: "narrator",
        rawScript:
          "Warm lantern light and wild green ferns now bloom inside the hollow steel drum.",
        ...(withWav ? { recordedAudioPath: "audio/b02.wav" } : {}),
        propActions: [
          {
            at: { kind: "word", beatId: "b02", wordIndex: 0 },
            propId: "s01-washer",
            joint: "body_to_drum",
            target: 0.36,
            durationSec: 1.4,
          },
          {
            at: { kind: "word", beatId: "b02", wordIndex: 7 },
            propId: "s01-lantern",
            motion: "wobble_alert",
            durationSec: 1.6,
          },
        ],
      },
      {
        id: "b03",
        sceneId: "s02",
        speaker: "actor:milo",
        rawScript:
          "Back in my morning studio, that quiet lakeside relic sparks a new animated story.",
        ...(withWav ? { recordedAudioPath: "audio/b03.wav" } : {}),
        actions: [
          {
            at: { kind: "word", beatId: "b03", wordIndex: 0 },
            actorId: "milo",
            clip: "think",
            lookAtId: "s02-lamp",
          },
          {
            at: { kind: "word", beatId: "b03", wordIndex: 7 },
            actorId: "milo",
            clip: "hold_inspect",
            lookAtId: "s02-desk",
          },
        ],
        hudOverlays: [
          {
            at: { kind: "word", beatId: "b03", wordIndex: 0 },
            durationSec: 2.2,
            kind: "year_stamp",
            content: "02 · MORNING STUDIO",
          },
        ],
        propActions: [
          {
            at: { kind: "word", beatId: "b03", wordIndex: 0, offsetSec: 0 },
            propId: "s02-chair",
            motion: "drop_bounce",
            durationSec: 0.74,
          },
          {
            at: { kind: "word", beatId: "b03", wordIndex: 0, offsetSec: 0.14 },
            propId: "s02-lamp",
            motion: "pop_in",
            durationSec: 0.66,
          },
          {
            at: { kind: "word", beatId: "b03", wordIndex: 0, offsetSec: 0.28 },
            propId: "s02-espresso",
            motion: "pop_in",
            durationSec: 0.66,
          },
          {
            at: { kind: "word", beatId: "b03", wordIndex: 5 },
            propId: "s02-lamp",
            joint: "elbow_hinge",
            target: 0.34,
            durationSec: 1.15,
          },
          {
            at: { kind: "word", beatId: "b03", wordIndex: 8 },
            propId: "s02-lamp",
            joint: "head_tilt",
            target: -0.28,
            durationSec: 1.05,
          },
        ],
      },
      {
        id: "b04",
        sceneId: "s02",
        speaker: "narrator",
        rawScript:
          "Fresh espresso steams under the lamp before Milo opens the door to explore outside.",
        ...(withWav ? { recordedAudioPath: "audio/b04.wav" } : {}),
        actions: [
          {
            at: { kind: "word", beatId: "b04", wordIndex: 0 },
            actorId: "milo",
            clip: "nod",
            lookAtId: "s02-espresso",
          },
          {
            at: { kind: "word", beatId: "b04", wordIndex: 8 },
            actorId: "milo",
            clip: "wave",
            lookAtId: "s02-door",
          },
        ],
        propActions: [
          {
            at: { kind: "word", beatId: "b04", wordIndex: 1 },
            propId: "s02-espresso",
            joint: "body_to_portafilter",
            target: 0.44,
            durationSec: 1.1,
          },
          {
            at: { kind: "word", beatId: "b04", wordIndex: 3 },
            propId: "s02-espresso",
            joint: "body_to_steam_wand",
            target: 0.38,
            durationSec: 1.05,
          },
          {
            at: { kind: "word", beatId: "b04", wordIndex: 8 },
            propId: "s02-door",
            joint: "door_hinge",
            target: 1.05,
            durationSec: 1.4,
          },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b04", wordIndex: 8 }, sfxId: "whoosh", gainDb: -4 },
        ],
      },
      {
        id: "b05",
        sceneId: "s03",
        speaker: "narrator",
        rawScript:
          "Walking down the sunlit city avenue, rough notebook sketches find a steady forward rhythm.",
        ...(withWav ? { recordedAudioPath: "audio/b05.wav" } : {}),
        hudOverlays: [
          {
            at: { kind: "word", beatId: "b05", wordIndex: 0 },
            durationSec: 2.2,
            kind: "year_stamp",
            content: "03 · CITY AVENUE",
          },
        ],
        propActions: [
          {
            at: { kind: "word", beatId: "b05", wordIndex: 0, offsetSec: 0.06 },
            propId: "s03-bike",
            motion: "slide_in",
            durationSec: 0.78,
          },
          {
            at: { kind: "word", beatId: "b05", wordIndex: 0, offsetSec: 0.2 },
            propId: "s03-sign",
            motion: "drop_bounce",
            durationSec: 0.74,
          },
          {
            at: { kind: "word", beatId: "b05", wordIndex: 5 },
            propId: "s03-bike",
            joint: "wheel_spin",
            target: 6.28,
            durationSec: 2.2,
          },
        ],
      },
      {
        id: "b06",
        sceneId: "s03",
        speaker: "actor:milo",
        rawScript:
          "Past the transit shelter and crimson bicycle, every small hinge and shadow feels alive.",
        ...(withWav ? { recordedAudioPath: "audio/b06.wav" } : {}),
        actions: [
          {
            at: { kind: "word", beatId: "b06", wordIndex: 0 },
            actorId: "milo",
            clip: "point_prop",
            lookAtId: "s03-bike",
          },
          {
            at: { kind: "word", beatId: "b06", wordIndex: 8 },
            actorId: "milo",
            clip: "explain",
          },
        ],
        propActions: [
          {
            at: { kind: "word", beatId: "b06", wordIndex: 5 },
            propId: "s03-bike",
            joint: "handlebar_turn",
            target: 0.38,
            durationSec: 1.1,
          },
          {
            at: { kind: "word", beatId: "b06", wordIndex: 8 },
            propId: "s03-bike",
            motion: "hop_attention",
            durationSec: 0.65,
          },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b06", wordIndex: 5 }, sfxId: "tick", gainDb: -5 },
        ],
      },
      {
        id: "b07",
        sceneId: "s04",
        speaker: "actor:nora",
        rawScript:
          "Under the forest canopy, soft guitar chords beside the clear pond let scenes breathe.",
        ...(withWav ? { recordedAudioPath: "audio/b07.wav" } : {}),
        actions: [
          {
            at: { kind: "word", beatId: "b07", wordIndex: 0 },
            actorId: "nora",
            clip: "explain",
            lookAtId: "milo",
          },
          {
            at: { kind: "word", beatId: "b07", wordIndex: 6 },
            actorId: "milo",
            clip: "sit_work",
            lookAtId: "s04-guitar",
          },
        ],
        hudOverlays: [
          {
            at: { kind: "word", beatId: "b07", wordIndex: 0 },
            durationSec: 2.2,
            kind: "year_stamp",
            content: "04 · CANOPY PARK",
          },
        ],
        propActions: [
          {
            at: { kind: "word", beatId: "b07", wordIndex: 0, offsetSec: 0.05 },
            propId: "s04-guitar",
            motion: "drop_bounce",
            durationSec: 0.74,
          },
          {
            at: { kind: "word", beatId: "b07", wordIndex: 0, offsetSec: 0.19 },
            propId: "s04-boulder",
            motion: "drop_bounce",
            durationSec: 0.74,
          },
          {
            at: { kind: "word", beatId: "b07", wordIndex: 4 },
            propId: "s04-guitar",
            motion: "tilt_reveal",
            durationSec: 1.1,
          },
        ],
      },
      {
        id: "b08",
        sceneId: "s04",
        speaker: "narrator",
        rawScript:
          "Together they pace each spoken line so quiet pauses carry real cinematic weight.",
        ...(withWav ? { recordedAudioPath: "audio/b08.wav" } : {}),
        actions: [
          {
            at: { kind: "word", beatId: "b08", wordIndex: 0 },
            actorId: "milo",
            clip: "sit",
            lookAtId: "s04-pond",
          },
          {
            at: { kind: "word", beatId: "b08", wordIndex: 7 },
            actorId: "nora",
            clip: "nod",
            lookAtId: "s04-pond",
          },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b08", wordIndex: 7 }, sfxId: "shimmer", gainDb: -5 },
        ],
      },
      {
        id: "b09",
        sceneId: "s05",
        speaker: "narrator",
        rawScript:
          "High on the sunset ridge, they aim the articulated field tripod toward the coast.",
        ...(withWav ? { recordedAudioPath: "audio/b09.wav" } : {}),
        actions: [
          {
            at: { kind: "word", beatId: "b09", wordIndex: 0 },
            actorId: "nora",
            clip: "hold_inspect",
            lookAtId: "s05-tripod",
          },
        ],
        hudOverlays: [
          {
            at: { kind: "word", beatId: "b09", wordIndex: 0 },
            durationSec: 2.2,
            kind: "year_stamp",
            content: "05 · DUSK RIDGE",
          },
        ],
        propActions: [
          {
            at: { kind: "word", beatId: "b09", wordIndex: 0, offsetSec: 0.04 },
            propId: "s05-tripod",
            motion: "drop_bounce",
            durationSec: 0.74,
          },
          {
            at: { kind: "word", beatId: "b09", wordIndex: 0, offsetSec: 0.18 },
            propId: "s05-lantern",
            motion: "drop_bounce",
            durationSec: 0.72,
          },
          {
            at: { kind: "word", beatId: "b09", wordIndex: 7 },
            propId: "s05-tripod",
            joint: "pan_axis",
            target: 0.48,
            durationSec: 1.5,
          },
          {
            at: { kind: "word", beatId: "b09", wordIndex: 9 },
            propId: "s05-tripod",
            joint: "clamp_slide",
            target: 0.04,
            durationSec: 0.9,
          },
        ],
      },
      {
        id: "b10",
        sceneId: "s05",
        speaker: "actor:milo",
        rawScript:
          "Look through the lens as golden light stretches across the hills before dusk.",
        ...(withWav ? { recordedAudioPath: "audio/b10.wav" } : {}),
        actions: [
          {
            at: { kind: "word", beatId: "b10", wordIndex: 0 },
            actorId: "milo",
            clip: "point_prop",
            lookAtId: "s05-tripod",
          },
          {
            at: { kind: "word", beatId: "b10", wordIndex: 7 },
            actorId: "nora",
            clip: "point_camera",
          },
        ],
        propActions: [
          {
            at: { kind: "word", beatId: "b10", wordIndex: 4 },
            propId: "s05-tripod",
            joint: "tilt_axis",
            target: -0.24,
            durationSec: 1.3,
          },
        ],
      },
      {
        id: "b11",
        sceneId: "s06",
        speaker: "actor:nora",
        rawScript:
          "By the harbor pier, the stone lighthouse sweeps warm light toward a wooden sailboat.",
        ...(withWav ? { recordedAudioPath: "audio/b11.wav" } : {}),
        actions: [
          {
            at: { kind: "word", beatId: "b11", wordIndex: 0 },
            actorId: "nora",
            clip: "dramatic_turn",
            lookAtId: "s06-lighthouse",
          },
        ],
        hudOverlays: [
          {
            at: { kind: "word", beatId: "b11", wordIndex: 0 },
            durationSec: 2.2,
            kind: "year_stamp",
            content: "06 · HARBOR HORIZON",
          },
        ],
        propActions: [
          {
            at: { kind: "word", beatId: "b11", wordIndex: 0, offsetSec: 0.05 },
            propId: "s06-campfire",
            motion: "drop_bounce",
            durationSec: 0.72,
          },
          {
            at: { kind: "word", beatId: "b11", wordIndex: 0, offsetSec: 0.16 },
            propId: "s06-sailboat",
            motion: "slide_in",
            durationSec: 0.92,
          },
          {
            at: { kind: "word", beatId: "b11", wordIndex: 5 },
            propId: "s06-lighthouse",
            joint: "beacon_spin",
            target: 3.14,
            durationSec: 2.4,
          },
          {
            at: { kind: "word", beatId: "b11", wordIndex: 10 },
            propId: "s06-sailboat",
            joint: "sail_trim",
            target: 0.56,
            durationSec: 1.8,
          },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b11", wordIndex: 5 }, sfxId: "riser", gainDb: -4 },
        ],
      },
      {
        id: "b12",
        sceneId: "s06",
        speaker: "narrator",
        rawScript:
          "From one moss-covered lakeside relic to the open sea, our six scenes sail complete.",
        ...(withWav ? { recordedAudioPath: "audio/b12.wav" } : {}),
        silenceDropBeforeWordIndex: 8,
        actions: [
          {
            at: { kind: "word", beatId: "b12", wordIndex: 0 },
            actorId: "milo",
            clip: "point_prop",
            lookAtId: "s06-sailboat",
          },
          {
            at: { kind: "word", beatId: "b12", wordIndex: 8 },
            actorId: "milo",
            clip: "celebrate",
          },
          {
            at: { kind: "word", beatId: "b12", wordIndex: 8 },
            actorId: "nora",
            clip: "celebrate",
          },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b12", wordIndex: 8 }, sfxId: "splash", gainDb: -3 },
        ],
      },
    ],
    cameraTrack: [
      {
        id: "cam-01",
        at: { kind: "sec", sec: 0 },
        framing: {
          kind: "manual",
          position: [0.22, 0.88, 3.12],
          target: [-0.28, 0.48, -0.56],
          fovDeg: 35,
        },
        shakePreset: "handheld_subtle",
      },
      {
        id: "cam-02",
        at: { kind: "word", beatId: "b02", wordIndex: 0 },
        framing: {
          kind: "preset",
          shot: "macro_prop",
          subjectId: "s01-washer",
          orbitDeg: 14,
          fovDeg: 32,
        },
        shakePreset: "handheld_subtle",
      },
      {
        id: "cam-03",
        at: { kind: "word", beatId: "b03", wordIndex: 0 },
        framing: { kind: "preset", shot: "establishing_wide", subjectId: "milo" },
      },
      {
        id: "cam-04",
        at: { kind: "word", beatId: "b03", wordIndex: 7 },
        framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "milo" },
      },
      {
        id: "cam-05",
        at: { kind: "word", beatId: "b04", wordIndex: 0 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "milo" },
      },
      {
        id: "cam-06",
        at: { kind: "word", beatId: "b04", wordIndex: 8 },
        framing: { kind: "preset", shot: "over_shoulder", subjectId: "milo" },
      },
      {
        id: "cam-07",
        at: { kind: "word", beatId: "b05", wordIndex: 0 },
        framing: { kind: "preset", shot: "establishing_wide", subjectId: "milo" },
      },
      {
        id: "cam-08",
        at: { kind: "word", beatId: "b05", wordIndex: 6 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "milo" },
      },
      {
        id: "cam-09",
        at: { kind: "word", beatId: "b06", wordIndex: 0 },
        framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "milo" },
      },
      {
        id: "cam-10",
        at: { kind: "word", beatId: "b06", wordIndex: 7 },
        framing: { kind: "preset", shot: "over_shoulder", subjectId: "milo" },
      },
      {
        id: "cam-11",
        at: { kind: "word", beatId: "b07", wordIndex: 0 },
        framing: { kind: "preset", shot: "establishing_wide", subjectId: "milo" },
      },
      {
        id: "cam-12",
        at: { kind: "word", beatId: "b07", wordIndex: 6 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "nora" },
      },
      {
        id: "cam-13",
        at: { kind: "word", beatId: "b08", wordIndex: 0 },
        framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "milo" },
      },
      {
        id: "cam-14",
        at: { kind: "word", beatId: "b08", wordIndex: 6 },
        framing: { kind: "preset", shot: "over_shoulder", subjectId: "nora" },
      },
      {
        id: "cam-15",
        at: { kind: "word", beatId: "b09", wordIndex: 0 },
        framing: { kind: "preset", shot: "establishing_wide", subjectId: "milo" },
      },
      {
        id: "cam-16",
        at: { kind: "word", beatId: "b09", wordIndex: 7 },
        framing: { kind: "preset", shot: "macro_prop", subjectId: "s05-tripod", orbitDeg: 18 },
      },
      {
        id: "cam-17",
        at: { kind: "word", beatId: "b10", wordIndex: 0 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "milo" },
      },
      {
        id: "cam-18",
        at: { kind: "word", beatId: "b10", wordIndex: 7 },
        framing: { kind: "preset", shot: "over_shoulder", subjectId: "nora" },
      },
      {
        id: "cam-19",
        at: { kind: "word", beatId: "b11", wordIndex: 0 },
        framing: { kind: "preset", shot: "establishing_wide", subjectId: "nora" },
      },
      {
        id: "cam-20",
        at: { kind: "word", beatId: "b11", wordIndex: 5 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "milo" },
      },
      {
        id: "cam-21",
        at: { kind: "word", beatId: "b12", wordIndex: 0 },
        framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "milo" },
      },
      {
        id: "cam-22",
        at: { kind: "word", beatId: "b12", wordIndex: 7 },
        framing: { kind: "preset", shot: "establishing_wide", subjectId: "milo" },
      },
    ],
    music: {
      stemPackId: "storybook-warm-01",
      climaxAt: { kind: "word", beatId: "b11", wordIndex: 5 },
      autoSfx: true,
      ambientTone: "auto",
    },
    userLockedPaths: [],
  });

  return [
    {
      slug: "lakeside-to-horizon",
      titleEn: "Golden Lakeside Odyssey (1m 6-Scene Film)",
      titleId: "Perjalanan Danau Senja (Film Utuh 6 Adegan)",
      styleBadge: "16:9 Cinema Gold Master",
      scriptMd: `# Golden Lakeside Odyssey — 6-Scene 16:9 Gold Master Film\n\n- **Style:** \`cinema-3d\` (\`16:9\` Sovereign Sand3D Vault + 3D Stickman Cast)\n${lakesideToHorizonScene.beats.map((b) => `- **${b.id} (${b.sceneId} · ${b.speaker}):** ${b.rawScript}`).join("\n")}\n`,
      scene: lakesideToHorizonScene,
    },
  ];
}

/**
 * Instant Zero-API Scene Director (`0` tokens, `<5ms`): turns a user's plain-language story brief
 * into a complete, lint-clean 3D animated short right inside the browser or local Studio
 * whenever an external IDE agent daemon is not attached.
 */
export function buildInstantSceneFromPrompt(options: {
  episodeSlug: string;
  prompt: string;
  preferredStyleId?: string;
  assetPolicy?: AssetAssemblyPolicy;
  extraLocalCatalogProps?: readonly CatalogPropEntry[];
  durationTarget?: "test8s" | "short15s" | "standard" | "full60s";
  castMode?: "stickman" | "mannequin" | "object_only";
  episodeLang?: "en" | "id";
  canvasFormat?: "9:16" | "16:9" | "1:1";
  lightMood?: SceneDocumentV1["environment"]["lightMood"];
  captionStyle?: SceneDocumentV1["captionStyle"];
  multiScene?: boolean;
  baseScene?: SceneDocumentV1 | null;
}): SceneDocumentV1 {
  return buildUniversalSceneFromPrompt({
    episodeSlug: options.episodeSlug,
    prompt: options.prompt,
    preferredStyleId: options.preferredStyleId,
    assetPolicy: options.assetPolicy,
    extraLocalCatalogProps: options.extraLocalCatalogProps,
    durationTarget: options.durationTarget,
    castMode: options.castMode,
    episodeLang: options.episodeLang,
    canvasFormat: options.canvasFormat,
    lightMood: options.lightMood,
    captionStyle: options.captionStyle,
    multiScene: options.multiScene,
    baseScene: options.baseScene ?? undefined,
  });
}
