import {
  type SceneDocumentV1,
  SceneDocumentV1Schema,
  type StoryBriefV1,
  StoryBriefV1Schema,
  type WorldKitV1,
  WorldKitV1Schema,
} from "@mehan-studio/schema";

export interface ShowcaseEpisodeTemplate {
  slug: string;
  titleEn: string;
  titleId: string;
  styleBadge: string;
  scriptMd: string;
  storyBrief: StoryBriefV1;
  worldKit: WorldKitV1;
  scene: SceneDocumentV1;
}

const WEST_CLIMB_SPLINE: [number, number, number][] = [
  [-2.1, 0.0, 30],
  [-1.95, 0.25, 14],
  [-1.1, 1.35, -2],
  [0.85, 2.85, -18],
  [1.6, 4.75, -36],
  [0.2, 6.65, -56],
  [-1.2, 7.6, -74],
];

const EAST_CLIMB_SPLINE: [number, number, number][] = [
  [2.1, 0.0, 30],
  [2.25, 0.25, 14],
  [3.1, 1.35, -2],
  [5.05, 2.85, -18],
  [5.8, 4.75, -36],
  [4.4, 6.65, -56],
  [3.0, 7.6, -74],
];

export function buildSandLocomotiveWorldKit(
  weather: "none" | "drizzle_rain" = "none",
  lightMood: "golden_hour" | "overcast_storm" | "daylight" = "golden_hour",
): WorldKitV1 {
  return WorldKitV1Schema.parse({
    schema: "mehan.world_kit/v1",
    worldId: weather === "drizzle_rain" ? "sand-creek-wet-grade" : "sand-creek-pass",
    title: "Sand Creek Mountain Grade",
    baseBuilder: "railway_pass",
    lightMood,
    timeOfDay01: lightMood === "golden_hour" ? 0.38 : 0.52,
    keyFillRatio: 4.5,
    weather,
    terrain: {
      sizeM: 170,
      hillAmplitudeM: 6.4,
      hillFrequency: 0.042,
      valleyClearHalfWidthM: 10.8,
      meadowHex: weather === "drizzle_rain" ? 0x526b39 : 0x6d8442,
      ridgeHex: weather === "drizzle_rain" ? 0x3b4e32 : 0x4b6239,
      soilHex: 0x76644f,
    },
    gradeSplines: [
      {
        id: "west-sand-track",
        kind: "rail",
        points: WEST_CLIMB_SPLINE,
        widthM: 1.72,
        ballastHex: 0x686158,
        surfaceHex: 0x475569,
        sleeperSpacingM: 0.58,
        fallenLeaves: true,
      },
      {
        id: "east-rival-track",
        kind: "rail",
        points: EAST_CLIMB_SPLINE,
        widthM: 1.72,
        ballastHex: 0x686158,
        surfaceHex: 0x475569,
        sleeperSpacingM: 0.58,
        fallenLeaves: true,
      },
    ],
    signboards: [
      {
        id: "sand-creek-depot",
        text: "SAND CREEK",
        subtext: "ELEV 1,420 FT",
        position: [-6.4, 0.05, 19.6],
        rotationDeg: [0, 28, 0],
        widthM: 2.9,
        heightM: 0.86,
        bgHex: 0x52341e,
        textHex: 0xfbf5e6,
        borderHex: 0xd9a74a,
        postStyle: "hanging_wood",
      },
      {
        id: "hill2-grade-sign",
        text: "GRADE 6% · SLIPPERY",
        subtext: "SAND RECOMMENDED",
        position: [-3.4, 2.55, -17.5],
        rotationDeg: [0, 26, 0],
        widthM: 2.6,
        heightM: 0.74,
        bgHex: 0x263240,
        textHex: 0xfde047,
        borderHex: 0xf59e0b,
        postStyle: "metal_sign",
      },
    ],
    foliage: {
      enabled: true,
      treeCount: 118,
      bushCount: 74,
      rockCount: 38,
      seed: 2026,
      minClearanceFromSplineM: 4.4,
      palette: weather === "drizzle_rain" ? "autumn_amber" : "meadow_olive",
    },
    structures: [
      {
        id: "depot-station",
        kind: "station_shelter",
        position: [-7.4, 0.0, 17.5],
        yawDeg: 4,
        scale: 1.05,
        primaryHex: 0x7d5333,
        roofHex: 0x39434f,
      },
      {
        id: "hillside-cottage",
        kind: "stone_cottage",
        position: [13.5, 0.0, -14.0],
        yawDeg: -38,
        scale: 1.15,
        primaryHex: 0x8e7d69,
        roofHex: 0x5c372a,
      },
      {
        id: "water-tower",
        kind: "water_tank",
        position: [-8.6, 0.0, 2.5],
        yawDeg: 18,
        scale: 1.0,
      },
      {
        id: "depot-fence",
        kind: "wooden_fence",
        position: [-5.2, 0.0, 23.0],
        yawDeg: 88,
        scale: 1.0,
      },
    ],
    godRays: {
      enabled: weather !== "drizzle_rain",
      intensity: 0.68,
      colorHex: 0xfff1c9,
      origin: [-20, 20, -14],
      target: [1, 1.5, -12],
      beamCount: 4,
    },
  });
}

