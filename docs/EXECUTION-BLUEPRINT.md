# Mehan Studio — Execution Blueprint & Risk Audit

> **Execution Posture:** `Implemented v1.0 Architecture & Falsifiable Verification Contract` (`Phases 0–7` + `Waves 1–5` verified on `main`; `Phase 8 / v1.5` staged)
> **Upstream Charter:** [MASTER-CHARTER.md](MASTER-CHARTER.md)
> **Canonical Brand Source:** `brand.config.json` (`brandId: "mehan-studio"`, scope `@mehan-studio/*`, CLI `mstudio` + alias `short`, default Studio port `4321`)

---

## 1. Recorded Baseline, Toolchain & Commercial Distribution Contract

### 1.1 Repository & Machine Baseline
- **Git Baseline:** Monorepo on branch `main` (root-anchored `.gitignore` isolates `/extras/`, `/session-logs/`, `/_vendor-ref/`, `/references/`, `/.ops/`, `/.cache/`, and `/.mehan-studio/` so zero brainstorm PDFs, workspace scratch files, or third-party reference frames ever enter Git or release tarballs).
- **Verified Local Runtime:** `Node.js v22.23.2` (`engines.node: ">=22.20.0"`), `pnpm 11.12.0` (`packageManager: "pnpm@11.12.0"`).
- **Pinned Workspace Stack (`pnpm-workspace.yaml` `catalog:`):**
  - **Language & Bundler:** `TypeScript ^5.8.3` (`strict: true`, `noUncheckedIndexedAccess: true`, `verbatimModuleSyntax: true`), `Vite ^8.1.3` (or `>=6.x`), `esbuild` (compiling user/library `beats/*.ts`, `props/*.ts`, and `styles/*.ts` modules after `AstGate`).
  - **3D, Physics & Media:** **Single pinned `three` (`^0.179.0`+)** satisfying both `three-bvh-csg` (`>=0.179.0`) and `@dgreenheck/ez-tree` (`>=0.167.0`) with zero duplicate `THREE` instances; `jolt-physics` (`wasm-compat`, `MIT`); `mediabunny` (`MPL-2.0`).
  - **UI & Design Authority:** `React ^19.1.0`, `Zustand ^5.x`, `lucide-react`, and vendored **Mehan Design System** (`v1.1` *Tactile Depth* `design-system.css` + SIL OFL `Bricolage Grotesque`, `Figtree`, `Fraunces`, `Geist Mono` WOFF2 fonts).
  - **Verification:** `Vitest ^3.1.3` (`30s` timeout) and `@playwright/test` (`1366×900` Desktop & `375×812` Mobile Light/Dark E2E, `3×3` `contact-sheet`, & WebCodecs headless runner).
  - **Zero-Tolerance Legal & Runtime Ban (`release/*.tgz` & `@mehan-studio/*`):** `0` bundled Python runtime, `0` external FFmpeg binary/WASM (`0` bundled `GPL` and `0` `LGPL-2.1`), `0` required/bundled Blender dependency (an optional, unshipped workstation `.venv` inside git-ignored `custom-library/sand3d-vault/toolchain/` may run as an isolated `stdio` child process via `scripts/sand3d-local-compiler.py` solely for local Sand3D DNA->GLB vault baking while `75` cleanroom `.glb` props work `100%` standalone without Python), `0` `AGPL`/`SUL`/`PolyForm-NC` code, `0` `CC-BY-NC` voice weights, and `0` Adobe Mixamo `Xbot.glb` redistribution.

### 1.2 Commercial Release & Upgrade Packaging (`pnpm pack:release`)
To uphold the **Commercial Single-Seat Engine License** without publishing proprietary TypeScript source (`src/`) to public npm:
1. **`scripts/pack-release.ts` (`pnpm pack:release`):** Compiles every `@mehan-studio/*` package into minified ESM (`dist/` only, `sourcemap: false`, `0` `src/` or `skills-src/` raw templates), verifies `pnpm check:licenses`, and emits a versioned, checksummed distribution bundle `release/mehan-studio-bundle-v<X.Y.Z>.tgz` alongside the lightweight public/bootstrap scaffolder `packages/create-mehan-studio`.
2. **Buyer Install & Zero-Touch Upgrade:** Buyers initialize a workspace via `node ./packages/create-mehan-studio/dist/bin.js <dir> --bundle <tgz>` (or `npx create-mehan-studio --bundle <path-or-license-url>` once published to npm, unpacking prebuilt `.tgz` packages into a local `.mehan-studio/packages/` vendor cache, copying `templates/starter-workspace/`, and renaming `_gitignore` $\rightarrow$ `.gitignore`). Running `mstudio upgrade --bundle <new-tgz-or-url>` updates `.mehan-studio/packages/` and refreshes `.agents/` + `episodes/AGENTS.md` while leaving `episodes/<slug>/**`, `custom-library/**`, and `channel-brand.json` `100%` untouched (`0` changed bytes).

---

## 2. Complete Monorepo Inventory & Canonical Upstream-to-Downstream Pipelines

### 2.1 Full Repository & Starter-Workspace Tree

