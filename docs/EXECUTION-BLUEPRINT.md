# Mehan Studio — Execution Blueprint & Risk Audit (`Playbook #3`)

> **Execution Posture:** `Speed 1 — Read-Only Blueprint Lock` (`0` source code files created before Phase 0 approval)
> **Upstream Charter:** [MASTER-CHARTER.md](MASTER-CHARTER.md)
> **Canonical Brand Source:** `brand.config.json` (`brandId: "mehan-studio"`, scope `@mehan-studio/*`, CLI `mstudio` + alias `short`, default Studio port `4321`)

---

## 1. Recorded Baseline & Toolchain Contract

### 1.1 Repository & Machine Baseline
- **Git Baseline:** Greenfield repository on unborn branch `main` (`0` prior commits; `.gitignore` isolates private local `session-logs/` and `_vendor-ref/` vaults so zero brainstorm PDFs or third-party reference frames ever enter Git or release tarballs).
- **Verified Local Runtime:** `Node.js v22.23.2` (`engines.node: ">=22.20.0"`), `pnpm 11.12.0` (`packageManager: "pnpm@11.12.0"`).
- **Pinned Workspace Stack (`pnpm-workspace.yaml` `catalog:`):**
  - **Language & Bundler:** `TypeScript ^5.8.3` (`strict: true`, `noUncheckedIndexedAccess: true`, `verbatimModuleSyntax: true`), `Vite ^8.1.3` (or `>=6.x`), `esbuild` (compiling user `beats/*.ts` & `props/*.ts` modules after `AstGate`).
  - **3D, Physics & Media:** **Single pinned `three` (`^0.179.0`+)** satisfying both `three-bvh-csg` (`>=0.179.0`) and `@dgreenheck/ez-tree` (`>=0.167.0`) with zero duplicate `THREE` instances; `jolt-physics` (`wasm-compat`, `MIT`); `mediabunny` (`MPL-2.0`).
  - **UI & Design Authority:** `React ^19.1.0`, `Zustand ^5.x`, `lucide-react`, `ievgennaida/animation-timeline-control`, and vendored **Mehan Design System** (*Tactile Depth* `design-system.css` + SIL OFL `Bricolage Grotesque`, `Figtree`, `Geist Mono` WOFF2 fonts).
  - **Verification:** `Vitest ^3.1.3` (schema, binary codec, AST gate, audio EBU R128 LUFS, license hygiene, & drift-locks) and `@playwright/test` (`1366×900` Desktop & `375×812` Mobile Light/Dark E2E, `3×3` `contact-sheet`, & WebCodecs headless runner).
  - **Zero-Tolerance External Ban:** `0` Python runtime, `0` external FFmpeg binary, `0` Blender dependency, `0` `AGPL`/`GPL`/`SUL`/`PolyForm-NC` code, `0` `CC-BY-NC` voice weights, and `0` Adobe Mixamo `Xbot.glb` redistribution.

---

## 2. Complete Monorepo Inventory & Canonical Upstream-to-Downstream Pipelines

### 2.1 Full Repository & Starter-Workspace Tree