export function buildSandLocomotiveStoryBrief(): StoryBriefV1 {
  return StoryBriefV1Schema.parse({
    schema: "mehan.story_brief/v1",
    episodeSlug: "alamehan-sand-locomotive",
    title: "Why Every Train Carries Sand",
    episodeLang: "en",
    storyGenre: "factual",
    canvasFormat: "16:9",
    speechSpeed: 1.18,
    hook: "A 10,000-ton train can lose to wet autumn leaves — unless it drops a tiny pinch of sand.",
    logline:
      "Alamehan pilots Prussian Blue Locomotive #1 with a secret golden sand hopper up steep Sand Creek Pass while Vance's faster Rival Express #7 spins helplessly on wet steel rails.",
    visualDirection:
      "2.5D inked gouache Alamehan & NPC characters inside tactile filmic 3D railway pass, telephoto FOV 23deg, coupled multi-car freight trains, localized holographic cyan boiler X-ray box, and live elevation race HUD.",
    castPlan: [
      {
        id: "alamehan",
        displayName: "Alamehan",
        rigStyle: "alamehan",
        accentColor: "#2563eb",
        accessory: "none",
        role: "Hero engineer piloting Sand Express #1",
      },
      {
        id: "vance",
        displayName: "Vance",
        rigStyle: "alamehan_npc",
        accentColor: "#9a3412",
        accessory: "cap",
        role: "Rival conductor on Hilltop Express #7 without sand",
      },
    ],
    requiredProps: [
      { id: "sand-locomotive-blue", name: "Prussian Blue Sand Locomotive #1", method: "builtin_catalog" },
      { id: "rival-locomotive-red", name: "Barn-Crimson Rival Locomotive #7", method: "builtin_catalog" },
      { id: "freight-boxcar", name: "Weathered Timber Freight Boxcar", method: "builtin_catalog" },
      { id: "depot-sand-tower", name: "Timber Sand-Supply Depot Tower", method: "builtin_catalog" },
    ],
    beats: [
      {
        id: "b01",
        sceneId: "s01",
        speaker: "narrator",
        rawScript: "Two massive freight trains leave Sand Creek to climb three brutal mountain hills.",
        visualBeat: "Telephoto establishing shot of both 4-car trains departing Sand Creek depot under golden god-rays.",
        cameraIdea: "telephoto_chase FOV 23deg",
        hudIdea: "elevation_race_map HILL 1-2-3",
        sfxIdea: "steam-chug, ui-pop",
      },
      {
        id: "b02",
        sceneId: "s01",
        speaker: "actor:vance",
        rawScript: "Ha! Heavy sand is dead weight! Watch Express Seven leave you in the dust!",
        visualBeat: "Smug Vance leans out the crimson cab as Red #7 surges ahead on dry Hill 1.",
        cameraIdea: "follow_spline close on rival cab",
        hudIdea: "versus_bar speed lead",
        sfxIdea: "steam-chug",
      },
      {
        id: "b03",
        sceneId: "s02",
        speaker: "narrator",
        rawScript: "Then cold drizzle hits Hill Two, turning fallen leaves into pure grease on steel rails.",
        visualBeat: "Storm drizzle + wet leaves; Red #7's spoked wheels slip violently spraying golden sparks.",
        cameraIdea: "telephoto_chase on rival wheels",
        hudIdea: "hero_stage_pill HILL 2 · WET RAILS",
        sfxIdea: "rain-drizzle, wheel-screech, ui-pop",
      },
      {
        id: "b04",
        sceneId: "s02",
        speaker: "actor:vance",
        rawScript: "Wait—full throttle and we are sliding backward! Zero grip!",
        visualBeat: "Panicked Vance sweats in the crimson cab as Red #7 stalls on the 6% grade.",
        cameraIdea: "low_angle_close_up on Vance",
        hudIdea: "floating_counter SLIP!",
        sfxIdea: "wheel-screech",
      },
      {
        id: "b05",
        sceneId: "s02",
        speaker: "actor:alamehan",
        rawScript: "Steel on wet steel has tiny contact—time to pull the sand valve!",
        visualBeat: "Alamehan grins in the Prussian Blue cab and pulls the red cab throttle lever.",
        cameraIdea: "low_angle_close_up on Alamehan pulling cab lever",
        hudIdea: "gauge_meter TRACTION GRIP",
        sfxIdea: "lever-clank",
      },
      {
        id: "b06",
        sceneId: "s02",
        speaker: "narrator",
        rawScript: "Inside the front boiler, a hidden hopper blasts dry quartz grains right under every wheel.",
        visualBeat: "Localized holographic cyan X-ray cutaway box opens ONLY the front boiler showing glowing golden sand hopper & pipes.",
        cameraIdea: "telephoto_chase focused on front boiler X-ray box",
        hudIdea: "floating_counter +340% GRIP!",
        sfxIdea: "sand-hiss, shimmer",
      },
      {
        id: "b07",
        sceneId: "s03",
        speaker: "narrator",
        rawScript: "Crushed into microscopic sandpaper, each grain locks steel to steel up the final summit!",
        visualBeat: "Golden hour returns as Blue #1 and all three freight boxcars power smoothly past stalled Red #7.",
        cameraIdea: "telephoto_chase sweeping mountain curve",
        hudIdea: "elevation_race_map Blue cresting Hill 3",
        sfxIdea: "steam-chug, sand-hiss",
      },
      {
        id: "b08",
        sceneId: "s03",
        speaker: "actor:alamehan",
        rawScript: "Ten thousand tons conquered—all thanks to one bucket of dry sand!",
        visualBeat: "Alamehan cheers triumphantly at the summit as the long blue consist sails into golden sunset.",
        cameraIdea: "crane_reveal golden finale",
        hudIdea: "hero_stage_pill SUMMIT CONQUERED",
        sfxIdea: "ui-pop, shimmer",
      },
    ],
    sources: [
      {
        claim: "Locomotive sanding pipes blast dry silica sand directly ahead of driving wheels to boost wet-rail adhesion up to 3x.",
        title: "Railway Wheel-Rail Adhesion & Sanding Systems",
        urlOrCitation: "FRA / Rail Safety Standards Technical Compendium",
      },
      {
        claim: "Autumn leaf mulch crushed under heavy steel wheels forms a low-friction pectin film that drops rail adhesion below 0.05.",
        title: "Low Adhesion on the Railway Network — Leaf Contamination Physics",
        urlOrCitation: "RSSB / Network Rail Adhesion Working Group Technical Report",
      },
    ],
  });
}

