import type { CatalogPropEntry } from "@mehan-studio/assets-core";
import {
  type PipelineStageId,
  type SceneDocumentV1,
  SceneDocumentV1Schema,
  type StoryBriefV1,
  StoryBriefV1Schema,
  type WorldKitV1,
  WorldKitV1Schema,
} from "@mehan-studio/schema";
import { extractJsonFromAiReply } from "../foundry/AuthoringCompiler.js";
import { defaultPromptCatalog } from "../intent/FilmIntentPrompts.js";
import { scultaGuideLines } from "../intent/ScultaGuide.js";

/** The exact SceneDocumentV1 shapes an external AI must write in Stage 4 (it tends to invent a flat timeline). */
export const SCENE_SHAPE_LINES: readonly string[] = [
  "## Exact shapes (SceneDocumentV1: use these, not position/startSec/assetId at the top level)",
  '- Time is an anchor, never startSec: `"at": { "kind": "word", "beatId": "b03", "wordIndex": 0, "offsetSec": 0.4 }` (or `{ "kind": "sec", "sec": 9.4 }`).',
  '- Prop: `{ "id": "prop-board", "source": { "type": "catalog", "assetId": "<catalog id>" }, "placement": { "mode": "ground", "x": 2.4, "z": 8.2, "yawDeg": -18 }, "scale": 1 }`.',
  '  placement modes: `ground {x,z,yawDeg}` · `surface {targetId, align: center|left|right|front|back}` (on another prop) · `hold {actorId, hand}` · `manual {position:[x,y,z], rotationDeg:[x,y,z], scale}` (in the air).',
  '  A model of your own: `"source": { "type": "sculta", "name": "...", "script": "<Sculta-Pipe>" }`. Moving on a path: `"pathTravel": { "splineId": "<existing id>", "t0": 0, "t1": 1, "startSec": 0, "durationSec": 8 }`.',
  '  Label on it: `"decals": [{ "text": "UJI-01", "subtext": "...", "position": [0, 1.2, 0.05], "rotationDeg": [0, 0, 0], "widthM": 0.9, "heightM": 0.3, "bgHex": 1976635, "textHex": 16316668 }]` (hex as integers).',
  '- Beat: `{ "id": "b01", "sceneId": "s01", "speaker": "narrator", "rawScript": "...", "actions": [{ "at": {...}, "actorId": "alamehan", "clip": "wipe_dust", "expression": "happy" }] }` (no startSec, no camera inside a beat).',
  '- Camera (cameraTrack, at least one per beat): `{ "id": "cam-b01", "at": {...}, "framing": { "kind": "manual", "position": [x,y,z], "target": [x,y,z], "fovDeg": 24 } }`',
  '  or a recipe: `"framing": { "kind": "preset", "shot": "telephoto_chase" | "establishing_wide" | "macro_prop" | "follow_spline" | "profile_side" | ..., "subjectId": "<prop or actor id>", "fovDeg": 24 }`.',
  '- HUD (hudTrack): `{ "id": "hud-b03", "at": {...}, "durationSec": 4, "kind": "gauge_meter", "title": "...", "subtitle": "...", "valueStart01": 0.96, "valueEnd01": 0.22, "unit": "%" }`;',
  '  versus_bar uses `leftLabel`/`rightLabel` with valueStart01/valueEnd01; floating_counter uses `counterText`. Sounds and effects are chosen by the studio: no vfxTrack or sfxTrack.',
];

/** A complete Foundry JSON asset (Stage 3, option B); `stage-kit.test.ts` compiles it as is. */
export const FOUNDRY_EXAMPLE = {
  schema: "mehan.foundry/v1",
  id: "lakeside-lantern-box",
  titleEn: "Lakeside Lantern Box",
  titleId: "Kotak Lentera Danau",
  category: "artifact",
  tags: ["lantern"],
  rootNodes: [
    {
      name: "wooden_frame",
      translation: [0, 0.22, 0],
      shape: { kind: "rounded_box", size: [0.36, 0.44, 0.36], radius: 0.02, segments: 2 },
      material: { role: "wood", tintHex: "#6b4423", roughness: 0.72 },
      children: [
        {
          name: "glass_door",
          translation: [-0.18, 0, 0.18],
          shape: { kind: "box", size: [0.34, 0.38, 0.02] },
          material: { role: "glass", tintHex: "#dbeafe", opacity: 0.36, clearcoat: 0.9 },
          joint: { id: "lantern_door", type: "revolute", axis: [0, 1, 0], min: -2.0, max: 0.05, initial: -0.6 },
        },
        {
          name: "candle_core",
          translation: [0, -0.08, 0],
          shape: { kind: "cylinder", radiusTop: 0.04, radiusBottom: 0.045, height: 0.14, radialSegments: 16 },
          material: { role: "emissive", tintHex: "#ffb347", emissiveIntensity: 1.8 },
          light: { colorHex: "#ffb347", intensity: 1.3, distance: 2.8 },
        },
      ],
    },
  ],
} as const;