```text
mehan-studio/
├── .gitignore                              # Isolates session-logs/, _vendor-ref/, .history/, *.onnx, *.part.mp4
├── brand.config.json                       # [UPSTREAM] Single source of brandId, @scope, CLI bin names & default port
├── package.json                            # Canonical monorepo scripts (sync:ds, spike:all, build, typecheck, test, check:licenses)
├── pnpm-workspace.yaml                     # Workspace globs + centralized dependency version catalog
├── tsconfig.base.json                      # Strict shared TypeScript compiler baseline
├── vitest.config.ts                        # Workspace unit, schema, AST, audio & hygiene test runner (30s timeout)
├── playwright.config.ts                    # Desktop (1366x900) & Mobile (375x812) Light/Dark + WebCodecs E2E config
├── AGENTS.md                               # Concise monorepo developer agent charter (<800 tokens, mirrored in GEMINI.md)
├── THIRD_PARTY_NOTICES.md                  # Complete attribution ledger (MIT, Apache-2.0, MPL-2.0, OFL-1.1, CC0, optional LGPL-2.1)
├── docs/
│   ├── MASTER-CHARTER.md                   # Product, market, federation, legal & Optimal Peak charter
│   └── EXECUTION-BLUEPRINT.md              # This implementation blueprint & falsifiable phase contract
├── scripts/
│   ├── sync-ds.ts                          # Syncs & SHA-256-locks design-system.css + WOFF2 fonts from ../portfolio-v5 or ../mehan-design-system
│   ├── check-license-gate.ts               # Automated lockfile, asset & model-weight license firewall
│   ├── assets-fetch-cc0.ts                 # Optional SHA-256-pinned fetcher for curated CC0 .glb / .opus expansion packs
│   ├── build-assets.ts                     # Meshopt normalization + catalog-index.json generator -> packages/assets-core
│   ├── build-skill-pack.ts                 # Generates starter-workspace .agents/, episodes/AGENTS.md & mcp_config.json from skills-src/
│   └── spikes/                             # Phase-0 runtime verification spikes (U-01 .. U-06)
├── skills-src/                             # [UPSTREAM] Single-source templates for the 6 progressive agent skills & rules
├── packages/
│   ├── schema/                             # @mehan-studio/schema — Deterministic contracts, codecs & patchers
│   │   └── src/
│   │       ├── brand.schema.ts             # brand.config.json & channel-brand.json Zod schemas
│   │       ├── word-map.schema.ts          # [[Display|Spoken]] parser, segment merger & word-digest formatter
│   │       ├── time-anchor.ts              # resolveTimeAnchor() (<2ms relative word-index + wordToken ±2 recovery)
│   │       ├── take-buffer.ts              # Binary MSTK v1 Float32Array encoder/decoder for takes/*.f32.bin
│   │       ├── style-pack.schema.ts        # Pluggable StylePack manifest & semantic material role schemas
│   │       ├── scene.schema.ts             # SceneDocumentV1Schema (storyGenre, canvasFormat, styleId, bakedTracks, userLockedPaths)
│   │       ├── selection.schema.ts         # Canvas sketch/box annotations (selection.json) & .active-context.json
│   │       ├── scene-patcher.ts            # Conflict-safe JSON patcher enforcing userLockedPaths
│   │       └── index.ts
│   ├── ui/                                 # @mehan-studio/ui — Vendored Mehan Design System & tactile studio controls
│   │   ├── vendor/                         # design-system.css, WOFF2 fonts & ds-sync.lock.json
│   │   └── src/
│   │       ├── i18n.ts                     # Type-safe EN | ID UI & Guide dictionary helper t(en, id)
│   │       ├── primitives/                 # Button, SplitButton, ChoiceTiles, VisualTile, Segmented, Slider, Tabs, Dialog, Drawer
│   │       └── index.ts
│   ├── styles/                             # @mehan-studio/styles — Pluggable 1..N Visual Style Registry
│   │   └── src/
│   │       ├── defineStylePack.ts          # StylePack runtime contract & semantic material resolver
│   │       ├── registry.ts                 # Auto-discovers built-in packs + user custom-library/styles/*
│   │       ├── packs/
│   │       │   ├── cinema-3d/              # Style 1 (Default): OKLCH micro-roughness, 3-point rim, PCSS, Bokeh DOF, grain
│   │       │   ├── ink-storybook/          # Style 2: Procedural brush paint, dynamic depth/normal ink outlines, card shade
│   │       │   ├── pixel-diorama/          # Style 3: Cutaway tabletop base, pixel quantization pass, curated palette
│   │       │   └── whitebox-lab/           # Style 4: 10m/1m architectural grid, #ff4d00 joints, cyan glass, clearcoat
│   │       └── index.ts
│   ├── assets-core/                        # @mehan-studio/assets-core — Zero-blocker procedural + CC0 catalog
│   │   ├── catalog-index.json              # [GENERATED] Bounding boxes, semantic sockets & tags for rigs, props, stems & SFX
│   │   ├── audio-stems/                    # Multi-layer CC0 .opus stems (bed, pulse, climax)
│   │   ├── sfx/                            # Curated CC0 .opus Foley + procedural RageAudioSynth presets
│   │   └── models/                         # Optional meshopt-compressed CC0 .glb props/characters (0 Mixamo files)
│   ├── engine/                             # @mehan-studio/engine — Deterministic Vanilla Three.js Stage
│   │   └── src/
│   │       ├── core/StageRuntime.ts        # init(), seek(t)/renderAt(t), resize(), setStyle(), setQuality(), dispose()
│   │       ├── rig/MehanRig.ts             # Clean-room TypeScript IK humanoid + modular wardrobe + speaker-gated RMS Life-Rig
│   │       ├── world/KitbashCore.ts        # Parametric rooms, CSG trenches (three-bvh-csg), ez-tree, & Voronoi BreakableGlass
│   │       ├── placement/SocketSolver.ts   # Deterministic ground, surface, hold/gripSocket & manual gizmo transforms
│   │       ├── camera/CameraSolver.ts      # Catmull-Rom splines, bone-shot presets, raycast pull-in & seeded camera breathe
│   │       ├── takes/TakePlayer.ts         # O(1) Float32Array frame slerp/lerp reader over takes/*.f32.bin
│   │       ├── transitions/ClayDrop.ts     # White Clay / Whitebox drop-in opening hook (0–2.5s)
│   │       ├── hud/CaptionHudLayer.ts      # Kinetic Pill Captions + language-aware pixel-box Safe-Zone layout (9:16, 16:9, 1:1)
│   │       └── sandbox/CustomHost.ts       # Sandboxed defineBeat() & defineProp() host providing ctx.material(role)
│   ├── pipeline/                           # @mehan-studio/pipeline — $0 Audio, Alignment, Jolt Baker & <50ms Gates
│   │   └── src/
│   │       ├── tts/KokoroPiperNode.ts      # Local ONNX Kokoro-82M q8 & commercial-whitelisted Piper voices
│   │       ├── tts/OsDraftTts.ts           # Zero-download <4s OS speech draft (Windows SAPI / macOS say)
│   │       ├── tts/VoiceboxBridge.ts       # Same-origin proxy client + strict CC-BY-NC model blocker
│   │       ├── align/ViterbiAligner.ts     # pronunciation-scoring (EN) + sherpa-onnx WASM (ID/multi) + [[Display|Spoken]] stitcher
│   │       ├── audio/RageAudioSynth.ts     # Zero-asset procedural Foley/impact/whoosh/pulse DSP generator
│   │       ├── audio/OfflineMixer.ts       # -14 LUFS EBU R128 normalizer, vocal EQ carving, 0.25s Silence Drop & 3D stereo pan
│   │       ├── physics/JoltBaker.ts        # Seeded deterministic jolt-physics WASM baker -> takes/*.f32.bin
│   │       └── lint/                       # MathSafeZoneLinter (<25ms), AstGate (<15ms), RetentionGate (<5ms)
│   ├── studio/                             # @mehan-studio/studio — Local Bilingual 5-Tab Visual Studio
│   │   ├── src/
│   │   │   ├── store/studioStore.ts        # Zustand store + .history/01..20.json ring-buffer + userLockedPaths
│   │   │   ├── workers/phonon.worker.ts    # Client-side WebGPU/WASM blixt/phonon (phonon-31m-en) native word-timing worker
│   │   │   ├── tabs/                       # StudioTab, FilmsTab, StylesBrandTab, GuidesTab, SettingsTab
│   │   │   ├── viewport/StageCanvas.tsx    # Draft 60fps / Cinema Ultra stage + TransformControls + Safe-Zone overlay
│   │   │   ├── viewport/AnnotationPad.tsx  # Object click (.active-context.json) + freehand/box sketch -> selection.json
│   │   │   ├── handoff/ByoaiDrawer.tsx     # 1-Click Web-Chat Prompt Builder + 6-Layer JSON Salvage & Repair Importer
│   │   │   ├── timeline/BeatTimeline.tsx   # Canvas keyframe scrubber + duration pills (8s | 15s | Standard)
│   │   │   ├── crew/CrewProgressRail.tsx   # Autopilot toggle + Build button + live Antigravity ConversationService status
│   │   │   └── publish/ProfileGrid.tsx     # 3-column social profile cover simulator for thumbnail candidates
│   │   └── server/
│   │       ├── studioRpcPlugin.ts          # 127.0.0.1 bind, X-Studio-Token, atomic writes, esbuild compiler & /__studio/api/voicebox/*
│   │       └── agyBridge.ts                # Official Antigravity ConversationService HTTP+JSON client + graceful queue fallback
│   ├── cli/                                # @mehan-studio/cli — `mstudio` (alias `short`) & Streaming Exporter
│   │   └── src/
│   │       ├── commands/                   # init, dev, doctor, catalog, align, patch-scene, lint, contact-sheet, render, preview-styles, upgrade
│   │       ├── mcp/mcpServer.ts            # Lightweight stdio MCP server (`mstudio mcp`) for zero-shell-escaping agent tool calls
│   │       ├── render/WebCodecsRunner.ts   # OS Chrome/Edge priority + rational timestamps + backpressure + /__render/chunk stream
│   │       └── qa/Mp4Probe.ts              # 6 physical MP4 checks + atomic .part.mp4 rename + publish-pack/ builder
│   └── sandbox/                            # [PHASE 8 / v1.5] @mehan-studio/sandbox — Playable RAGE Lab & Take Recorder
│       └── src/
│           ├── SandboxRuntime.ts           # 60Hz Jolt wheeled vehicles, hood-vault, active-ragdoll, shatter glass & Bullet-Time
│           ├── RagTunerPanel.tsx           # GTA IV vs GTA V vs Drift handling switcher & live Jolt sliders
│           └── TakeRecorder.ts             # Ring-buffer capturing live gameplay into episodes/<slug>/takes/*.f32.bin
└── templates/
    └── starter-workspace/                  # Buyer workspace scaffolded by `npx create-mehan-studio`
        ├── AGENTS.md                       # Concise root buyer-workspace agent router (<500 tokens)
        ├── mcp_config.json                 # Registers `mstudio mcp` stdio server natively in Google Antigravity
        ├── channel-brand.json              # Default styleId ("cinema-3d"), caption theme, safe-zone & narrator voice
        ├── custom-library/
        │   ├── props/                      # Reusable user defineProp() modules
        │   └── styles/                     # Drop-in user or expansion StylePack folders
        ├── episodes/
        │   ├── AGENTS.md                   # Directory-scoped Antigravity rules (<24 KB) active only inside episodes/
        │   └── starter-nobel-jar/          # Complete 60fps interactive Starter Episode (pre-baked .opus + word-map.json)
        └── .agents/
            ├── rules/                      # trigger: model_decision rules (scene-schema-guard.md, sandbox-ast-guard.md)
            └── skills/                     # 6 progressive skills (mstudio-router, ideate, voice, stage, custom-fx, qa-export)
```

