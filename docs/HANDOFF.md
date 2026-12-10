# Mehan Studio & Mehan Design System — Comprehensive Zero-Memory Handoff Dossier

> **Last Updated:** 2026-12-10 (`UTC+7`)
> **Target Audience:** Incoming frontier AI coding agent (Claude Opus / Claude Code, OpenAI Codex / GPT, Cursor, or fresh session) taking over **`d:\mehan-studio`** and its **`d:\mehan-design-system`** UI/UX compliance completion.
> **Rule #1 for the Incoming Agent:** Read this entire file, `d:\mehan-studio\AGENTS.md`, and `d:\mehan-design-system\AGENTS.md` **before** proposing or writing any code. Never claim visual parity from 2–3 static screenshots alone — always audit consecutive 60fps motion frames and real MP4 playback against `d:\mehan-studio\extras\gold-example-from-segmentzero\`.

---

## 1. Current Ecosystem & Git State (Exact Orientation)

| Repository / Folder | Path | Current Git `HEAD` | Working Tree | Current Role & Status |
|---|---|---|---|---|
| **Mehan Studio** *(Primary Target)* | `d:\mehan-studio` | `064badf` *(+ this `docs/HANDOFF.md` commit)* | Clean | Local-first Declarative 3D Short-Film Engine, Unified 6-Stage `BYOAI <-> AI Agent` Studio, Static Web Exporter (`dist-web/`), CLI (`mstudio`) & MCP Server. **All automated CLI gates pass (`103/103` Vitest, `10/10` TS packages, `0` license violations, Playwright E2E green), BUT 3D render motion/blur/lighting quality & Mehan DS v1.2.0 UI polish still fail the Owner's quality bar.** |
| **Mehan Design System** *(Upstream UI Authority)* | `d:\mehan-design-system` | `4e15253` (`v1.2.0`) | Clean | Upstream design system (`@mehan/dna`, `@mehan/astryx`, `@mehan/portable`, `STUDIO.html`, `bin/mehan.mjs doctor`). `v1.2.0` is shipped & green (`47/47` unit, `95/95` Astryx checks, `14/14` Playwright + `axe` WCAG 2.2 AA). Read `d:\mehan-design-system\AGENTS.md` (**Mode A: 10 Non-Negotiable Product Laws** & **Mode B: 5 Binding Invariants**). |
| **Portfolio V5** *(Umbrella Ecosystem)* | `d:\portfolio-v5` | `D-59` release | Clean | 12 `ready` single-HTML studios + `@tf/sdk` `0.22.1` + `Console` `1.30.2`. Reference only; do not modify unless syncing ecosystem milestones. |
| **SegmentZero Gold Reference** *(Visual Benchmark)* | `d:\mehan-studio\extras\gold-example-from-segmentzero\` | Git-ignored local reference | Present on disk | 6 reference MP4 shorts (`why-every-train-carries-sand-1280-ytshorts.savetube.me.mp4`, `why-do-trains-climb-a-hill-just-to-stop-...mp4`, `the-jar-that-hid-two-nobel-prizes-...mp4`, etc.). **Inspect actual frames/clips from this folder before designing any visual fix.** |
| **Current Flawed Render Output** *(To Beat)* | `d:\mehan-studio\extras\alamehan-sand-locomotive-cinema-3d.mp4` | Git-ignored local output | Present on disk (`122.6 MB`) | Latest `1920×1080` `60fps` (`34.2s`) render of starter episode `alamehan-sand-locomotive`. Exhibited **nauseating ghost-blur, uncoordinated 5 Hz jitter + camera wall-clipping swoops, overexposed/weird lighting, and sparse low-detail terrain/trees**. |
| **Sculta Procedural 3D CLI** *(Local Sculpt Helper)* | `d:\mehan-studio\extras\sculta-main\bin\sculta.mjs` | Git-ignored local tool | Present on disk | Sculta 0.4.6 procedural 3D sculpting DSL (`Sculta-Pipe` -> watertight `.glb`). Invoked strictly out-of-bundle via `child_process` (`packages/pipeline/src/foundry/ScultaCliBridge.ts`) so `pnpm check:licenses` stays `100%` GPL-free (`0` violations). |

### Owner Communication Protocol (Mandatory)
- Speak to the Owner in **concise, natural Bahasa Indonesia** (never use `"Mas"` or `"Anda"`).
- Write all **code, comments, documentation, and commit messages in English**.
- End every response to the Owner with **`Giliranmu`**.
- **Align on a clear plan first** when making architectural or UX decisions — do not burn long render cycles before root causes are agreed.

---

## 2. Architecture Map — What Is Already Built & Working (Preserve These)

`d:\mehan-studio` is a 10-package `pnpm` monorepo:

1. **`packages/schema`**: Zod schemas & JSON Schema generator (`SceneDocumentV1Schema`, `StoryBriefV1Schema` / `01-story-brief.json`, `WorldKitV1Schema` / `02-world-kit.json`, `DeclarativeFoundryV1Schema`, `MotionLibraryV1Schema`, `EpisodeWordMapSchema`).
2. **`packages/ui`**: Shared React UI primitives (`Button`, `SplitButton`, `Segmented`, `Select`, `ChoiceTiles`, `VisualTile`, `ColorSwatch`, `Slider`, `Switch`, `Tabs`, `Collapsible`, `Dialog`, `Drawer`, `Popover`, `EmptyState`, `PropertyRow`, `TextField`, `Textarea`, `PanelToggleButton`) + vendored offline fonts (`Bricolage Grotesque`, `Figtree`, `Fraunces`, `Geist Mono`).
3. **`packages/styles`**: Pluggable visual style packs (`cinema-3d`, `illustrated-2d`, `ink-storybook`, `pixel-diorama`; internal `whitebox-lab` hidden from creator UI).
4. **`packages/assets-core`**:
   - `69` active built-in catalog props (`UPSTREAM_PROPS`) + `81` embedded `.glb` binaries (`packages/assets-core/glb/*.glb` -> bundled synchronously into `packages/engine/src/world/generatedGlbBundle.ts` via `pnpm build:assets`).
   - **Promoted Built-In Hero Assets:** `alamehan-character` (Hero), `alamehan-npc` (Modular Neutral NPC), `sand-locomotive-blue`, `rival-locomotive-red`, `freight-boxcar`, `depot-sand-tower`.
   - `12` rough legacy prototype props (`PRUNED_LEGACY_PROP_IDS`, e.g. `rage-sedan`, `explosive-barrel`) are hidden from active UI while safely aliased via `LEGACY_PROP_ALIASES` in `findCatalogProp()`.
   - `20` procedural foley SFX cues + `4` music stem packs + pre-baked showcase neural voices (`packages/assets-core/showcase-audio/alamehan-sand-locomotive/b01..b08.wav`).
5. **`packages/engine`**:
   - `StageRuntime.ts`: Deterministic `renderAt(timeSec)` Three.js stage runtime (seek-exact at any timestamp for both live 60fps preview and offline WebCodecs MP4 encoding).
   - `CustomGlbActorRig.ts` + `ExpressiveFaceOverlay.ts` + `ArticulatedGlb.ts`: Unified Alamehan & Alamehan NPC rig with **2.5D Inked Gouache character shading** (`MeshToonMaterial` + inverted-hull charcoal ink outline `#161b26`), **10 comic 2.5D expressions** (`neutral`, `happy`, `laugh`, `shock`, `panic_sweat`, `angry`, `smug`, `focused`, `idea`, `tired`), RMS lip-sync, modular jacket accent tinting, and 3D head/neck accessories (`cap`, `hardhat`, `glasses`, `tie`, `headband`), plus **64 retargeted humanoid motion clips**.
   - **Localized Holographic Cyan X-Ray Cutaway Box (`xray.bounds` in `ArticulatedGlb.ts`)**: Working cleanly — keeps the locomotive cab/tender 100% solid painted metal outside `bounds` while opening only the front boiler box in glowing translucent cyan to highlight internal golden `sand_dome` & `sand_pipes`.
   - `WorldKitCompiler.ts` + `StorybookPrimitives.ts`: Compiles declarative `02-world-kit.json` into 3D terrain, 3D S-curve climbing splines (`WorldSplineEvaluator.ts` + `SocketSolver.ts` with `followOffsetM` coupled freight consists & `alignPitch` `dY/dS`), radial-normal foliage, diegetic 3D signboards, and decals.
   - `CaptionHudLayer.ts`: Word-level karaoke/cinema captions + animated 2D Canvas infographic HUD (`elevation_race_map`, `hero_stage_pill`, `gauge_meter`, `versus_bar`, `floating_counter`).
6. **`packages/pipeline`**:
   - `PipelineStageKit.ts`: Stage-contextual BYOAI prompt generator (`buildContextualStagePrompt`), universal external-AI paste classifier (`classifyUniversalAiReply` for `StoryBrief`, `WorldKit`, `Foundry JSON`, `Sculta-Pipe`, `MotionLibrary`, and `SceneDocument`), and surgical shot repair prompts.
   - `MathSafeZoneLinter.ts` + `RetentionGate.ts`: `<25ms` deterministic spatial collision, camera sightline, and safe-zone linter.
   - `OfflineMixer.ts` + `RageAudioSynth.ts` + Kokoro-82M `1.18×` TTS alignment.
7. **`packages/studio`**:
   - 3-Tab Top Bar: **`Pipeline · Studio · Asset Library`** (`16:9` default format, switchable to `9:16` / `1:1`; `EN` / `ID`; `Light` / `Dark`).
   - Dual Backend Parity: Local Node Vite RPC (`server/studioRpcPlugin.ts` + stage-scoped `server/agyBridge.ts`) **AND** 100% serverless Static Browser Backend (`src/security/browserStaticBackend.ts` -> `dist-web/` for GitHub Pages with in-browser WebCodecs MP4 export).
   - `AssetsTab.tsx` mounts live `CustomGlbActorRig` so `Alamehan (Hero)` and `Alamehan NPC (Modular)` preview live 2.5D expressions, lip-sync, jacket colors, and 3D accessories; `Stickman 3D` and `3D Mannequin` are completely removed from UI.
8. **`packages/cli` & `packages/create-mehan-studio`**:
   - `mstudio` CLI (`init`, `dev`, `lint`, `align`, `contact-sheet`, `score`, `render`, `mcp`, `poll-jobs`) + MCP Server (`mcpServer.ts` exposing `save_story_brief`, `save_world_kit`, `compile_sculta_asset`, `apply_scene_patch`, `score_episode`, `render_episode`, etc.).

---

## 3. Complete Root-Cause Autopsy #1 — Why the 3D Render Fails vs. SegmentZero (All 9 Exact Bugs)

The Owner rejected `extras/alamehan-sand-locomotive-cinema-3d.mp4` for three unmistakable reasons: **dizzying blur**, **unnatural/jittery motion causing motion sickness**, **weird blown-out/dark lighting**, and **overall visual quality far below `extras/gold-example-from-segmentzero`**.

Every single symptom traces directly to the following **9 verified code defects**:

### Bug 1.1 — Dizzying Double-Vision Ghosting Blur (Fake 12-Tap DoF Always On)
- **Exact Files:** `packages/engine/src/post/StylePostProcessor.ts` (lines `97–121`, `176–182`) & `packages/engine/src/core/StageRuntime.ts` (lines `1371–1384`).
- **What Goes Wrong:**
  - `StageRuntime.ts:1371` forces `adaptiveDofStrength = focusDistanceM < 7.5 ? 1.05 : focusDistanceM < 16.0 ? 0.85 : 0.42` on **every shot**.
  - `StylePostProcessor.ts:102` spreads **only 12 Vogel disc samples** across `maxRadiusPx = centerCoc * 12.8 * resScale * 1.05` (`~20.2px` radius = **`40px` diameter** at 1080p!).
  - 12 taps over a 40px diameter does **not** produce smooth optical blur — it stamps **12 visible ghosted duplicate rings** on trees, window frames, rails, and even the front/back halves of an 8.7m locomotive (`focalBand` is only `1.15m` on close shots!).
- **SegmentZero Truth:** Wide and medium shots in SegmentZero are **100% pin-sharp** from foreground rail to background forest, using clean atmospheric distance mist for depth separation rather than cheap single-pass disc smear.
- **Required Fix:** Set default DoF strength to **`0` (`off`)** on all normal shots (or restrict subtle `<= 3.5px` multi-pass separable Gaussian DoF strictly to explicit macro shots `focusDistanceM < 1.4m` when opted in).

### Bug 1.2 — 4-Dot `×` Cross Halo Artifact on Every Highlight (`sampleSoftBloom`)
- **Exact File:** `packages/engine/src/post/StylePostProcessor.ts` (lines `124–144`, `199–200`).
- **What Goes Wrong:** `sampleSoftBloom` samples only **4 diagonal offsets** (`(-1,-1), (1,-1), (-1,1), (1,1)`) at `stepB = 6.0 * resScale` (`~13px` at 1080p) and adds `bloom * 0.34` before tone-mapping. Every bright brass band, golden sand dome, and headlamp literally displays a **4-dot `×` cross stamp** around it.
- **Required Fix:** Replace single-pass 4-tap diagonal sampling with either a proper half/quarter-resolution separable dual-Kawase / 9×9 Gaussian mip bloom RenderTarget pass (thresholded strictly at `> 1.15` linear HDR so only true emissives like X-Ray glow & headlamps bloom, **never** sunlit faces or painted roofs) or set single-pass bloom weight to `0`.

### Bug 1.3 — Nonstop `4.85 Hz` Jello-Train Squash/Stretch/Pitch/Roll (`evaluateVehicleChugBounce`)
- **Exact Files:** `packages/engine/src/math/SpringBounceKinematics.ts` (lines `60–83`) & `packages/engine/src/core/StageRuntime.ts` (lines `690–706`).
- **What Goes Wrong:** Every spline vehicle with `chugBounce !== false` oscillates at `freq = 14.5 + 16.0 = 30.5 rad/s` (**`4.85 Hz`**, almost 5 times per second!), continuously deforming `scaleX/scaleY/scaleZ` (`±2.6%`), bouncing `yOffsetM` (`2.4cm`), pitching `pitchRad`, and rolling `rollRad`. Each freight boxcar (`propOrderIdx * 23`) even vibrates out-of-phase with the locomotive!
- **SegmentZero Truth:** SegmentZero's locomotives feel like **massive, rock-steady 10,000-ton machines** gliding smoothly along steel rails (`0%` rubbery scale squash, `0%` 5 Hz pitch/roll wobble). Motion comes from **clean wheel rotation, piston rods, billowing steam trail, and smooth spline travel**.
- **Required Fix:** Disable default `chugBounce` scale/pitch/roll oscillation on rail/heavy vehicles (`chugBounce: false` by default; if subtle engine rumble is ever requested, limit to `< 0.002m` vertical micro-hum with `0` scale deformation and `0` roll).

### Bug 1.4 — Four Unsynchronized Oscillations Fighting Camera Tracking (Severe Motion Sickness)
- **Exact Files:** `packages/engine/src/camera/CameraSolver.ts` (lines `414–422`), `packages/engine/src/math/SpringBounceKinematics.ts` (lines `19–54`), `packages/engine/src/core/StageRuntime.ts` (lines `656–665`, `1320`).
- **What Goes Wrong:** On cab close-ups (`cam-02`, `cam-04`, `cam-05`), four independent oscillators run at different frequencies simultaneously:
  1. Locomotive `chugBounce` (`4.85 Hz`)
  2. Locomotive `mechanical_vibrate` (`25–40 Hz` random rattle)
  3. Actor `evaluateActorSpringImpulse` (`2.9 rad/s` breathing bounce + roll)
  4. Camera `shakePreset` (`handheld_subtle` `0.42 Hz` / `tense_pulse` `1.8 Hz`, `amp = 2cm`)
  Meanwhile, `CameraSolver` tracks the **pre-bounce** `layout` position of `alamehan`/`vance`, so the cab doorframe and character face vibrate erratically relative to the lens!
- **Required Fix:** Default `shakePreset` to `"none"` across cinema shots; lock cab-mounted / vehicle-tracking cameras cleanly to the carrier's exact rigid transform (zero relative jitter between cab frame, character, and camera); tame `evaluateActorSpringImpulse` idle wobble so seated/cab characters stay grounded and only spring-pop on discrete expression/action cues.

### Bug 1.5 — `0.85s` Camera Teleport-Swoop Flying Straight Through Solid Walls Between Shots!
- **Exact File:** `packages/engine/src/camera/CameraSolver.ts` (lines `368–379`).
- **What Goes Wrong:**
  ```ts
  if (idxB !== idxA && span > 0.05 && sameSceneAct) {
    const transDur = Math.min(span, 0.85);
    ...
    alpha = easeDirector(rawT, "inOutSine");
  }
  const target = poseA.target.clone().lerp(poseB.target, alpha);
  let position = poseA.position.clone().lerp(poseB.position, alpha);
  ```
  Whenever two camera keyframes belong to the same `SceneAct` (e.g., `s02` has `cam-03` wide -> `cam-04` Vance cab -> `cam-05` Alamehan cab -> `cam-06` boiler X-Ray!), `CameraSolver` **linearly flies the camera across the 3D scene over `0.85s`**, slicing straight through iron boilers, cab walls, and roofs! That directly caused the `7` single-frame glitch flashes reported by `mstudio score` and extreme viewer disorientation.
- **SegmentZero Truth:** SegmentZero uses **instant, crisp editorial hard cuts (`0` blend frames)** between distinct camera angles, paired with calm, steady linear dolly/tracking **within** each shot.
- **Required Fix:** Make **hard cut (`alpha = 0` until `timeSec >= entryB.sec`)** the universal default between camera keyframes! Only interpolate when a keyframe explicitly opts into `transitionFromPrev: "smooth_dolly"` (and passes a raycast zero-obstruction check).

### Bug 1.6 — Weird Overexposed/Crushed Lighting, White Indoor Studio IBL Outdoors & 17m Static Shadow Frustum
- **Exact Files:** `packages/engine/src/core/StageRuntime.ts` (lines `1550–1553`, `1650–1672`) & `packages/styles/src/packs/cinema-3d/index.ts` (lines `110–145`).
- **What Goes Wrong:**
  1. `StageRuntime.ts:1658–1668` multiplies `key.intensity *= 1.45` (on top of `cinema-3d`'s already-high `pal.keyIntensity ~ 3.2` -> **`~4.65`**!) while dividing `HemisphereLight` down by `0.58×`, on top of `rim.intensity = 2.59`. Result: Vance's skin bleaches radioactive yellow-white, Alamehan's blue cab ceiling burns out to pure `#ffffff`, and cab roofs drop into muddy black.
  2. `StageRuntime.ts:1553` sets `this.scene3d.environment = this.studioEnvTarget.texture` (an indoor studio softbox environment map) even on outdoor mountain railway worlds, putting plastic white studio reflections on locomotives! (`getOrBakeCinemaSkyEnvTexture` already exists at line `1482` — outdoor scenes should use soft sky PMREM at gentle `environmentIntensity = 0.35`, not white studio softboxes!).
  3. `cinema-3d/index.ts:126–129` locks `key.shadow.camera` to `[-8.5 .. +8.5]` meters around `[0,0,0]` (`far = 34`), whereas the railway corridor spans **`170m` (`z = +30` to `-74`)** — unless `shadowLight` dynamically follows `camPose.target` every frame with a frustum sized to the active shot (`±14m` close/medium, `±28m` wide), shadows clip or disappear mid-climb!
- **SegmentZero Truth:** Natural Blender-like outdoor daylight/golden sunlight: balanced warm sun (`~1.9–2.3`), generous sky-blue hemisphere fill (`~1.0–1.15`) so shadowed faces/interiors stay colorful and readable, satin-matte painted metal (`roughness 0.48–0.62`, `metalness <= 0.25` on painted boiler/cab), and soft grounded shadows tracking the active camera target.

### Bug 1.7 — Raw 1px White Wire Streaks (`speed_lines` / `drizzle_rain`) Slicing Through Interior Cab Close-Ups
- **Exact Files:** `packages/engine/src/fx/PropMicroVfx.ts` (lines `107–145`) & `packages/engine/src/fx/StageAtmosphereFx.ts`.
- **What Goes Wrong:** `speed_lines` spawns `THREE.LineSegments` across the locomotive's bounding box; during cab close-ups (`cam-02`, `cam-04`, `cam-05`), thin white wire lines slice horizontally right across the cab interior and Vance's hat/face.
- **Required Fix:** Cull or fade out exterior `speed_lines` / `drizzle_rain` particles inside interior/cab bounding volumes or whenever camera distance to actor `< 2.5m`, and render rain/speed streaks as soft alpha-faded view-aligned quads rather than harsh 1px WebGL `GL_LINES`.

### Bug 1.8 — World, Terrain & Locomotive Visual Craft Gap vs. SegmentZero
- **Exact Files:** `packages/engine/src/world/WorldKitCompiler.ts`, `packages/engine/src/world/StorybookPrimitives.ts`, and Sculta generator script / `tools/asset-foundry/external-glb/*.glb`.
- **Honest Visual Comparison (`segzero-sand-sheet.jpg` vs `proof-v3-contact-sheet.png`):**
  1. **Forest & Mountain Density:** SegmentZero fills the hillsides with **500–900 densely layered, overlapping multi-hue autumn trees** (rich crimson, burnt orange, golden ochre, pine green) via instancing (`THREE.InstancedMesh`), backed by **2–3 layered blue-slate distant mountain ridge silhouettes** and soft atmospheric horizon haze (`THREE.FogExp2` / height fog). Our world currently scatters only `118` isolated single-blob lollipop trees on bare smooth green geometry.
  2. **Track Bed & Ground Micro-Detail:** SegmentZero shows a raised **crushed-gravel ballast embankment** under the wooden sleepers, **instanced grass tufts & fallen autumn leaves** along the track shoulders, and **wooden telegraph poles** creating authentic forward parallax speed cues. Our ground is a smooth low-frequency vertex plane.
  3. **Locomotive & Cab Geometry:** Our `loco_number` `"1"` mesh was built from coarse voxel boxes that look pixelated in HD, and the cab uses flat rectangular wall cutouts. Replacing voxel number blocks with crisp high-DPI canvas decals + sculpting **arched cab windows, roof overhang trim, brass bell, side handrails, and piston drive rods** in Sculta immediately elevates close-up shots.

### Bug 1.9 — `VisualAudioScoreGate` (`mstudio score`) Blind Spots (`11/12` False Positive)
- **Exact File:** `packages/cli/src/qa/VisualAudioScoreGate.ts`.
- **What Goes Wrong:** `mstudio score` awarded `11/12` (`ok: true`, `hardFailures: []`) to a video that had **`flashFrames: 7`**, `4.85 Hz` motion-sickness vibration, `> 5%` pure-white `#ffffff` overexposed cab pixels, and 40px double-vision ghosting!
- **Required Fix:** Harden `VisualAudioScoreGate.ts` so:
  - `flashFrames.length > 1` is a **hard failure** (catches camera flying through walls!),
  - High-frequency frame-to-frame optical jitter / sign-flipping vertical motion (`> 3 Hz` oscillation on non-impact beats) penalizes `cues.motion` to `0` and flags `"HIGH_FREQ_JITTER"`,
  - Clipped pure-white highlight area (`luma > 0.985` covering `> 4%` of non-sky pixels) penalizes `cues.light` and flags `"OVEREXPOSED_HIGHLIGHTS"`.

---

## 4. Complete Root-Cause Autopsy #2 — Mehan Design System (`v1.2.0`) & `Pipeline` Page UX Overhaul (Owner Priority!)

The Owner explicitly inspected the `Pipeline` page and flagged it directly:
> *"isi halaman pipeline itu jelek banget, kek ga sesuai design system yang kita pake, dan ga niat gitu, dan ux nya pusing."*

**CRITICAL INSTRUCTION FOR INCOMING AGENT:** Do **NOT** merely patch CSS variable names on the existing `PipelineTab.tsx` layout. **`PipelineTab.tsx` needs a ground-up UX & visual redesign** so it feels like an authentic, effortless, tactile `@alamehan` studio room built strictly on **`Mehan Design System` (`d:\mehan-design-system` `v1.2.0`)**.

### Bug 2.0 — Why the Current `Pipeline` Page UX Is Confusing & Ugly (Must Redesign, Not Just Restyle!)
- **Exact File:** `packages/studio/src/tabs/PipelineTab.tsx` (+ redundant overlap with `+ New Film` dialog in `App.tsx` and `Rebuild from Story Prompt` in `StudioTab.tsx`).
- **UX Root Causes ("ux nya pusing & ga niat"):**
  1. **Exposes internal compiler plumbing instead of a human director flow:** Dumps 6 technical cards labeled with raw JSON filenames (`01-story-brief.json`, `02-world-kit.json`, `scene.json`) across the top, forcing the user to think like a JSON parser rather than making a film.
  2. **Blind, sterile form floating in empty space (0 visual feedback across Stages 1–5):** Stages 1–4 render nothing but a dull status box on the left and a giant intimidating raw JSON `<Textarea>` on the right — the creator sees **zero** visual beat cards, **zero** world/biome preview, and **zero** cast/prop thumbnails until Stage 6!
  3. **Two competing execution paradigms fighting on every step:** Every stage puts `[Copy BYOAI Prompt]` and `[Run Stage with AI Agent]` side-by-side alongside `[Open 3D Stage]` / `[Open Asset Library]` + `+ New Film` in the top bar — leaving the user confused about *where* to start a film and *which* button drives the workflow.
  4. **Target UX Direction for the Redesigned `Pipeline` Workbench:**
     - **5-Second Usability (`Simple on Surface, Powerful on Demand`):** Guided human-first film builder (`1. Cerita & Naskah -> 2. Dunia & Pemeran -> 3. Suara & Adegan -> 4. Cek Shot & Export MP4`, or a clean left-rail stage navigator + rich live visual preview canvas/cards in the center, never a barren 2-box JSON form!).
     - **Visual Cards Instead of Raw JSON Walls:** Show readable human cards for story beats, cast (`Alamehan` / `NPC` portraits + expression/jacket chips), world biome (`<ChoiceTiles>` schematics), and selected 3D props; tuck the BYOAI Copy-Prompt / Paste-JSON handover cleanly into a calm, dedicated 2-step handover drawer/panel or `<SplitButton>` (`Run with AI Agent` vs `Handover via External AI (BYOAI)`), with 1-click auto-detection when pasting back!
     - **Unify `+ New Film` with `Pipeline`:** Eliminate duplicate mental models between `+ New Film`, `Pipeline`, and `Studio -> Rebuild` so creating or handing over a film has **one** unmistakable front door.

### Bug 2.1 — Ghost CSS Variables & Raw Hex Literals in `PipelineTab.tsx`
- **Exact File:** `packages/studio/src/tabs/PipelineTab.tsx`.
- **What Goes Wrong:** `PipelineTab.tsx` references `var(--ms-surface-1)`, `var(--ms-surface-2)`, `var(--ms-border)`, `var(--ms-ink)`, `var(--ms-ink-muted)`, and `var(--ms-accent)` — **none of which exist** in `packages/ui/src/styles/studioCraftCss.ts` (which defines `--mds-paper`, `--mds-surface`, `--mds-tray`, `--mds-well`, `--mds-socket`, `--mds-line`, `--mds-ink`, `--mds-ink-2`, `--mds-ink-3`, `--mds-primary`)! As a result, cards and borders collapsed into unstyled flat backgrounds, alongside hardcoded hex/rgba literals (`#15803d`, `#a16207`, `#dc2626`, `#16a34a`, `rgba(...)`) and `50+` inline `style={{ ... }}` blocks.

### Bug 2.2 — Raw HTML Elements & Inline `style={{ ... }}` Bypassing `@mehan-studio/ui` & Mehan Laws
- **Exact Files:** `packages/studio/src/tabs/PipelineTab.tsx`, `packages/studio/src/tabs/AssetsTab.tsx`, `packages/studio/src/tabs/StudioTab.tsx`.
- **Violations against `d:\mehan-design-system\AGENTS.md` Mode A:**
  - **Law #2 (Zero Raw Unstyled HTML Controls):** `PipelineTab.tsx:677` uses raw `<details><summary>` instead of `<Collapsible>`; `PipelineTab.tsx:433` uses raw `<button role="tab" aria-selected>` stepper cards; `AssetsTab.tsx:3612` uses raw `<button>` round color pills instead of `<ColorSwatch>`.
  - **Law #4 (7-Role Tactile Surface Hierarchy — Borderless Trays, Zero Card-Inside-Card Outlines):** `PipelineTab.tsx` wraps cards in `1px solid` outlines instead of grouping panels inside borderless `tray` (`--mds-tray` / `--mehan-tray`) over `paper` (`--mds-paper`) with elevated `surface` cards.
  - **Law #6 (Calm Monochrome-to-Primary Visual Forms):** Stage selection, format/preset tiles, and character expression/rig pickers should use calm monochrome-to-primary `<ChoiceTiles>` / `<VisualTile>` / `<Segmented>` (`role="radio"` + `aria-checked`, never `aria-selected` on choice buttons).
  - **Law #8 (Two-Tier Floating `2.5D` Empty States with `<= 2` Controls):** Shot Stills empty state (`PipelineTab.tsx:930`) currently renders a `1px dashed` box with a plain Lucide `<Camera>` icon instead of Mehan's floating `2.5D` `<EmptyState>` (`0` dashed borders outside file dropzones, `<= 2` controls, `<SplitButton variant="secondary">`).

### Bug 2.3 — Upstream Sync Gap Between `d:\mehan-studio\packages\ui` and `d:\mehan-design-system` `v1.2.0`
- **Exact Files:** `d:\mehan-studio\scripts\sync-ds.ts`, `d:\mehan-studio\packages\ui\vendor\ds-sync.lock.json`, `d:\mehan-studio\packages\ui\src\styles\studioCraftCss.ts`.
- **What Goes Wrong:** Sibling `d:\mehan-design-system` is now at **`v1.2.0` (`4e15253`)** with official `@mehan/dna`, `@mehan/astryx`, `@mehan/portable`, and `node d:\mehan-design-system\bin\mehan.mjs doctor`. Meanwhile, `d:\mehan-studio\packages\ui` still vendors an older `portfolio-v5` `design-system.css` snapshot (`--mds-*`) plus `2,130` lines of handwritten `studioCraftCss.ts`.
- **Required Fix:** Audit and align `d:\mehan-studio` UI tokens, components, `100dvh` `<StudioShell>` flex-chain ergonomics (`Law #5`), `<= 240px` mobile `375px` sticky ceiling (`Law #7`), role-based dialog dismissal (`Law #9`), and `Lock 3` 3-Bucket Evergreen Copywriting (bind live `{items.length}` counts; strip hardcoded micro-tallies from static prose) — and verify across Desktop (`1366×900` Light/Dark, EN/ID) & Mobile (`375×812`, `0px` horizontal overflow). Also check if any upstream polish or consumer feedback from `mehan-studio` needs to be reflected back in `d:\mehan-design-system` (`pnpm -C d:\mehan-design-system verify`).

---

## 5. Strategic Decision to Confirm with the Owner First (Before Heavy Coding)

Before writing code, confirm with the Owner which rendering strategy they want for **`d:\mehan-studio`**:

- **Option A — Pure WebGL Three.js Engine Overhaul (Fast, 100% Browser + GitHub Pages `dist-web/` Compatible):**
  - Fix all 9 engine bugs in `packages/engine` & `packages/styles` (`0` ghost DoF, clean mip/emissive bloom, `0` 5 Hz jello `chugBounce`, `0` relative cab shake, instant hard-cut camera transitions instead of `0.85s` wall-phasing swoops, camera-following shadow frustum + sky PMREM outdoor lighting + satin-matte materials, `InstancedMesh` 600-tree multi-hue autumn forest + gravel ballast + trackside grass + distant mountain ridges + arched-cab Sculta locomotives).
  - **Pros:** Runs 60fps live in the browser, works 100% offline in Static Web (`dist-web/`), zero external software install, and eliminates 100% of the dizziness/blur/lighting bugs immediately.
  - **Honest Ceiling:** Real-time Three.js rasterization can get **~85–90% close** to SegmentZero's stylized storybook look once dense instanced foliage, proper lighting, hard cuts, and clean post-FX are in place, though it won't have offline raytraced Cycles global illumination bounce.

- **Option B — Hybrid Studio (Fast Three.js WebGL Preview in Browser + Optional Local Headless Blender Eevee-Next / Cycles Final Renderer):**
  - Still fix the WebGL dizziness/lighting/camera bugs (Bugs 1.1–1.7) so Mehan Studio's live viewport & `Pipeline` 2s Shot Stills are sharp and pleasant, **PLUS** add an optional `mstudio render <slug> --backend blender` compiler that translates `02-world-kit.json` + `scene.json` + `.glb` assets + camera/HUD tracks into a headless Blender Python script when Blender is installed locally.
  - **Pros:** Reaches **100% true Blender Cycles/Eevee parity** (identical to SegmentZero's actual production tool) for final MP4 masters while keeping Mehan Studio's 6-Stage `BYOAI <-> AI Agent` dashboard as the unified director brain.

---

## 6. Mandatory Build, Guardrail & Verification Commands

Never hand-edit generated files (`GEMINI.md`, `federation.manifest.json`, `templates/starter-workspace/**`, `packages/schema/schemas/*.json`, `packages/assets-core/catalog-index.json`, `packages/engine/src/world/generatedGlbBundle.ts`, `dist-web/`). Always use the canonical scripts:

```powershell
# Inside d:\mehan-studio (Windows PowerShell — do NOT use bash `&&` in PS 5.1)
pnpm build                 # Builds all 10 packages + catalog-index.json + generatedGlbBundle.ts + starter-workspace skills
pnpm build:web             # Builds 100% static serverless bundle into dist-web/
pnpm sync:ds --check       # Verifies Design System vendor lock
pnpm check:licenses        # Enforces zero GPL/LGPL/AGPL/NC contamination (must report violations=0)
pnpm typecheck             # Strict TypeScript check across all 10 packages + scripts + tests
pnpm test                  # Runs all 33 Vitest unit/schema/drift/hygiene test suites (103 tests)
pnpm pack:release          # Packs source-free buyer bundle into release/mehan-studio-bundle-v0.1.0.tgz
pnpm test:e2e              # Runs Playwright E2E gates

# Render & Visual/Motion QA for flagship starter episode:
node packages/cli/dist/bin.js --workspace .ops/studio-dev-workspace lint alamehan-sand-locomotive
node packages/cli/dist/bin.js --workspace .ops/studio-dev-workspace contact-sheet alamehan-sand-locomotive
node packages/cli/dist/bin.js --workspace .ops/studio-dev-workspace score alamehan-sand-locomotive
node packages/cli/dist/bin.js --workspace .ops/studio-dev-workspace render alamehan-sand-locomotive

# Inside sibling d:\mehan-design-system (when polishing/verifying Design System v1.2.0):
pnpm -C d:\mehan-design-system verify
```

### Strict Visual & Motion QA Rule (Never Repeat Previous Session's Mistake!)
1. **Never approve a 3D video from 3 static frames.** Always extract a **dense consecutive frame sequence across shot cuts and vehicle motion** (e.g. `10–15 fps` burst across `t = 3.8s..5.0s` cut and `t = 17.0s..23.0s` cab-to-X-ray sequence) and inspect every frame side-by-side against `d:\mehan-studio\extras\gold-example-from-segmentzero\why-every-train-carries-sand-1280-ytshorts.savetube.me.mp4`.
2. **Never approve Studio UI without real-browser Playwright screenshots** across **Desktop (`1440×900`) & Mobile (`375×812`, `0px` overflow), Light & Dark, EN & ID**, inspecting every tab (`Pipeline`, `Studio`, `Asset Library`) with zero console/page errors.

---

## 7. Ready-to-Paste Kickoff Prompt for the Next AI Session

Copy and paste the block below into your new AI session:

```text
Kita lanjutkan project di `d:\mehan-studio` dan sinkronisasi penuntasannya dengan `d:\mehan-design-system`.

Langkah pertama WAJIB sebelum kamu berasumsi atau menulis kode apa pun:
1. Baca penuh `d:\mehan-studio\docs\HANDOFF.md`, `d:\mehan-studio\AGENTS.md`, dan `d:\mehan-design-system\AGENTS.md`.
2. Cek langsung video referensi target kualitas kita di `d:\mehan-studio\extras\gold-example-from-segmentzero\` (khususnya `why-every-train-carries-sand-1280-ytshorts.savetube.me.mp4`) dan bandingkan secara jujur dengan hasil render terakhir yang masih gagal/bikin pusing di `d:\mehan-studio\extras\alamehan-sand-locomotive-cinema-3d.mp4`.
3. Verifikasi apakah ada temuan tambahan di luar 9 bug engine/3D + perombakan total UX/UI halaman `Pipeline` & kepatuhan penuh ke `Mehan Design System v1.2.0` yang sudah tercatat di `docs\HANDOFF.md` (halaman `Pipeline` saat ini jelek, tidak mengikuti design system, terasa asal jadi, dan UX-nya bikin pusing — harus di-redesign total mengikuti standar flagship Mehan Design System, bukan sekadar tambal warna CSS; sekalian cek jika ada penyempurnaan di repo `d:\mehan-design-system` sendiri).
4. Jangan eksekusi kode dulu: jelaskan hasil verifikasimu secara ringkas & jujur dalam Bahasa Indonesia, rekomendasikan arsitektur terbaik (Pure WebGL Overhaul vs Hybrid WebGL + Blender Headless, desain ulang total UX halaman `Pipeline`, serta rencana penuntasan Mehan Design System), dan susun master plan final untuk aku review.
```