```text
mehan-studio/
├── .gitignore                              # Root-anchored /extras/, /session-logs/, /_vendor-ref/, /references/, /.ops/, /.cache/, /.mehan-studio/
├── brand.config.json                       # [UPSTREAM] Single source of brandId, @scope, CLI bin names & default port
├── package.json                            # Canonical root scripts (see §2.3)
├── pnpm-workspace.yaml                     # Workspace globs + centralized dependency version catalog
├── tsconfig.base.json                      # Strict shared TypeScript compiler baseline
├── vitest.config.ts                        # Workspace unit, schema, AST, audio & hygiene test runner (30s timeout)
├── playwright.config.ts                    # Desktop (1366x900) & Mobile (375x812) Light/Dark + WebCodecs E2E config
├── AGENTS.md                               # Concise monorepo developer agent charter (<800 tokens)
├── GEMINI.md                               # Pointer mirror to AGENTS.md (locked 1:1 by tests/agents-mirror.test.ts)
├── LICENSE                                 # Commercial Single-Seat Engine License (100% royalty-free creator output rights)
├── THIRD_PARTY_NOTICES.md                  # Static attribution ledger (MIT, Apache-2.0, MPL-2.0, OFL-1.1, CC0, CC-BY-4.0 — never mutated at runtime)
├── README.md                               # Public @alamehan English documentation & collapsible developer drawers
├── README.id.md                            # Public @alamehan Bahasa Indonesia documentation
├── federation.manifest.json                # [GENERATED] Portfolio V5 Pillar #4 federation metadata & DS lock hash
├── assets/
│   ├── readme-header-light.svg             # [GENERATED] Adaptive Light Porcelain SaaS 2.5D banner (embedded WOFF2 fonts)
│   └── readme-header-dark.svg              # [GENERATED] Adaptive Dark Porcelain SaaS 2.5D banner (embedded WOFF2 fonts)
├── docs/
│   ├── MASTER-CHARTER.md                   # Product, market, federation, legal & Optimal Peak charter
│   └── EXECUTION-BLUEPRINT.md              # This implementation blueprint & falsifiable phase contract
├── scripts/
│   ├── sync-ds.ts                          # Syncs from ../mehan-design-system (fallback ../portfolio-v5/design-system); --check verifies committed lock offline
│   ├── check-license-gate.ts               # Automated lockfile, asset & model-weight license firewall
│   ├── build-assets.ts                     # Meshopt normalization + 75 offline Sand3D/everyday .glb + catalog-index.json generator -> packages/assets-core
│   ├── build-readme-banners.ts             # Generates assets/readme-header-{light,dark}.svg from local WOFF2 fonts
│   ├── build-skill-pack.ts                 # Generates GEMINI.md, federation.manifest.json & starter-workspace from skills-src/
│   ├── build-web.ts                        # Builds 100% static GitHub Pages Studio bundle in dist-web/ (`pnpm build:web`)
│   ├── sync-sand3d-vault.ts                # Orchestrates local 12-domain `custom-library/sand3d-vault/` sync & Core Story pre-baking (`pnpm sync:sand3d`)
│   ├── sand3d-local-compiler.py            # Optional workstation stdio helper for Columnar Parquet DNA mirroring & offline vertex-color `.glb` baking
│   ├── pack-release.ts                     # Builds minified dist-only commercial release tarball + standalone bin/mstudio.mjs (0 *.ts, sourcemap: false)
│   └── spikes/                             # Phase-0 runtime verification spikes (U-01 .. U-06)
├── tools/
│   └── asset-foundry/                      # [UPSTREAM] Cleanroom .glb binary foundry (`build-glb-foundry.ts`, `universalStoryFoundry.ts`, `everydayBankExpansionFoundry.ts`, `glbBinaryWriter.ts`, `sand3dDracoNormalizer.ts` & committed offline `external-glb/*.glb`)
├── skills-src/                             # [UPSTREAM] Single-source templates for the 6 progressive agent skills & rules
├── packages/
│   ├── schema/                             # @mehan-studio/schema — Deterministic contracts, codecs & patchers
│   │   ├── schemas/                        # [GENERATED] JSON Schemas (*.schema.json) for IDE & agent validation
│   │   └── src/
│   │       ├── brand.schema.ts             # brand.config.json & channel-brand.json Zod schemas
│   │       ├── word-map.schema.ts          # [[Display|Spoken]] parser, segment merger & word-digest formatter
│   │       ├── time-anchor.ts              # Dual word-relative & sec-absolute anchor resolver (<2ms, 0-word safe)
│   │       ├── physics-spec.schema.ts      # PhysicsBakeSpecV1Schema (upstream input contract for `mstudio bake`)
│   │       ├── take-buffer.ts              # Aligned binary MSTK v1 Float32Array encoder/decoder for takes/*.f32.bin
│   │       ├── style-pack.schema.ts        # Pluggable StylePack manifest & semantic material role schemas
│   │       ├── scene.schema.ts             # SceneDocumentV1Schema + .superRefine() referential & speaker checks
│   │       ├── selection.schema.ts         # Canvas sketch/box annotations (selection.json) & .active-context.json
│   │       ├── scene-patcher.ts            # Optimistic baseSha256 + userLockedPaths conflict-safe patcher
│   │       └── index.ts
│   ├── ui/                                 # @mehan-studio/ui — Vendored Mehan Design System & tactile studio controls
│   │   ├── vendor/                         # Committed design-system.css, WOFF2 fonts & ds-sync.lock.json
│   │   └── src/
│   │       ├── i18n.ts                     # Type-safe EN | ID UI & Guide dictionary helper t(en, id)
│   │       ├── primitives/                 # Button, SplitButton, ChoiceTiles, VisualTile, Segmented, Slider, Tabs, Dialog, Drawer, Collapsible, Popover
│   │       └── index.ts
│   ├── styles/                             # @mehan-studio/styles — Pluggable 1..N Visual Style Registry
│   │   ├── previews/                       # [GENERATED] Deterministic <styleId>.webp preview cards (`mstudio preview-styles`)
│   │   └── src/
│   │       ├── defineStylePack.ts          # StylePack runtime contract & semantic material resolver
│   │       ├── registry.ts                 # Auto-discovers built-in packs + AstGate-verified custom-library/styles/*
│   │       ├── textures/ProceduralSurfaceMaps.ts # Cached 3-octave toroidal surface maps, diagonal pen hatching & 4-stop sky maps
│   │       ├── packs/
│   │       │   ├── cinema-3d/              # Style 1 (Default): 3-octave surface grain, 4-stop sky, 3-point rim, Bokeh DOF, grain
│   │       │   ├── illustrated-2d/         # Style 2: Multi-plane CardShade, diagonal pen hatching, watercolor paper & pen contour
│   │       │   ├── ink-storybook/          # Style 3: Gouache surface blotches, Sobel sepia ink outlines & warm vellum haze
│   │       │   ├── pixel-diorama/          # Style 4: Cutaway tabletop base, HD-2D tilt-shift & pixel quantization pass
│   │       │   └── whitebox-lab/           # Style 5: 10m/1m architectural grid, #ff4d00 joints, cyan glass, clearcoat
│   │       └── index.ts
│   ├── assets-core/                        # @mehan-studio/assets-core — Offline Sand3D (Apache-2.0) + everyday .glb + Motion Bank + CC0 catalog
│   │   ├── catalog-index.json              # [GENERATED] Bounding boxes, semantic sockets & tags for 75 props, 8 costumes, stems & SFX
│   │   ├── glb/                            # [GENERATED] 75 offline Sand3D & articulated everyday .glb prop binaries (0 Mixamo files)
│   │   ├── src/motionBank.ts               # 64 categorized character motion presets + 16 universal object motion formulas + fuzzy bilingual resolver
│   │   └── showcase-audio/                 # Pre-baked Kokoro-82M neural human .wav voiceovers for the ~60s 6-scene Gold Master starter film (`lakeside-to-horizon`)
│   ├── engine/                             # @mehan-studio/engine — Deterministic Vanilla Three.js Stage
│   │   └── src/
│   │       ├── core/StageRuntime.ts        # init(), seek(t)/renderAt(t), resize(), setStyle(), setQuality(), dispose()
│   │       ├── rig/MehanRig.ts             # Clean-room TypeScript IK humanoid v2 (64 presets, stateless 0.22s crossfade, seated layering, blinks, pupil tracking, visemes & overlap)
│   │       ├── fx/StageAtmosphereFx.ts     # Stateless deterministic living air motes, contact shadows & landing dust puffs
│   │       ├── math/AnimationDirectorKinematics.ts # Closed-form ease, key, settle, 3-phase overlap & volume-preserving squash-stretch
│   │       ├── math/ObjectMotionEvaluator.ts # Stateless evaluator for 6 ambient idle loops + 10 beat-triggered physical object action formulas
│   │       ├── world/KitbashCore.ts        # 10 universal 3-plane environments, CSG rooms/trenches & articulated .glb props
│   │       ├── world/generatedGlbBundle.ts # [GENERATED] Isomorphic Base64 bundle of all 75 offline .glb prop binaries (`pnpm build:assets`)
│   │       ├── placement/SocketSolver.ts   # Deterministic ground, surface, hold/gripSocket & manual gizmo transforms
│   │       ├── camera/CameraSolver.ts      # 34 deg lens presets, one-way shot push-in, raycast pull-in & seeded camera breathe
│   │       ├── takes/TakePlayer.ts         # O(1) Float32Array frame slerp/lerp reader + dynamic entity spawner over takes/*.f32.bin
│   │       ├── transitions/ClayDrop.ts     # Volume-preserving stretch-in-air + 3-frame landing squash + damped settle
│   │       ├── hud/CaptionHudLayer.ts      # Kinetic Pill Captions + projected sketch hudOverlays + Safe-Zone layout (9:16, 16:9, 1:1)
│   │       └── sandbox/CustomHost.ts       # Token-isolated host for defineBeat() & defineProp() providing ctx.material(role)
│   ├── pipeline/                           # @mehan-studio/pipeline — $0 Audio, Alignment, Sand3D, Jolt Baker & <50ms Gates
│   │   └── src/
│   │       ├── tts/KokoroPiperNode.ts      # Local ONNX Kokoro-82M q8 & commercial-whitelisted Piper / Sherpa-ONNX VITS voices
│   │       ├── tts/OsDraftTts.ts           # Zero-download <4s OS speech draft (Windows SAPI / macOS say)
│   │       ├── tts/VoiceboxBridge.ts       # Same-origin proxy client + strict CC-BY-NC model blocker
│   │       ├── align/ViterbiAligner.ts     # pronunciation-scoring (EN) + sherpa-onnx WASM (ID/multi) + [[Display|Spoken]] stitcher
│   │       ├── audio/SoundKitSynth.ts      # Frame-accurate FFT/STFT whoosh, impact, riser, shimmer, splash, tick & ambient tone
│   │       ├── audio/AutoSoundDirector.ts  # Zero-config hit-point SFX & ambient tone planner with manual override support
│   │       ├── audio/OfflineMixer.ts       # -14 LUFS EBU R128 normalizer, vocal EQ carving, 0.25s Silence Drop & 3D stereo pan
│   │       ├── sand3d/                     # Pure-TS #usda 1.0 -> .glb compiler, 12-domain Sand3dPackCodec/Sand3dPackVault & Sand3dLocalCompilerBridge
│   │       ├── asset-bank/                 # Isomorphic LocalAssetBank + Node LocalAssetBankFs (`custom-library/asset-bank/` permanent Sand3D pinning)
│   │       ├── showcase/                   # Single ~60s 6-scene Gold Master film (`lakeside-to-horizon`) + 3-mode `assetPolicy` multi-scene Prompt-to-Scene Director
│   │       ├── physics/JoltBaker.ts        # Seeded deterministic jolt-physics WASM baker (physics-spec.json -> takes/*.f32.bin)
│   │       └── lint/                       # MathSafeZoneLinter (<25ms), AstGate (<15ms), RetentionGate (<5ms)
│   ├── studio/                             # @mehan-studio/studio — Local Bilingual 2-Workspace Visual Studio
│   │   ├── src/
│   │   │   ├── store/studioStore.ts        # Zustand store + persisted .history/meta.json + 01..20.json ring + baseSha256 sync
│   │   │   ├── security/studioRpcClient.ts # Reads & removes <meta name="ms-csrf"> into private closure before custom code runs
│   │   │   ├── workers/phonon.worker.ts    # Client-side WebGPU/WASM blixt/phonon (phonon-31m-en) native word-timing worker
│   │   │   ├── audio/                      # WYSIWYG StageAudioPlayer, BeatVoiceStore auto-Kokoro & MicDspProcessor
│   │   │   ├── tabs/                       # StudioTab (Hero Stage + Scene Strip + Story/Stage/Sound Contextual Sheet) & AssetsTab (Unified Paginated 12-Domain Library + 60fps 3D Preview)
│   │   │   ├── viewport/StageCanvas.tsx    # Ultra HD 4x-MSAA / Draft 60fps stage + Orbit Gizmo + Safe-Zone overlay
│   │   │   ├── viewport/AnnotationPad.tsx  # Object click (.active-context.json) + freehand/box sketch -> selection.json
│   │   │   ├── handoff/ByoaiDrawer.tsx     # 1-Click Web-Chat Prompt Builder + 6-Layer JSON Salvage & Repair Importer (§3.5)
│   │   │   ├── timeline/BeatTimeline.tsx   # Canvas keyframe scrubber + aspect-ratio switcher + scene-aware beat pills
│   │   │   └── publish/ProfileGrid.tsx     # 3-column social profile cover simulator for thumbnail candidates
│   │   └── server/
│   │       ├── studioRpcPlugin.ts          # 127.0.0.1 bind, X-Studio-Token, baseSha256 lock, Sand3D API & Kokoro synthesis
│   │       └── agyBridge.ts                # Loopback-guarded Antigravity ConversationService client + context-enriched queue fallback
│   ├── cli/                                # @mehan-studio/cli — `mstudio` (alias `short`) & Streaming Exporter
│   │   └── src/
│   │       ├── commands/                   # init, dev, doctor, catalog, align, bake, patch-scene, lint, score, contact-sheet, preview-styles, render, upgrade
│   │       ├── mcp/mcpServer.ts            # Lightweight stdio MCP server (`mstudio mcp`) including score_episode & poll_studio_jobs
│   │       ├── render/WebCodecsRunner.ts   # OS Chrome/Edge AAC priority + Opus fallback + rational timing + X-Write-Offset sink
│   │       └── qa/                         # Mp4Probe (6 media checks) + VisualAudioScoreGate (12-point 6-Cues scorecard)
│   ├── create-mehan-studio/                # npx create-mehan-studio — Buyer workspace scaffolder & bundle installer
│   │   └── src/index.ts
│   └── sandbox/                            # [PHASE 8 / v1.5] @mehan-studio/sandbox — Playable RAGE Lab & Take Recorder
│       └── src/
│           ├── SandboxRuntime.ts           # 60Hz Jolt wheeled vehicles, hood-vault, active-ragdoll, shatter glass & simDt Bullet-Time
│           ├── RagTunerPanel.tsx           # GTA IV vs GTA V vs Drift handling switcher & live Jolt sliders
│           └── TakeRecorder.ts             # Ring-buffer capturing live gameplay into episodes/<slug>/takes/*.f32.bin
└── templates/
    └── starter-workspace/                  # Buyer workspace scaffolded by `npx create-mehan-studio`
        ├── _gitignore                      # Renamed to `.gitignore` on scaffold (ignores .history/, .cache/, *.part.*, publish-pack/, *.onnx)
        ├── AGENTS.md                       # Concise root buyer-workspace agent router (<500 tokens)
        ├── mcp_config.json                 # Registers `mstudio mcp` stdio server natively in Google Antigravity
        ├── channel-brand.json              # Default styleId ("cinema-3d"), caption theme, safe-zone & narrator voice
        ├── custom-library/
        │   ├── asset-bank/                 # User-pinned Sand3D `.glb` binaries & `bank-manifest.json` (preserved across `mstudio upgrade`)
        │   ├── props/                      # Reusable user defineProp() modules (compiled through AstGate)
        │   └── styles/                     # Drop-in user or expansion StylePack folders (compiled through AstGate)
        ├── episodes/
        │   ├── AGENTS.md                   # Directory-scoped Antigravity rules (<24 KB) active only inside episodes/
        │   └── lakeside-to-horizon/        # Complete ~60s 6-Scene 16:9 Gold Master Starter Film (`s01..s06`, pre-baked Kokoro-82M .wav audio + word-map.json)
        └── .agents/
            ├── rules/                      # trigger: model_decision rules (scene-schema-guard.md, sandbox-ast-guard.md)
            └── skills/                     # 6 progressive skills (mstudio-router, ideate, voice, stage, custom-fx, qa-export)
```

### 2.2 Canonical Upstream-to-Downstream Pipelines (`Zero Raw Bypass` — Law 8)

| Upstream Source of Truth | Official Generator Command | Generated Downstream Output *(Never Hand-Edit)* | Automated Drift-Lock Test |
|---|---|---|---|
| `AGENTS.md` | `pnpm build:skills` | `GEMINI.md` (monorepo mirror) | `tests/agents-mirror.test.ts` |
| `../mehan-design-system` *(fallback `../portfolio-v5/design-system`)* | `pnpm sync:ds` (`--check` offline) | `packages/ui/vendor/{design-system.css,fonts/*,ds-sync.lock.json}` | `packages/ui/tests/ds-lock.test.ts` |
| `brand.config.json` + `skills-src/**` | `pnpm build:skills` | `templates/starter-workspace/{AGENTS.md,episodes/AGENTS.md,mcp_config.json,.agents/**}` | `packages/cli/tests/skills-hygiene.test.ts` |
| `packages/schema/src/*.schema.ts` | `pnpm --filter @mehan-studio/schema build` | `packages/schema/schemas/*.schema.json` + `packages/schema/dist/*` | `packages/schema/tests/json-schema-parity.test.ts` |
| `packages/assets-core` + `tools/asset-foundry/*` *(commits normalized `external-glb/*.glb` offline; optionally refreshes from git-ignored `extras/_vendor-ref/sand3d-main/` when present)* | `pnpm build:assets` | `packages/assets-core/{catalog-index.json,glb/*.glb}` + `packages/engine/src/world/generatedGlbBundle.ts` | `packages/assets-core/tests/catalog-drift.test.ts` |
| `packages/styles/src/packs/*` | `pnpm mstudio preview-styles` | `packages/styles/previews/<styleId>.webp` | `packages/styles/tests/style-registry.test.ts` |
| `packages/ui/vendor/fonts/*` | `pnpm build:banners` | `assets/readme-header-{light,dark}.svg` | `tests/e2e/phase6-starter-boot-and-lifecycle.spec.ts` |
| `episodes/<slug>/script.md` + audio | `mstudio align <slug>` | `episodes/<slug>/{word-map.json,word-digest.txt}` | `MathSafeZoneLinter` (`ANCHOR_SYNC`) |
| `episodes/<slug>/physics-spec.json` *(or `v1.5` Sandbox)* | `mstudio bake <slug>` *(or `[V] Record Take`)* | `episodes/<slug>/takes/<id>.f32.bin` | `packages/pipeline/tests/phase3-audio-and-jolt.test.ts` |
| `{episodes/<slug>/{beats,props},custom-library/{props,styles}}/**/*.ts` | `studioRpcPlugin` (`AstGate` $\rightarrow$ `esbuild`) | `.cache/compiled/**/*.mjs` | `packages/pipeline/tests/ast-gate.test.ts` |
| `packages/*` (`dist/` + `templates/starter-workspace`) | `pnpm pack:release` | `release/mehan-studio-bundle-v<X.Y.Z>.tgz` (`0` `src/`) | `packages/cli/tests/release-hygiene.test.ts` |

### 2.3 Canonical Root `package.json` Scripts
- `pnpm sync:ds` / `pnpm sync:ds --check` — Refreshes vendor CSS/fonts when sibling `mehan-design-system` is mounted; `--check` verifies committed `packages/ui/vendor/*` purely against `ds-sync.lock.json` so standalone clones/CI pass offline.
- `pnpm spike:all` — Executes Phase-0 runtime spikes `U-01..U-06` and writes `.ops/spike-report.json`.
- `pnpm build:assets` — Normalizes procedural/`CC0` catalogs into `packages/assets-core/catalog-index.json`.
- `pnpm build:skills` — Synchronizes `GEMINI.md` and compiles `templates/starter-workspace/.agents/**`, `AGENTS.md`, `episodes/AGENTS.md`, and `mcp_config.json` from `brand.config.json` + `skills-src/`.
- `pnpm dev` / `pnpm mstudio` — Launches the local `127.0.0.1` 2-workspace Studio UI or executes `mstudio` CLI subcommands directly.
- `pnpm build:banners` — Generates `assets/readme-header-{light,dark}.svg` from local vendored WOFF2 fonts.
- `pnpm sync:sand3d` — Syncs or offline-bakes `custom-library/sand3d-vault/` (`--starter`, `--full`, `--bake-only`).
- `pnpm build` — Builds all `@mehan-studio/*` workspace packages in topological order and runs `build:assets` + `build:skills`.
- `pnpm build:web` — Builds the pure static serverless Studio bundle in `dist-web/`.
- `pnpm typecheck` — Runs `tsc --noEmit` across every package and test suite.
- `pnpm check:licenses` — Audits `pnpm-lock.yaml`, `packages/assets-core`, and voice registries against the §6.2 blacklist.
- `pnpm test` (`vitest run`) & `pnpm test:e2e` (`playwright test`) — Executes unit/drift-lock and real-browser E2E/WebCodecs suites.
- `pnpm mstudio score <slug>` — Runs the 12-point 6-Cues visual, motion, `-14 LUFS` loudness, and `<= 1.5`-frame hit-point audio QA scorecard.
- `pnpm pack:release` — Produces the commercial source-free distribution bundle in `release/`.

---

## 3. Core Schemas, Binary Layouts & Runtime Contracts

### 3.1 `SceneDocumentV1Schema` (`packages/schema/src/scene.schema.ts`)

```typescript
import { z } from "zod";

// Supports both word-relative narrative cues and exact second-based timestamps (for 0-word beats & simulation_take)
export const TimeAnchorSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("word"),
    beatId: z.string().regex(/^b\d{2,3}$/),
    wordIndex: z.number().int().min(0),
    wordToken: z.string().min(1).optional(), // Self-heals ±2 index shifts when scripts are edited
    offsetSec: z.number().min(-5).max(30).default(0),
  }),
  z.object({
    kind: z.literal("sec"),
    sec: z.number().min(0).max(180),
  }),
]);

export const SemanticPlacementSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("ground"), x: z.number(), z: z.number(), yawDeg: z.number().default(0) }),
  z.object({
    mode: z.literal("surface"),
    targetId: z.string().min(1),
    socket: z.string().min(1).optional(),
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
  shakePreset: z.enum(["none", "handheld_subtle", "tense_pulse", "impact"]).default("handheld_subtle"),
});

// Pure 1-line pointer; fps & entity descriptors live canonically inside the MSTK binary header (§3.2)
export const BakedTrackRefSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  binPath: z.string().regex(/^takes\/[a-z0-9-]+\.f32\.bin$/),
  startAt: TimeAnchorSchema,
});

export const ActorWalkTargetSchema = z.object({
  x: z.number(),
  z: z.number(),
  yawDeg: z.number().optional(),
});

export const ActorStageBlockSchema = z.object({
  actorId: z.string().regex(/^[a-z0-9-]+$/),
  placement: SemanticPlacementSchema,
  walkTo: ActorWalkTargetSchema.optional(),
  visible: z.boolean().default(true),
});

export const StorySceneActSchema = z.object({
  id: z.string().regex(/^s\d{2,3}$/),
  title: z.string().min(1).max(120),
  transition: z.enum(["cut", "crossfade", "whip_pan", "flash_cut"]).default("cut"),
  environment: EnvironmentSpecSchema,
  castPlacements: z.array(ActorStageBlockSchema).default([]),
  props: z.array(PropSpecSchema).default([]),
});

export const SceneDocumentV1Schema = z
  .object({
    schemaVersion: z.literal(1),
    episodeSlug: z.string().regex(/^[a-z0-9-]+$/),
    title: z.string().min(1).max(140).optional(),
    episodeLang: z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/).default("en"), // BCP-47 e.g. "en", "id"
    storyGenre: z.enum(["factual", "fiction", "promo", "simulation_take"]).default("factual"),
    canvasFormat: z.enum(["9:16", "16:9", "1:1"]).default("9:16"),
    durationMode: z.enum(["test8s", "short15s", "standard"]).default("standard"),
    maxDurationSec: z.number().positive().max(180).default(90),
    styleId: z.string().regex(/^[a-z0-9-]+$/).default("cinema-3d"),
    assetPolicy: z.enum(["local_only", "smart_hybrid", "custom_code"]).optional(),
    styleParams: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
    seed: z.number().int(),
    introTransition: z.enum(["none", "clay_drop"]).default("none"),
    loopBridge: z.enum(["none", "whip_pan", "match_cut"]).default("whip_pan"),
    sources: z.array(z.object({ claim: z.string(), title: z.string(), urlOrCitation: z.string() })).default([]),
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
    cast: z.array(
      z.object({
        id: z.string().regex(/^[a-z0-9-]+$/),
        displayName: z.string().min(1).max(60).optional(),
        rigStyle: z.enum(["stickman", "mannequin"]).default("stickman"),
        accessory: z.enum(["none", "glasses", "cap", "tie", "headband", "hardhat"]).default("none"),
        accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
        costumeId: z.string(),
        bodyBuild: z.enum(["slim", "regular", "stocky"]).default("regular"),
        voiceProfileId: z.string().optional(),
        initialPlacement: SemanticPlacementSchema,
      }),
    ),
    scenes: z.array(StorySceneActSchema).default([]),
    props: z.array(
      z.object({
        id: z.string().regex(/^[a-z0-9-]+$/),
        source: z.discriminatedUnion("type", [
          z.object({ type: z.literal("catalog"), assetId: z.string().min(1) }),
          z.object({ type: z.literal("parametric"), modulePath: z.string().regex(/^(props|custom-props)\/[a-z0-9-]+\.ts$/) }),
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
        idleMotion: z
          .enum(["none", "float_hover", "gentle_bob", "spin_turntable", "pendulum_sway", "breathe_pulse"])
          .optional(),
      }),
    ),
    bakedTracks: z.array(BakedTrackRefSchema).default([]),
    beats: z.array(
      z.object({
        id: z.string().regex(/^b\d{2,3}$/),
        sceneId: z.string().regex(/^s\d{2,3}$/).optional(),
        speaker: z.string().regex(/^(narrator|actor:[a-z0-9-]+)$/),
        rawScript: z.string(),
        recordedAudioPath: z.string().regex(/^audio\/[a-z0-9-]+\.(opus|wav)$/).optional(), // MicDspProcessor output
        fallbackDurationSec: z.number().positive().max(60).optional(), // Used when rawScript has 0 spoken words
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
            kind: z.enum([
              "year_stamp",
              "formula_card",
              "metric_callout",
              "pointer_arrow",
              "sketch_circle",
              "highlight_box",
            ]),
            content: z.string(),
            targetId: z.string().optional(),
          }),
        ),
        propActions: z
          .array(
            z
              .object({
                at: TimeAnchorSchema,
                propId: z.string().min(1),
                joint: z.string().min(1).optional(),
                target: z.number().optional(),
                motion: z
                  .enum([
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
                  ])
                  .optional(),
                durationSec: z.number().positive().default(0.6),
              })
              .refine(
                (act) =>
                  act.motion !== undefined ||
                  (act.joint !== undefined && typeof act.target === "number" && Number.isFinite(act.target)),
              ),
          )
          .default([]),
        stageTitle: z.string().max(120).optional(),
        sfxCues: z.array(
          z.object({
            at: TimeAnchorSchema,
            sfxId: z.string(),
            gainDb: z.number().min(-24).max(6).default(0),
          }),
        ),
        sfxMode: z.enum(["auto", "manual", "muted"]).optional(),
        silenceDropBeforeWordIndex: z.number().int().min(0).optional(),
        customBeatModule: z.string().regex(/^beats\/[a-z0-9-]+\.ts$/).optional(),
      }),
    ),
    cameraTrack: z.array(CameraKeyframeSchema).min(1),
    music: z.object({
      stemPackId: z.string(),
      climaxAt: TimeAnchorSchema.optional(),
      autoSfx: z.boolean().optional(),
      ambientTone: z.enum(["auto", "room", "wind", "night", "none"]).optional(),
    }),
    userLockedPaths: z.array(z.string()).default([]),
  })
  .superRefine((doc, ctx) => {
    if (doc.storyGenre !== "simulation_take" && doc.beats.length === 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["beats"], message: "Narrative episodes require >= 1 beat." });
    }
    const castIds = new Set(doc.cast.map((c) => c.id));
    const propIds = new Set(doc.props.map((p) => p.id));
    const beatIds = new Set(doc.beats.map((b) => b.id));
    for (const beat of doc.beats) {
      if (beat.speaker.startsWith("actor:")) {
        const actorId = beat.speaker.slice("actor:".length);
        if (!castIds.has(actorId)) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["beats"], message: `Unknown speaker actor:${actorId}` });
        }
      }
    }
    for (const cam of doc.cameraTrack) {
      if (cam.at.kind === "word" && !beatIds.has(cam.at.beatId)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["cameraTrack"], message: `Unknown beatId ${cam.at.beatId}` });
      }
      if (cam.framing.kind === "preset" && !castIds.has(cam.framing.subjectId) && !propIds.has(cam.framing.subjectId)) {
        // Note: dynamic simulation entities inside bakedTracks are validated by MathSafeZoneLinter after header load
      }
    }
  });
```

### 3.2 `PhysicsBakeSpecV1Schema` & Aligned Binary `MSTK` `TakeBuffer` (`takes/*.f32.bin`)
1. **`episodes/<slug>/physics-spec.json` (`physics-spec.schema.ts`):** Defines `{ schemaVersion: 1, trackId, seed, fps: 60, durationSec, bodies: Array<{ id, kind: "prop" | "glass_pane" | "vehicle" | "ragdoll", archetypeId, mass, initialTransform }>, impulses: Array<{ atSec, targetId, impulseVec3, pointVec3? }> }` consumed by `mstudio bake <slug>`.
2. **Binary `MSTK` v1 Layout (Shared `1:1` by `v1.0` `JoltBaker` & `v1.5` `Sandbox Lab` `TakeRecorder`):**
   - **Bytes `0..3`:** ASCII magic `"MSTK"` (`0x4D 0x53 0x54 0x4B`).
   - **Bytes `4..7`:** `uint32` little-endian `version = 1`.
   - **Bytes `8..11`:** `uint32` `fps` (e.g. `60`).
   - **Bytes `12..15`:** `uint32` `frameCount`.
   - **Bytes `16..19`:** `uint32` `entityCount`.
   - **Bytes `20..23`:** `uint32` `rawHeaderUtf8ByteLength` (`rawLen`; unpadded byte length of the UTF-8 JSON header).
   - **Bytes `24 .. 24 + paddedLen - 1`** where `paddedLen = (rawLen + 3) & ~3`: UTF-8 JSON object `{ entities: Array<{ id: string, kind: "prop" | "vehicle" | "ragdoll_bone" | "glass_shard", archetypeId: string, colorHex?: number, dimensions?: [number, number, number] }> }` padded strictly with `0x20` ASCII spaces (`JSON.parse` decodes `slice(24, 24 + rawLen)`). Including `entities[]` allows `TakePlayer` to spawn dynamic `Sandbox Lab` vehicles, ragdoll limbs, and Voronoi glass shards directly in `Film Studio` without bloating `scene.json`!
   - **Payload (`Float32Array` starting at byte `24 + paddedLen`):** `frameCount * entityCount * 7` little-endian `float32` values (`[px, py, pz, qx, qy, qz, qw]`). Decoders **must** normalize unaligned Node `Buffer` slabs via `const aligned = u8.byteOffset % 4 === 0 ? u8.buffer : u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength)` before constructing `Float32Array`.

### 3.3 Pluggable `defineStylePack()`, Semantic `ctx.material(role)` & Hardened `AstGate`
- **Semantic Roles:** `"metal" | "glass" | "liquid" | "wood" | "fabric" | "stone" | "paper" | "skin" | "emissive"`.
- **`AstGate` Security & Determinism Rules (Applied to BOTH `episodes/**/{beats,props}/*.ts` AND `custom-library/{props,styles}/**/*.ts`):**
  1. **Strict Import Allowlist:** Only `@mehan-studio/sdk-sandbox` and approved pure `three` math/geometry constructors may be imported (`0` dynamic `import()`, `fetch`, `XMLHttpRequest`, `WebSocket`, `Worker`).
  2. **Anti-Sandbox-Escape & Pure `renderAt(t)`:** Rejects `Math.random`, `Date.now`, `performance.now`, timers, `eval`, `Function`, `.constructor` member access, non-numeric computed property access (`obj[strVar]`), global `window`/`document`/`globalThis` identifiers, mutable module-scope `let`/`var` bindings (which corrupt out-of-order scrubbing), and unannotated `new THREE.Mesh*Material`.
  3. **Token Isolation (`studioRpcClient.ts`):** `X-Studio-Token` is read once at boot from `<meta name="ms-csrf">` into a module-private `const` closure and the `<meta>` element is immediately removed from the DOM before any episode or custom module loads.

### 3.4 Dual-Token `[[Display|Spoken]]`, Zero-Word Safe Anchors & Language-Aware Captions
- **`mapSpokenToDisplaySegments()`:** Merges spoken word spans inside `[[HCl : HNO3|hydrochloric and nitric acid]]` into **one `WordTimingUnit[i]`**, preserving `1:1` `wordIndex` parity across captions, `<400`-token `word-digest.txt`, and `TimeAnchorSchema`.
- **Zero-Word Safe `resolveTimeAnchor()`:** If a `kind: "word"` anchor references a silent beat (`words.length === 0`), it resolves deterministically to `beat.startSec + anchor.offsetSec` with `Warn: EMPTY_BEAT_ANCHOR` instead of indexing `-1`.
- **Pixel-Width Safe-Zone Caption Grouping:** Dynamically groups `1..4` `WordTimingUnit`s so each rendered pill fits inside `safeZoneInnerWidthPx` (`<= 2` lines, `0 px` overlap with platform UI exclusion polygons across `9:16`, `16:9`, and `1:1`).

### 3.5 Local Studio RPC Concurrency, 6-Layer BYOAI Drawer, Rational WebCodecs & Official Antigravity Bridge
1. **Optimistic Concurrency & Persisted Undo Ring (`studioRpcPlugin.ts` + `scene-patcher.ts`):** Every write/patch supplies optional `baseSha256` (rejecting stale concurrent edits with `HTTP 409 Conflict` so simultaneous gizmo drags and CLI/MCP patches never silently clobber each other) and updates `.history/meta.json` (`{ cursor, count }`) alongside `.history/01..20.json` so Undo/Redo survives server restarts.
2. **6-Layer BYOAI JSON Salvage & Repair Contract (`ByoaiDrawer.tsx`):**
   - *Layer 1:* Unwraps `3+` backtick/tilde code fences and strips surrounding conversational chat prose.
   - *Layer 2:* Prompts mandate curly quotes (`“…”`) or `'…'` inside strings; parser normalizes stray unescaped inner quotes safely.
   - *Layer 3:* Repairs trailing commas and truncated batch tails without silent semantic invention.
   - *Layer 4:* Validates per-beat/prop slices via Zod, salvaging valid beats while isolating malformed entries.
   - *Layer 5:* Enforces `userLockedPaths` protection identically to CLI `patch-scene`.
   - *Layer 6:* Generates a 1-click line-numbered repair prompt for any rejected slice.
3. **Random-Access Rational WebCodecs Pipeline (`WebCodecsRunner.ts`):**
   - **Zero-`LGPL` Codec Selection:** Probes installed OS `chrome` $\rightarrow$ `msedge` first (`H.264 + native OS AAC` in `.mp4`); on bare open-source Chromium lacking patented AAC, automatically encodes **royalty-free native WebCodecs `Opus`** (`.mp4` / `.webm`, natively accepted by YouTube Shorts, TikTok, and Reels with `0` `LGPL` FFmpeg WASM).
   - **Random-Access Streaming Sink (`/__render/chunk`):** Because `Mediabunny` `StreamTarget` emits `(chunk: Uint8Array, position: number)` writes and seeks backward during `finalize()` to patch ISO BMFF `moov`/`mdat` headers, each `POST /__render/chunk` sends `X-Render-Id: <uuid>` and `X-Write-Offset: <uint64>`, writing via `await fileHandle.write(chunk, 0, chunk.byteLength, offset)` into `.cache/renders/<renderId>.part.mp4` (`RAM <600 MB`) before `Mp4Probe` validation and atomic `fs.rename` to `publish-pack/`.
   - **Rational Frame Clock & Backpressure:** Computes `timeSec = f / fps` and `timestampUs = Math.round((f * 1_000_000) / fps)` locked to `totalFrames = Math.ceil((mixedPcmFrames / sampleRate) * fps)`, and awaits `canvasSource.add(f / fps, 1 / fps)` backpressure on every frame.
4. **Official Google Antigravity Integration (`agyBridge.ts` + `mstudio mcp`):**
   - Calls `POST http://$ANTIGRAVITY_LS_ADDRESS/product.v1.ConversationService/CreateConversation` & `GetConversation` when launched inside Antigravity, registers `mstudio mcp` in `mcp_config.json`, and scopes workspace rules via `AGENTS.md` + `episodes/AGENTS.md` (`<24 KB`) + `.agents/rules/*.md` (`trigger: model_decision`).