export interface PipelineStagePromptContext {
  episodeSlug: string;
  locale?: "en" | "id";
  ideaPrompt?: string;
  storyBrief?: StoryBriefV1 | null;
  worldKit?: WorldKitV1 | null;
  scene?: SceneDocumentV1 | null;
  availableProps?: readonly CatalogPropEntry[];
  targetShotId?: string;
  shotCritiqueNote?: string;
}

export type UniversalAiReplyKind =
  | "story_brief"
  | "world_kit"
  | "sculta_script"
  | "foundry_asset"
  | "foundry_patch"
  | "motion_library"
  | "scene_document"
  | "unknown";

export interface ClassifiedUniversalAiReply {
  kind: UniversalAiReplyKind;
  parsedJson?: unknown;
  scultaScript?: string;
  summary: string;
}

const SCULTA_HEURISTIC_RX =
  /\b(?:box|cyl|sphere|cone|torus|loft|tube|capsule|text3d|smooth|bevel)\s*\(|\|\s*(?:add|cut|mat|move|rot|scale|unwrap|vcolor|pivot)\s*\(/i;

/**
 * Extracts a fenced `sculta` / `python` / plain code block when external AI responds with a `Sculta-Pipe` script.
 */
export function extractScultaScriptFromReply(rawText: string): string | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;
  const fenceMatch = /```(?:sculta|python|py|txt)?\s*\r?\n([\s\S]*?)```/i.exec(trimmed);
  const candidate = (fenceMatch?.[1] ?? trimmed).trim();
  if (candidate.startsWith("{") || candidate.startsWith("[")) return null;
  if (SCULTA_HEURISTIC_RX.test(candidate)) {
    return candidate;
  }
  return null;
}

/**
 * Universal auto-classifier for ANY external AI reply pasted into Mehan Studio's 6-Stage Pipeline Dashboard
 * (handles Stage 1 Story Brief JSON, Stage 2 WorldKit JSON, Stage 3 Sculta-Pipe scripts & Foundry JSON/Patch,
 * Motion Libraries, and Stage 4 SceneDocumentV1 JSON seamlessly!).
 */
export function classifyUniversalAiReply(rawText: string): ClassifiedUniversalAiReply {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { kind: "unknown", summary: "Empty reply." };
  }

  // 1. Check Sculta-Pipe 3D sculpting DSL first if there is no outer JSON brace
  const sculta = extractScultaScriptFromReply(trimmed);
  if (sculta && !trimmed.startsWith("{") && !trimmed.startsWith("[")) {
    return {
      kind: "sculta_script",
      scultaScript: sculta,
      summary: `Sculta-Pipe 3D script (${sculta.split(/\r?\n/).length} lines)`,
    };
  }

  // 2. Try extracting structured JSON from prose / markdown fences
  try {
    const parsed = extractJsonFromAiReply(trimmed);
    const obj = (Array.isArray(parsed) ? parsed[0] : parsed) as Record<string, unknown> | undefined;
    if (!obj || typeof obj !== "object") {
      return { kind: "unknown", summary: "Parsed JSON is not an object." };
    }

    const schemaStr = typeof obj.schema === "string" ? obj.schema : "";
    if (schemaStr === "mehan.story_brief/v1" || ("logline" in obj && "castPlan" in obj && Array.isArray(obj.beats))) {
      return {
        kind: "story_brief",
        parsedJson: parsed,
        summary: `Stage 1 Story Brief (${String(obj.title ?? obj.episodeSlug ?? "brief")})`,
      };
    }
    if (
      schemaStr === "mehan.world_kit/v1" ||
      ("worldId" in obj && ("gradeSplines" in obj || "terrain" in obj || "interiorFinish" in obj))
    ) {
      return {
        kind: "world_kit",
        parsedJson: parsed,
        summary: `Stage 2 World Kit (${String(obj.title ?? obj.worldId ?? "world")})`,
      };
    }
    if (schemaStr === "mehan.foundry_patch/v1" || ("targetAssetId" in obj && "ops" in obj)) {
      return {
        kind: "foundry_patch",
        parsedJson: parsed,
        summary: `Stage 3 Foundry Delta Patch (${String(obj.targetAssetId ?? "asset")})`,
      };
    }
    if (schemaStr === "mehan.motion_library/v1" || ("clips" in obj && Array.isArray(obj.clips))) {
      return {
        kind: "motion_library",
        parsedJson: parsed,
        summary: `Stage 3 Motion Library (${(obj.clips as unknown[]).length} clips)`,
      };
    }
    if (
      schemaStr === "mehan.foundry/v1" ||
      "parts" in obj ||
      "nodes" in obj ||
      "rootNodes" in obj
    ) {
      return {
        kind: "foundry_asset",
        parsedJson: parsed,
        summary: `Stage 3 Foundry Asset (${String(obj.id ?? obj.assetId ?? "custom-prop")})`,
      };
    }
    if (
      obj.schemaVersion === 1 &&
      "episodeSlug" in obj &&
      "cameraTrack" in obj &&
      "environment" in obj
    ) {
      return {
        kind: "scene_document",
        parsedJson: parsed,
        summary: `Stage 4 Scene Document (${String(obj.title ?? obj.episodeSlug)})`,
      };
    }
    return {
      kind: "unknown",
      parsedJson: parsed,
      summary: "Recognized JSON object, but does not match a known Mehan Studio stage schema.",
    };
  } catch {
    if (sculta) {
      return {
        kind: "sculta_script",
        scultaScript: sculta,
        summary: `Sculta-Pipe 3D script (${sculta.split(/\r?\n/).length} lines)`,
      };
    }
    return {
      kind: "unknown",
      summary: "Could not parse JSON or Sculta-Pipe script from pasted reply.",
    };
  }
}

