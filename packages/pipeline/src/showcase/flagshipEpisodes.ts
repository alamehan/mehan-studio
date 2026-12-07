import { type SceneDocumentV1, SceneDocumentV1Schema } from "@mehan-studio/schema";

export interface ShowcaseEpisodeTemplate {
  slug: string;
  titleEn: string;
  titleId: string;
  styleBadge: string;
  scriptMd: string;
  scene: SceneDocumentV1;
}

/**
 * Canonical 4 Flagship Showcase Films — 1 rich, multi-shot, multi-prop sample per Launch StylePack:
 * 1. `starter-nobel-jar` (`cinema-3d` — Tactical 3D Cinema)
 * 2. `style-2-galileo-storybook` (`ink-storybook` — Ink & Painted Storybook)
 * 3. `style-3-archimedes-diorama` (`pixel-diorama` — Crisp Pixel-3D Diorama)
 * 4. `style-4-rage-whitebox` (`whitebox-lab` — Architectural Crash-Test Whitebox)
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
  baseScene?: SceneDocumentV1 | null;
}): SceneDocumentV1 {
  const cleanPrompt = options.prompt.trim();
  const lower = cleanPrompt.toLowerCase();

  const isCarOrRage = /car|mobil|drift|gta|rage|crash|tabrak|stunt|physics|fisika/.test(lower);
  const isNatureOrDiorama = /island|pulau|tree|pohon|pixel|piksel|diorama|water|air|crown|gold/.test(lower);
  const isStorybook = /story|cerita|history|sejarah|book|ink|tinta|lukis|galileo/.test(lower);

  const styleId =
    options.preferredStyleId ??
    (isCarOrRage
      ? "whitebox-lab"
      : isNatureOrDiorama
        ? "pixel-diorama"
        : isStorybook
          ? "ink-storybook"
          : options.baseScene?.styleId ?? "cinema-3d");

  const envBuilder: SceneDocumentV1["environment"]["builder"] =
    styleId === "whitebox-lab" || isCarOrRage
      ? "whitebox_arena"
      : styleId === "pixel-diorama" || isNatureOrDiorama
        ? "diorama_island"
        : "interior_room";

  const lightMood: SceneDocumentV1["environment"]["lightMood"] =
    envBuilder === "whitebox_arena"
      ? "studio_bright"
      : envBuilder === "diorama_island"
        ? "golden_hour"
        : styleId === "ink-storybook"
          ? "daylight"
          : "tense_lab";

  const costumeId =
    envBuilder === "whitebox_arena"
      ? "crash-test-suit"
      : envBuilder === "diorama_island"
        ? "casual-hoodie"
        : styleId === "ink-storybook"
          ? "scholar-suit"
          : "lab-coat-1940";

  // Split user brief into an opening hook + closing payoff beat (or enrich a 1-line topic)
  const sentences = cleanPrompt
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 3);

  const hookLine =
    sentences[0] ??
    (cleanPrompt.length > 4
      ? cleanPrompt.endsWith(".") || cleanPrompt.endsWith("?") || cleanPrompt.endsWith("!")
        ? cleanPrompt
        : `${cleanPrompt}.`
      : "Every great discovery begins with one unexpected physical test.");

  const payoffLine =
    sentences.slice(1).join(" ") ||
    (isCarOrRage
      ? "Watch how center of mass and suspension stiffness control every corner at sixty frames per second."
      : "When measured closely on the stage, one hidden mechanism changes the entire outcome.");

  const props =
    envBuilder === "whitebox_arena"
      ? [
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
        ]
      : envBuilder === "diorama_island"
        ? [
            {
              id: "tree",
              source: { type: "catalog", assetId: "oak-tree" },
              placement: { mode: "ground", x: -1.85, z: -1.75, yawDeg: 12 },
            },
            {
              id: "bench",
              source: { type: "catalog", assetId: "wooden-workbench" },
              placement: { mode: "ground", x: 0.65, z: -0.95, yawDeg: -18 },
            },
            {
              id: "medal",
              source: { type: "catalog", assetId: "gold-medal" },
              placement: { mode: "surface", targetId: "bench", align: "center" },
            },
          ]
        : [
            {
              id: "bench",
              source: { type: "catalog", assetId: "wooden-workbench" },
              placement: { mode: "ground", x: 0.62, z: -1.05, yawDeg: -15 },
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
          ];

  const candidate = SceneDocumentV1Schema.parse({
    schemaVersion: 1,
    episodeSlug: options.episodeSlug,
    episodeLang: /[áéíóú]|yang|dan|dengan|dalam|untuk|kenapa|bagaimana/i.test(cleanPrompt)
      ? "id"
      : "en",
    storyGenre: "fiction",
    canvasFormat: options.baseScene?.canvasFormat ?? "9:16",
    durationMode: options.baseScene?.durationMode ?? "short15s",
    maxDurationSec: 15,
    styleId,
    styleParams: options.baseScene?.styleId === styleId ? options.baseScene.styleParams : {},
    seed: (cleanPrompt.length * 97 + 1940) % 9999,
    introTransition: styleId === "cinema-3d" || styleId === "pixel-diorama" ? "clay_drop" : "none",
    loopBridge: "whip_pan",
    environment: {
      builder: envBuilder,
      lightMood,
      timeOfDay01: 0.45,
    },
    cast: [
      {
        id: "lead",
        costumeId,
        bodyBuild: "regular",
        initialPlacement: { mode: "ground", x: -0.7, z: -0.22, yawDeg: 20 },
      },
    ],
    props,
    beats: [
      {
        id: "b01",
        speaker: "actor:lead",
        rawScript: hookLine,
        actions: [
          {
            at: { kind: "sec", sec: 0 },
            actorId: "lead",
            clip: "point_camera",
          },
        ],
        sfxCues: [
          {
            at: { kind: "sec", sec: 0.2 },
            sfxId: isCarOrRage ? "tire-screech" : "whoosh-fast",
            gainDb: -3,
          },
        ],
      },
      {
        id: "b02",
        speaker: "narrator",
        rawScript: payoffLine,
        actions: [
          {
            at: { kind: "word", beatId: "b02", wordIndex: 0 },
            actorId: "lead",
            clip: "dramatic_turn",
          },
        ],
        sfxCues: [
          {
            at: { kind: "word", beatId: "b02", wordIndex: 1 },
            sfxId: "sub-drop",
            gainDb: -3,
          },
        ],
      },
    ],
    cameraTrack: [
      {
        id: "cam-01",
        at: { kind: "sec", sec: 0 },
        framing: { kind: "preset", shot: "medium_two_shot", subjectId: "lead" },
      },
      {
        id: "cam-02",
        at: { kind: "sec", sec: 1.8 },
        framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "lead" },
      },
      {
        id: "cam-03",
        at: { kind: "word", beatId: "b02", wordIndex: 0 },
        framing: { kind: "preset", shot: "establishing_wide", subjectId: "lead" },
      },
      {
        id: "cam-04",
        at: { kind: "word", beatId: "b02", wordIndex: 2 },
        framing: { kind: "preset", shot: "over_shoulder", subjectId: "lead" },
      },
    ],
    music: {
      stemPackId: isCarOrRage
        ? "kinetic-pulse-01"
        : styleId === "ink-storybook" || styleId === "pixel-diorama"
          ? "storybook-warm-01"
          : "acoustic-tension-01",
    },
    userLockedPaths: options.baseScene?.userLockedPaths ?? [],
  });

  return candidate;
}