---

## 4. Edge-Case, OS Portability & Compliance Matrix (`1..16`)

| # | Edge-Case Scenario | Unmitigated Failure Mode | Locked Mechanical Guardrail |
|---|---|---|---|
| **1** | Dual token `[[HCl : HNO3\|hydrochloric and nitric acid]]` in script | 4 spoken words shift every subsequent `word[i]` anchor | `mapSpokenToDisplaySegments()` collapses all spoken tokens inside `[[...]]` into 1 `WordTimingUnit[i]` |
| **2** | Script shortened or beat has `0` words (`simulation_take` / silent beat) | `undefined` index (`-1`) crash or `>10s` anchor limit | `TimeAnchorSchema` supports `{ kind: "sec" }` (`0..180s`) and `0`-word fallback `beat.startSec + offsetSec` |
| **3** | Simultaneous Studio mouse gizmo drag and CLI/MCP `patch-scene` | Race condition clobbers unlocked `scene.json` fields | `baseSha256` optimistic concurrency check (`HTTP 409`) + `userLockedPaths` refusal |
| **4** | Narrator voiceover plays while 2 actors stand in frame | All actors' jaws flap comically to narrator voice | Zod enforces `^(narrator\|actor:[a-z0-9-]+)$`; `MehanRig` gates RMS strictly to matching actor |
| **5** | `10s` glass/debris physics bake or `v1.5` vehicle/ragdoll stunt take | `scene.json` swells to `2.5 MB` (`~700k` tokens) or unaligned `Buffer` crashes `Float32Array` | `MSTK` v1 binary `.f32.bin` stores `entities[]` + aligned `Float32Array`; `scene.json` keeps 3-field `BakedTrackRef` |
| **6** | User switches `styleId` on an episode containing custom `props/*.ts` | Custom prop stays shiny PBR inside Ink or Pixel world | `defineProp()` enforces `ctx.material(role)`; `AstGate` blocks unannotated raw `THREE.Mesh*Material` |
| **7** | Malicious/buggy code in `episodes/` or `custom-library/{props,styles}/` | Reads `X-Studio-Token` via `window` or mutates module-scope `let` | `<meta name="ms-csrf">` self-deletes into closure at boot; `AstGate` covers `custom-library/**` & bans mutable globals |
| **8** | Fiction, promo, or `simulation_take` has `0` academic URLs or exceeds mode budget | Zod crash on `sources` or runaway `>180s` video | `RetentionGate` requires `>=2` sources only on `"factual"` and enforces `test8s`/`short15s`/`<=180s` duration caps |
| **9** | Long agglutinative Bahasa Indonesia words in `9:16` captions | Blind `22`-char English cap splits 2-word phrases or hits Shorts buttons | `CaptionHudLayer` & `MathSafeZoneLinter` measure actual pixel bounds against `safeZoneInnerWidthPx` |
| **10** | Bundled Playwright Chromium lacks patented AAC `AudioEncoder` | MP4 export fails, outputs silent audio, or drags in `LGPL-2.1` FFmpeg | Probes OS `chrome`/`msedge` hardware AAC first; falls back to royalty-free native WebCodecs `Opus` (`0` `LGPL`) |
| **11** | `Mediabunny` `StreamTarget` seeks backward to patch MP4 `moov` header | Sequential append produces unplayable corrupt MP4 | `/__render/chunk` honors `X-Render-Id` + `X-Write-Offset` via `fileHandle.write(..., offset)` |
| **12** | `180s` (`10,800`-frame) export accumulates float `dt` without backpressure | `720ms` A/V drift + GPU `VideoFrame` OOM crash | Rational `f / fps` & `Math.round((f * 1e6) / fps)` math + mandatory `await canvasSource.add()` per frame |
| **13** | Headless Chromium on Windows laptop falls back to CPU SwiftShader | 60s export slows from `~1 min` to `>15 min` | `mstudio doctor` & runner inject `--use-angle=d3d11` (Win) / `--use-angle=metal` (macOS) & verify renderer string |
| **14** | Standalone repo clone or CI runs `pnpm sync:ds --check` without sibling repos | Hard failure looking for `../mehan-design-system` | `--check` validates committed `packages/ui/vendor/*` purely against local `ds-sync.lock.json` |
| **15** | User selects `CC-BY-NC` voice (`OmniVoice` / `phonon-40m`) or Mixamo `.glb` | Copyright/license breach upon YouTube monetization or product sale | `check-license-gate.ts` & `VoiceboxBridge` enforce strict `MIT`/`Apache-2.0`/`CC0`/`CC-BY-4.0` commercial allowlists |
| **16** | Buyer initializes Git in starter workspace or runs `mstudio upgrade` | `.history/`/`*.onnx` tracked in Git or `episodes/` overwritten | `_gitignore` renames to `.gitignore` on `init`; `upgrade` updates only `.mehan-studio/packages/` & `.agents/` |

