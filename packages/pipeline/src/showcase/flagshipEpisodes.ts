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
 * Canonical 6 Flagship Showcase Films — featuring a complete ~60-Second 5-Scene Animated Story
 * plus 1 rich multi-shot sample per Launch StylePack:
 * 1. `starter-nobel-jar` (`cinema-3d` — Tactical 3D Cinema)
 * 2. `story-morning-to-horizon` (`cinema-3d` — Complete ~60s 5-Scene Multi-Location Stickman + Sand3D Story)
 * 3. `style-5-harbor-dawn` (`illustrated-2d` — Multi-Plane Illustrated 2D)
 * 4. `style-2-galileo-storybook` (`ink-storybook` — Ink & Painted Storybook)
 * 5. `style-3-archimedes-diorama` (`pixel-diorama` — Crisp Pixel-3D Diorama)
 * 6. `style-4-rage-whitebox` (`whitebox-lab` — Architectural Crash-Test Whitebox)
 * 7. `style-6-lakeside-sunset` (`cinema-3d` — 16:9 Cast-Free Sovereign Sand3D Lakeside Showcase)
 */
export function buildFlagshipShowcaseTemplates(options?: {
  includeRecordedWavPaths?: boolean;
}): ShowcaseEpisodeTemplate[] {
  const withWav = Boolean(options?.includeRecordedWavPaths);

  const nobelScene = SceneDocumentV1Schema.parse({
    schemaVersion: 1,
    episodeSlug: "starter-nobel-jar",
    episodeLang: "en",
    storyGenre: "factual",
    canvasFormat: "9:16",
    durationMode: "short15s",
    maxDurationSec: 15,
    styleId: "cinema-3d",
    seed: 1940,
    introTransition: "clay_drop",
    loopBridge: "whip_pan",
    sources: [
      {
        claim:
          "George de Hevesy dissolved Max von Laue and James Franck's Nobel medals in aqua regia in 1940.",
        title: "Nobel Prize Official Archive",
        urlOrCitation:
          "https://www.nobelprize.org/prizes/uncategorized/the-nobel-medals-and-the-nazi-occupation/",
      },
      {
        claim: "Gold precipitated back out after WWII and the medals were recast in 1952.",
        title: "Royal Society of Chemistry — Aqua Regia",
        urlOrCitation: "https://www.rsc.org/",
      },
    ],
    environment: {
      builder: "interior_room",
      lightMood: "tense_lab",
      timeOfDay01: 0.38,
    },
    cast: [
      {
        id: "hevesy",
        costumeId: "lab-coat-1940",
        bodyBuild: "regular",
        initialPlacement: { mode: "ground", x: -0.72, z: -0.25, yawDeg: 20 },
      },
    ],
    props: [
      {
        id: "bench",
        source: { type: "catalog", assetId: "wooden-workbench" },
        placement: { mode: "ground", x: 0.62, z: -1.1, yawDeg: -14 },
      },
      {
        id: "jar",
        source: { type: "catalog", assetId: "aqua-regia-jar" },
        placement: { mode: "surface", targetId: "bench", align: "center" },
      },
      {
        id: "scope",
        source: { type: "catalog", assetId: "microscope" },
        placement: { mode: "surface", targetId: "bench", align: "right" },
      },
      {
        id: "shelf",
        source: { type: "catalog", assetId: "lab-shelf" },
        placement: { mode: "ground", x: -2.4, z: -2.75, yawDeg: 10 },
      },
    ],
    beats: [
      {
        id: "b01",
        speaker: "actor:hevesy",
        rawScript:
          "In [[1940|nineteen forty]] de Hevesy hid two golden Nobel medals inside [[HCl : HNO3|hydrochloric and nitric acid]].",
        ...(withWav ? { recordedAudioPath: "audio/b01.wav" } : {}),
        actions: [
          {
            at: { kind: "word", beatId: "b01", wordIndex: 0 },
            actorId: "hevesy",
            clip: "anxious_glance",
            lookAtId: "jar",
          },
          {
            at: { kind: "word", beatId: "b01", wordIndex: 8 },
            actorId: "hevesy",
            clip: "hold_inspect",
            lookAtId: "jar",
          },
        ],
        hudOverlays: [
          {
            at: { kind: "word", beatId: "b01", wordIndex: 1 },
            durationSec: 2.2,
            kind: "year_stamp",
            content: "COPENHAGEN · 1940",
          },
          {
            at: { kind: "word", beatId: "b01", wordIndex: 8 },
            durationSec: 2.6,
            kind: "sketch_circle",
            content: "HCl + HNO3",
            targetId: "jar",
          },
        ],
        propActions: [
          {
            at: { kind: "word", beatId: "b01", wordIndex: 6 },
            propId: "jar",
            joint: "lid_lift",
            target: 0.14,
            durationSec: 0.9,
          },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b01", wordIndex: 2 }, sfxId: "glass-clink", gainDb: -4 },
          { at: { kind: "word", beatId: "b01", wordIndex: 6 }, sfxId: "acid-fizz", gainDb: -2 },
        ],
      },
      {
        id: "b02",
        speaker: "narrator",
        rawScript:
          "After the war he precipitated the pure gold back out and recast both medals.",
        ...(withWav ? { recordedAudioPath: "audio/b02.wav" } : {}),
        silenceDropBeforeWordIndex: 7,
        actions: [
          {
            at: { kind: "word", beatId: "b02", wordIndex: 2 },
            actorId: "hevesy",
            clip: "point_camera",
          },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b02", wordIndex: 7 }, sfxId: "sub-drop", gainDb: -3 },
        ],
      },
    ],
    cameraTrack: [
      {
        id: "cam-01",
        at: { kind: "sec", sec: 0 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "hevesy" },
      },
      {
        id: "cam-02",
        at: { kind: "word", beatId: "b01", wordIndex: 4 },
        framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "hevesy" },
      },
      {
        id: "cam-03",
        at: { kind: "word", beatId: "b01", wordIndex: 9 },
        framing: { kind: "preset", shot: "over_shoulder", subjectId: "hevesy" },
      },
      {
        id: "cam-04",
        at: { kind: "word", beatId: "b02", wordIndex: 0 },
        framing: { kind: "preset", shot: "establishing_wide", subjectId: "hevesy" },
      },
      {
        id: "cam-05",
        at: { kind: "word", beatId: "b02", wordIndex: 6 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "hevesy" },
      },
    ],
    music: {
      stemPackId: "acoustic-tension-01",
      climaxAt: { kind: "word", beatId: "b02", wordIndex: 7 },
    },
  });

  const galileoScene = SceneDocumentV1Schema.parse({
    schemaVersion: 1,
    episodeSlug: "style-2-galileo-storybook",
    episodeLang: "en",
    storyGenre: "factual",
    canvasFormat: "9:16",
    durationMode: "short15s",
    maxDurationSec: 15,
    styleId: "ink-storybook",
    seed: 1589,
    introTransition: "none",
    loopBridge: "match_cut",
    sources: [
      {
        claim: "Bodies of unequal mass accelerate identically in the absence of air drag.",
        title: "Galileo Galilei — Two New Sciences (1638)",
        urlOrCitation: "https://plato.stanford.edu/entries/galileo/",
      },
      {
        claim: "Apollo 15 hammer and falcon feather drop verified Galileo on the Moon.",
        title: "NASA Apollo 15 Experiment Archive",
        urlOrCitation: "https://nssdc.gsfc.nasa.gov/planetary/lunar/apollo_15_feather_drop.html",
      },
    ],
    environment: {
      builder: "interior_room",
      lightMood: "daylight",
      timeOfDay01: 0.48,
    },
    cast: [
      {
        id: "galileo",
        costumeId: "scholar-suit",
        bodyBuild: "regular",
        initialPlacement: { mode: "ground", x: -0.68, z: -0.25, yawDeg: 22 },
      },
    ],
    props: [
      {
        id: "desk",
        source: { type: "catalog", assetId: "wooden-workbench" },
        placement: { mode: "ground", x: 0.64, z: -1.05, yawDeg: -16 },
      },
      {
        id: "medal",
        source: { type: "catalog", assetId: "gold-medal" },
        placement: { mode: "surface", targetId: "desk", align: "center" },
      },
      {
        id: "optics",
        source: { type: "catalog", assetId: "microscope" },
        placement: { mode: "surface", targetId: "desk", align: "right" },
      },
    ],
    beats: [
      {
        id: "b01",
        speaker: "actor:galileo",
        rawScript:
          "In [[1589|fifteen eighty nine]] one drop shattered [[2,000|two thousand]] years of Aristotle.",
        ...(withWav ? { recordedAudioPath: "audio/b01.wav" } : {}),
        actions: [
          {
            at: { kind: "word", beatId: "b01", wordIndex: 0 },
            actorId: "galileo",
            clip: "point_camera",
          },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b01", wordIndex: 5 }, sfxId: "whoosh-fast", gainDb: -4 },
        ],
      },
      {
        id: "b02",
        speaker: "narrator",
        rawScript:
          "Heavy lead and light oak fall together at [[9.8 m/s2|nine point eight meters per second squared]].",
        ...(withWav ? { recordedAudioPath: "audio/b02.wav" } : {}),
        silenceDropBeforeWordIndex: 6,
        actions: [
          {
            at: { kind: "word", beatId: "b02", wordIndex: 1 },
            actorId: "galileo",
            clip: "dramatic_turn",
            lookAtId: "medal",
          },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b02", wordIndex: 6 }, sfxId: "impact-heavy", gainDb: -3 },
        ],
      },
    ],
    cameraTrack: [
      {
        id: "cam-01",
        at: { kind: "sec", sec: 0 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "galileo" },
      },
      {
        id: "cam-02",
        at: { kind: "word", beatId: "b01", wordIndex: 4 },
        framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "galileo" },
      },
      {
        id: "cam-03",
        at: { kind: "word", beatId: "b02", wordIndex: 0 },
        framing: { kind: "preset", shot: "establishing_wide", subjectId: "galileo" },
      },
      {
        id: "cam-04",
        at: { kind: "word", beatId: "b02", wordIndex: 5 },
        framing: { kind: "preset", shot: "over_shoulder", subjectId: "galileo" },
      },
    ],
    music: {
      stemPackId: "storybook-warm-01",
      climaxAt: { kind: "word", beatId: "b02", wordIndex: 6 },
    },
  });

  const archimedesScene = SceneDocumentV1Schema.parse({
    schemaVersion: 1,
    episodeSlug: "style-3-archimedes-diorama",
    episodeLang: "en",
    storyGenre: "factual",
    canvasFormat: "9:16",
    durationMode: "short15s",
    maxDurationSec: 15,
    styleId: "pixel-diorama",
    seed: 250,
    introTransition: "clay_drop",
    loopBridge: "whip_pan",
    sources: [
      {
        claim: "Pure gold has a density of 19.32 g/cm3 vs 10.49 g/cm3 for silver.",
        title: "CRC Handbook of Chemistry and Physics",
        urlOrCitation: "https://hbcp.chemnetbase.com/",
      },
      {
        claim: "Vitruvius recorded Archimedes' water-displacement crown test in Syracuse.",
        title: "Vitruvius — De Architectura Book IX",
        urlOrCitation: "https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Vitruvius/9*.html",
      },
    ],
    environment: {
      builder: "diorama_island",
      lightMood: "golden_hour",
      timeOfDay01: 0.62,
    },
    cast: [
      {
        id: "host",
        costumeId: "casual-hoodie",
        bodyBuild: "regular",
        initialPlacement: { mode: "ground", x: -0.58, z: 0.1, yawDeg: 18 },
      },
    ],
    props: [
      {
        id: "tree",
        source: { type: "catalog", assetId: "oak-tree" },
        placement: { mode: "ground", x: -1.85, z: -1.75, yawDeg: 12 },
      },
      {
        id: "table",
        source: { type: "catalog", assetId: "wooden-workbench" },
        placement: { mode: "ground", x: 0.65, z: -0.95, yawDeg: -18 },
      },
      {
        id: "vessel",
        source: { type: "catalog", assetId: "aqua-regia-jar" },
        placement: { mode: "surface", targetId: "table", align: "center" },
      },
      {
        id: "crown",
        source: { type: "catalog", assetId: "gold-medal" },
        placement: { mode: "surface", targetId: "table", align: "right" },
      },
    ],
    beats: [
      {
        id: "b01",
        speaker: "actor:host",
        rawScript:
          "In [[250 BC|two hundred fifty B C]] one overflowing bath exposed a royal gold fraud.",
        ...(withWav ? { recordedAudioPath: "audio/b01.wav" } : {}),
        actions: [
          {
            at: { kind: "word", beatId: "b01", wordIndex: 0 },
            actorId: "host",
            clip: "hold_inspect",
            lookAtId: "vessel",
          },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b01", wordIndex: 5 }, sfxId: "glass-clink", gainDb: -3 },
        ],
      },
      {
        id: "b02",
        speaker: "narrator",
        rawScript:
          "Pure gold packs [[19.3 g/cm3|nineteen point three grams per cubic centimeter]] so fake silver spilled more water.",
        ...(withWav ? { recordedAudioPath: "audio/b02.wav" } : {}),
        silenceDropBeforeWordIndex: 3,
        actions: [
          {
            at: { kind: "word", beatId: "b02", wordIndex: 2 },
            actorId: "host",
            clip: "point_camera",
          },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b02", wordIndex: 3 }, sfxId: "sub-drop", gainDb: -3 },
        ],
      },
    ],
    cameraTrack: [
      {
        id: "cam-01",
        at: { kind: "sec", sec: 0 },
        framing: { kind: "preset", shot: "establishing_wide", subjectId: "host" },
      },
      {
        id: "cam-02",
        at: { kind: "word", beatId: "b01", wordIndex: 5 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "host" },
      },
      {
        id: "cam-03",
        at: { kind: "word", beatId: "b02", wordIndex: 0 },
        framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "host" },
      },
      {
        id: "cam-04",
        at: { kind: "word", beatId: "b02", wordIndex: 6 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "host" },
      },
    ],
    music: {
      stemPackId: "storybook-warm-01",
      climaxAt: { kind: "word", beatId: "b02", wordIndex: 3 },
    },
  });

  const rageWhiteboxScene = SceneDocumentV1Schema.parse({
    schemaVersion: 1,
    episodeSlug: "style-4-rage-whitebox",
    episodeLang: "en",
    storyGenre: "simulation_take",
    canvasFormat: "9:16",
    durationMode: "short15s",
    maxDurationSec: 15,
    styleId: "whitebox-lab",
    seed: 2008,
    introTransition: "none",
    loopBridge: "whip_pan",
    environment: {
      builder: "whitebox_arena",
      lightMood: "studio_bright",
      timeOfDay01: 0.5,
    },
    cast: [
      {
        id: "tester",
        costumeId: "crash-test-suit",
        bodyBuild: "regular",
        initialPlacement: { mode: "ground", x: -0.78, z: -0.2, yawDeg: 22 },
      },
    ],
    props: [
      {
        id: "coupe",
        source: { type: "catalog", assetId: "rage-sedan" },
        placement: { mode: "ground", x: 1.05, z: -2.05, yawDeg: -28 },
      },
      {
        id: "drum",
        source: { type: "catalog", assetId: "explosive-barrel" },
        placement: { mode: "ground", x: -1.45, z: -1.75, yawDeg: 0 },
      },
    ],
    beats: [
      {
        id: "b01",
        speaker: "actor:tester",
        rawScript:
          "Why did [[GTA IV|G T A four]] cars lean like real steel in corners?",
        ...(withWav ? { recordedAudioPath: "audio/b01.wav" } : {}),
        actions: [
          {
            at: { kind: "word", beatId: "b01", wordIndex: 0 },
            actorId: "tester",
            clip: "point_camera",
          },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b01", wordIndex: 3 }, sfxId: "tire-screech", gainDb: -3 },
        ],
      },
      {
        id: "b02",
        speaker: "narrator",
        rawScript:
          "Soft [[15 N/mm|fifteen newton per millimeter]] springs transfer load onto outer rubber before grip breaks.",
        ...(withWav ? { recordedAudioPath: "audio/b02.wav" } : {}),
        silenceDropBeforeWordIndex: 5,
        actions: [
          {
            at: { kind: "word", beatId: "b02", wordIndex: 1 },
            actorId: "tester",
            clip: "dramatic_turn",
            lookAtId: "coupe",
          },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b02", wordIndex: 5 }, sfxId: "impact-heavy", gainDb: -3 },
        ],
      },
    ],
    cameraTrack: [
      {
        id: "cam-01",
        at: { kind: "sec", sec: 0 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "tester" },
      },
      {
        id: "cam-02",
        at: { kind: "word", beatId: "b01", wordIndex: 4 },
        framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "tester" },
      },
      {
        id: "cam-03",
        at: { kind: "word", beatId: "b02", wordIndex: 0 },
        framing: { kind: "preset", shot: "establishing_wide", subjectId: "tester" },
      },
      {
        id: "cam-04",
        at: { kind: "word", beatId: "b02", wordIndex: 5 },
        framing: { kind: "preset", shot: "over_shoulder", subjectId: "tester" },
      },
    ],
    music: {
      stemPackId: "kinetic-pulse-01",
      climaxAt: { kind: "word", beatId: "b02", wordIndex: 5 },
      autoSfx: true,
      ambientTone: "auto",
    },
  });

  const harborDawnScene = SceneDocumentV1Schema.parse({
    schemaVersion: 1,
    episodeSlug: "style-5-harbor-dawn",
    episodeLang: "en",
    storyGenre: "factual",
    canvasFormat: "9:16",
    durationMode: "short15s",
    maxDurationSec: 15,
    styleId: "illustrated-2d",
    seed: 1822,
    introTransition: "clay_drop",
    loopBridge: "whip_pan",
    sources: [
      {
        claim:
          "Augustin-Jean Fresnel introduced stepped concentric prism lighthouse lenses in 1822, visible over 20 miles out at sea.",
        title: "Smithsonian National Museum of American History — Fresnel Lenses",
        urlOrCitation: "https://americanhistory.si.edu/collections/object-groups/lighthouses",
      },
      {
        claim:
          "Stepped Fresnel rings capture oblique rays that ordinary mirrors lost, multiplying coastal beam intensity fourfold.",
        title: "Encyclopaedia Britannica — Augustin-Jean Fresnel",
        urlOrCitation: "https://www.britannica.com/biography/Augustin-Jean-Fresnel",
      },
    ],
    environment: {
      builder: "coastal_water",
      lightMood: "golden_hour",
      timeOfDay01: 0.28,
    },
    cast: [
      {
        id: "keeper",
        costumeId: "maritime-parka",
        bodyBuild: "regular",
        initialPlacement: { mode: "ground", x: -0.54, z: -0.18, yawDeg: 20 },
      },
    ],
    props: [
      {
        id: "lighthouse",
        source: { type: "catalog", assetId: "coastal-lighthouse" },
        placement: { mode: "ground", x: 0.74, z: -2.32, yawDeg: -16 },
      },
      {
        id: "sailboat",
        source: { type: "catalog", assetId: "wooden-sailboat" },
        placement: { mode: "ground", x: -1.26, z: -3.18, yawDeg: 30 },
      },
    ],
    beats: [
      {
        id: "b01",
        speaker: "actor:keeper",
        rawScript:
          "In [[1822|eighteen twenty two]] stepped glass rings turned one oil flame into a [[20-mile|twenty mile]] sea beacon.",
        ...(withWav ? { recordedAudioPath: "audio/b01.wav" } : {}),
        actions: [
          {
            at: { kind: "word", beatId: "b01", wordIndex: 0 },
            actorId: "keeper",
            clip: "point_camera",
          },
          {
            at: { kind: "word", beatId: "b01", wordIndex: 7 },
            actorId: "keeper",
            clip: "dramatic_turn",
            lookAtId: "lighthouse",
          },
        ],
        hudOverlays: [
          {
            at: { kind: "word", beatId: "b01", wordIndex: 1 },
            durationSec: 2.4,
            kind: "year_stamp",
            content: "CORDOUAN · 1822",
          },
          {
            at: { kind: "word", beatId: "b01", wordIndex: 9 },
            durationSec: 2.5,
            kind: "sketch_circle",
            content: "20-MILE BEAM",
            targetId: "lighthouse",
          },
        ],
        propActions: [
          {
            at: { kind: "word", beatId: "b01", wordIndex: 3 },
            propId: "lighthouse",
            joint: "beacon_spin",
            target: 3.14,
            durationSec: 2.4,
          },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b01", wordIndex: 3 }, sfxId: "shimmer", gainDb: -4 },
        ],
      },
      {
        id: "b02",
        speaker: "narrator",
        rawScript:
          "Fresnel carved thin prism steps so every stray ray bent straight across the dawn horizon.",
        ...(withWav ? { recordedAudioPath: "audio/b02.wav" } : {}),
        silenceDropBeforeWordIndex: 5,
        actions: [
          {
            at: { kind: "word", beatId: "b02", wordIndex: 1 },
            actorId: "keeper",
            clip: "hold_inspect",
            lookAtId: "sailboat",
          },
        ],
        propActions: [
          {
            at: { kind: "word", beatId: "b02", wordIndex: 2 },
            propId: "sailboat",
            joint: "sail_trim",
            target: 0.52,
            durationSec: 1.6,
          },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b02", wordIndex: 5 }, sfxId: "splash", gainDb: -3 },
        ],
      },
    ],
    cameraTrack: [
      {
        id: "cam-01",
        at: { kind: "sec", sec: 0 },
        framing: { kind: "preset", shot: "establishing_wide", subjectId: "keeper" },
      },
      {
        id: "cam-02",
        at: { kind: "word", beatId: "b01", wordIndex: 5 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "keeper" },
      },
      {
        id: "cam-03",
        at: { kind: "word", beatId: "b02", wordIndex: 0 },
        framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "keeper" },
      },
      {
        id: "cam-04",
        at: { kind: "word", beatId: "b02", wordIndex: 6 },
        framing: { kind: "preset", shot: "over_shoulder", subjectId: "keeper" },
      },
    ],
    music: {
      stemPackId: "storybook-warm-01",
      climaxAt: { kind: "word", beatId: "b02", wordIndex: 5 },
      autoSfx: true,
      ambientTone: "wind",
    },
  });

  const morningToHorizonScene = SceneDocumentV1Schema.parse({
    schemaVersion: 1,
    episodeSlug: "story-morning-to-horizon",
    title: "One Day to the Horizon",
    episodeLang: "en",
    storyGenre: "fiction",
    canvasFormat: "9:16",
    durationMode: "standard",
    maxDurationSec: 90,
    styleId: "cinema-3d",
    seed: 2026,
    introTransition: "clay_drop",
    loopBridge: "whip_pan",
    environment: {
      builder: "interior_room",
      lightMood: "golden_hour",
      timeOfDay01: 0.24,
    },
    cast: [
      {
        id: "milo",
        displayName: "Milo",
        rigStyle: "stickman",
        accessory: "glasses",
        costumeId: "casual-hoodie",
        bodyBuild: "regular",
        initialPlacement: { mode: "ground", x: -0.62, z: -0.18, yawDeg: 18 },
      },
      {
        id: "nora",
        displayName: "Nora",
        rigStyle: "stickman",
        accessory: "cap",
        costumeId: "maritime-parka",
        bodyBuild: "regular",
        initialPlacement: { mode: "ground", x: 0.64, z: -0.24, yawDeg: -20 },
      },
    ],
    props: [],
    scenes: [
      {
        id: "s01",
        title: "Scene 1 · Morning Room",
        transition: "cut",
        environment: {
          builder: "interior_room",
          params: {},
          lightMood: "golden_hour",
          timeOfDay01: 0.24,
        },
        castPlacements: [
          {
            actorId: "milo",
            placement: { mode: "ground", x: -0.62, z: -0.18, yawDeg: 18 },
            visible: true,
          },
          {
            actorId: "nora",
            placement: { mode: "ground", x: 1.45, z: -0.5, yawDeg: -20 },
            visible: false,
          },
        ],
        props: [
          {
            id: "s01-bed",
            source: { type: "catalog", assetId: "cozy-bed" },
            placement: { mode: "ground", x: -1.88, z: -1.65, yawDeg: 0 },
          },
          {
            id: "s01-desk",
            source: { type: "catalog", assetId: "studio-desk" },
            placement: { mode: "ground", x: 0.78, z: -1.42, yawDeg: -10 },
          },
          {
            id: "s01-lamp",
            source: { type: "catalog", assetId: "sand3d-lamp" },
            placement: { mode: "surface", targetId: "s01-desk", align: "left" },
          },
          {
            id: "s01-chair",
            source: { type: "catalog", assetId: "sand3d-chair" },
            placement: { mode: "ground", x: 0.74, z: -0.62, yawDeg: 170 },
          },
          {
            id: "s01-door",
            source: { type: "catalog", assetId: "wooden-door" },
            placement: { mode: "ground", x: 2.28, z: -2.55, yawDeg: -16 },
          },
        ],
      },
      {
        id: "s02",
        title: "Scene 2 · City Avenue",
        transition: "whip_pan",
        environment: {
          builder: "exterior_road",
          params: {},
          lightMood: "daylight",
          timeOfDay01: 0.4,
        },
        castPlacements: [
          {
            actorId: "milo",
            placement: { mode: "ground", x: -1.25, z: -0.22, yawDeg: 58 },
            walkTo: { x: 0.48, z: -0.16, yawDeg: 18 },
            visible: true,
          },
          {
            actorId: "nora",
            placement: { mode: "ground", x: 1.5, z: -0.4, yawDeg: -20 },
            visible: false,
          },
        ],
        props: [
          {
            id: "s02-shelter",
            source: { type: "catalog", assetId: "bus-stop-shelter" },
            placement: { mode: "ground", x: -0.35, z: -2.25, yawDeg: 0 },
          },
          {
            id: "s02-bike",
            source: { type: "catalog", assetId: "vintage-bicycle" },
            placement: { mode: "ground", x: 1.65, z: -1.55, yawDeg: -52 },
          },
          {
            id: "s02-lamp",
            source: { type: "catalog", assetId: "street-lamp" },
            placement: { mode: "ground", x: -2.25, z: -1.95, yawDeg: 0 },
          },
          {
            id: "s02-sign",
            source: { type: "catalog", assetId: "wooden-signpost" },
            placement: { mode: "ground", x: 2.35, z: -2.65, yawDeg: -18 },
          },
        ],
      },
      {
        id: "s03",
        title: "Scene 3 · Corner Cafe",
        transition: "crossfade",
        environment: {
          builder: "editorial_cyclorama",
          params: {},
          lightMood: "studio_bright",
          timeOfDay01: 0.46,
        },
        castPlacements: [
          {
            actorId: "milo",
            placement: { mode: "ground", x: -0.82, z: -0.26, yawDeg: 22 },
            visible: true,
          },
          {
            actorId: "nora",
            placement: {
              mode: "surface",
              targetId: "s03-chair",
              socket: "seat",
              align: "center",
            },
            visible: true,
          },
        ],
        props: [
          {
            id: "s03-table",
            source: { type: "catalog", assetId: "cafe-round-table" },
            placement: { mode: "ground", x: 0.16, z: -1.08, yawDeg: 0 },
          },
          {
            id: "s03-laptop",
            source: { type: "catalog", assetId: "modern-laptop" },
            placement: { mode: "surface", targetId: "s03-table", align: "left" },
          },
          {
            id: "s03-mug",
            source: { type: "catalog", assetId: "ceramic-mug" },
            placement: { mode: "surface", targetId: "s03-table", align: "right" },
          },
          {
            id: "s03-chair",
            source: { type: "catalog", assetId: "sand3d-chair" },
            placement: { mode: "ground", x: 0.96, z: -0.68, yawDeg: -16 },
          },
          {
            id: "s03-board",
            source: { type: "catalog", assetId: "standing-whiteboard" },
            placement: { mode: "ground", x: -1.68, z: -1.68, yawDeg: 18 },
          },
        ],
      },
      {
        id: "s04",
        title: "Scene 4 · Garden Park",
        transition: "cut",
        environment: {
          builder: "forest_clearing",
          params: {},
          lightMood: "daylight",
          timeOfDay01: 0.44,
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
            placement: { mode: "ground", x: 0.78, z: -0.26, yawDeg: -22 },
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
            placement: { mode: "ground", x: 0.36, z: -1.12, yawDeg: -16 },
          },
          {
            id: "s04-pond",
            source: { type: "catalog", assetId: "sand3d-pond" },
            placement: { mode: "ground", x: 2.15, z: -2.55, yawDeg: 0 },
          },
          {
            id: "s04-gate",
            source: { type: "catalog", assetId: "sand3d-gate" },
            placement: { mode: "ground", x: -2.35, z: -2.65, yawDeg: 16 },
          },
          {
            id: "s04-stone",
            source: { type: "catalog", assetId: "sand3d-boulder" },
            placement: { mode: "ground", x: -0.25, z: -2.95, yawDeg: -12 },
          },
        ],
      },
      {
        id: "s05",
        title: "Scene 5 · Harbor Sunset",
        transition: "crossfade",
        environment: {
          builder: "coastal_water",
          params: {},
          lightMood: "golden_hour",
          timeOfDay01: 0.26,
        },
        castPlacements: [
          {
            actorId: "milo",
            placement: { mode: "ground", x: -0.58, z: -0.22, yawDeg: 18 },
            visible: true,
          },
          {
            actorId: "nora",
            placement: { mode: "ground", x: 0.56, z: -0.26, yawDeg: -20 },
            visible: true,
          },
        ],
        props: [
          {
            id: "s05-lighthouse",
            source: { type: "catalog", assetId: "coastal-lighthouse" },
            placement: { mode: "ground", x: 1.48, z: -2.35, yawDeg: -18 },
          },
          {
            id: "s05-sailboat",
            source: { type: "catalog", assetId: "wooden-sailboat" },
            placement: { mode: "ground", x: -1.85, z: -4.45, yawDeg: 28 },
          },
          {
            id: "s05-campfire",
            source: { type: "catalog", assetId: "sand3d-campfire" },
            placement: { mode: "ground", x: 0.02, z: -1.32, yawDeg: 0 },
          },
          {
            id: "s05-tripod",
            source: { type: "catalog", assetId: "camera-tripod" },
            placement: { mode: "ground", x: -1.85, z: -1.45, yawDeg: 28 },
          },
        ],
      },
    ],
    beats: [
      {
        id: "b01",
        sceneId: "s01",
        speaker: "actor:milo",
        rawScript:
          "Every big adventure begins in a quiet room when one rough sketch refuses to stay still.",
        ...(withWav ? { recordedAudioPath: "audio/b01.wav" } : {}),
        actions: [
          {
            at: { kind: "word", beatId: "b01", wordIndex: 0 },
            actorId: "milo",
            clip: "think",
            lookAtId: "s01-lamp",
          },
          {
            at: { kind: "word", beatId: "b01", wordIndex: 6 },
            actorId: "milo",
            clip: "hold_inspect",
            lookAtId: "s01-desk",
          },
        ],
        hudOverlays: [
          {
            at: { kind: "word", beatId: "b01", wordIndex: 0 },
            durationSec: 2.2,
            kind: "year_stamp",
            content: "06:30 · MORNING ROOM",
          },
          {
            at: { kind: "word", beatId: "b01", wordIndex: 10 },
            durationSec: 2.2,
            kind: "sketch_circle",
            content: "FIRST SKETCH",
            targetId: "s01-lamp",
          },
        ],
      },
      {
        id: "b02",
        sceneId: "s01",
        speaker: "narrator",
        rawScript:
          "Milo packs his notebook, swings open the wooden door, and steps into the morning light.",
        ...(withWav ? { recordedAudioPath: "audio/b02.wav" } : {}),
        actions: [
          {
            at: { kind: "word", beatId: "b02", wordIndex: 0 },
            actorId: "milo",
            clip: "nod",
            lookAtId: "s01-door",
          },
          {
            at: { kind: "word", beatId: "b02", wordIndex: 9 },
            actorId: "milo",
            clip: "wave",
          },
        ],
        propActions: [
          {
            at: { kind: "word", beatId: "b02", wordIndex: 4 },
            propId: "s01-door",
            joint: "door_hinge",
            target: 1.05,
            durationSec: 1.4,
          },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b02", wordIndex: 4 }, sfxId: "whoosh", gainDb: -4 },
        ],
      },
      {
        id: "b03",
        sceneId: "s02",
        speaker: "narrator",
        rawScript:
          "Out on the busy city street, fresh air turns scattered notes into a clear direction forward.",
        ...(withWav ? { recordedAudioPath: "audio/b03.wav" } : {}),
        hudOverlays: [
          {
            at: { kind: "word", beatId: "b03", wordIndex: 0 },
            durationSec: 2.2,
            kind: "year_stamp",
            content: "08:15 · CITY AVENUE",
          },
        ],
        propActions: [
          {
            at: { kind: "word", beatId: "b03", wordIndex: 5 },
            propId: "s02-bike",
            joint: "wheel_spin",
            target: 6.28,
            durationSec: 2.2,
          },
        ],
      },
      {
        id: "b04",
        sceneId: "s02",
        speaker: "actor:milo",
        rawScript:
          "Passing the transit shelter and crimson bicycle, I finally know who can help build this.",
        ...(withWav ? { recordedAudioPath: "audio/b04.wav" } : {}),
        actions: [
          {
            at: { kind: "word", beatId: "b04", wordIndex: 0 },
            actorId: "milo",
            clip: "point_prop",
            lookAtId: "s02-bike",
          },
          {
            at: { kind: "word", beatId: "b04", wordIndex: 9 },
            actorId: "milo",
            clip: "explain",
          },
        ],
        propActions: [
          {
            at: { kind: "word", beatId: "b04", wordIndex: 5 },
            propId: "s02-bike",
            joint: "handlebar_turn",
            target: 0.38,
            durationSec: 1.1,
          },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b04", wordIndex: 5 }, sfxId: "tick", gainDb: -5 },
        ],
      },
      {
        id: "b05",
        sceneId: "s03",
        speaker: "actor:nora",
        rawScript:
          "Show me the storyboard at the cafe table, Milo, and let us map every single transition.",
        ...(withWav ? { recordedAudioPath: "audio/b05.wav" } : {}),
        actions: [
          {
            at: { kind: "word", beatId: "b05", wordIndex: 0 },
            actorId: "nora",
            clip: "sit_work",
            lookAtId: "s03-laptop",
          },
          {
            at: { kind: "word", beatId: "b05", wordIndex: 10 },
            actorId: "milo",
            clip: "explain",
            lookAtId: "s03-board",
          },
        ],
        hudOverlays: [
          {
            at: { kind: "word", beatId: "b05", wordIndex: 0 },
            durationSec: 2.2,
            kind: "year_stamp",
            content: "11:00 · CORNER CAFE",
          },
        ],
        propActions: [
          {
            at: { kind: "word", beatId: "b05", wordIndex: 5 },
            propId: "s03-laptop",
            joint: "lid_open",
            target: 0.35,
            durationSec: 1.2,
          },
        ],
      },
      {
        id: "b06",
        sceneId: "s03",
        speaker: "actor:milo",
        rawScript:
          "Five distinct locations, two simple characters, and ready-made props keep the entire story moving fast.",
        ...(withWav ? { recordedAudioPath: "audio/b06.wav" } : {}),
        actions: [
          {
            at: { kind: "word", beatId: "b06", wordIndex: 0 },
            actorId: "milo",
            clip: "point_prop",
            lookAtId: "s03-board",
          },
          {
            at: { kind: "word", beatId: "b06", wordIndex: 9 },
            actorId: "nora",
            clip: "nod",
          },
        ],
        hudOverlays: [
          {
            at: { kind: "word", beatId: "b06", wordIndex: 5 },
            durationSec: 2.3,
            kind: "sketch_circle",
            content: "5 SCENES",
            targetId: "s03-board",
          },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b06", wordIndex: 5 }, sfxId: "shimmer", gainDb: -4 },
        ],
      },
      {
        id: "b07",
        sceneId: "s04",
        speaker: "narrator",
        rawScript:
          "By afternoon in the quiet park, acoustic chords beside the garden pond set a warm rhythm.",
        ...(withWav ? { recordedAudioPath: "audio/b07.wav" } : {}),
        actions: [
          {
            at: { kind: "word", beatId: "b07", wordIndex: 0 },
            actorId: "milo",
            clip: "sit",
            lookAtId: "s04-pond",
          },
          {
            at: { kind: "word", beatId: "b07", wordIndex: 6 },
            actorId: "nora",
            clip: "think",
            lookAtId: "s04-pond",
          },
        ],
        hudOverlays: [
          {
            at: { kind: "word", beatId: "b07", wordIndex: 0 },
            durationSec: 2.2,
            kind: "year_stamp",
            content: "15:40 · GARDEN PARK",
          },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b07", wordIndex: 10 }, sfxId: "shimmer", gainDb: -5 },
        ],
      },
      {
        id: "b08",
        sceneId: "s04",
        speaker: "actor:nora",
        rawScript:
          "Listen to how gentle pacing lets the calm moment breathe right before the final horizon reveal.",
        ...(withWav ? { recordedAudioPath: "audio/b08.wav" } : {}),
        actions: [
          {
            at: { kind: "word", beatId: "b08", wordIndex: 0 },
            actorId: "nora",
            clip: "explain",
            lookAtId: "milo",
          },
          {
            at: { kind: "word", beatId: "b08", wordIndex: 6 },
            actorId: "milo",
            clip: "sit_work",
            lookAtId: "s04-guitar",
          },
          {
            at: { kind: "word", beatId: "b08", wordIndex: 11 },
            actorId: "nora",
            clip: "point_camera",
          },
        ],
      },
      {
        id: "b09",
        sceneId: "s05",
        speaker: "narrator",
        rawScript:
          "At golden dusk by the harbor pier, the stone lighthouse sweeps its warm beam across water.",
        ...(withWav ? { recordedAudioPath: "audio/b09.wav" } : {}),
        actions: [
          {
            at: { kind: "word", beatId: "b09", wordIndex: 0 },
            actorId: "milo",
            clip: "dramatic_turn",
            lookAtId: "s05-lighthouse",
          },
        ],
        hudOverlays: [
          {
            at: { kind: "word", beatId: "b09", wordIndex: 0 },
            durationSec: 2.2,
            kind: "year_stamp",
            content: "18:10 · HARBOR SUNSET",
          },
        ],
        propActions: [
          {
            at: { kind: "word", beatId: "b09", wordIndex: 5 },
            propId: "s05-lighthouse",
            joint: "beacon_spin",
            target: 3.14,
            durationSec: 2.4,
          },
          {
            at: { kind: "word", beatId: "b09", wordIndex: 11 },
            propId: "s05-tripod",
            joint: "pan_head",
            target: 0.45,
            durationSec: 1.4,
          },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b09", wordIndex: 10 }, sfxId: "riser", gainDb: -4 },
        ],
      },
      {
        id: "b10",
        sceneId: "s05",
        speaker: "actor:milo",
        rawScript:
          "As the wooden sailboat catches evening wind, our simple sketch finally sails as a complete film.",
        ...(withWav ? { recordedAudioPath: "audio/b10.wav" } : {}),
        silenceDropBeforeWordIndex: 9,
        actions: [
          {
            at: { kind: "word", beatId: "b10", wordIndex: 0 },
            actorId: "milo",
            clip: "point_prop",
            lookAtId: "s05-sailboat",
          },
          {
            at: { kind: "word", beatId: "b10", wordIndex: 5 },
            actorId: "nora",
            clip: "celebrate",
          },
          {
            at: { kind: "word", beatId: "b10", wordIndex: 9 },
            actorId: "milo",
            clip: "celebrate",
          },
        ],
        propActions: [
          {
            at: { kind: "word", beatId: "b10", wordIndex: 5 },
            propId: "s05-sailboat",
            joint: "sail_trim",
            target: 0.52,
            durationSec: 1.8,
          },
        ],
        sfxCues: [
          { at: { kind: "word", beatId: "b10", wordIndex: 9 }, sfxId: "splash", gainDb: -3 },
        ],
      },
    ],
    cameraTrack: [
      {
        id: "cam-01",
        at: { kind: "sec", sec: 0 },
        framing: { kind: "preset", shot: "establishing_wide", subjectId: "milo" },
      },
      {
        id: "cam-02",
        at: { kind: "word", beatId: "b01", wordIndex: 6 },
        framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "milo" },
      },
      {
        id: "cam-03",
        at: { kind: "word", beatId: "b01", wordIndex: 11 },
        framing: { kind: "preset", shot: "over_shoulder", subjectId: "milo" },
      },
      {
        id: "cam-04",
        at: { kind: "word", beatId: "b02", wordIndex: 0 },
        framing: { kind: "preset", shot: "establishing_wide", subjectId: "milo" },
      },
      {
        id: "cam-05",
        at: { kind: "word", beatId: "b02", wordIndex: 5 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "milo" },
      },
      {
        id: "cam-06",
        at: { kind: "word", beatId: "b02", wordIndex: 10 },
        framing: { kind: "preset", shot: "over_shoulder", subjectId: "milo" },
      },
      {
        id: "cam-07",
        at: { kind: "word", beatId: "b03", wordIndex: 0 },
        framing: { kind: "preset", shot: "establishing_wide", subjectId: "milo" },
      },
      {
        id: "cam-08",
        at: { kind: "word", beatId: "b03", wordIndex: 6 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "milo" },
      },
      {
        id: "cam-09",
        at: { kind: "word", beatId: "b03", wordIndex: 11 },
        framing: { kind: "preset", shot: "over_shoulder", subjectId: "milo" },
      },
      {
        id: "cam-10",
        at: { kind: "word", beatId: "b04", wordIndex: 0 },
        framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "milo" },
      },
      {
        id: "cam-11",
        at: { kind: "word", beatId: "b04", wordIndex: 9 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "milo" },
      },
      {
        id: "cam-12",
        at: { kind: "word", beatId: "b05", wordIndex: 0 },
        framing: { kind: "preset", shot: "establishing_wide", subjectId: "milo" },
      },
      {
        id: "cam-13",
        at: { kind: "word", beatId: "b05", wordIndex: 5 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "nora" },
      },
      {
        id: "cam-14",
        at: { kind: "word", beatId: "b05", wordIndex: 11 },
        framing: { kind: "preset", shot: "over_shoulder", subjectId: "milo" },
      },
      {
        id: "cam-15",
        at: { kind: "word", beatId: "b06", wordIndex: 0 },
        framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "milo" },
      },
      {
        id: "cam-16",
        at: { kind: "word", beatId: "b06", wordIndex: 9 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "nora" },
      },
      {
        id: "cam-17",
        at: { kind: "word", beatId: "b07", wordIndex: 0 },
        framing: { kind: "preset", shot: "establishing_wide", subjectId: "milo" },
      },
      {
        id: "cam-18",
        at: { kind: "word", beatId: "b07", wordIndex: 6 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "nora" },
      },
      {
        id: "cam-19",
        at: { kind: "word", beatId: "b07", wordIndex: 11 },
        framing: { kind: "preset", shot: "over_shoulder", subjectId: "milo" },
      },
      {
        id: "cam-20",
        at: { kind: "word", beatId: "b08", wordIndex: 0 },
        framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "nora" },
      },
      {
        id: "cam-21",
        at: { kind: "word", beatId: "b08", wordIndex: 6 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "milo" },
      },
      {
        id: "cam-22",
        at: { kind: "word", beatId: "b08", wordIndex: 11 },
        framing: { kind: "preset", shot: "establishing_wide", subjectId: "nora" },
      },
      {
        id: "cam-23",
        at: { kind: "word", beatId: "b09", wordIndex: 0 },
        framing: { kind: "preset", shot: "establishing_wide", subjectId: "milo" },
      },
      {
        id: "cam-24",
        at: { kind: "word", beatId: "b09", wordIndex: 5 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "nora" },
      },
      {
        id: "cam-25",
        at: { kind: "word", beatId: "b09", wordIndex: 11 },
        framing: { kind: "preset", shot: "over_shoulder", subjectId: "milo" },
      },
      {
        id: "cam-26",
        at: { kind: "word", beatId: "b10", wordIndex: 0 },
        framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "milo" },
      },
      {
        id: "cam-27",
        at: { kind: "word", beatId: "b10", wordIndex: 5 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "nora" },
      },
      {
        id: "cam-28",
        at: { kind: "word", beatId: "b10", wordIndex: 9 },
        framing: { kind: "preset", shot: "establishing_wide", subjectId: "milo" },
      },
    ],
    music: {
      stemPackId: "storybook-warm-01",
      climaxAt: { kind: "word", beatId: "b10", wordIndex: 9 },
      autoSfx: true,
      ambientTone: "auto",
    },
  });

  return [
    {
      slug: "starter-nobel-jar",
      titleEn: "1940 Nobel Gold in Acid",
      titleId: "Emas Nobel dalam Larutan Asam (1940)",
      styleBadge: "Tactical 3D Cinema",
      scriptMd: `# The Nobel Medals Hidden in Acid (1940)\n\n- **Style:** \`cinema-3d\`\n- **b01:** ${nobelScene.beats[0]!.rawScript}\n- **b02:** ${nobelScene.beats[1]!.rawScript}\n`,
      scene: nobelScene,
    },
    {
      slug: "story-morning-to-horizon",
      titleEn: "One Day to the Horizon (1m 5-Scene Story)",
      titleId: "Sehari Menuju Cakrawala (Cerita Utuh 5 Adegan)",
      styleBadge: "5-Scene Full Story",
      scriptMd: `# One Day to the Horizon — Complete 5-Scene Animated Story\n\n- **Style:** \`cinema-3d\` (\`Stickman 3D\` + \`Sand3D\` Asset-First Assembly)\n${morningToHorizonScene.beats.map((b) => `- **${b.id} (${b.sceneId} · ${b.speaker}):** ${b.rawScript}`).join("\n")}\n`,
      scene: morningToHorizonScene,
    },
    {
      slug: "style-5-harbor-dawn",
      titleEn: "Harbor Dawn: The Fresnel Lens",
      titleId: "Fajar Pelabuhan: Lensa Fresnel",
      styleBadge: "Multi-Plane Illustrated 2D",
      scriptMd: `# Harbor Dawn: The Fresnel Lens (1822)\n\n- **Style:** \`illustrated-2d\`\n- **b01:** ${harborDawnScene.beats[0]!.rawScript}\n- **b02:** ${harborDawnScene.beats[1]!.rawScript}\n`,
      scene: harborDawnScene,
    },
    {
      slug: "style-2-galileo-storybook",
      titleEn: "Galileo's 1589 Gravity Drop",
      titleId: "Uji Jatuh Gravitasi Galileo (1589)",
      styleBadge: "Ink & Painted Storybook",
      scriptMd: `# Galileo's Gravity Drop (1589)\n\n- **Style:** \`ink-storybook\`\n- **b01:** ${galileoScene.beats[0]!.rawScript}\n- **b02:** ${galileoScene.beats[1]!.rawScript}\n`,
      scene: galileoScene,
    },
    {
      slug: "style-3-archimedes-diorama",
      titleEn: "Archimedes & The Royal Crown",
      titleId: "Archimedes & Mahkota Emas Raja",
      styleBadge: "Crisp Pixel-3D Diorama",
      scriptMd: `# Archimedes & The Royal Crown (250 BC)\n\n- **Style:** \`pixel-diorama\`\n- **b01:** ${archimedesScene.beats[0]!.rawScript}\n- **b02:** ${archimedesScene.beats[1]!.rawScript}\n`,
      scene: archimedesScene,
    },
    {
      slug: "style-4-rage-whitebox",
      titleEn: "RAGE Physics: Body Roll Telemetry",
      titleId: "Fisika RAGE: Telemetri Suspensi",
      styleBadge: "Crash-Test Whitebox",
      scriptMd: `# RAGE Suspension Telemetry\n\n- **Style:** \`whitebox-lab\`\n- **b01:** ${rageWhiteboxScene.beats[0]!.rawScript}\n- **b02:** ${rageWhiteboxScene.beats[1]!.rawScript}\n`,
      scene: rageWhiteboxScene,
    },
    (() => {
      const lakesideScene = SceneDocumentV1Schema.parse({
        schemaVersion: 1,
        episodeSlug: "style-6-lakeside-sunset",
        title: "Lakeside Sunset: The Moss Washer",
        episodeLang: "en",
        storyGenre: "fiction",
        canvasFormat: "16:9",
        durationMode: "standard",
        maxDurationSec: 25,
        captionStyle: "cinema_clean",
        styleId: "cinema-3d",
        seed: 2026,
        introTransition: "none",
        loopBridge: "none",
        environment: {
          builder: "coastal_water",
          lightMood: "golden_hour",
          timeOfDay01: 0.78,
        },
        cast: [],
        props: [
          {
            id: "lakeside-washer",
            source: {
              type: "sand3d",
              query: "builtin undercounter washing machine",
              dataset: "sand3d-articraft",
              entryId: "articraft-rec_frontload_washing_machine_52b94a9988454debb281bd4533b853e3",
              fallbackAssetId: "washing-machine",
            },
            placement: { mode: "ground", x: -1.12, z: -0.16, yawDeg: -74 },
            scale: 1.08,
            explode01: 0,
          },
          {
            id: "moss-crown",
            source: {
              type: "sand3d",
              query: "moss vignette",
              dataset: "sand3d-nature",
              entryId: "nature-4a3ea536d875e948adf7",
              fallbackAssetId: "sand3d-moss-mound",
            },
            placement: {
              mode: "surface",
              targetId: "lakeside-washer",
              socket: "top_surface",
              align: "center",
              offsetXZ: [0, 0],
            },
            scale: 1.42,
            explode01: 0,
          },
          {
            id: "fern-terrarium",
            source: {
              type: "sand3d",
              query: "fern cluster",
              dataset: "sand3d-nature",
              entryId: "nature-3d4f113e8275dbb4024e",
              fallbackAssetId: "potted-monstera",
            },
            placement: {
              mode: "surface",
              targetId: "lakeside-washer",
              socket: "interior",
              align: "center",
              offsetXZ: [0.16, 0.02],
            },
            scale: 0.56,
            explode01: 0,
          },
          {
            id: "drum-lantern",
            source: { type: "catalog", assetId: "vintage-lantern" },
            placement: {
              mode: "surface",
              targetId: "lakeside-washer",
              socket: "interior",
              align: "center",
              offsetXZ: [-0.08, -0.06],
            },
            scale: 0.5,
            explode01: 0,
          },
          {
            id: "shore-oak",
            source: { type: "catalog", assetId: "oak-tree" },
            placement: { mode: "ground", x: -0.14, z: -2.45, yawDeg: -16 },
            scale: 0.68,
            explode01: 0,
          },
          {
            id: "fg-moss-rock",
            source: { type: "catalog", assetId: "sand3d-boulder" },
            placement: { mode: "ground", x: -0.22, z: 0.78, yawDeg: 24 },
            scale: 0.46,
            explode01: 0,
          },
          {
            id: "bank-moss-rock",
            source: { type: "catalog", assetId: "sand3d-boulder" },
            placement: { mode: "ground", x: -0.62, z: -1.16, yawDeg: -34 },
            scale: 0.48,
            explode01: 0,
          },
        ],
        beats: [
          {
            id: "b01",
            speaker: "narrator",
            rawScript:
              "At the quiet edge of the lake, a forgotten washing machine slowly turns into a living moss garden.",
            ...(withWav ? { recordedAudioPath: "audio/b01.wav" } : {}),
            propActions: [
              {
                at: { kind: "sec", sec: 0.05 },
                propId: "lakeside-washer",
                joint: "body_to_door",
                target: 1.78,
                durationSec: 1.25,
              },
              {
                at: { kind: "word", beatId: "b01", wordIndex: 9, offsetSec: 0 },
                propId: "fern-terrarium",
                motion: "tilt_reveal",
                durationSec: 1.8,
              },
            ],
          },
          {
            id: "b02",
            speaker: "narrator",
            rawScript:
              "As golden twilight settles across the wooden pier, warm light and wild ferns bloom where steel once spun.",
            ...(withWav ? { recordedAudioPath: "audio/b02.wav" } : {}),
            propActions: [
              {
                at: { kind: "word", beatId: "b02", wordIndex: 0, offsetSec: 0 },
                propId: "lakeside-washer",
                joint: "body_to_drum",
                target: 0.32,
                durationSec: 1.4,
              },
              {
                at: { kind: "word", beatId: "b02", wordIndex: 9, offsetSec: 0 },
                propId: "drum-lantern",
                motion: "wobble_alert",
                durationSec: 1.8,
              },
            ],
          },
        ],
        cameraTrack: [
          {
            id: "cam-01",
            at: { kind: "sec", sec: 0 },
            framing: {
              kind: "manual",
              position: [0.16, 0.86, 3.06],
              target: [0.04, 0.52, -0.62],
              fovDeg: 34,
            },
            shakePreset: "handheld_subtle",
          },
          {
            id: "cam-02",
            at: { kind: "word", beatId: "b02", wordIndex: 0, offsetSec: 0 },
            framing: {
              kind: "preset",
              shot: "macro_prop",
              subjectId: "lakeside-washer",
              orbitDeg: 16,
              fovDeg: 32,
            },
            shakePreset: "handheld_subtle",
          },
        ],
        music: {
          stemPackId: "storybook-warm-01",
          climaxAt: { kind: "word", beatId: "b02", wordIndex: 0 },
          autoSfx: true,
          ambientTone: "auto",
        },
        userLockedPaths: [],
      });

      return {
        slug: "style-6-lakeside-sunset",
        titleEn: "Lakeside Sunset: The Moss Washer (16:9 Cinema)",
        titleId: "Senja Danau: Mesin Cuci Berlumut (Sinema 16:9)",
        styleBadge: "16:9 Sand3D Cinema",
        scriptMd: `# Lakeside Sunset: The Moss Washer\n\n- **Style:** \`cinema-3d\` (\`16:9\` Cast-Free Sovereign Sand3D Showcase)\n- **b01:** ${lakesideScene.beats[0]!.rawScript}\n- **b02:** ${lakesideScene.beats[1]!.rawScript}\n`,
        scene: lakesideScene,
      };
    })(),
  ];
}

/**
 * Instant Zero-API Scene Director (`0` tokens, `<5ms`): turns a user's plain-language story brief
 * into a complete, lint-clean 2-beat 3D animated short right inside the browser or local Studio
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
