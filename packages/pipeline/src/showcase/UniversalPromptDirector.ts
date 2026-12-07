import {
  type CatalogPropEntry,
  findCatalogProp,
  matchUniversalCatalogArchetype,
  UPSTREAM_PROPS,
} from "@mehan-studio/assets-core";
import { type SceneDocumentV1, SceneDocumentV1Schema } from "@mehan-studio/schema";

export interface BuildUniversalSceneOptions {
  episodeSlug: string;
  prompt: string;
  preferredStyleId?: string;
  baseScene?: SceneDocumentV1;
}

const KNOWN_JOINT_DEFAULTS: Readonly<
  Record<string, { joint: string; target: number; durationSec: number }>
> = {
  "coastal-lighthouse": { joint: "beacon_spin", target: 3.14, durationSec: 2.2 },
  "wooden-sailboat": { joint: "sail_trim", target: 0.55, durationSec: 1.4 },
  "brass-telescope": { joint: "tube_pitch", target: 0.35, durationSec: 1.1 },
  "modern-laptop": { joint: "lid_open", target: 0.22, durationSec: 0.9 },
  "ergonomic-chair": { joint: "seat_swivel", target: 0.65, durationSec: 1.2 },
  "treasure-chest": { joint: "lid_hinge", target: -0.95, durationSec: 1.1 },
  "world-globe": { joint: "globe_spin", target: 2.8, durationSec: 2.0 },
  "pendulum-clock": { joint: "pendulum_swing", target: -0.26, durationSec: 1.0 },
  "glass-display-case": { joint: "hood_lift", target: 0.36, durationSec: 1.1 },
  "aqua-regia-jar": { joint: "stopper_lift", target: 0.14, durationSec: 0.8 },
  microscope: { joint: "focus_rack", target: 0.03, durationSec: 0.8 },
};

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "into",
  "onto",
  "over",
  "under",
  "across",
  "through",
  "about",
  "how",
  "why",
  "what",
  "when",
  "where",
  "who",
  "that",
  "this",
  "these",
  "those",
  "their",
  "there",
  "every",
  "short",
  "film",
  "video",
  "animation",
  "story",
  "scene",
  "stage",
  "make",
  "build",
  "create",
  "show",
  "watch",
  "explain",
  "explaining",
  "turns",
  "turning",
  "inside",
  "outside",
  "beside",
  "near",
  "lonely",
  "curious",
  "ancient",
  "modern",
  "glowing",
  "bright",
  "dark",
  "golden",
  "midnight",
  "stormy",
  "storm",
  "quiet",
  "fast",
  "slow",
  "small",
  "giant",
  "tiny",
  "young",
  "old",
  "keeper",
  "scientist",
  "astronaut",
  "developer",
  "creator",
  "person",
  "man",
  "woman",
  "child",
  "yang",
  "dan",
  "dengan",
  "dalam",
  "untuk",
  "dari",
  "pada",
  "tentang",
  "bagaimana",
  "kenapa",
  "mengapa",
  "ketika",
  "saat",
  "sebuah",
  "seorang",
  "bikin",
  "buat",
  "cerita",
  "animasi",
]);

/**
 * High-value physical 3D object nouns commonly available in `Sandflow/sand3d-*` (100K `CC-BY-4.0` library)
 * that go beyond the 26 built-in offline archetypes.
 */
const SAND3D_PHYSICAL_NOUN_HINTS = new Set([
  "bicycle",
  "bike",
  "motorcycle",
  "scooter",
  "bus",
  "truck",
  "train",
  "airplane",
  "aircraft",
  "helicopter",
  "drone",
  "submarine",
  "anchor",
  "compass",
  "camera",
  "projector",
  "microphone",
  "speaker",
  "radio",
  "television",
  "monitor",
  "keyboard",
  "printer",
  "piano",
  "guitar",
  "violin",
  "drum",
  "trumpet",
  "saxophone",
  "vase",
  "teapot",
  "kettle",
  "bottle",
  "plate",
  "bowl",
  "pan",
  "stove",
  "fridge",
  "refrigerator",
  "sofa",
  "couch",
  "bed",
  "cabinet",
  "wardrobe",
  "bookshelf",
  "lamp",
  "chandelier",
  "fan",
  "windmill",
  "turbine",
  "bridge",
  "fountain",
  "statue",
  "bench",
  "fence",
  "gate",
  "ladder",
  "wheelbarrow",
  "hammer",
  "wrench",
  "anvil",
  "gear",
  "valve",
  "engine",
  "robot",
  "sword",
  "shield",
  "crown",
  "hourglass",
  "scale",
  "trophy",
  "backpack",
  "suitcase",
  "umbrella",
  "bell",
  "candle",
  "mushroom",
  "cactus",
  "pine",
  "palm",
  "coral",
  "crystal",
]);