---

## 5. Phase-0 Runtime Verification Spikes (`U-01 .. U-06` — Verified)

All 6 runtime assumptions have been empirically verified via `pnpm spike:all` (`scripts/spikes/run-all-spikes.ts` $\rightarrow$ `.ops/spike-report.json`):

1. **`[VERIFIED: U-01 — PASS]` Vite `COOP/COEP` + `SharedArrayBuffer` Worker + WebGPU + Same-Origin Proxy:**
   - *Spike:* `scripts/spikes/spike-u01-phonon-coep.ts` — Confirmed `crossOriginIsolated === true`, `SharedArrayBuffer` zero-copy Worker roundtrip, `navigator.gpu` availability, and `/__studio/api/voicebox/health` (`HTTP 200`) same-origin proxying.
   - *Fallback:* Automatic multi-threaded/single-thread WASM Worker when WebGPU is absent on guest machines.
2. **`[VERIFIED: U-02 — PASS]` Upstream Model-Card Licenses for `Voicebox` & Local TTS Engines:**
   - *Spike:* `scripts/spikes/spike-u02-voicebox-licenses.ts` + `scripts/check-license-gate.ts`.
   - *Enforced Policy:* Commercial mode whitelists strictly `gradium/phonon-31m-en` (`Apache-2.0`), `hexgrad/Kokoro-82M` (`Apache-2.0`), `Qwen/Qwen3-TTS` (`Apache-2.0`), and `ResembleAI/chatterbox` (`MIT`), automatically blocking `phonon-40m-*` (`CC-BY-NC`), `OmniVoice` (`CC-BY-NC`), and unverified `LuxTTS` / `HumeAI TADA`.