/**
 * Generates a rich, context-injected BYOAI handover prompt for any of the 6 Pipeline stages
 * so users get identical, zero-hallucination output whether using ChatGPT / Claude / Gemini Web or an AI Agent!
 */
export function buildContextualStagePrompt(
  stageId: PipelineStageId,
  ctx: PipelineStagePromptContext,
): string {
  const slug = ctx.episodeSlug || "my-cinema-short";
  const isId = ctx.locale === "id";
  const idea =
    ctx.ideaPrompt?.trim() ||
    ctx.storyBrief?.logline ||
    ctx.scene?.title ||
    "Explain a fascinating engineering mystery with Alamehan and an expressive supporting NPC.";

  if (stageId === "story") {
    return [
      `# Mehan Studio — Stage 1: Story Brief & Beat Outline (BYOAI Handover)`,
      `Return ONLY a valid JSON code block matching schema \`"mehan.story_brief/v1"\`.`,
      ``,
      `## Creative Brief`,
      `- Episode slug: \`${slug}\``,
      `- Concept / Topic: ${idea}`,
      `- Default Format: \`16:9\` widescreen (also auto-safe for \`9:16\`), \`speechSpeed: 1.18\` (snappy explainer pacing).`,
      `- Main Cast Family: ALWAYS use \`rigStyle: "alamehan"\` (Alamehan Hero, cobalt blue accent \`#2563eb\`) and \`rigStyle: "alamehan_npc"\` (modular Neutral NPCs with distinct \`accentColor\` + \`accessory\`: \`"cap" | "hardhat" | "glasses" | "tie" | "headband" | "none"\`). NEVER use stickman or mannequin.`,
      `- Pacing rule: 6 to 10 crisp beats (each 10–18 words, ~2.8–4.5s at 1.18x speechSpeed, ~35–48s total). Every beat needs a strong visual action, camera angle idea, and optional infographic HUD callout.`,
      isId
        ? `- Bahasa naskah: Sesuaikan \`episodeLang\` (\`"en"\` atau \`"id"\`) dengan topik.`
        : `- Language: Set \`episodeLang\` (\`"en"\` or \`"id"\`) cleanly.`,
      ``,
      `## Required JSON Shape`,
      "```json",
      JSON.stringify(
        {
          schema: "mehan.story_brief/v1",
          episodeSlug: slug,
          title: "Compelling Title",
          episodeLang: isId ? "id" : "en",
          storyGenre: "factual",
          canvasFormat: "16:9",
          speechSpeed: 1.18,
          hook: "Opening 1-sentence curiosity hook",
          logline: "2-sentence complete arc summary",
          visualDirection:
            "2.5D inked gouache characters over tactile filmic 3D miniature world, telephoto FOV 23deg, dramatic 4.5:1 warm key lighting",
          castPlan: [
            {
              id: "alamehan",
              displayName: "Alamehan",
              rigStyle: "alamehan",
              accentColor: "#2563eb",
              accessory: "none",
              role: "Curious host & lead engineer",
            },
            {
              id: "npc-crew",
              displayName: "Vance",
              rigStyle: "alamehan_npc",
              accentColor: "#b45309",
              accessory: "cap",
              role: "Rival or crew member",
            },
          ],
          requiredProps: [
            {
              id: "hero-prop-id",
              name: "Hero 3D Object",
              method: "builtin_catalog",
              notes: "Or sculta_hero if custom mechanical vehicle/landmark",
            },
          ],
          beats: [
            {
              id: "b01",
              sceneId: "s01",
              speaker: "narrator",
              rawScript: "Short punchy spoken hook line.",
              visualBeat: "What happens visually on screen",
              cameraIdea: "telephoto_chase FOV 23deg",
              hudIdea: "hero_stage_pill or elevation_race_map",
              sfxIdea: "ambient bed, ui-pop",
            },
          ],
          sources: [],
        },
        null,
        2,
      ),
      "```",
    ].join("\n");
  }

  if (stageId === "world") {
    const briefSummary = ctx.storyBrief
      ? `Title: ${ctx.storyBrief.title}\nHook: ${ctx.storyBrief.hook}\nBeats:\n${ctx.storyBrief.beats
          .map((b) => `- ${b.id} (${b.sceneId}): ${b.visualBeat}`)
          .join("\n")}`
      : `Concept: ${idea}`;
    return [
      `# Mehan Studio — Stage 2: World & Set Design (BYOAI Handover)`,
      `Return ONLY a valid JSON code block matching schema \`"mehan.world_kit/v1"\`.`,
      ``,
      `## Context from Stage 1 (Story Brief)`,
      briefSummary,
      ``,
      `## World Craft Rules`,
      `- Use rich filmic desaturated storybook colors (Prussian blue, weathered cedar, olive-gold meadow — avoid neon RGB primaries).`,
      `- Pick \`baseBuilder\`, \`lightMood\`, \`timeOfDay01\` and \`weather\` from the STORY (indoor vs outdoor, era, climate, scale). Never default to a railway, golden hour or autumn unless the story asks for it.`,
      `- Only when the story has a route (rail, road, river, trail): author it as a curved \`gradeSplines\` entry of the matching \`kind\`, with real elevation \`Y\` variation where the terrain climbs.`,
      `- Add diegetic 3D signboards in \`signboards[]\` only when they help the viewer read the place (a shop name, a lab door plate, a trail marker).`,
      `- Contrast: \`keyFillRatio\` 2–3 for soft or comedic moods, 4–6 for dramatic ones. Use \`godRays\` only when a strong light source is in the story.`,
      `- For indoor stories (labs, offices, kitchens, historical rooms), use \`baseBuilder: "interior_room"\` and \`interiorFinish: { enabled: true, ... }\` with finishes that fit the place.`,
      ``,
      `## Required JSON Shape`,
      "```json",
      JSON.stringify(
        {
          schema: "mehan.world_kit/v1",
          worldId: `${slug}-world`,
          title: "Woodland Trail at Midday",
          baseBuilder: "forest_clearing",
          lightMood: "daylight",
          timeOfDay01: 0.5,
          keyFillRatio: 3,
          weather: "none",
          terrain: {
            sizeM: 160,
            hillAmplitudeM: 8.5,
            hillFrequency: 0.045,
            valleyClearHalfWidthM: 6.5,
            meadowHex: 0x6d8442,
            ridgeHex: 0x4b6239,
            soilHex: 0x7b6750,
          },
          gradeSplines: [
            {
              id: "main-trail",
              kind: "path",
              points: [
                [-1.8, 0, 26],
                [-1.6, 0.4, 8],
                [-0.4, 1.5, -10],
                [1.8, 3.1, -28],
                [0.6, 4.6, -48],
              ],
              widthM: 1.6,
              surfaceHex: 0x8a7458,
              fallenLeaves: false,
            },
          ],
          signboards: [
            {
              id: "trail-sign",
              text: "NORTH TRAIL",
              subtext: "2.4 KM",
              position: [-5.8, 0.2, 11.5],
              rotationDeg: [0, 32, 0],
              widthM: 2.8,
              heightM: 0.82,
              bgHex: 0x52341e,
              textHex: 0xfbf5e6,
              borderHex: 0xd9a74a,
              postStyle: "hanging_wood",
            },
          ],
          foliage: {
            enabled: true,
            treeCount: 110,
            bushCount: 70,
            rockCount: 36,
            seed: 42,
            minClearanceFromSplineM: 4.2,
            palette: "meadow_olive",
          },
          structures: [
            {
              id: "trail-fence",
              kind: "wooden_fence",
              position: [-7.2, 0, 14],
              yawDeg: 6,
              scale: 1,
            },
          ],
          godRays: {
            enabled: true,
            intensity: 0.65,
            colorHex: 0xfff1c9,
            origin: [-18, 18, -12],
            target: [0, 1.2, -10],
            beamCount: 4,
          },
        },
        null,
        2,
      ),
      "```",
    ].join("\n");
  }

  if (stageId === "assets") {
    const propList = ctx.storyBrief?.requiredProps?.length
      ? ctx.storyBrief.requiredProps.map((p) => `- ${p.id}: ${p.name} (${p.method}) ${p.notes ?? ""}`).join("\n")
      : `- Custom hero prop needed for: ${idea}`;
    return [
      `# Mehan Studio — Stage 3: Cast & 3D Hero Asset Sculpting (Sculta-Pipe or Foundry JSON)`,
      `Built-in characters \`alamehan-character\` & \`alamehan-npc\` and the ready-made items below are ALREADY available. Relevance first: reuse an item only when it IS the thing (not a look-alike); model every other hero prop. One model per reply; Mehan Studio compiles it on the user's device.`,
      ``,
      `## Ready-made items`,
      defaultPromptCatalog(),
      ``,
      `## Needed Hero Props`,
      propList,
      ``,
      `## Option A (recommended for any solid thing): return one \`\`\`sculta\`\`\` code block`,
      ...scultaGuideLines(),
      ``,
      `## Option B (things with hinges, sliders or lights): return one \`\`\`json\`\`\` "mehan.foundry/v1" asset`,
      `- Y up, metres, the asset faces +Z and rests on y=0. "rootNodes" is a tree of named parts: "translation" from the parent, "shape" (box size[x,y,z]; rounded_box size, radius; cylinder radiusTop, radiusBottom, height; sphere radius), "material" (role: wood | metal | glass | fabric | stone | paper | liquid | skin | emissive; tintHex "#rrggbb"; roughness 0-1), optional "joint" (revolute or prismatic, axis, min, max) and "children".`,
      `Example (copy the shape, not the content):`,
      "```json",
      JSON.stringify(FOUNDRY_EXAMPLE, null, 1),
      "```",
      `Paste the reply into Mehan Studio Stage 3: it tells Sculta from Foundry JSON and builds the model.`,
    ].join("\n");
  }

  if (stageId === "scene") {
    const splineIds = [
      ...(ctx.worldKit?.gradeSplines.map((s) => s.id) ?? []),
      ...(ctx.scene?.splines.map((s) => s.id) ?? []),
    ];
    const uniqueSplines = Array.from(new Set(splineIds));
    const verifiedProps = (ctx.availableProps ?? [])
      .slice(0, 32)
      .map(
        (p) =>
          `  - "${p.id}" (${p.category}, dims=[${p.dimensions.map((d) => d.toFixed(2)).join(",")}], sockets=[${Object.keys(p.sockets ?? {}).join(",")}], joints=[${(p.joints ?? []).slice(0, 6).join(",")}])`,
      )
      .join("\n");

    return [
      `# Mehan Studio — Stage 4: Blocking, Camera, VFX & Infographic HUD (SceneDocumentV1)`,
      `Return ONLY a valid JSON code block matching \`SceneDocumentV1\` (\`schemaVersion: 1\`).`,
      ``,
      `## Grounded Episode Context (ZERO Hallucinated IDs!)`,
      `- Episode slug: \`${slug}\``,
      `- Story Brief: ${ctx.storyBrief ? `${ctx.storyBrief.title} (${ctx.storyBrief.beats.length} beats)` : idea}`,
      ctx.storyBrief
        ? `- Exact Beats:\n${ctx.storyBrief.beats.map((b) => `  - ${b.id} (${b.sceneId}, ${b.speaker}): "${b.rawScript}" | Visual: ${b.visualBeat} | HUD: ${b.hudIdea ?? "-"}`).join("\n")}`
        : "",
      `- World Spline IDs available: ${uniqueSplines.length > 0 ? uniqueSplines.join(", ") : "(define splines[] inside scene.json)"}`,
      `- Verified Built-in & Local Bank Prop IDs (use ONLY these exact IDs!):\n${verifiedProps || "  - (use the prop IDs listed in the Story Brief or the catalog shown in Studio)"}`,
      ``,
      `## Directing & Technical Rules (apply only what this story needs)`,
      `1. **Cast:** Use \`rigStyle: "alamehan"\` (Hero) and \`rigStyle: "alamehan_npc"\` (modular NPCs). Set expressive \`expression\` on beat actions (\`focused | shock | panic_sweat | idea | happy | smug | angry | laugh\`).`,
      `2. **Things that travel** (vehicles, boats, animals, carts): put them on a \`splineId\`; followers in a convoy use negative \`followOffsetM\` and \`alignPitch: true\`.`,
      `3. **Shot choice follows the subject:** telephoto (\`fovDeg\` 20–30) to compress large or distant subjects, wide establishing shots to show the place, close-ups for faces and hands.`,
      `4. **Cutaway / X-Ray reveals** (only for explaining hidden mechanisms): \`xray: true\` with \`highlightParts\` and tight \`xrayBounds\` around the part being explained.`,
      `5. **Infographic HUD (\`hudTrack[]\`):** use \`gauge_meter\`, \`versus_bar\`, \`floating_counter\`, \`hero_stage_pill\` or \`elevation_race_map\` only when a number or comparison is the point of the beat.`,
      `6. **Diegetic labels (\`prop.decals[]\`):** short labels painted on objects when they help the viewer read the scene.`,
      `7. **VFX & SFX:** choose effects and sound cues that exist in the world of THIS story (rain, steam, sparks, dust, UI pops); avoid adding effects with no on-screen cause.`,
      `8. **Format:** keep \`canvasFormat\` from the episode (landscape 16:9 by default), \`styleId: "cinema-3d"\`, \`captionStyle: "cinema_clean"\`.`,
      ``,
      ...SCENE_SHAPE_LINES,
      ctx.scene ? `\n## The film's current scene.json (edit THIS document; keep every field name and shape exactly)\n\`\`\`json\n${JSON.stringify(ctx.scene)}\n\`\`\`` : "",
      `Return the WHOLE edited document as one json block. Studio validates it on paste.`,
    ]
      .filter(Boolean)
      .join("\n");
  }

  if (stageId === "voice") {
    return [
      `# Mehan Studio — Stage 5: Voice Direction & Pacing`,
      `Your script has ${ctx.scene?.beats.length ?? ctx.storyBrief?.beats.length ?? 0} beats at \`speechSpeed: ${ctx.scene?.speechSpeed ?? 1.18}x\`.`,
      `Tighten each line for the voice: 10–16 spoken words, one idea, natural to say aloud in the film's language; keep the facts and the order. Leave a line out if it is already good.`,
      ``,
      `## Lines`,
      ...(ctx.scene?.beats ?? []).map((b) => `- ${b.id} (${b.speaker}): ${b.rawScript}`),
      ``,
      `## Reply shape (only this json block)`,
      '```json\n{ "beats": [ { "id": "b01", "rawScript": "the tightened line" } ] }\n```',
      `Paste the reply into Stage 5 of Mehan Studio: the lines change, their old voice takes are dropped, then make the voices again.`,
    ].join("\n");
  }

  // Stage 6 — Closed-Loop Shot Critique & Targeted Repair Prompt!
  return [
    `# Mehan Studio — Stage 6: Closed-Loop Shot Repair Prompt`,
    `Fix ONLY the targeted shot/issue without altering Stage 1 Story, Stage 2 World, or Stage 3 Assets!`,
    `- Episode: \`${slug}\``,
    ctx.targetShotId ? `- Target Camera Keyframe ID: \`${ctx.targetShotId}\`` : "",
    ctx.shotCritiqueNote ? `- Visual Critique Note: ${ctx.shotCritiqueNote}` : "- Issue to refine: Improve framing, lighting contrast, or HUD timing on this shot.",
    `- Return a json block with only the changed top-level lists (for example \`{ "cameraTrack": [...] }\` or \`{ "hudTrack": [...] }\`), each list complete, preserving all existing IDs.`,
    ``,
    ...SCENE_SHAPE_LINES,
    ctx.scene ? `\n## The film's current scene.json\n\`\`\`json\n${JSON.stringify(ctx.scene)}\n\`\`\`` : "",
    `Paste the reply into Stage 4 of Mehan Studio (it merges a partial reply into the film).`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildStageRepairPrompt(
  stageId: PipelineStageId,
  validationError: string,
  previousReplySnippet: string,
): string {
  return [
    `# Mehan Studio — 1-Click Auto-Repair Prompt (Stage: ${stageId})`,
    `Your previous reply failed strict schema validation with this exact error:`,
    "```",
    validationError.slice(0, 900),
    "```",
    `Please return ONLY the corrected, valid JSON (or Sculta-Pipe script for Stage 3) with zero commentary outside the code fence.`,
    previousReplySnippet ? `\nPrevious reply excerpt:\n${previousReplySnippet.slice(0, 500)}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function validateStoryBriefPayload(raw: unknown): StoryBriefV1 {
  return StoryBriefV1Schema.parse(raw);
}

export function validateWorldKitPayload(raw: unknown): WorldKitV1 {
  return WorldKitV1Schema.parse(raw);
}

export function validateSceneDocumentPayload(raw: unknown): SceneDocumentV1 {
  return SceneDocumentV1Schema.parse(raw);
}

/**
 * Stage 5 reply: `{ "beats": [{ "id", "rawScript" }] }` (fenced or bare). Changed lines lose their
 * old voice take, so the voice is made again for them; unknown ids are reported, not guessed.
 */
export function applyVoiceReply(rawText: string, scene: SceneDocumentV1): { ok: boolean; scene: SceneDocumentV1; changed: string[]; problems: string[] } {
  const problems: string[] = [];
  const fenced = rawText.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = (fenced?.[1] ?? rawText).trim();
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  let parsed: unknown;
  try {
    parsed = JSON.parse(start >= 0 && end > start ? body.slice(start, end + 1) : body);
  } catch {
    return { ok: false, scene, changed: [], problems: ["The reply is not a json block."] };
  }
  const list = (parsed as { beats?: unknown }).beats;
  if (!Array.isArray(list)) return { ok: false, scene, changed: [], problems: ['The reply has no "beats" list.'] };
  const next = new Map<string, string>();
  const known = new Set(scene.beats.map((b) => b.id));
  for (const item of list) {
    const id = typeof (item as { id?: unknown })?.id === "string" ? (item as { id: string }).id : "";
    const text = (item as { rawScript?: unknown; text?: unknown }).rawScript ?? (item as { text?: unknown }).text;
    if (!known.has(id)) problems.push(`Unknown beat "${id || "?"}" skipped.`);
    else if (typeof text === "string" && text.trim()) next.set(id, text.trim());
  }
  const changed: string[] = [];
  const beats = scene.beats.map((b) => {
    const text = next.get(b.id);
    if (!text || text === b.rawScript) return b;
    changed.push(b.id);
    const { recordedAudioPath: _old, ...rest } = b;
    return { ...rest, rawScript: text };
  });
  return { ok: changed.length > 0 || problems.length === 0, scene: { ...scene, beats }, changed, problems };
}