const INDONESIAN_NOUN_TO_ENGLISH: Readonly<Record<string, string>> = {
  mercusuar: "lighthouse",
  perahu: "sailboat",
  kapal: "sailboat",
  roket: "rocket",
  teleskop: "telescope",
  komputer: "laptop",
  laptop: "laptop",
  ponsel: "smartphone",
  hp: "smartphone",
  meja: "desk",
  kursi: "chair",
  buku: "books",
  lentera: "lantern",
  lampu: "lamp",
  peti: "chest",
  globe: "globe",
  bumi: "globe",
  jam: "clock",
  kopi: "mug",
  cangkir: "mug",
  tanaman: "plant",
  bunga: "flower",
  daun: "plant",
  pohon: "tree",
  batu: "boulder",
  mobil: "car",
  sepeda: "bicycle",
  gitar: "guitar",
  piano: "piano",
  kamera: "camera",
  payung: "umbrella",
  pedang: "sword",
  mahkota: "crown",
  robot: "robot",
};

interface ExtractedPropCandidate {
  id: string;
  label: string;
  isSurfaceCarrier: boolean;
  canMountOnSurface: boolean;
  source:
    | { type: "catalog"; assetId: string }
    | {
        type: "sand3d";
        query: string;
        fallbackAssetId: string;
      };
  catalogFallback: CatalogPropEntry;
}

function hashPromptSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (Math.abs(h) % 8999) + 1000;
}

function detectLanguage(prompt: string): "en" | "id" {
  return /\b(yang|dan|dengan|dalam|untuk|kenapa|bagaimana|sebuah|seorang|cerita|perahu|mercusuar|tanaman|roket)\b/i.test(
    prompt,
  )
    ? "id"
    : "en";
}