function makeCoupledFreightConsist(options: {
  prefix: string;
  locoId: string;
  locoAssetId: "sand-locomotive-blue" | "rival-locomotive-red";
  splineId: string;
  startSec: number;
  durationSec: number;
  t0: number;
  t1: number;
  ease: "linear" | "easeInOut" | "easeOut" | "easeIn";
  decalText: string;
  decalSubtext: string;
  enableXraySpec?: boolean;
}) {
  const travelBase = {
    splineId: options.splineId,
    startSec: options.startSec,
    durationSec: options.durationSec,
    t0: options.t0,
    t1: options.t1,
    ease: options.ease,
    alignYaw: true,
    alignPitch: true,
    chugBounce: true,
    wheelJointPattern: "wheel_axle",
    wheelRadiusM: 0.44,
  };

  return [
    {
      id: options.locoId,
      source: { type: "catalog" as const, assetId: options.locoAssetId },
      placement: { mode: "ground" as const, x: 0, z: 0, yawDeg: 0 },
      scale: 1,
      pathTravel: { ...travelBase, followOffsetM: 0 },
      decals: [
        {
          text: options.decalText,
          subtext: options.decalSubtext,
          position: [-0.74, 1.24, 4.08] as [number, number, number],
          rotationDeg: [0, -90, 0] as [number, number, number],
          widthM: 1.72,
          heightM: 0.44,
          bgHex: options.locoAssetId === "sand-locomotive-blue" ? 0x164666 : 0x73211b,
          textHex: 0xfbf5e6,
          borderHex: 0xd9a74a,
        },
        {
          text: options.decalText,
          subtext: options.decalSubtext,
          position: [0.74, 1.24, 4.08] as [number, number, number],
          rotationDeg: [0, 90, 0] as [number, number, number],
          widthM: 1.72,
          heightM: 0.44,
          bgHex: options.locoAssetId === "sand-locomotive-blue" ? 0x164666 : 0x73211b,
          textHex: 0xfbf5e6,
          borderHex: 0xd9a74a,
        },
      ],
      ...(options.enableXraySpec
        ? {
            xray: {
              enabled: false,
              colorHex: 0x38bdf8,
              opacity: 0.24,
              highlightParts: ["sand_dome", "sand_pipes"],
              bounds: {
                min: [-0.96, 0.06, -2.25] as [number, number, number],
                max: [0.96, 2.78, 0.34] as [number, number, number],
                boxGlowHex: 0x38bdf8,
                solidOutsideBounds: true,
              },
            },
          }
        : {}),
      explode01: 0,
    },
    ...[-7.55, -13.15, -18.75].map((offM, idx) => ({
      id: `${options.prefix}-car-${idx + 1}`,
      source: { type: "catalog" as const, assetId: "freight-boxcar" },
      placement: { mode: "ground" as const, x: 0, z: 0, yawDeg: 0 },
      scale: 1,
      pathTravel: {
        ...travelBase,
        followOffsetM: offM,
        wheelRadiusM: 0.32,
      },
      explode01: 0,
    })),
  ];
}

/**
 * Sole reference-parity Gold Master Starter Film (`alamehan-sand-locomotive`):
 * Widescreen (`16:9`, auto-safe `9:16`) `cinema-3d` short featuring Alamehan + Alamehan NPC (Vance),
 * 3D S-curve climbing `WorldKitV1` railway pass, coupled 4-car freight consists, articulated cab lever,
 * localized holographic cyan X-Ray boiler box, painterly radial-normal foliage, diegetic 3D signboards,
 * live animated infographic HUD (`elevation_race_map`, `hero_stage_pill`, `gauge_meter`), and `1.18x` voiceover.
 */