### 2.2 Canonical Upstream-to-Downstream Pipelines (`Zero Raw Bypass` — Law 8)

| Upstream Source of Truth | Official Generator Command | Generated Downstream Output *(Never Hand-Edit)* | Automated Drift-Lock Test |
|---|---|---|---|
| `../portfolio-v5/design-system/` *(or `../mehan-design-system`)* | `pnpm sync:ds` | `packages/ui/vendor/{design-system.css,fonts/*,ds-sync.lock.json}` | `packages/ui/tests/ds-lock.test.ts` |
| `brand.config.json` + `skills-src/**` | `pnpm build:skills` | `templates/starter-workspace/{AGENTS.md,episodes/AGENTS.md,mcp_config.json,.agents/**}` | `packages/cli/tests/skills-hygiene.test.ts` |
| `packages/schema/src/*.schema.ts` | `pnpm --filter @mehan-studio/schema build` | `packages/schema/schemas/*.schema.json` + `dist/*` | `packages/schema/tests/json-schema-parity.test.ts` |
| `packages/assets-core` builders + `CC0` manifest | `pnpm build:assets` | `packages/assets-core/catalog-index.json` | `packages/assets-core/tests/catalog-drift.test.ts` |
| `packages/styles/src/packs/*` | `mstudio preview-styles` | `packages/styles/previews/<styleId>.webp` | `packages/styles/tests/style-registry.test.ts` |
| `episodes/<slug>/script.md` + audio | `mstudio align <slug>` | `episodes/<slug>/{word-map.json,word-digest.txt}` | `MathSafeZoneLinter` (`ANCHOR_SYNC`) |
| `episodes/<slug>/physics-spec.json` *(or `v1.5` Sandbox)* | `mstudio bake <slug>` *(or `[V] Record Take`)* | `episodes/<slug>/takes/<id>.f32.bin` | `packages/pipeline/tests/jolt-determinism.test.ts` |
| `episodes/<slug>/{beats,props}/*.ts` | `studioRpcPlugin` (`AstGate` $\rightarrow$ `esbuild`) | `.cache/compiled/<slug>/*.mjs` | `packages/pipeline/tests/ast-gate.test.ts` |

---

## 3. Core Schemas, Binary Layouts & Runtime Contracts

### 3.1 `SceneDocumentV1Schema` (`packages/schema/src/scene.schema.ts`)