3. **`[VERIFIED: U-03 — PASS]` OS `chrome`/`msedge` Hardware H.264 + AAC vs. Bare Chromium `Opus` + Random-Access `StreamTarget`:**
   - *Spike:* `scripts/spikes/spike-u03-webcodecs-soak.ts` — Confirmed OS `chrome` D3D11 hardware H.264 (`avc`) + native OS `aac` + native WebCodecs `opus`, empirically observed `Mediabunny` `StreamTarget` executing backward `X-Write-Offset` seeks to patch ISO BMFF `moov` headers, and demuxed the resulting MP4 in Node (`8.0ms` A/V delta, `9.6 MB` JS heap).
   - *Fallback:* Royalty-free WebCodecs `Opus` on bare Chromium + periodic `renderer.renderLists.dispose()` every `300` frames.
4. **`[VERIFIED: U-04 — PASS_WITH_FALLBACK]` Bahasa Indonesia Commercial Voice Audit & Bilingual Alignment Precision:**
   - *Spike:* `scripts/spikes/spike-u04-multilang-tts-align.ts` — Confirmed upstream `Piper` `id_ID-news_tts-medium` carries `CC-BY-NC-4.0` (blocked automatically in commercial mode) and verified `<= 15ms` max boundary drift across English and agglutinative Bahasa Indonesia scripts with `[[Display|Spoken]]` stitching.
   - *Enforced Workflow:* Commercial Bahasa Indonesia voiceovers route cleanly through `Voicebox` (`Qwen3-TTS` / `Chatterbox Multilingual`), `MicDspProcessor`, and `OsDraftTts`.