function classifyWorldAndMood(
  prompt: string,
  styleId: string,
): {
  builder: SceneDocumentV1["environment"]["builder"];
  lightMood: SceneDocumentV1["environment"]["lightMood"];
  timeOfDay01: number;
  costumeId: string;
  stemPackId: string;
  storyGenre: SceneDocumentV1["storyGenre"];
  defaultDomainProps: string[];
} {
  const low = prompt.toLowerCase();
  const isNight = /\b(night|midnight|dark|stars|moonlight|malam|gelap|bintang)\b/.test(low);
  const isStorm = /\b(storm|stormy|rain|thunder|fog|mist|badai|hujan|kabut)\b/.test(low);
  const isGolden = /\b(dawn|sunrise|sunset|golden|dusk|senja|fajar|pagi)\b/.test(low);
  const isFactual = /\b(how|why|explain|science|history|formula|mechanism|bagaimana|kenapa|sejarah|cara)\b/.test(
    low,
  );

  if (/\b(sea|ocean|harbor|coast|beach|lighthouse|sailboat|boat|ship|island|wave|laut|pantai|pelabuhan|mercusuar|perahu|kapal)\b/.test(low)) {
    return {
      builder: "coastal_water",
      lightMood: isStorm ? "overcast_storm" : isNight ? "practical_night" : "golden_hour",
      timeOfDay01: isNight ? 0.88 : 0.24,
      costumeId: "maritime-parka",
      stemPackId: isStorm ? "acoustic-tension-01" : "storybook-warm-01",
      storyGenre: "fiction",
      defaultDomainProps: ["coastal-lighthouse", "wooden-sailboat"],
    };
  }

  if (/\b(mars|planet|space|astronaut|rocket|orbit|moon|cosmos|galaxy|alien|crater|antariksa|roket|planet|bulan)\b/.test(low)) {
    return {
      builder: "planet_surface",
      lightMood: isNight ? "practical_night" : "dusk",
      timeOfDay01: 0.72,
      costumeId: "astronaut-eva",
      stemPackId: "acoustic-tension-01",
      storyGenre: "fiction",
      defaultDomainProps: ["space-rocket", "boulder-formation"],
    };
  }

  if (/\b(forest|woods|jungle|tree|botany|photosynthesis|plant|leaf|garden|nature|flora|hutan|pohon|tanaman|daun|taman)\b/.test(low)) {
    return {
      builder: "forest_clearing",
      lightMood: isNight ? "foggy_blue" : isGolden ? "golden_hour" : "daylight",
      timeOfDay01: isGolden ? 0.28 : 0.42,
      costumeId: "casual-hoodie",
      stemPackId: "storybook-warm-01",
      storyGenre: "fiction",
      defaultDomainProps: ["oak-tree", "potted-monstera"],
    };
  }

  if (/\b(car|sedan|drift|crash|highway|road|stunt|vehicle|telemetry|brake|mobil|jalan|tabrak|balap)\b/.test(low)) {
    const useWhitebox = styleId === "whitebox-lab" || /\b(whitebox|telemetry|test|arena)\b/.test(low);
    return {
      builder: useWhitebox ? "whitebox_arena" : "exterior_road",
      lightMood: useWhitebox ? "studio_bright" : isNight ? "practical_night" : "daylight",
      timeOfDay01: 0.48,
      costumeId: useWhitebox ? "crash-test-suit" : "street-driver",
      stemPackId: "kinetic-pulse-01",
      storyGenre: "fiction",
      defaultDomainProps: ["rage-sedan", "street-barrier"],
    };
  }

  if (/\b(chemistry|chemical|acid|nobel|reagent|microscope|laboratory|beaker|flask|kimia|laboratorium|mikroskop|asam)\b/.test(low)) {
    return {
      builder: "interior_room",
      lightMood: isNight ? "tense_lab" : "daylight",
      timeOfDay01: 0.4,
      costumeId: "lab-coat-1940",
      stemPackId: "acoustic-tension-01",
      storyGenre: "fiction",
      defaultDomainProps: ["wooden-workbench", "microscope", "aqua-regia-jar"],
    };
  }

  if (/\b(laptop|computer|code|coding|software|ai|app|phone|smartphone|desk|office|workspace|coffee|cafe|book|library|clock|chest|room|kantor|meja|buku|kopi|jam)\b/.test(low)) {
    return {
      builder: styleId === "whitebox-lab" ? "editorial_cyclorama" : "interior_room",
      lightMood: isNight ? "practical_night" : "daylight",
      timeOfDay01: isNight ? 0.84 : 0.38,
      costumeId: /\b(history|professor|clock|library|book)\b/.test(low)
        ? "scholar-suit"
        : "casual-hoodie",
      stemPackId: styleId === "whitebox-lab" ? "whitebox-telemetry-01" : "storybook-warm-01",
      storyGenre: "fiction",
      defaultDomainProps: ["studio-desk", "modern-laptop", "ceramic-mug"],
    };
  }

  if (styleId === "whitebox-lab" || (isFactual && /\b(metric|chart|system|architecture|product)\b/.test(low))) {
    return {
      builder: "editorial_cyclorama",
      lightMood: "studio_bright",
      timeOfDay01: 0.45,
      costumeId: "casual-hoodie",
      stemPackId: "whitebox-telemetry-01",
      storyGenre: "fiction",
      defaultDomainProps: ["studio-desk", "world-globe"],
    };
  }

  // Universal neutral open-air horizon stage (ZERO lab/car bias!)
  return {
    builder: "open_horizon",
    lightMood: isNight ? "practical_night" : isStorm ? "overcast_storm" : "golden_hour",
    timeOfDay01: isNight ? 0.85 : 0.3,
    costumeId: "casual-hoodie",
    stemPackId: "storybook-warm-01",
    storyGenre: "fiction",
    defaultDomainProps: ["boulder-formation", "vintage-lantern"],
  };
}