```typescript
import { z } from "zod";

export const TimeAnchorSchema = z.object({
  beatId: z.string().regex(/^b\d{2,3}$/),
  wordIndex: z.number().int().min(0),
  wordToken: z.string().min(1).optional(), // Self-heals ±2 index shifts when scripts are edited
  offsetSec: z.number().min(-2).max(10).default(0),
});

export const SemanticPlacementSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("ground"), x: z.number(), z: z.number(), yawDeg: z.number().default(0) }),
  z.object({
    mode: z.literal("surface"),
    targetId: z.string(),
    align: z.enum(["center", "left", "right", "front", "back"]).default("center"),
    offsetXZ: z.tuple([z.number(), z.number()]).default([0, 0]),
  }),
  z.object({
    mode: z.literal("hold"),
    actorId: z.string(),
    hand: z.enum(["left", "right"]),
  }),
  z.object({
    mode: z.literal("manual"), // Engaged automatically when dragged via Studio TransformControls
    position: z.tuple([z.number(), z.number(), z.number()]),
    rotationDeg: z.tuple([z.number(), z.number(), z.number()]),
    scale: z.number().positive().default(1),
  }),
]);

export const CameraKeyframeSchema = z.object({
  id: z.string(),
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
      ]),
      subjectId: z.string(),
      orbitDeg: z.number().min(-180).max(180).default(0),
      fovDeg: z.number().min(22).max(75).default(38),
    }),
    z.object({
      kind: z.literal("manual"),
      position: z.tuple([z.number(), z.number(), z.number()]),
      target: z.tuple([z.number(), z.number(), z.number()]),
      fovDeg: z.number().min(22).max(75),
    }),
  ]),
  focusTargetId: z.string().optional(),
  shakePreset: z.enum(["none", "handheld_subtle", "tense_pulse", "impact"]).default("handheld_subtle"),
});

export const BakedTrackRefSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  binPath: z.string().regex(/^takes\/[a-z0-9-]+\.f32\.bin$/), // Sidecar binary buffer (0 LLM token bloat)
  startAt: TimeAnchorSchema,
  fps: z.number().int().min(24).max(120).default(60),
  bodyIds: z.array(z.string()).min(1),
});

export const SceneDocumentV1Schema = z.object({
  schemaVersion: z.literal(1),
  episodeSlug: z.string().regex(/^[a-z0-9-]+$/),
  episodeLang: z.string().min(2).max(10).default("en"), // e.g. "en", "id" (independent of Studio UI EN|ID toggle)
  storyGenre: z.enum(["factual", "fiction", "promo", "simulation_take"]).default("factual"),
  canvasFormat: z.enum(["9:16", "16:9", "1:1"]).default("9:16"),
  durationMode: z.enum(["test8s", "short15s", "standard"]).default("standard"),
  styleId: z.string().regex(/^[a-z0-9-]+$/).default("cinema-3d"), // Open registry slug (never a closed enum)
  styleParams: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
  seed: z.number().int(),
  introTransition: z.enum(["none", "clay_drop"]).default("none"),
  loopBridge: z.enum(["none", "whip_pan", "match_cut"]).default("whip_pan"),
  sources: z.array(z.object({ claim: z.string(), title: z.string(), urlOrCitation: z.string() })).default([]),
  environment: z.object({
    builder: z.enum(["interior_room", "exterior_trench", "exterior_road", "diorama_island", "whitebox_arena"]),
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
  cast: z.array(
    z.object({
      id: z.string(),
      costumeId: z.string(),
      bodyBuild: z.enum(["slim", "regular", "stocky"]).default("regular"),
      voiceProfileId: z.string().optional(),
      initialPlacement: SemanticPlacementSchema,
    }),
  ),
  props: z.array(
    z.object({
      id: z.string(),
      source: z.discriminatedUnion("type", [
        z.object({ type: z.literal("catalog"), assetId: z.string() }),
        z.object({ type: z.literal("parametric"), modulePath: z.string().regex(/^props\/[a-z0-9-]+\.ts$/) }),
      ]),
      placement: SemanticPlacementSchema,
    }),
  ),
  bakedTracks: z.array(BakedTrackRefSchema).default([]),
  beats: z.array(
    z.object({
      id: z.string().regex(/^b\d{2,3}$/),
      speaker: z.string(), // "narrator" | "actor:<id>" (drives jaw RMS strictly on matching actor)
      rawScript: z.string(), // Supports [[Display|Spoken]] and paralinguistic tags [whispering]
      actions: z.array(
        z.object({
          at: TimeAnchorSchema,
          actorId: z.string(),
          clip: z.string(),
          lookAtId: z.string().optional(),
        }),
      ),
      hudOverlays: z.array(
        z.object({
          at: TimeAnchorSchema,
          durationSec: z.number().positive(),
          kind: z.enum(["year_stamp", "formula_card", "metric_callout", "pointer_arrow"]),
          content: z.string(),
          targetId: z.string().optional(),
        }),
      ),
      sfxCues: z.array(
        z.object({
          at: TimeAnchorSchema,
          sfxId: z.string(),
          gainDb: z.number().min(-24).max(6).default(0),
        }),
      ),
      silenceDropBeforeWordIndex: z.number().int().min(0).optional(),
      customBeatModule: z.string().regex(/^beats\/[a-z0-9-]+\.ts$/).optional(),
    }),
  ),
  cameraTrack: z.array(CameraKeyframeSchema).min(1),
  music: z.object({
    stemPackId: z.string(),
    climaxAt: TimeAnchorSchema.optional(),
  }),
  userLockedPaths: z.array(z.string()).default([]),
});
```

### 3.2 Sidecar Binary `TakeBuffer` Layout (`episodes/<slug>/takes/*.f32.bin`)
Shared `1:1` between `v1.0` `JoltBaker` and `v1.5` `Sandbox Lab` `TakeRecorder`:
- **Bytes `0..3`:** ASCII magic `"MSTK"` (`0x4D 0x53 0x54 0x4B`).
- **Bytes `4..7`:** `uint32` little-endian `version = 1`.
- **Bytes `8..11`:** `uint32` `fps` (e.g. `60`).
- **Bytes `12..15`:** `uint32` `frameCount`.
- **Bytes `16..19`:** `uint32` `bodyCount`.
- **Bytes `20..23`:** `uint32` `headerJsonByteLength` (padded to 4-byte alignment; UTF-8 JSON array of `bodyIds: string[]`).
- **Payload (`Float32Array`):** `frameCount * bodyCount * 7` little-endian `float32` values (`[px, py, pz, qx, qy, qz, qw]` per body per frame). `TakePlayer.sample(localTimeSec)` performs `O(1)` index lookup (`f0 = Math.floor(t * fps)`, `f1 = Math.min(f0 + 1, frameCount - 1)`) with `Vector3.lerp` and `Quaternion.slerp`.