5. **`[VERIFIED: U-05 — PASS]` Live Antigravity `ConversationService`, `mcp_config.json` & `<1,500`-Token Footprint:**
   - *Spike:* `scripts/spikes/spike-u05-agy-integration.ts` — Confirmed live HTTP reachability of `ConversationService` via `ANTIGRAVITY_LS_ADDRESS` and measured starter-workspace idle context at `2,189` bytes (`~548` tokens, well under the `1,500`-token budget).
   - *Fallback:* File-backed `.studio-job-queue.json` + 1-click CLI command & BYOAI Drawer when run outside Antigravity.
6. **`[VERIFIED: U-06 — PASS]` Bitwise Cross-Process Determinism of `jolt-physics/wasm-compat` & WebIDL Ownership Rule:**
   - *Spike:* `scripts/spikes/spike-u06-jolt-determinism.ts` (`jolt-bake-worker.ts`) — Two cold Node processes stepped 20 rigid bodies for 180 frames (`1/60s`, `mMaxWorkerThreads = 0`) and emitted byte-identical `MSTK` `.f32.bin` files (`dd228cfb1a4c8377...`).
   - *Binding WebIDL Ownership Invariant (Caught by `U-06`):* `bodyInterface.CreateAndAddBody(...)` returns an Emscripten WebIDL shared static `[Value]` `BodyID` slot; callers **must** clone every stored `BodyID` via `new Jolt.BodyID(rawId.GetIndexAndSequenceNumber())` (and reuse pre-allocated `outPos`/`outRot` via `GetPositionAndRotation(bid, outPos, outRot)`) to prevent pointer aliasing and `DestroyBody` double-free crashes.