function extractPropsFromPrompt(
  prompt: string,
  defaultDomainAssetIds: readonly string[],
): ExtractedPropCandidate[] {
  const rawTokens = prompt
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));

  const normalizedTokens = rawTokens.map((t) => INDONESIAN_NOUN_TO_ENGLISH[t] ?? t);
  const chosen: ExtractedPropCandidate[] = [];
  const usedCatalogIds = new Set<string>();
  const usedQueries = new Set<string>();

  const makeCatalogCandidate = (entry: CatalogPropEntry, idx: number): ExtractedPropCandidate => {
    const isCarrier =
      entry.id === "studio-desk" ||
      entry.id === "wooden-workbench" ||
      entry.id === "glass-display-case";
    const isSmall =
      entry.dimensions[0] <= 0.45 && entry.dimensions[1] <= 0.55 && entry.dimensions[2] <= 0.45;
    return {
      id: `${entry.id.split("-")[0]}-${idx + 1}`,
      label: entry.titleEn,
      isSurfaceCarrier: isCarrier,
      canMountOnSurface: isSmall && !isCarrier,
      source: { type: "catalog", assetId: entry.id },
      catalogFallback: entry,
    };
  };

  const MATERIAL_MODIFIERS = new Set([
    "stone",
    "wooden",
    "wood",
    "brass",
    "glass",
    "iron",
    "steel",
    "gold",
    "golden",
    "ceramic",
    "paper",
    "metal",
  ]);

  const findDirectCatalogProp = (word: string): CatalogPropEntry | undefined => {
    const singular = word.endsWith("s") && word.length > 3 ? word.slice(0, -1) : word;
    return UPSTREAM_PROPS.find(
      (p) => p.id === word || p.tags.includes(word) || p.tags.includes(singular),
    );
  };

  // 1. Exact tag / ID matches against our 26 sculpted cleanroom `.glb` catalog archetypes
  //    (with 1-token compound-noun lookahead so "stone lighthouse" resolves to `coastal-lighthouse`, not boulder + lighthouse!)
  for (let ti = 0; ti < normalizedTokens.length; ti += 1) {
    if (chosen.length >= 4) break;
    const tok = normalizedTokens[ti]!;
    const nextTok = normalizedTokens[ti + 1];
    if (
      MATERIAL_MODIFIERS.has(tok) &&
      nextTok &&
      (findDirectCatalogProp(nextTok) || SAND3D_PHYSICAL_NOUN_HINTS.has(nextTok))
    ) {
      continue;
    }

    const directProp = findDirectCatalogProp(tok);
    if (directProp && !usedCatalogIds.has(directProp.id)) {
      usedCatalogIds.add(directProp.id);
      chosen.push(makeCatalogCandidate(directProp, chosen.length));
      continue;
    }

    // 2. Direct 100K `Sandflow/sand3d-*` physical object noun match (`0` build-from-scratch!)
    const singular = tok.endsWith("s") && tok.length > 4 ? tok.slice(0, -1) : tok;
    if (
      (SAND3D_PHYSICAL_NOUN_HINTS.has(tok) || SAND3D_PHYSICAL_NOUN_HINTS.has(singular)) &&
      !usedQueries.has(singular)
    ) {
      usedQueries.add(singular);
      const fallback = matchUniversalCatalogArchetype(singular);
      const isSmall =
        fallback.dimensions[0] <= 0.45 &&
        fallback.dimensions[1] <= 0.55 &&
        fallback.dimensions[2] <= 0.45;
      chosen.push({
        id: `${singular.replace(/[^a-z0-9]/g, "")}-${chosen.length + 1}`,
        label: singular,
        isSurfaceCarrier: false,
        canMountOnSurface: isSmall,
        source: {
          type: "sand3d",
          query: singular,
          fallbackAssetId: fallback.id,
        },
        catalogFallback: fallback,
      });
    }
  }

  // 3. If small tabletop items were chosen (e.g. laptop, mug, books, lantern, microscope) without a table/desk carrier
  //    in an interior/editorial scene, automatically provide `studio-desk` (or `wooden-workbench` only for chemistry)!
  const hasSmallItem = chosen.some((c) => c.canMountOnSurface);
  const hasCarrier = chosen.some((c) => c.isSurfaceCarrier);
  if (hasSmallItem && !hasCarrier) {
    const carrierId = /\b(chemistry|acid|reagent|nobel|beaker)\b/i.test(prompt)
      ? "wooden-workbench"
      : "studio-desk";
    const carrierEntry = findCatalogProp(carrierId);
    if (carrierEntry && !usedCatalogIds.has(carrierEntry.id)) {
      usedCatalogIds.add(carrierEntry.id);
      chosen.unshift(makeCatalogCandidate(carrierEntry, 0));
    }
  }

  // 4. If prompt mentioned abstract concepts with zero explicit object nouns, use the domain's matched props
  if (chosen.length === 0) {
    for (const assetId of defaultDomainAssetIds) {
      const entry = findCatalogProp(assetId);
      if (entry && !usedCatalogIds.has(entry.id)) {
        usedCatalogIds.add(entry.id);
        chosen.push(makeCatalogCandidate(entry, chosen.length));
      }
    }
  }

  // Ensure unique prop IDs matching `/^[a-z0-9-]+$/`
  return chosen.slice(0, 4).map((item, idx) => ({
    ...item,
    id: `prop-${idx + 1}-${item.id.replace(/[^a-z0-9-]+/g, "").slice(0, 14) || "item"}`,
  }));
}