### 3.3 Pluggable `defineStylePack()` & Semantic `ctx.material(role)` Contract
- **Semantic Roles:** `"metal" | "glass" | "liquid" | "wood" | "fabric" | "stone" | "paper" | "skin" | "emissive"`.
- **`defineStylePack({ id, meta, paramSchema, createLightingRig, resolveMaterial, createPostPipeline, captionTheme })`:**
  - Switching `scene.styleId` in Studio re-runs `resolveMaterial(role, opts)` across both `KitbashCore`/`MehanRig` meshes and every `defineProp()`/`defineBeat()` custom mesh without re-executing geometry math.
  - `AstGate` rejects direct `new THREE.MeshStandardMaterial` / `MeshPhysicalMaterial` / `MeshBasicMaterial` / `ShaderMaterial` inside user `episodes/<slug>/{beats,props}/*.ts` unless annotated with `/* @mstudio-raw-material */`, guaranteeing future-proof style switching.

### 3.4 Dual-Token `[[Display|Spoken]]`, Language-Aware Captions & `<400`-Token Digest
- **`parseScriptTokens(rawScript)`:** Splits prose while keeping `[[HCl : HNO3|hydrochloric and nitric acid]]` as a single display unit (`display: "HCl : HNO3"`, `spoken: "hydrochloric and nitric acid"`). After TTS/alignment produces timestamps for the 4 spoken words, `mapSpokenToDisplaySegments()` merges `[startSec("hydrochloric"), endSec("acid")]` into **one `WordTimingUnit[i]`**, locking `wordIndex` `1:1` across captions, `word-digest.txt`, and `TimeAnchorSchema`.
- **Pixel-Width Safe-Zone Caption Grouping:** Instead of an English-biased `22`-character cap that breaks agglutinative Indonesian words, `CaptionHudLayer` groups `1..4` `WordTimingUnit`s dynamically so each rendered pill fits strictly inside `safeZoneInnerWidthPx` (`<= 2` lines, `0 px` intersection with combined TikTok/Shorts/Reels UI exclusion polygons: top `12%`, bottom `22%`, right `16%` on `9:16`).

### 3.5 Local Studio Security, COEP Proxy, Rational WebCodecs & Official Antigravity Bridge
1. **Local RPC Hardening (`studioRpcPlugin.ts`):** Binds exclusively to `127.0.0.1`, injects per-boot cryptographic `X-Studio-Token` into `index.html`, rejects mutating requests with foreign `Origin`/`Host` headers (*anti-DNS rebinding*), validates every file path via `path.resolve(workspaceRoot, rel)` containment, and hashes atomic `.tmp` writes (`lastStudioWriteHash`) to prevent WebSocket HMR feedback loops during mouse gizmo drags.
2. **COEP-Safe `Voicebox` Proxy:** Because `Studio` serves `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` for `SharedArrayBuffer` WASM threads, optional local `Voicebox` calls route through same-origin `/__studio/api/voicebox/*` with server-side filtering against `CC-BY-NC` models (`OmniVoice`).
3. **Rational WebCodecs Streaming Pipeline (`WebCodecsRunner.ts`):**
   - Launches installed system Chrome/Edge first (`channel: 'chrome'` $\rightarrow$ `'msedge'` $\rightarrow$ bundled Chromium fallback) so OS MediaFoundation (Windows) / AudioToolbox (macOS) provides hardware H.264 + native AAC (`mp4a.40.2`) encoding with `0` FFmpeg; falls back to `@mediabunny/aac-encoder` (recording `LGPL-2.1` dynamic attribution in `THIRD_PARTY_NOTICES.md`) when `AudioEncoder.isConfigSupported` lacks AAC.
   - Computes exact rational frame timestamps `timeSec = f / fps` and `timestampUs = Math.round((f * 1_000_000) / fps)` locked to `totalFrames = Math.ceil((mixedPcmFrames / sampleRate) * fps)`, awaits `Mediabunny` `canvasSource.add(f / fps, 1 / fps)` backpressure on every frame, and streams `Uint8Array` chunks every `60` frames via `POST http://127.0.0.1:<port>/__render/chunk` (`application/octet-stream`) to `short.part.mp4` (`RAM <600 MB`).
4. **Official Google Antigravity Integration (`agyBridge.ts` + `mstudio mcp`):**
   - When `ANTIGRAVITY_LS_ADDRESS` and `ANTIGRAVITY_CSRF_TOKEN` are present in the Studio server environment, clicking **`Build my film`** calls `POST http://$ANTIGRAVITY_LS_ADDRESS/product.v1.ConversationService/CreateConversation` (with `projectId: $ANTIGRAVITY_PROJECT_ID`, `tags: ["mehan-studio", slug]`, and `Connect-Protocol-Version: 1`) and polls `GetConversation` (`runState`) to drive `CrewProgressRail` live. When absent, Studio seamlessly offers `1-Click Copy CLI Command` and the **6-Layer BYOAI Web-Chat Drawer**.
   - Starter workspaces include `mcp_config.json` registering `mstudio mcp`, root `AGENTS.md` (`<500` tokens), `episodes/AGENTS.md` (`<24 KB` directory-scoped rule), `.agents/rules/*.md` (`trigger: model_decision`), and 6 on-demand `.agents/skills/*/SKILL.md` capsules.

---

## 4. Edge-Case, OS Portability & Compliance Matrix (`1..15`)

