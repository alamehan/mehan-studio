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
      `- Default Format: \`16:9\` widescreen (also auto-safe for \`9:16\`), \`speechSpeed: 1.18\` (snappy SegmentZero pacing).`,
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
            "SegmentZero 2.5D inked gouache characters over tactile filmic 3D miniature world, telephoto FOV 23deg, dramatic 4.5:1 warm key lighting",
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
              sfxIdea: "steam-chug, ui-pop",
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
      `## SegmentZero World Craft Rules`,
      `- Use rich filmic desaturated storybook colors (Prussian blue, weathered cedar, olive-gold meadow — avoid neon RGB primaries).`,
      `- For railways/roads: author curved 3D S-curve climbing \`gradeSplines\` with real elevation \`Y\` variation (e.g. \`y = 0 -> 1.8 -> 4.2m\`) so trains/vehicles pitch upward cinematically!`,
      `- Add at least 1 diegetic 3D signboard in \`signboards[]\` (e.g. station name \`"SAND CREEK"\` or grade marker \`"GRADE 6%"\`).`,
      `- Set \`keyFillRatio: 4.5\` for dramatic warm-key vs cool-shadow contrast, enable \`godRays\` for sunlight shafts, and enable \`weather: "drizzle_rain" | "autumn_leaves" | "none"\` as fits the story.`,
      `- For indoor stories (labs, offices, historical rooms), enable \`interiorFinish: { enabled: true, floorPattern: "checkered", wallPattern: "striped_wallpaper", windowSunbeam: true }\`.`,
      ``,
      `## Required JSON Shape`,
      "```json",
      JSON.stringify(
        {
          schema: "mehan.world_kit/v1",
          worldId: `${slug}-world`,
          title: "Storybook Mountain Pass",
          baseBuilder: "railway_pass",
          lightMood: "golden_hour",
          timeOfDay01: 0.42,
          keyFillRatio: 4.5,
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
              id: "main-track",
              kind: "rail",
              points: [
                [-1.8, 0, 26],
                [-1.6, 0.4, 8],
                [-0.4, 1.5, -10],
                [1.8, 3.1, -28],
                [0.6, 4.6, -48],
              ],
              widthM: 1.72,
              ballastHex: 0x6b645b,
              surfaceHex: 0x475569,
              sleeperSpacingM: 0.58,
              fallenLeaves: true,
            },
          ],
          signboards: [
            {
              id: "station-sign",
              text: "SAND CREEK",
              subtext: "ELEV 1,420 FT",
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
            palette: "autumn_amber",
          },
          structures: [
            {
              id: "depot-shelter",
              kind: "station_shelter",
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
      `Built-in characters \`alamehan-character\` & \`alamehan-npc\` plus 69 clean props (including \`sand-locomotive-blue\`, \`rival-locomotive-red\`, \`freight-boxcar\`, \`depot-sand-tower\`) are ALREADY bundled!`,
      ``,
      `## Needed Hero Props`,
      propList,
      ``,
      `## Option A (Recommended for Mechanical / Hero Vehicles & Landmarks): Return a \`\`\`sculta\`\`\` Code Block`,
      `- Coordinates: Z-up meters (\`X\` width, \`+Y\` front nose, \`Z >= 0\` height resting on ground).`,
      `- ALWAYS construct rotated sub-parts at \`(0,0,0)\` -> \`| rot(rx, ry, rz)\` -> \`| move(x, y, z)\` (never pass \`around=\`).`,
      `- Give moving parts (wheels, levers, doors) an explicit \`| pivot((x, y, z))\` and distinct variable name (e.g. \`wheel_axle_0\`, \`cab_throttle_lever\`).`,
      `- Apply \`| unwrap(angle=45) | vcolor(ao=0.45, multiply=true) | mat("name", color=(r,g,b), metallic=..., roughness=...)\` using rich filmic desaturated colors.`,
      ``,
      `## Option B (Articulated Multi-Joint Characters / Custom Rigs): Return \`"mehan.foundry/v1"\` JSON`,
      `- Include \`id\`, \`titleEn\`, \`category\`, \`parts[]\`, \`joints[]\`, and \`sockets\` (\`top_surface\`, \`seat\`, \`grip_point\`).`,
      `- Paste your AI reply directly into Mehan Studio Stage 3 — it automatically detects Sculta-Pipe vs Foundry JSON and compiles a watertight \`.glb\`!`,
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
      `- Verified Built-in & Local Bank Prop IDs (use ONLY these exact IDs!):\n${verifiedProps || '  - "sand-locomotive-blue", "rival-locomotive-red", "freight-boxcar", "depot-sand-tower"'}`,
      ``,
      `## SegmentZero Directing & Technical Rules`,
      `1. **Cast:** Use \`rigStyle: "alamehan"\` (Hero) and \`rigStyle: "alamehan_npc"\` (modular NPCs). Set expressive \`expression\` on beat actions (\`focused | shock | panic_sweat | idea | happy | smug | angry | laugh\`).`,
      `2. **Coupled Multi-Car Trains:** Place 3–4 \`freight-boxcar\` props on the same \`splineId\` with negative \`followOffsetM\` (\`-7.8, -13.1, -18.4\`) and \`alignPitch: true\`.`,
      `3. **Telephoto Compression:** Use \`shot: "telephoto_chase"\` (\`fovDeg: 23\`) for monumental moving vehicles & \`low_angle_close_up\` for cab acting / lever pull (\`cab_throttle_lever\`).`,
      `4. **Localized Holographic Cyan X-Ray Box:** On mechanical reveals, pass \`xray: true\`, \`highlightParts: ["sand_dome", "sand_pipes"]\`, and \`xrayBounds: { min: [-0.92, 0.08, -2.15], max: [0.92, 2.75, 0.25], boxGlowHex: 3718648, solidOutsideBounds: true }\` so ONLY the front boiler opens while the cab stays solid!`,
      `5. **Live Infographic HUD (\`hudTrack[]\`):** Add \`elevation_race_map\` (moving Blue vs Red pins across \`HILL 1 · 2 · 3\`), \`hero_stage_pill\` (\`HILL 2\`), \`gauge_meter\`, \`versus_bar\`, or \`floating_counter\`.`,
      `6. **Diegetic Vehicle Decals (\`prop.decals[]\`):** Paint labels like \`"SAND EXPRESS #1"\` or \`"NO SAND · HEAVY LOAD"\` directly on tenders/boxcars.`,
      `7. **VFX & SFX:** Combine \`smoke_ribbon\`, \`wheel_sparks\`, \`sand_stream\`, \`speed_lines\`, and SFX cues \`steam-chug\`, \`wheel-screech\`, \`sand-hiss\`, \`lever-clank\`, \`ui-pop\`, \`rain-drizzle\`.`,
      `8. **Pacing:** Set \`speechSpeed: 1.18\`, \`canvasFormat: "16:9"\`, \`styleId: "cinema-3d"\`, \`captionStyle: "cinema_clean"\`.`,
    ]
      .filter(Boolean)
      .join("\n");
  }

  if (stageId === "voice") {
    return [
      `# Mehan Studio — Stage 5: Voice Direction & Pacing`,
      `Your script has ${ctx.scene?.beats.length ?? ctx.storyBrief?.beats.length ?? 0} beats at \`speechSpeed: ${ctx.scene?.speechSpeed ?? 1.18}x\`.`,
      `Click **[Synthesize All Neural Voices]** in Mehan Studio (local Kokoro-82M) or ask your external AI to tighten any beat scripts to 10–16 punchy words so every cut lands with SegmentZero rhythm.`,
    ].join("\n");
  }

  // Stage 6 — Closed-Loop Shot Critique & Targeted Repair Prompt!
  return [
    `# Mehan Studio — Stage 6: Closed-Loop Shot Repair Prompt`,
    `Fix ONLY the targeted shot/issue without altering Stage 1 Story, Stage 2 World, or Stage 3 Assets!`,
    `- Episode: \`${slug}\``,
    ctx.targetShotId ? `- Target Camera Keyframe ID: \`${ctx.targetShotId}\`` : "",
    ctx.shotCritiqueNote ? `- Visual Critique Note: ${ctx.shotCritiqueNote}` : "- Issue to refine: Improve framing, lighting contrast, or HUD timing on this shot.",
    `- Return a valid \`SceneDocumentV1\` JSON (or targeted update to \`cameraTrack\`, \`hudTrack\`, or \`beats[].propActions\`) preserving all existing IDs.`,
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