function buildNarrativeBeatsFromPrompt(
  prompt: string,
  lang: "en" | "id",
  heroPropLabel: string,
): string[] {
  const clean = prompt.trim();
  const sentences = clean
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 3);

  if (sentences.length >= 2) {
    return sentences.slice(0, 4).map((s) => (/[.!?]$/.test(s) ? s : `${s}.`));
  }

  const single = sentences[0] ?? clean;
  const formattedFirst =
    single.length > 3
      ? /[.!?]$/.test(single)
        ? single
        : `${single}.`
      : lang === "id"
        ? "Setiap perubahan besar dimulai dari satu momen yang tampak sederhana."
        : "Every memorable story turns on a single clear physical moment.";

  const second =
    lang === "id"
      ? `Perhatikan bagaimana ${heroPropLabel.toLowerCase()} menjadi titik balik yang mengubah arah cerita.`
      : `Look closely at the ${heroPropLabel.toLowerCase()} as the key detail shifts into focus right on cue.`;

  return [formattedFirst, second];
}

/**
 * Universal, zero-bias Prompt-to-Scene Director:
 * - Classifies any prompt across 7 distinct world topologies (`coastal_water`, `planet_surface`,
 *   `forest_clearing`, `open_horizon`, `editorial_cyclorama`, `interior_room`, `exterior_road`)
 * - Resolves concrete physical nouns against both the 26 cleanroom `.glb` archetypes AND the
 *   100,000+ `Sandflow/sand3d-*` (`CC-BY-4.0`) 3D asset catalog (`source: { type: "sand3d", query }`)
 * - Configures automatic `sound_kit` hit-point audio (`autoSfx: true`, `ambientTone: "auto"`)
 *   and articulated `propActions` with zero fallback bias toward `nobel-workbench`.
 */