---

## 6. Phased Execution Checklist & Falsifiable Test Gates (`Phase 0 .. Phase 8`)

Every phase holds equal engineering rigor; **no phase advances until its falsifiable automated tests exit `0`**.

### Phase 0 · Monorepo Scaffold, Offline-Safe Mehan DS Lock, License Firewall & Spikes `U-01..U-06`
- **Deliverables:** `package.json` (`§2.3`), `pnpm-workspace.yaml` (single `three >=0.179.0` catalog), `tsconfig.base.json`, `brand.config.json`, `AGENTS.md` + `GEMINI.md` (+ parity test), `THIRD_PARTY_NOTICES.md`, `scripts/sync-ds.ts` (`@mehan-studio/ui` vendor lock), `scripts/check-license-gate.ts`, and spike runners `U-01..U-06`.
- **Falsifiable Gate:** `pnpm check:licenses` exits `1` when injected with simulated `AGPL-3.0`, `GPL-3.0`, `LGPL-2.1`, `CC-BY-NC`, or `Xbot.glb` fixtures and exits `0` on the clean workspace; `pnpm sync:ds --check` passes even with sibling repos unmounted; spikes write measured receipts to `.ops/spike-report.json`.

### Phase 1 · `@mehan-studio/schema`, Aligned `MSTK` `TakeBuffer` & `<50ms` Zero-Token Gates
- **Deliverables:** Complete Zod schemas (`§3.1`–`§3.2`, incl. `PhysicsBakeSpecV1Schema` & `.superRefine()`), `[[Display|Spoken]]` parser & segment stitcher, dual `word`/`sec` `resolveTimeAnchor()` (`<2ms`, `0`-word safe), aligned `MSTK` v1 `TakeBuffer` encoder/decoder, `scene-patcher.ts` (`baseSha256` + `userLockedPaths`), hardened allowlist `AstGate`, and `RetentionGate`.
- **Falsifiable Gate (`Vitest`):**
  1. `[[HCl : HNO3|hydrochloric and nitric acid]]` yields `1` `WordTimingUnit` spanning 4 spoken words with `0` index drift; `0`-word beats and `kind: "sec"` (`0..180s`) resolve cleanly with `0` `NaN`s in `<2ms` (`>=1x` warm-up).
  2. Encoding & decoding `600` frames × `32` mixed entities (`prop`, `vehicle`, `ragdoll_bone`, `glass_shard`) from an intentionally unaligned `Buffer.subarray(1)` round-trips within `<1e-6` precision in `<3ms` with `0` `RangeError`s.
  3. `AstGate` rejects `Math.random()`, `Date.now()`, `obj[dynamicKey]`, `.constructor`, mutable module-scope `let`, and unannotated `new THREE.MeshStandardMaterial()`, while passing pure `ctx.material("glass")` modules across both `episodes/` and `custom-library/`.
  4. `scene-patcher` rejects stale `baseSha256` (`ConflictError`) and refuses mutations on `userLockedPaths` without `--unlock`; `RetentionGate` enforces `>=2` sources on `"factual"` and `<=180s` duration caps.

### Phase 2 · `@mehan-studio/styles` (`1..N` Registry) & `@mehan-studio/engine` (`renderAt(t)`)
- **Deliverables:** `defineStylePack()` + 5 built-in StylePacks (`cinema-3d`, `illustrated-2d`, `ink-storybook`, `pixel-diorama`, `whitebox-lab`), stylized 3D Stickman + `MehanRig` v2 (`64` presets, stateless `0.22s` crossfade, seated `"seat"` sockets & upper-body layering, `walkTo` locomotion, blinks/pupil tracking/visemes/overlap + speaker-gated `Life-Rig` RMS), `ObjectMotionEvaluator` (`16` universal object motion formulas), multi-scene `StageRuntime` (`actStages`), `StageAtmosphereFx`, `KitbashCore` (10 universal 3-plane worlds, `three-bvh-csg`, `ez-tree`, vehicles, Voronoi `BreakableGlass`, `75` offline `Sand3D` & articulated everyday `.glb` props), `SocketSolver`, `CameraSolver`, `TakePlayer` (spawning `MSTK` dynamic entities), `ClayDrop`, `CaptionHudLayer` (`9:16`, `16:9`, `1:1` pixel-fit + projected `hudOverlays`), token-isolated `CustomHost`, and `MathSafeZoneLinter`.
- **Falsifiable Gate (`Vitest` + `Playwright`):**
  1. **Out-of-Order Pixel Determinism:** Calling `renderAt(4.50)` $\rightarrow$ `renderAt(16.80)` $\rightarrow$ `renderAt(4.50)` produces `100%` byte-identical canvas SHA-256 hashes across all 5 `StylePack`s and a `defineProp` + `defineBeat` + `TakePlayer` scene.
  2. **Hot Style Swap & Memory Proof:** Switching `styleId` across all 5 packs updates `ctx.material(role)` meshes with `0` leaked WebGL geometries/programs (`renderer.info.memory` assertion).
  3. `MathSafeZoneLinter` flags simulated floating props, wall-occluded faces, and long Indonesian captions overflowing the `9:16` right-rail exclusion zone.