| # | Edge-Case Scenario | Unmitigated Failure Mode | Locked Mechanical Guardrail |
|---|---|---|---|
| **1** | Dual token `[[HCl : HNO3\|hydrochloric and nitric acid]]` in script | 4 spoken words shift every subsequent `word[i]` anchor | `mapSpokenToDisplaySegments()` collapses all spoken tokens inside `[[...]]` into 1 `WordTimingUnit[i]` |
| **2** | Script shortened after cameras/SFX were anchored to trailing words | `undefined` index crash or `NaN` keyframe time | `resolveTimeAnchor()` matches `wordToken` (`±2` window), then clamps to `[0, len - 1]` with `Warn: ANCHOR_CLAMPED` |
| **3** | Agent patches `scene.json` after user adjusted camera via mouse gizmo | User's manual framing overwritten | `scene-patcher.ts` refuses mutations on `userLockedPaths` unless `--unlock <path>` is explicitly passed |
| **4** | Narrator voiceover plays while 2 actors stand in frame | All actors' jaws flap comically to narrator voice | `MehanRig` gates RMS jaw/head envelope strictly to `beat.speaker === "actor:" + actor.id` |
| **5** | `10s` glass/debris physics bake with `35` bodies at `60fps` | `scene.json` swells to `2.5 MB` (`~700k` LLM tokens) | Keyframes serialize to binary `takes/*.f32.bin`; `scene.json` holds only a 1-line `BakedTrackRef` |
| **6** | User switches `styleId` on an episode containing custom `props/*.ts` | Custom prop stays shiny PBR inside Ink or Pixel world | `defineProp()` enforces `ctx.material(role)`; `AstGate` blocks unannotated raw `THREE.Mesh*Material` |
| **7** | Fiction, product promo, or `v1.5` simulation take has `0` academic URLs | Hardcoded `sources.min(2)` crashes Zod parse | `RetentionGate` enforces `>=2` sources only when `storyGenre === "factual"` |
| **8** | Long agglutinative Bahasa Indonesia words in `9:16` captions | Blind `22`-char English cap splits 2-word phrases or hits Shorts buttons | `CaptionHudLayer` & `MathSafeZoneLinter` measure actual pixel bounds against `safeZoneInnerWidthPx` |
| **9** | Bundled Playwright Chromium lacks patented AAC `AudioEncoder` | MP4 export fails or outputs silent video | `WebCodecsRunner` probes OS `chrome`/`msedge` hardware AAC first, then `@mediabunny/aac-encoder` (`LGPL-2.1`) |
| **10** | `180s` (`10,800`-frame) export accumulates `t += 0.0166` without backpressure | `720ms` A/V drift + GPU `VideoFrame` OOM crash | Rational `f / fps` & `Math.round((f * 1e6) / fps)` math + mandatory `await canvasSource.add()` per frame |
| **11** | Headless Chromium on Windows laptop falls back to CPU SwiftShader | 60s export slows from `~1 min` to `>15 min` | `mstudio doctor` & runner inject `--use-angle=d3d11` (Win) / `--use-angle=metal` (macOS) & verify renderer string |
| **12** | Windows `\` vs. POSIX `/` paths in `scene.json` or path traversal `../` | Cross-OS episode breakage or arbitrary local file write | Zod regex enforces forward-slash relative paths; `studioRpcPlugin` enforces `path.resolve` root prefix |
| **13** | User selects `CC-BY-NC` voice (`OmniVoice` / `phonon-40m`) or Mixamo `.glb` | Copyright/license breach upon YouTube monetization or product sale | `check-license-gate.ts` & `VoiceboxBridge` enforce strict `MIT`/`Apache-2.0`/`CC0` commercial allowlists |
| **14** | First-time user clicks `Quick test (8s)` before downloading `44 MB` TTS | Cold-boot error blocks 5-second onboarding | Starter film ships pre-voiced (`.opus`); new drafts run `<4s` `OsDraftTts` with inline 1-click HD voice download |
| **15** | User runs `mstudio upgrade` or renders when battery dies mid-export | User `episodes/` overwritten or corrupt `.mp4` replaces good file | `upgrade` updates only `@mehan-studio/*` & `.agents/`; exports stream to `.part.mp4` and rename only after `Mp4Probe` passes |

---

## 5. `[UNVERIFIED]` External Contracts & Phase-0 Verification Spikes

Every external runtime assumption below is tagged `[UNVERIFIED]` until proven on this machine during **Phase 0**:

1. **`[UNVERIFIED: U-01]` Vite `COOP/COEP` + `blixt/phonon` WebGPU/WASM Worker + Same-Origin Proxy:**
   - *Spike:* `scripts/spikes/spike-u01-phonon-coep.ts` — Verifies `crossOriginIsolated === true`, `phonon-31m-en` native word-timing output in Playwright Chromium, and same-origin `/__studio/api/voicebox/health` proxying.
   - *Fallback:* Automatic single-thread WASM or WebGPU backend when `SharedArrayBuffer` is unavailable.
2. **`[UNVERIFIED: U-02]` Upstream Model-Card Licenses for `Voicebox` Optional Engines (`LuxTTS`, `HumeAI TADA`):**
   - *Spike:* Automated model-card license check in `scripts/check-license-gate.ts`.
   - *Fallback:* Commercial mode whitelists strictly `Kokoro` (`Apache-2.0`), `Qwen3-TTS` (`Apache-2.0`), and `Chatterbox` (`MIT`), hiding unverified/NC models behind an explicit non-commercial filter.
3. **`[UNVERIFIED: U-03]` OS `chrome`/`msedge` Native WebCodecs H.264 + AAC & `5,400`-Frame VRAM Soak on Windows:**
   - *Spike:* `scripts/spikes/spike-u03-webcodecs-soak.ts` — Probes `VideoEncoder` & `AudioEncoder` (`mp4a.40.2`) across system Chrome/Edge and bundled Chromium while streaming `5,400` `1080×1920` frames via `Mediabunny` `StreamTarget`.
   - *Fallback:* `@mediabunny/aac-encoder` (`LGPL-2.1` WASM worker) + periodic `renderer.renderLists.dispose()` every `300` frames.
4. **`[UNVERIFIED: U-04]` Bahasa Indonesia Forced Alignment Precision (`sherpa-onnx` WASM) vs. English (`pronunciation-scoring`):**
   - *Spike:* `scripts/spikes/spike-u04-multilang-align.ts` — Measures word-boundary drift (`ms`) on 30-second Indonesian and English narration clips.
   - *Fallback:* Sub-sentence chunked CTC alignment + Podcast DSP Microphone workflow highlighted for Indonesian channels.
5. **`[UNVERIFIED: U-05]` Live Antigravity `ConversationService`, `mcp_config.json` & `episodes/AGENTS.md` Discovery:**
   - *Spike:* `scripts/spikes/spike-u05-agy-integration.ts` — Verifies `ConversationService` reachability when `ANTIGRAVITY_LS_ADDRESS` is set and validates aggregate rule/skill token footprint (`<1,500` tokens).
   - *Fallback:* File-backed `.studio-job-queue.json` + 1-click CLI command & BYOAI Drawer when run outside Antigravity.
6. **`[UNVERIFIED: U-06]` Bitwise Cross-Run Determinism of `jolt-physics/wasm-compat` in Node.js:**
   - *Spike:* `scripts/spikes/spike-u06-jolt-determinism.ts` — Runs two cold Node processes baking a 20-body shatter/ragdoll scene and compares SHA-256 hashes of the emitted `.f32.bin` files.
   - *Fallback:* Fixed-step `1/60s` single-threaded deterministic solver configuration with quantized float rounding (`1e-5`).

---

## 6. Phased Execution Checklist & Falsifiable Test Gates (`Phase 0 .. Phase 8`)

Every phase holds equal engineering rigor; **no phase advances until its falsifiable automated tests exit `0`**.

### Phase 0 · Monorepo Scaffold, Mehan DS Sync, License Firewall & Spikes `U-01..U-06`
- **Deliverables:** `package.json`, `pnpm-workspace.yaml` (single `three >=0.179.0` catalog), `tsconfig.base.json`, `brand.config.json`, `AGENTS.md` + `GEMINI.md`, `scripts/sync-ds.ts` (`@mehan-studio/ui` vendor lock), `scripts/check-license-gate.ts`, and spike runners `U-01..U-06`.
- **Falsifiable Gate:** `pnpm check:licenses` exits `1` when injected with simulated `AGPL-3.0`, `GPL-3.0`, `CC-BY-NC`, or `Xbot.glb` fixtures and exits `0` on the clean workspace; `pnpm sync:ds --check` verifies SHA-256 parity with Mehan Design System; spikes record measured local status receipts in `.ops/spike-report.json`.

### Phase 1 · `@mehan-studio/schema`, `TakeBuffer` Binary Codec & `<50ms` Zero-Token Gates
- **Deliverables:** Complete Zod schemas (`§3.1`), `[[Display|Spoken]]` parser & segment stitcher, `resolveTimeAnchor()` (`<2ms`), `MSTK` v1 `TakeBuffer` Float32 encoder/decoder (`§3.2`), `scene-patcher.ts` (`userLockedPaths`), `AstGate`, and `RetentionGate` (`storyGenre`-aware).
- **Falsifiable Gate (`Vitest`):**
  1. `[[HCl : HNO3|hydrochloric and nitric acid]]` yields exactly `1` `WordTimingUnit` spanning all 4 spoken words with `0` downstream index drift.
  2. Deleting 3 words in `b01` recomputes `b02` camera/SFX timestamps in `<2ms` (`>=1x` JIT warm-up) with `0` `NaN`s.
  3. Encoding & decoding `600` frames × `32` bodies in `TakeBuffer` round-trips within `<1e-6` float precision in `<3ms` while keeping `scene.json` `<5 KB`.
  4. `AstGate` rejects `Math.random()`, `Date.now()`, `performance.now()`, timers, and unannotated `new THREE.MeshStandardMaterial()`, and passes deterministic `ctx.material("glass")` modules.
  5. `scene-patcher` refuses writes to locked paths without `--unlock`, and `RetentionGate` allows `sources: []` on `storyGenre: "fiction"` while failing `sources.length < 2` on `"factual"`.

### Phase 2 · `@mehan-studio/styles` (`1..N` Registry) & `@mehan-studio/engine` (`renderAt(t)`)
- **Deliverables:** `defineStylePack()` + 4 initial packs (`cinema-3d`, `ink-storybook`, `pixel-diorama`, `whitebox-lab`), `MehanRig` (clean-room IK + costumes + speaker-gated `Life-Rig` RMS), `KitbashCore` (`three-bvh-csg`, `ez-tree`, Voronoi `BreakableGlass`), `SocketSolver`, `CameraSolver`, `TakePlayer`, `ClayDrop`, `CaptionHudLayer` (`9:16`, `16:9`, `1:1` pixel-fit), `CustomHost`, and `MathSafeZoneLinter`.
- **Falsifiable Gate (`Vitest` + `Playwright`):**
  1. **Out-of-Order Pixel Determinism:** Calling `renderAt(4.50)` $\rightarrow$ `renderAt(16.80)` $\rightarrow$ `renderAt(4.50)` produces `100%` byte-identical canvas SHA-256 hashes across all 4 built-in `StylePack`s and a custom `defineProp` + `defineBeat` scene.
  2. **Hot Style Swap Proof:** Switching `styleId` from `cinema-3d` to `ink-storybook` and `pixel-diorama` updates materials on custom `defineProp()` meshes with `0` leaked WebGL geometries/programs (`renderer.info.memory` assertion).
  3. `MathSafeZoneLinter` flags simulated floating props, wall-occluded faces, and long Indonesian captions overflowing the `9:16` right-rail exclusion zone.

### Phase 3 · `@mehan-studio/pipeline`: `$0` Multi-Path Audio, Aligner, `JoltBaker` & `-14 LUFS` Mixer
- **Deliverables:** `Phonon` WebGPU worker integration, `KokoroPiperNode`, `OsDraftTts`, `VoiceboxBridge`, `ViterbiAligner` (`pronunciation-scoring` EN + `sherpa-onnx` WASM ID), `RageAudioSynth`, `OfflineMixer` (`-14 LUFS`, vocal EQ carving, `0.25s` Silence Drop, 3D motion stereo pan/whoosh), and deterministic `JoltBaker` (`jolt-physics` WASM $\rightarrow$ `takes/*.f32.bin`).
- **Falsifiable Gate (`Vitest`):**
  1. Mixed 30-second voice + stem + Foley output measures `-14.0 ± 0.5 LUFS` integrated loudness and `<= -1.0 dBTP` true peak on an EBU R128 meter.
  2. `silenceDropBeforeWordIndex` attenuates music stems `<= -48 dBFS` across the `[-0.25s, 0.00s]` pre-word window with zero zero-crossing click spikes.
  3. Two independent `JoltBaker` runs with identical `seed` produce byte-identical `.f32.bin` outputs.

### Phase 4 · `@mehan-studio/cli`: `mstudio` Commands, `mcp` Server, Rational WebCodecs & `Mp4Probe`
- **Deliverables:** `mstudio` (`doctor`, `catalog`, `align`, `patch-scene`, `lint`, `contact-sheet`, `preview-styles`, `render`, `mcp`), `WebCodecsRunner` (OS `chrome`/`msedge` hardware priority + rational timestamps + `await canvasSource.add()` backpressure + `/__render/chunk` streaming), and 6-check `Mp4Probe` + `publish-pack/`.
- **Falsifiable Gate (`Playwright` / Integration):**
  1. Rendering a `60s` `60fps` (`3,600`-frame, `1080×1920`) episode keeps Node RSS `<600 MB`, exhibits `<17ms` (`<=1` frame) A/V duration delta, and promotes `publish-pack/short.mp4` + `thumbnail-01..03.png`.
  2. `Mp4Probe` rejects test streams injected with 2 black frames or 10 frozen frames (`exit 1`).

### Phase 5 · `@mehan-studio/studio`: Bilingual 5-Tab Mehan DS UI, Gizmos, BYOAI & Antigravity Bridge
- **Deliverables:** `@mehan-studio/ui` primitives + 5-tab bilingual (`EN`/`ID`) Studio (`Studio | Films | Styles & Brand | Guides | Settings`), `StageCanvas` (`Draft 60fps` gizmos + `userLockedPaths` + `.history/01..20.json`), `AnnotationPad` (`selection.json`), `ByoaiDrawer` (6-layer JSON salvage), `BeatTimeline`, `CrewProgressRail` + `agyBridge`, `ProfileGrid`, and `studioRpcPlugin` security.
- **Falsifiable Gate (`Playwright` Security, Responsive & Visual QA):**
  1. Mutating RPC requests missing `X-Studio-Token`, carrying foreign `Origin`, or attempting `../` path traversal return HTTP `403`.
  2. Dragging a camera gizmo updates `scene.json` + `userLockedPaths` with `0` full-page/WebGL reloads.
  3. Real-browser screenshots inspected across Desktop (`1366×900`) and Mobile (`375×812`) in **Light & Dark** themes and **`EN` & `ID`** locales verify `0 px` horizontal overflow and `0.00 px` hover layout shift.

### Phase 6 · Antigravity Skill Pack, `Starter Episode` & End-to-End Lifecycle Proof
- **Deliverables:** `build-skill-pack.ts` generating `starter-workspace` (`AGENTS.md`, `episodes/AGENTS.md`, `mcp_config.json`, `.agents/rules/`, 6 `.agents/skills/`), pre-voiced `starter-nobel-jar` (`<3s` interactive `60fps` boot), and full 1-sentence-to-`publish-pack/` E2E test.
- **Falsifiable Gate:** Always-on workspace rule/skill-header token count measures `<1,500` tokens; cold offline boot renders frame `0` of `starter-nobel-jar` at `60fps` in `<3.0s` with `0` external network requests.

### Phase 7 · `create-mehan-studio` Scaffolder, Zero-Touch `mstudio upgrade` & `Playbook #0` Release Sign-Off
- **Deliverables:** `npx create-mehan-studio` installer, `mstudio upgrade` lifecycle test (`1.0.0` $\rightarrow$ `1.0.1`), bilingual `README.md` & `README.id.md`, `Portfolio V5` federation metadata hook, and isolated `0%`-memory cold release audit (`Playbook #0`).
- **Falsifiable Gate:** Running `mstudio upgrade` on a populated workspace with custom episodes, `userLockedPaths`, `custom-library/props/*`, and `custom-library/styles/*` exits `0` with `git diff episodes/ custom-library/` equal to `0` changed lines.

### Phase 8 (`v1.5` Expansion) · `@mehan-studio/sandbox`: Playable RAGE Physics Lab & `[V] Record Take` Bridge
- **Deliverables:** Modular `SandboxRuntime` (`Jolt` 4-wheel suspension presets `GTA IV | GTA V | Drift`, compound capsule turn-lean & hood-vault, carjacking & high-speed bail-out, articulated active-ragdoll dummies, `InstancedMesh` skidmarks/shards, `simDt`-locked Bullet-Time `0.22x` fixing all `v0.9` prototype memory/timer bugs), `RagTunerPanel`, and `TakeRecorder` (`[V]` writing live `10–30s` stunts directly into `episodes/<slug>/takes/*.f32.bin` to open in `Film Studio` with full `StylePack` swap and `60fps` export).
- **Falsifiable Gate:** Capturing a 10-second live vehicle-jump glass-shatter stunt in `Sandbox Lab` emits a valid `MSTK` `.f32.bin` track, opens in `Film Studio`, switches cleanly across all 4 `StylePack`s with `O(1)` timeline scrubbing and `0` GPU memory leaks across 10 scenario switches, and exports a valid `60fps` MP4.