export function buildUniversalSceneFromPrompt(
  options: BuildUniversalSceneOptions,
): SceneDocumentV1 {
  const cleanPrompt = options.prompt.trim();
  const low = cleanPrompt.toLowerCase();

  const styleId =
    options.preferredStyleId ??
    (/\b(pixel|retro|8-bit|diorama|voxel)\b/.test(low)
      ? "pixel-diorama"
      : /\b(whitebox|telemetry|clean|cad|minimal)\b/.test(low)
        ? "whitebox-lab"
        : /\b(2d|illustrated|cutout|flat|multi-plane|ilustrasi)\b/.test(low)
          ? "illustrated-2d"
          : /\b(ink|storybook|sketch|paper|watercolor|gouache|lukis|buku cerita)\b/.test(low)
            ? "ink-storybook"
            : options.baseScene?.styleId ?? "cinema-3d");

  const lang = detectLanguage(cleanPrompt);
  const world = classifyWorldAndMood(cleanPrompt, styleId);
  const extracted = extractPropsFromPrompt(cleanPrompt, world.defaultDomainProps);

  const carrier = extracted.find((p) => p.isSurfaceCarrier);
  const alignSlots: Array<"center" | "right" | "left"> = ["center", "right", "left"];
  let surfaceSlotIdx = 0;

  // Dynamic AABB-safe ground layout: guarantees 0 spatial overlap (`PROP_INTERSECTION`) even for 2.2m boats & 1.65m boulders
  const groundAnchorAngles: readonly number[] = [-18, 16, -28, 12];
  let groundSlotIdx = 0;
  const placedGroundBoxes: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> = [
    // Reserve actor 'lead' footprint at (-0.78, -0.24)
    { minX: -1.15, maxX: -0.4, minZ: -0.6, maxZ: 0.2 },
  ];

  const allocateSafeGroundXZ = (dims: [number, number, number], preferCenter: boolean): [number, number] => {
    const hw = dims[0] * 0.5 + 0.22;
    const hd = dims[2] * 0.5 + 0.22;
    const candidates: Array<[number, number]> = preferCenter
      ? [
          [0.68, -1.18],
          [0.95, -1.55],
          [-1.45, -1.65],
        ]
      : [
          [0.95, -1.55],
          [-1.55, -1.95],
          [2.25, -2.35],
          [-0.25, -2.95],
          [1.65, -3.35],
          [-2.35, -2.85],
        ];
    for (const [cx, cz] of candidates) {
      const overlaps = placedGroundBoxes.some(
        (b) => cx - hw < b.maxX && cx + hw > b.minX && cz - hd < b.maxZ && cz + hd > b.minZ,
      );
      if (!overlaps) {
        placedGroundBoxes.push({ minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd });
        return [cx, cz];
      }
    }
    const fallbackX = 0.9 + placedGroundBoxes.length * (dims[0] + 0.55);
    const fallbackZ = -2.2 - placedGroundBoxes.length * 0.45;
    placedGroundBoxes.push({
      minX: fallbackX - hw,
      maxX: fallbackX + hw,
      minZ: fallbackZ - hd,
      maxZ: fallbackZ + hd,
    });
    return [Number(fallbackX.toFixed(2)), Number(fallbackZ.toFixed(2))];
  };

  const stagedProps: SceneDocumentV1["props"] = extracted.map((cand) => {
    if (carrier && cand.id !== carrier.id && cand.canMountOnSurface && surfaceSlotIdx < 3) {
      const align = alignSlots[surfaceSlotIdx] ?? "center";
      surfaceSlotIdx += 1;
      return {
        id: cand.id,
        source: cand.source,
        placement: {
          mode: "surface",
          targetId: carrier.id,
          align,
          offsetXZ: [0, 0],
        },
        scale: 1,
        explode01: 0,
      };
    }

    const [gx, gz] = allocateSafeGroundXZ(cand.catalogFallback.dimensions, cand.isSurfaceCarrier);
    const gyaw = cand.isSurfaceCarrier ? -16 : (groundAnchorAngles[groundSlotIdx++] ?? -14);
    return {
      id: cand.id,
      source: cand.source,
      placement: {
        mode: "ground",
        x: gx,
        z: gz,
        yawDeg: gyaw,
      },
      scale: 1,
      explode01: 0,
    };
  });

  const focalProp =
    extracted.find((p) => !p.isSurfaceCarrier) ?? extracted[0];
  const heroLabel = focalProp?.label ?? "stage";
  const beatLines = buildNarrativeBeatsFromPrompt(cleanPrompt, lang, heroLabel);

  const beats: SceneDocumentV1["beats"] = beatLines.map((line, idx) => {
    const beatId = `b${String(idx + 1).padStart(2, "0")}`;
    const isFirst = idx === 0;
    const isLast = idx === beatLines.length - 1;

    const clip = isFirst
      ? "point_camera"
      : isLast
        ? "dramatic_turn"
        : idx % 2 === 1
          ? "hold_inspect"
          : "idle";

    const propActions: SceneDocumentV1["beats"][number]["propActions"] = [];
    if (isLast && focalProp && focalProp.source.type === "catalog") {
      const jointCfg = KNOWN_JOINT_DEFAULTS[focalProp.source.assetId];
      if (jointCfg) {
        propActions.push({
          at: { kind: "word", beatId, wordIndex: 0, offsetSec: 0 },
          propId: focalProp.id,
          joint: jointCfg.joint,
          target: jointCfg.target,
          durationSec: jointCfg.durationSec,
        });
      }
    }

    return {
      id: beatId,
      speaker: isFirst ? "actor:lead" : idx % 2 === 1 ? "narrator" : "actor:lead",
      rawScript: line,
      actions: [
        {
          at: isFirst
            ? { kind: "sec", sec: 0 }
            : { kind: "word", beatId, wordIndex: 0, offsetSec: 0 },
          actorId: "lead",
          clip,
          ...(focalProp ? { lookAtId: focalProp.id } : {}),
        },
      ],
      hudOverlays: [],
      propActions,
      sfxCues: [],
    };
  });

  const lastBeatId = beats[beats.length - 1]?.id ?? "b01";
  const cameraTrack: SceneDocumentV1["cameraTrack"] = [
    {
      id: "cam-01",
      at: { kind: "sec", sec: 0 },
      framing: {
        kind: "preset",
        shot: "establishing_wide",
        subjectId: "lead",
        orbitDeg: 6,
        fovDeg: 35,
      },
      shakePreset: "handheld_subtle",
    },
    {
      id: "cam-02",
      at: { kind: "sec", sec: 1.75 },
      framing: {
        kind: "preset",
        shot: "medium_two_shot",
        subjectId: "lead",
        orbitDeg: -10,
        fovDeg: 34,
      },
      shakePreset: "handheld_subtle",
    },
    {
      id: "cam-03",
      at: { kind: "word", beatId: lastBeatId, wordIndex: 0, offsetSec: 0 },
      framing: {
        kind: "preset",
        shot:
          focalProp && focalProp.catalogFallback.dimensions[1] <= 1.25
            ? "macro_prop"
            : "over_shoulder",
        subjectId:
          focalProp && focalProp.catalogFallback.dimensions[1] <= 1.25
            ? focalProp.id
            : "lead",
        orbitDeg: 14,
        fovDeg: 35,
      },
      shakePreset: "handheld_subtle",
    },
  ];

  return SceneDocumentV1Schema.parse({
    schemaVersion: 1,
    episodeSlug: options.episodeSlug,
    episodeLang: lang,
    storyGenre: world.storyGenre,
    canvasFormat: options.baseScene?.canvasFormat ?? "9:16",
    durationMode: options.baseScene?.durationMode ?? "short15s",
    maxDurationSec: 30,
    styleId,
    styleParams: options.baseScene?.styleId === styleId ? options.baseScene.styleParams : {},
    seed: hashPromptSeed(cleanPrompt || options.episodeSlug),
    introTransition:
      styleId === "cinema-3d" || styleId === "pixel-diorama" ? "clay_drop" : "none",
    loopBridge: "whip_pan",
    environment: {
      builder: world.builder,
      lightMood: world.lightMood,
      timeOfDay01: world.timeOfDay01,
    },
    cast: [
      {
        id: "lead",
        costumeId: world.costumeId,
        bodyBuild: "regular",
        initialPlacement: { mode: "ground", x: -0.78, z: -0.24, yawDeg: 22 },
      },
    ],
    props: stagedProps,
    beats,
    cameraTrack,
    music: {
      stemPackId: world.stemPackId,
      climaxAt: { kind: "word", beatId: lastBeatId, wordIndex: 0 },
      autoSfx: true,
      ambientTone: "auto",
    },
    userLockedPaths: options.baseScene?.userLockedPaths ?? [],
  });
}