### Phase 3 · `@mehan-studio/pipeline`: `$0` Multi-Path Audio, Aligner, `Sand3D`, `JoltBaker` & `-14 LUFS` Mixer
- **Deliverables:** `Phonon` WebGPU worker integration, `KokoroPiperNode`, `OsDraftTts`, `VoiceboxBridge`, `ViterbiAligner` (`pronunciation-scoring` EN + `sherpa-onnx` WASM ID), `SoundKitSynth` + `AutoSoundDirector`, `OfflineMixer` (`-14 LUFS`, vocal EQ carving, `0.25s` Silence Drop, 3D motion stereo pan/whoosh), pure-TS `Sand3D` (`#usda 1.0 -> .glb`) compiler, `UniversalPromptDirector`, and deterministic `JoltBaker` (`physics-spec.json` $\rightarrow$ `takes/*.f32.bin`).
- **Falsifiable Gate (`Vitest`):**
  1. Mixed 30-second voice + stem + Foley output measures `-14.0 ± 0.5 LUFS` integrated loudness and `<= -1.0 dBTP` true peak on an EBU R128 meter.
  2. `silenceDropBeforeWordIndex` attenuates music stems `<= -48 dBFS` across the `[-0.25s, 0.00s]` pre-word window with zero click spikes.
  3. Two independent `JoltBaker` runs with identical `seed` emit byte-identical `MSTK` `.f32.bin` files.

### Phase 4 · `@mehan-studio/cli`: `mstudio` Commands, `mcp` Server, Random-Access WebCodecs, `VisualAudioScoreGate` & `Mp4Probe`
- **Deliverables:** `mstudio` (`init`, `dev`, `doctor`, `catalog`, `align`, `bake`, `patch-scene`, `lint`, `score`, `contact-sheet`, `preview-styles`, `render`, `upgrade`, `mcp`), `WebCodecsRunner` (OS `chrome`/`msedge` hardware H.264+AAC priority + royalty-free `Opus` fallback + rational timestamps + `await canvasSource.add()` backpressure + `X-Write-Offset` random-access `/__render/chunk` sink), 12-point 6-Cues `VisualAudioScoreGate`, and 6-check `Mp4Probe` + `publish-pack/`.
- **Falsifiable Gate (`Playwright` / Integration):**
  1. Rendering a `60s` `60fps` (`3,600`-frame, `1080×1920`) episode keeps Node RSS `<600 MB`, writes valid seek-patched `moov` headers via `X-Write-Offset`, exhibits `<17ms` (`<=1` frame) A/V duration delta, and promotes `publish-pack/short.mp4` + `thumbnail-01..03.png`.
  2. `Mp4Probe` rejects test streams injected with 2 black frames or 10 frozen frames (`exit 1`).

### Phase 5 · `@mehan-studio/studio`: Bilingual 2-Workspace Mehan DS UI, Mic DSP, BYOAI & Antigravity Bridge
- **Deliverables:** `@mehan-studio/ui` primitives + calm 2-workspace bilingual (`EN`/`ID`) Studio (`Studio | Asset Library` + topbar Project Switcher, `+ New Film` Guided 6-Stage Factory Dialog, and `(i)` `studio-info-dialog` Channel & System Status), Single-Context `60fps` paginated 12-domain `AssetsTab` 3D Preview Stage + `LocalAssetBank` pinning, `studioRpcClient` closure CSRF isolation, `MicDspProcessor`, `StageCanvas` (`Draft 60fps` gizmos + `baseSha256` + `.history/meta.json` & `01..20.json`), `AnnotationPad` (`selection.json`), 6-layer `ByoaiDrawer`, `BeatTimeline`, `agyBridge`, `ProfileGrid`, and `studioRpcPlugin`.
- **Falsifiable Gate (`Playwright` Security, Responsive & Visual QA):**
  1. Mutating RPC requests missing `X-Studio-Token`, carrying foreign `Origin`, attempting `../` path traversal, or sending stale `baseSha256` return HTTP `403` / `409`, and `window` exposes `0` CSRF token properties to custom beat scripts.
  2. Dragging a camera gizmo updates `scene.json` + `userLockedPaths` + `.history/meta.json` with `0` WebGL reloads, and Undo cursor survives server restart.
  3. Real-browser screenshots inspected across Desktop (`1366×900`) and Mobile (`375×812`) in **Light & Dark** themes and **`EN` & `ID`** locales verify `0 px` horizontal overflow and `0.00 px` hover layout shift.

### Phase 6 · Antigravity Skill Pack, `Starter Episode` & End-to-End Lifecycle Proof
- **Deliverables:** `build-skill-pack.ts` generating `starter-workspace` (`_gitignore`, `AGENTS.md`, `episodes/AGENTS.md`, `mcp_config.json`, `.agents/rules/`, 6 `.agents/skills/`), pre-voiced ~60s 6-scene Gold Master starter `lakeside-to-horizon` (`<3s` interactive `60fps` boot), and full 1-sentence-to-`publish-pack/` E2E test.
- **Falsifiable Gate:** Always-on workspace rule/skill-header token count measures `<1,500` tokens; cold offline boot renders frame `0` of `lakeside-to-horizon` at `60fps` in `<3.0s` with `0` external network requests.

### Phase 7 · `create-mehan-studio`, Source-Free `pnpm pack:release`, `mstudio upgrade` & Isolated `0%`-Memory Release Audit
- **Deliverables:** `packages/create-mehan-studio`, `scripts/pack-release.ts` (`release/mehan-studio-bundle-v<X.Y.Z>.tgz` containing `0` `src/` files and `0` sourcemaps), `mstudio upgrade` test (`1.0.0` $\rightarrow$ `1.0.1`), bilingual `README.md` & `README.id.md`, `Portfolio V5` federation metadata hook, and isolated `0%`-memory cold release audit.
- **Falsifiable Gate:** Tarball inspection proves `0` `*.ts` source files or sourcemaps inside `release/*.tgz`; scaffolding initializes `.gitignore` cleanly; running `mstudio upgrade` on a populated workspace exits `0` with `git diff episodes/ custom-library/ channel-brand.json` equal to `0` changed lines.

### Phase 8 (`v1.5` Expansion) · `@mehan-studio/sandbox`: Playable RAGE Physics Lab & `[V] Record Take` Bridge
- **Deliverables:** Modular `SandboxRuntime` (`Jolt` 4-wheel suspension presets `GTA IV | GTA V | Drift`, compound capsule turn-lean & hood-vault, carjacking & high-speed bail-out, articulated active-ragdoll dummies, `InstancedMesh` skidmarks/shards), `RagTunerPanel`, and `TakeRecorder` (`[V]` writing `storyGenre: "simulation_take"` episodes + `MSTK` `.f32.bin` entity tracks), enforcing 4 explicit simulation hygiene invariants: (1) explicit `.dispose()` on particle/shard ring-buffer eviction and scenario teardown, (2) co-destroying assigned AI driver entities whenever vehicles despawn, (3) restricting per-frame HUD reticle raycasts to interactive layer masks instead of full-scene traversal, and (4) driving barrel chain-reactions, ragdoll limb motion, and police strobes strictly from `simDt` (`0` wall-clock `setTimeout` or `performance.now()`).
- **Falsifiable Gate:** Capturing a 10-second live vehicle-jump glass-shatter stunt in `Sandbox Lab` emits a valid `MSTK` `.f32.bin` track with vehicle/ragdoll/shard `entities[]`, opens in `Film Studio` (`storyGenre: "simulation_take"`, `0` spoken words, `kind: "sec"` camera anchors), switches cleanly across all 5 `StylePack`s with `O(1)` timeline scrubbing and `0` GPU memory leaks across 10 scenario switches, and exports a valid `60fps` MP4.