export function buildFlagshipShowcaseTemplates(options?: {
  includeRecordedWavPaths?: boolean;
}): ShowcaseEpisodeTemplate[] {
  const withWav = Boolean(options?.includeRecordedWavPaths);
  const storyBrief = buildSandLocomotiveStoryBrief();
  const worldDry = buildSandLocomotiveWorldKit("none", "golden_hour");
  const worldWet = buildSandLocomotiveWorldKit("drizzle_rain", "overcast_storm");
  const worldSummit = buildSandLocomotiveWorldKit("none", "golden_hour");

  const sandLocomotiveScene = SceneDocumentV1Schema.parse({
    schemaVersion: 1,
    episodeSlug: "alamehan-sand-locomotive",
    title: "Why Every Train Carries Sand",
    episodeLang: "en",
    storyGenre: "factual",
    canvasFormat: "16:9",
    durationMode: "standard",
    maxDurationSec: 60,
    speechSpeed: 1.18,
    captionStyle: "cinema_clean",
    styleId: "cinema-3d",
    seed: 2026,
    introTransition: "none",
    loopBridge: "match_cut",
    sources: storyBrief.sources,
    environment: {
      builder: "railway_pass",
      lightMood: "golden_hour",
      timeOfDay01: 0.38,
      keyFillRatio: 4.5,
      worldKit: worldDry,
    },
    cast: [
      {
        id: "alamehan",
        displayName: "Alamehan",
        rigStyle: "alamehan",
        assetId: "alamehan-character",
        accentColor: "#2563eb",
        accessory: "none",
        costumeId: "casual-hoodie",
        bodyBuild: "regular",
        voiceProfileId: "am_michael",
        initialPlacement: {
          mode: "surface",
          targetId: "blue-loco-s1",
          socket: "cab_window",
          align: "center",
          offsetXZ: [0, 0],
        },
      },
      {
        id: "vance",
        displayName: "Vance",
        rigStyle: "alamehan_npc",
        assetId: "alamehan-npc",
        accentColor: "#9a3412",
        accessory: "cap",
        costumeId: "street-driver",
        bodyBuild: "regular",
        voiceProfileId: "bm_george",
        initialPlacement: {
          mode: "surface",
          targetId: "red-loco-s1",
          socket: "cab_window_right",
          align: "center",
          offsetXZ: [0, 0],
        },
      },
    ],
    props: [],
    scenes: [
      {
        id: "s01",
        title: "Act 1 · Sand Creek Departure (Hill 1)",
        transition: "cut",
        environment: {
          builder: "railway_pass",
          params: {},
          lightMood: "golden_hour",
          timeOfDay01: 0.38,
          keyFillRatio: 4.5,
          worldKit: worldDry,
        },
        castPlacements: [
          {
            actorId: "alamehan",
            placement: { mode: "surface", targetId: "blue-loco-s1", socket: "cab_window", align: "center", offsetXZ: [0, 0] },
            visible: true,
          },
          {
            actorId: "vance",
            placement: { mode: "surface", targetId: "red-loco-s1", socket: "cab_window_right", align: "center", offsetXZ: [0, 0] },
            visible: true,
          },
        ],
        props: [
          {
            id: "depot-tower-s1",
            source: { type: "catalog", assetId: "depot-sand-tower" },
            placement: { mode: "ground", x: -7.8, z: 12.2, yawDeg: 18 },
            scale: 1.05,
            explode01: 0,
          },
          ...makeCoupledFreightConsist({
            prefix: "blue-s1",
            locoId: "blue-loco-s1",
            locoAssetId: "sand-locomotive-blue",
            splineId: "west-sand-track",
            startSec: 0,
            durationSec: 11,
            t0: 0.14,
            t1: 0.42,
            ease: "easeInOut",
            decalText: "SAND EXPRESS #1",
            decalSubtext: "DRY QUARTZ HOPPER",
            enableXraySpec: true,
          }),
          ...makeCoupledFreightConsist({
            prefix: "red-s1",
            locoId: "red-loco-s1",
            locoAssetId: "rival-locomotive-red",
            splineId: "east-rival-track",
            startSec: 0,
            durationSec: 11,
            t0: 0.16,
            t1: 0.49,
            ease: "easeInOut",
            decalText: "HILLTOP LINE #7",
            decalSubtext: "NO SAND · FAST CARGO",
          }),
        ],
      },
      {
        id: "s02",
        title: "Act 2 · Wet Leaves & Sand Valve Reveal (Hill 2)",
        transition: "whip_pan",
        environment: {
          builder: "railway_pass",
          params: {},
          lightMood: "overcast_storm",
          timeOfDay01: 0.52,
          weather: "drizzle_rain",
          keyFillRatio: 2.8,
          worldKit: worldWet,
        },
        castPlacements: [
          {
            actorId: "alamehan",
            placement: { mode: "surface", targetId: "blue-loco-s2", socket: "cab_window", align: "center", offsetXZ: [0, 0] },
            visible: true,
          },
          {
            actorId: "vance",
            placement: { mode: "surface", targetId: "red-loco-s2", socket: "cab_window_right", align: "center", offsetXZ: [0, 0] },
            visible: true,
          },
        ],
        props: [
          ...makeCoupledFreightConsist({
            prefix: "blue-s2",
            locoId: "blue-loco-s2",
            locoAssetId: "sand-locomotive-blue",
            splineId: "west-sand-track",
            startSec: 0,
            durationSec: 18,
            t0: 0.42,
            t1: 0.72,
            ease: "linear",
            decalText: "SAND EXPRESS #1",
            decalSubtext: "SANDING ACTIVE",
            enableXraySpec: true,
          }),
          ...makeCoupledFreightConsist({
            prefix: "red-s2",
            locoId: "red-loco-s2",
            locoAssetId: "rival-locomotive-red",
            splineId: "east-rival-track",
            startSec: 0,
            durationSec: 18,
            t0: 0.54,
            t1: 0.51,
            ease: "easeOut",
            decalText: "HILLTOP LINE #7",
            decalSubtext: "WHEEL SLIP!",
          }),
        ],
      },
      {
        id: "s03",
        title: "Act 3 · Golden Summit Victory (Hill 3)",
        transition: "crossfade",
        environment: {
          builder: "railway_pass",
          params: {},
          lightMood: "golden_hour",
          timeOfDay01: 0.36,
          keyFillRatio: 4.8,
          worldKit: worldSummit,
        },
        castPlacements: [
          {
            actorId: "alamehan",
            placement: { mode: "surface", targetId: "blue-loco-s3", socket: "cab_window", align: "center", offsetXZ: [0, 0] },
            visible: true,
          },
          {
            actorId: "vance",
            placement: { mode: "surface", targetId: "red-loco-s3", socket: "cab_window_right", align: "center", offsetXZ: [0, 0] },
            visible: true,
          },
        ],
        props: [
          ...makeCoupledFreightConsist({
            prefix: "blue-s3",
            locoId: "blue-loco-s3",
            locoAssetId: "sand-locomotive-blue",
            splineId: "west-sand-track",
            startSec: 0,
            durationSec: 11,
            t0: 0.72,
            t1: 0.96,
            ease: "easeOut",
            decalText: "SAND EXPRESS #1",
            decalSubtext: "SUMMIT CHAMPION",
          }),
          ...makeCoupledFreightConsist({
            prefix: "red-s3",
            locoId: "red-loco-s3",
            locoAssetId: "rival-locomotive-red",
            splineId: "east-rival-track",
            startSec: 0,
            durationSec: 11,
            t0: 0.52,
            t1: 0.50,
            ease: "linear",
            decalText: "HILLTOP LINE #7",
            decalSubtext: "STALLED",
          }),
        ],
      },
    ],
    beats: [
      {
        id: "b01",
        sceneId: "s01",
        speaker: "narrator",
        rawScript: storyBrief.beats[0]!.rawScript,
        ...(withWav ? { recordedAudioPath: "audio/b01.wav" } : {}),
        actions: [
          { at: { kind: "word", beatId: "b01", wordIndex: 0 }, actorId: "alamehan", clip: "wave", expression: "happy" },
          { at: { kind: "word", beatId: "b01", wordIndex: 0 }, actorId: "vance", clip: "confident", expression: "smug" },
        ],
        propActions: [
          { at: { kind: "word", beatId: "b01", wordIndex: 0 }, propId: "blue-loco-s1", vfx: "smoke_ribbon", durationSec: 8 },
          { at: { kind: "word", beatId: "b01", wordIndex: 0 }, propId: "red-loco-s1", vfx: "smoke_ribbon", durationSec: 8 },
        ],
        sfxCues: [{ at: { kind: "word", beatId: "b01", wordIndex: 1 }, sfxId: "steam-chug", gainDb: -4 }],
      },
      {
        id: "b02",
        sceneId: "s01",
        speaker: "actor:vance",
        rawScript: storyBrief.beats[1]!.rawScript,
        ...(withWav ? { recordedAudioPath: "audio/b02.wav" } : {}),
        actions: [
          { at: { kind: "word", beatId: "b02", wordIndex: 0 }, actorId: "vance", clip: "laugh", lookAtId: "alamehan", expression: "laugh" },
          { at: { kind: "word", beatId: "b02", wordIndex: 3 }, actorId: "alamehan", clip: "think", lookAtId: "vance", expression: "focused" },
        ],
        propActions: [
          { at: { kind: "word", beatId: "b02", wordIndex: 0 }, propId: "red-loco-s1", vfx: "speed_lines", durationSec: 3.2 },
        ],
        sfxCues: [{ at: { kind: "word", beatId: "b02", wordIndex: 4 }, sfxId: "steam-chug", gainDb: -5 }],
      },
      {
        id: "b03",
        sceneId: "s02",
        speaker: "narrator",
        rawScript: storyBrief.beats[2]!.rawScript,
        ...(withWav ? { recordedAudioPath: "audio/b03.wav" } : {}),
        actions: [
          { at: { kind: "word", beatId: "b03", wordIndex: 0 }, actorId: "vance", clip: "shock", expression: "shock" },
          { at: { kind: "word", beatId: "b03", wordIndex: 0 }, actorId: "alamehan", clip: "focused", expression: "focused" },
        ],
        propActions: [
          { at: { kind: "word", beatId: "b03", wordIndex: 0 }, propId: "red-loco-s2", vfx: "wheel_sparks", durationSec: 5.5 },
          { at: { kind: "word", beatId: "b03", wordIndex: 0 }, propId: "red-loco-s2", vfx: "mechanical_vibrate", durationSec: 5.0 },
          { at: { kind: "word", beatId: "b03", wordIndex: 0 }, propId: "blue-loco-s2", vfx: "smoke_ribbon", durationSec: 9.0 },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b03", wordIndex: 0 }, sfxId: "rain-drizzle", gainDb: -6 },
          { at: { kind: "word", beatId: "b03", wordIndex: 5 }, sfxId: "wheel-screech", gainDb: -3 },
        ],
      },
      {
        id: "b04",
        sceneId: "s02",
        speaker: "actor:vance",
        rawScript: storyBrief.beats[3]!.rawScript,
        ...(withWav ? { recordedAudioPath: "audio/b04.wav" } : {}),
        actions: [
          { at: { kind: "word", beatId: "b04", wordIndex: 0 }, actorId: "vance", clip: "panic", expression: "panic_sweat" },
        ],
        propActions: [
          { at: { kind: "word", beatId: "b04", wordIndex: 0 }, propId: "red-loco-s2", vfx: "wheel_sparks", durationSec: 4.5 },
          { at: { kind: "word", beatId: "b04", wordIndex: 0 }, propId: "red-loco-s2", vfx: "drizzle_spray", durationSec: 4.5 },
        ],
        sfxCues: [{ at: { kind: "word", beatId: "b04", wordIndex: 2 }, sfxId: "wheel-screech", gainDb: -4 }],
      },
      {
        id: "b05",
        sceneId: "s02",
        speaker: "actor:alamehan",
        rawScript: storyBrief.beats[4]!.rawScript,
        ...(withWav ? { recordedAudioPath: "audio/b05.wav" } : {}),
        actions: [
          { at: { kind: "word", beatId: "b05", wordIndex: 0 }, actorId: "alamehan", clip: "point_forward", expression: "idea" },
          { at: { kind: "word", beatId: "b05", wordIndex: 6 }, actorId: "alamehan", clip: "pull_lever", expression: "smug" },
        ],
        propActions: [
          // Physical articulated red-knobbed cab sand throttle lever pull!
          {
            at: { kind: "word", beatId: "b05", wordIndex: 6 },
            propId: "blue-loco-s2",
            part: "cab_throttle_lever",
            rotateDeg: [-38, 0, 0],
            durationSec: 0.45,
          },
          { at: { kind: "word", beatId: "b05", wordIndex: 7 }, propId: "blue-loco-s2", vfx: "sand_stream", durationSec: 7.5 },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b05", wordIndex: 6 }, sfxId: "lever-clank", gainDb: -1 },
          { at: { kind: "word", beatId: "b05", wordIndex: 8 }, sfxId: "sand-hiss", gainDb: -2 },
        ],
      },
      {
        id: "b06",
        sceneId: "s02",
        speaker: "narrator",
        rawScript: storyBrief.beats[5]!.rawScript,
        ...(withWav ? { recordedAudioPath: "audio/b06.wav" } : {}),
        actions: [
          { at: { kind: "word", beatId: "b06", wordIndex: 0 }, actorId: "alamehan", clip: "explain", expression: "focused" },
        ],
        propActions: [
          // Localized Holographic Cyan X-Ray Box cutting open ONLY the front boiler while cab stays solid!
          {
            at: { kind: "word", beatId: "b06", wordIndex: 0 },
            propId: "blue-loco-s2",
            xray: true,
            highlightParts: ["sand_dome", "sand_pipes"],
            xrayBounds: {
              min: [-0.96, 0.06, -2.25],
              max: [0.96, 2.78, 0.34],
              boxGlowHex: 0x38bdf8,
              solidOutsideBounds: true,
            },
            durationSec: 5.2,
          },
          { at: { kind: "word", beatId: "b06", wordIndex: 1 }, propId: "blue-loco-s2", vfx: "sand_stream", durationSec: 5.0 },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b06", wordIndex: 0 }, sfxId: "shimmer", gainDb: -4 },
          { at: { kind: "word", beatId: "b06", wordIndex: 5 }, sfxId: "sand-hiss", gainDb: -2 },
        ],
      },
      {
        id: "b07",
        sceneId: "s03",
        speaker: "narrator",
        rawScript: storyBrief.beats[6]!.rawScript,
        ...(withWav ? { recordedAudioPath: "audio/b07.wav" } : {}),
        actions: [
          { at: { kind: "word", beatId: "b07", wordIndex: 0 }, actorId: "alamehan", clip: "confident", expression: "smug" },
          { at: { kind: "word", beatId: "b07", wordIndex: 0 }, actorId: "vance", clip: "sigh", expression: "tired" },
        ],
        propActions: [
          { at: { kind: "word", beatId: "b07", wordIndex: 0 }, propId: "blue-loco-s3", vfx: "smoke_ribbon", durationSec: 8.5 },
          { at: { kind: "word", beatId: "b07", wordIndex: 0 }, propId: "blue-loco-s3", vfx: "sand_stream", durationSec: 4.5 },
          { at: { kind: "word", beatId: "b07", wordIndex: 2 }, propId: "blue-loco-s3", vfx: "speed_lines", durationSec: 4.2 },
        ],
        sfxCues: [{ at: { kind: "word", beatId: "b07", wordIndex: 0 }, sfxId: "steam-chug", gainDb: -3 }],
      },
      {
        id: "b08",
        sceneId: "s03",
        speaker: "actor:alamehan",
        rawScript: storyBrief.beats[7]!.rawScript,
        ...(withWav ? { recordedAudioPath: "audio/b08.wav" } : {}),
        actions: [
          { at: { kind: "word", beatId: "b08", wordIndex: 0 }, actorId: "alamehan", clip: "celebrate", expression: "happy" },
        ],
        propActions: [
          { at: { kind: "word", beatId: "b08", wordIndex: 0 }, propId: "blue-loco-s3", vfx: "smoke_ribbon", durationSec: 6.0 },
        ],
        sfxCues: [{ at: { kind: "word", beatId: "b08", wordIndex: 0 }, sfxId: "shimmer", gainDb: -3 }],
      },
    ],
    hudTrack: [
      {
        id: "hud-race-1",
        at: { kind: "word", beatId: "b01", wordIndex: 0 },
        durationSec: 7.5,
        kind: "elevation_race_map",
        title: "Sand Creek Pass · 3-Hill Climb",
        hills: ["HILL 1", "HILL 2", "HILL 3"],
        elevationProfile: [0.08, 0.34, 0.22, 0.64, 0.45, 0.96, 0.88],
        tracks: [
          { id: "blue", label: "#1 SAND", colorHex: "#38bdf8", progressStart01: 0.08, progressEnd01: 0.36, icon: "train" },
          { id: "red", label: "#7 RIVAL", colorHex: "#ef4444", progressStart01: 0.1, progressEnd01: 0.44, icon: "train" },
        ],
        position: "top_center",
        popSfx: true,
      },
      {
        id: "hud-hill2-pill",
        at: { kind: "word", beatId: "b03", wordIndex: 0 },
        durationSec: 3.4,
        kind: "hero_stage_pill",
        title: "HILL 2 · WET RAILS",
        accentHex: "#fbbf24",
        position: "top_center",
        popSfx: true,
      },
      {
        id: "hud-slip-counter",
        at: { kind: "word", beatId: "b04", wordIndex: 3 },
        durationSec: 2.2,
        kind: "floating_counter",
        counterText: "0% GRIP!",
        accentHex: "#ef4444",
        screenAnchor: [0.68, 0.36],
        position: "top_right",
        popSfx: true,
      },
      {
        id: "hud-traction-gauge",
        at: { kind: "word", beatId: "b05", wordIndex: 6 },
        durationSec: 5.5,
        kind: "gauge_meter",
        title: "WHEEL TRACTION",
        valueStart01: 0.18,
        valueEnd01: 0.94,
        unit: "%",
        accentHex: "#22c55e",
        position: "top_right",
        popSfx: true,
      },
      {
        id: "hud-grip-pop",
        at: { kind: "word", beatId: "b06", wordIndex: 4 },
        durationSec: 2.8,
        kind: "floating_counter",
        counterText: "+340% GRIP",
        accentHex: "#fde047",
        screenAnchor: [0.5, 0.25],
        position: "top_center",
        popSfx: true,
      },
      {
        id: "hud-race-final",
        at: { kind: "word", beatId: "b07", wordIndex: 0 },
        durationSec: 6.5,
        kind: "elevation_race_map",
        title: "Summit Climb · Sand Wins",
        hills: ["HILL 1", "HILL 2", "HILL 3"],
        elevationProfile: [0.08, 0.34, 0.22, 0.64, 0.45, 0.96, 0.88],
        tracks: [
          { id: "red", label: "#7 STALLED", colorHex: "#ef4444", progressStart01: 0.52, progressEnd01: 0.49, icon: "train" },
          { id: "blue", label: "#1 SAND", colorHex: "#38bdf8", progressStart01: 0.56, progressEnd01: 0.94, icon: "train" },
        ],
        position: "top_center",
        popSfx: true,
      },
    ],
    cameraTrack: [
      {
        id: "cam-01-tele-depot",
        at: { kind: "word", beatId: "b01", wordIndex: 0 },
        framing: { kind: "preset", shot: "telephoto_chase", subjectId: "blue-loco-s1", orbitDeg: 38, fovDeg: 28 },
        focusTargetId: "blue-loco-s1",
        shakePreset: "handheld_subtle",
      },
      // Second shot on the phrase near the middle of the beat (editing tempo, as directed films).
      {
        id: "cam-01b-red-loco-s1",
        at: { kind: "word", beatId: "b01", wordIndex: 6 },
        framing: { kind: "preset", shot: "telephoto_chase", subjectId: "red-loco-s1", orbitDeg: -36, fovDeg: 30 },
        focusTargetId: "red-loco-s1",
        shakePreset: "handheld_subtle",
      },
      {
        id: "cam-02-vance-cab",
        at: { kind: "word", beatId: "b02", wordIndex: 0 },
        framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "vance", orbitDeg: -10, fovDeg: 34 },
        focusTargetId: "vance",
        shakePreset: "handheld_subtle",
      },
      // Second shot on the phrase near the middle of the beat (editing tempo, as directed films).
      {
        id: "cam-02b-red-loco-s1",
        at: { kind: "word", beatId: "b02", wordIndex: 7 },
        framing: { kind: "preset", shot: "telephoto_chase", subjectId: "red-loco-s1", orbitDeg: -24, fovDeg: 28 },
        focusTargetId: "red-loco-s1",
        shakePreset: "handheld_subtle",
      },
      {
        id: "cam-03-hill2-sparks",
        at: { kind: "word", beatId: "b03", wordIndex: 0 },
        framing: { kind: "preset", shot: "telephoto_chase", subjectId: "red-loco-s2", orbitDeg: -48, fovDeg: 25 },
        focusTargetId: "red-loco-s2",
        shakePreset: "tense_pulse",
      },
      // Second shot on the phrase near the middle of the beat (editing tempo, as directed films).
      {
        id: "cam-03b-blue-loco-s2",
        at: { kind: "word", beatId: "b03", wordIndex: 7 },
        framing: { kind: "preset", shot: "telephoto_chase", subjectId: "blue-loco-s2", orbitDeg: 64, fovDeg: 30 },
        focusTargetId: "blue-loco-s2",
        shakePreset: "handheld_subtle",
      },
      {
        id: "cam-04-vance-panic",
        at: { kind: "word", beatId: "b04", wordIndex: 0 },
        framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "vance", orbitDeg: -8, fovDeg: 32 },
        focusTargetId: "vance",
        shakePreset: "tense_pulse",
      },
      // Second shot on the phrase near the middle of the beat (editing tempo, as directed films).
      {
        id: "cam-04b-red-loco-s2",
        at: { kind: "word", beatId: "b04", wordIndex: 6 },
        framing: { kind: "preset", shot: "telephoto_chase", subjectId: "red-loco-s2", orbitDeg: -70, fovDeg: 30 },
        focusTargetId: "red-loco-s2",
        shakePreset: "handheld_subtle",
      },
      {
        id: "cam-05-alamehan-lever",
        at: { kind: "word", beatId: "b05", wordIndex: 0 },
        framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "alamehan", orbitDeg: 10, fovDeg: 32 },
        focusTargetId: "alamehan",
        shakePreset: "handheld_subtle",
      },
      // Second shot on the phrase near the middle of the beat (editing tempo, as directed films).
      {
        id: "cam-05b-alamehan",
        at: { kind: "word", beatId: "b05", wordIndex: 7 },
        framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "alamehan", orbitDeg: -28, fovDeg: 28 },
        focusTargetId: "alamehan",
        shakePreset: "handheld_subtle",
      },
      {
        id: "cam-06-xray-cutaway",
        at: { kind: "word", beatId: "b06", wordIndex: 0 },
        framing: { kind: "preset", shot: "follow_spline", subjectId: "blue-loco-s2", orbitDeg: 78, fovDeg: 36 },
        focusTargetId: "blue-loco-s2",
        shakePreset: "handheld_subtle",
      },
      // Second shot on the phrase near the middle of the beat (editing tempo, as directed films).
      {
        id: "cam-06b-blue-loco-s2",
        at: { kind: "word", beatId: "b06", wordIndex: 7 },
        framing: { kind: "preset", shot: "follow_spline", subjectId: "blue-loco-s2", orbitDeg: -60, fovDeg: 32 },
        focusTargetId: "blue-loco-s2",
        shakePreset: "handheld_subtle",
      },
      {
        id: "cam-07-tele-climb",
        at: { kind: "word", beatId: "b07", wordIndex: 0 },
        framing: { kind: "preset", shot: "follow_spline", subjectId: "blue-loco-s3", orbitDeg: 40, fovDeg: 28 },
        focusTargetId: "blue-loco-s3",
        shakePreset: "handheld_subtle",
      },
      // Second shot on the phrase near the middle of the beat (editing tempo, as directed films).
      {
        id: "cam-07b-blue-loco-s3",
        at: { kind: "word", beatId: "b07", wordIndex: 5 },
        framing: { kind: "preset", shot: "telephoto_chase", subjectId: "blue-loco-s3", orbitDeg: -35, fovDeg: 26 },
        focusTargetId: "blue-loco-s3",
        shakePreset: "handheld_subtle",
      },
      {
        id: "cam-08-summit-finale",
        at: { kind: "word", beatId: "b08", wordIndex: 0 },
        framing: { kind: "preset", shot: "crane_reveal", subjectId: "blue-loco-s3", orbitDeg: 36, fovDeg: 28 },
        focusTargetId: "blue-loco-s3",
        shakePreset: "none",
      },
      // Second shot on the phrase near the middle of the beat (editing tempo, as directed films).
      {
        id: "cam-08b-alamehan",
        at: { kind: "word", beatId: "b08", wordIndex: 6 },
        framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "alamehan", orbitDeg: 14, fovDeg: 34 },
        focusTargetId: "alamehan",
        shakePreset: "handheld_subtle",
      },
    ],
    music: {
      stemPackId: "storybook-warm-01",
      climaxAt: { kind: "word", beatId: "b07", wordIndex: 0 },
      autoSfx: true,
      ambientTone: "wind",
    },
    userLockedPaths: [],
  });

  return [
    {
      slug: "alamehan-sand-locomotive",
      titleEn: "Why Every Train Carries Sand (Gold Master)",
      titleId: "Kenapa Kereta Membawa Pasir (Gold Master)",
      styleBadge: "16:9 Gold Master",
      storyBrief,
      worldKit: worldDry,
      scriptMd: `# Why Every Train Carries Sand — Gold Master\n\n- **Style:** \`cinema-3d\` (\`16:9\` · Alamehan + Alamehan NPC · 3D S-Curve WorldKit · Coupled Freight Consists · Localized Cyan X-Ray Box)\n${sandLocomotiveScene.beats.map((b) => `- **${b.id} (${b.sceneId} · ${b.speaker}):** ${b.rawScript}`).join("\n")}\n`,
      scene: sandLocomotiveScene,
    },
  ];
}

