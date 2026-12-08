# Mehan Studio — Master Product & Architecture Charter

> **Document Status:** Locked (`Optimal Peak` — Single Source of Truth paired with [EXECUTION-BLUEPRINT.md](EXECUTION-BLUEPRINT.md))
> **Repository:** `mehan-studio` (`main` branch · Pillar #4 of the `@alamehan` Ecosystem Federation)
> **Upstream Brand Config:** `brand.config.json` (`brandId: "mehan-studio"`, scope `@mehan-studio/*`, primary CLI `mstudio`, compatibility alias `short`)

---

## 1. Executive Mission & Positioning

**Mehan Studio** is a local-first **Declarative 3D Short-Film Engine, Pluggable Visual Style System, and Interactive Physics Simulation Studio** engineered natively for **Google Antigravity** (peak parallel & Deep Think orchestration on **Google AI Ultra / Gemini 4 Carbon**, full sequential support on **Google AI Pro**, portable via `SKILL.md` across Claude Code, Cursor, Windsurf, and Codex, plus a **1-Click Web-Chat BYOAI Mode** requiring zero CLI setup).

It eliminates the four structural bottlenecks of first-generation programmatic video tools:
1. **`$0 / Rp0` Extra Subscriptions:** Buyers already pay for their primary AI coding assistant—they never pay extra monthly fees for ElevenLabs voiceovers, Epidemic Sound music licenses, or cloud GPU render farms. Neural multi-character TTS, forced word alignment, layered `CC0` acoustic stems, ~80 Foley cues, and hardware-accelerated `60fps` MP4 export run `100%` locally.
2. **`<20%` AI Quota Burn & `15–25 Min` Episode Turnaround:** Instead of forcing LLMs to write hundreds of brittle imperative Three.js lines per shot (`4–8 hours` per video), `90%` of scenes are declared in compact, Zod-validated `scene.json` (`<5 KB`) using semantic sockets, bone-relative camera presets, and relative word-index anchors (`word[i]`), backed by `10%` isolated deterministic TypeScript modules (`beats/*.ts`, `props/*.ts`) and `<50ms` zero-token mathematical linters.
3. **Scalable `1..N` Visual Style Packs on Day One:** Ships with **5 distinct 3D & 2D/2.5D visual styles** out of the box (*Tactical 3D Cinema*, *Multi-Plane Illustrated 2D*, *Ink & Painted Storybook*, *Crisp Pixel-3D Diorama*, and *Architectural Whitebox*) powered by a pluggable `defineStylePack()` registry, 3-octave procedural surface/sky maps, and semantic material slots (`ctx.material(role)`) so future Style Packs (`#6..#N`) drop in as single folders with zero core engine edits.
4. **Unified 3D Substrate Bridging Story Animation (`v1.0`) & Playable Physics Simulation (`v1.5`):** Built once atop Vanilla `Three.js` + `jolt-physics` WASM (`MIT`) + `Mediabunny` WebCodecs + **Mehan Design System**, enabling crisp narrative filmmaking in **`v1.0` (`Film Studio`)** and interactive RAGE-inspired vehicle/ragdoll simulation with a **Rockstar Editor Bridge (`[V] Record Take -> Open in Film Studio`)** in **`v1.5` (`Sandbox Lab`)** without mixing cluttered game controls into the filmmaking UI.

### Market Comparison Matrix

| Dimension | Coded Shorts (€29.90–€69) | Science in 8bit ($39–$79) | Open-Source (`mromidev` / `HyperFrames`) | **Mehan Studio (`@alamehan`)** |
|---|---|---|---|---|
| **Primary AI Ecosystem** | Claude Code exclusive | Claude Code exclusive | Claude Code | **Native Google Antigravity (`ConversationService` + MCP + Skills)** + Cross-Agent `SKILL.md` + **Web-Chat BYOAI Drawer** |
| **Core Engine Architecture** | Raw imperative Three.js per video | Flat 2D layered sprites | Remotion (`1.3 GB` temp) or Blender Cycles | **Hybrid `90/10` (`scene.json` + `takes/*.f32.bin` + Vanilla `Three.js` + `Jolt` WASM)** |
| **Visual Styles Included** | 1 style (*Segment Zero* 3D) | 2D flat / pixel layers | 1 hardcoded style per repo | **Pluggable `1..N` `StylePack` Registry** (`5` launch 3D & 2D/2.5D styles at `v1.0`, infinitely extensible) |
| **Turnaround & Render Speed** | `4–8 hours` per episode | Minutes–hours (no 3D camera) | `23.5m` (`HyperFrames` 15s) / `1–3.5h` (Blender) | **`15–25 min` full episode** (`<90s` `8s` hook test; `~1–2 min` `60fps` WebCodecs MP4 export) |
| **Post-Build Co-Directing** | Basic camera & costume tweaks | Zero 3D stage/camera control | Manual code edits only | **3D Mouse Gizmos + `userLockedPaths` + Canvas Sketch Revisions (`selection.json`) + `1:1` Style Swap** |
| **Simulation & Replay** | Static scripted timeline only | 3D mascot waiting-room gimmick | Static scripted code | **`v1.0` Baked Jolt Destruction/Physics** $\rightarrow$ **`v1.5` Playable RAGE Sandbox + `[V] Record Take` Bridge** |
| **Voice, Music & Render Cost** | Paid external (ElevenLabs, music) | Retro synth/SFX (minimal voice) | External TTS API / Python + FFmpeg | **`$0 / Rp0`** (`Phonon` WebGPU + `Kokoro`/`Piper` + `Voicebox` bridge + Mic DSP + `CC0` Acoustic Stems) |

**Evergreen Positioning Hook:**
> *"Zero Extra Subscriptions. Turn your AI coding assistant into a local 3D animation and simulation studio: pluggable viral visual styles, multi-character neural voiceovers, copyright-proof acoustic scores, interactive 3D camera co-directing, and unlimited 60fps exports—all running privately on your machine."*

---

## 2. Original Itch (Verbatim Owner Provenance)

> Preserved unedited from the Owner's founding sessions (2026-12-07) so any future engineer or fresh-context AI understands the lived intent behind **Mehan Studio** without relying on chat memory:
>
> 1. **On beating slow, quota-hungry Claude-only 3D shorts tools:**
>    *"nah gini, aku ingin bikin yang serupa atau bahkan lebih bagus. tapi bukan untuk claude. claude tuh sekarang gaada apa apanya dibandingkan model model ai dari google, seperti Gemini 4 Carbon, dipake di Antigravity, itu udah jauh lebih canggih banget dibandingkan claude max sekalipun. jadi aku ingin bikin dari awal, saingan gitu nanti, tapi emang target aku buat para pengguna antigravity langganan google ai ultra gitu. dan secara fondasi dibikin sama atau bahkan lebih sempurna lagi, lebih praktis, hasilnya lebih proper, lebih ringan dan lebih dipikirkan cara gar ga terlalu banyak makan kuota, barangkali saat implementasinya nanti ada library library gratis gitu yang siap pake agar workflow lebih cepet dan ga from strach semua gitu."*
>
> 2. **On strict `$0` operational cost & cross-AI portability:**
>    *"udah maksimal ini? secara feature/ux/praktis/copy/result/dll nya? dan sebisa mungkin pake yang gratisan tapi tetep maksimum quality ya, kek audio dll nya. soalnya orang udah ngabisin duit buat beli google ai pro/ultra, ga mau lagi ngabisin duit ke hal lain, dan yang credit credit itu anggep aja gaada, jadi biar sekalinya nanti misal pake ai lainnya selain google masi bisa works karena gratisan itu tadi. tapi ya sekarang kita buat maksimal untuk antigravity dulu gitu."*
>
> 3. **On tactile clean 3D physics simulation & unifying simulation with scalable multi-style animation under Mehan Studio:**
>    *"aku ingin tech yang simple, praktis, tapi hasil maksimal... clean aja, banyak putihnya, kek clean modern gituloh, tapi simulasinya beneran dibuat super menarik gitu, meskipun buat main main aja, tapi super menarik dan hooked orang tertarik coba dan bersenang senang gitu."*
>    *"kamu lihat ga concern aku tuh yang satu bikin game/simulasi gitu, yang satu bikin animasi, ya ada style 3d juga, itu kek sama ga sih, kek malah bisa dibikin yauda simulasi aja, biar bisa dijadiin game for fun aja bisa atau sekalian dibikin animasinya juga bisa... oh btw kek nya better emang masi dalam ekosistem portfolio v5 kan ya (beda repo tapi tetep nyambung ke ekosistem). soalnya nanti studio nya dibikin pake design system/sdk kita juga... btw yang animasi itu nanti aku mau ada banyak style kedepannya, jadi scalable ya, tapi preset/style pertama itu ya yang emang udah kita plan."*

---

## 3. `@alamehan` Ecosystem Federation & Licensing Architecture

`mehan-studio` operates as **Standalone Repository #4 (`1 Repo = 1 IDE`)** inside the `@alamehan` federation:

| Repository | Role in `@alamehan` Federation | License Posture | Integration Contract with `mehan-studio` |
|---|---|---|---|
| **`mehan-design-system`** | Tactile Depth UI/UX tokens, OKLCH color math, WCAG AA contrast & UI primitives | `MIT` | Primary upstream supplying vendored `design-system.css` tokens, SIL OFL fonts (`Bricolage Grotesque`, `Figtree`, `Geist Mono`), and tactile UI ergonomics into `@mehan-studio/ui` via `pnpm sync:ds` (`--check` verifies against committed `ds-sync.lock.json` with zero sibling-repo dependency). |
| **`mehan-skills`** | Portable single-file AI engineering & editorial playbooks (`alamehan-playbook`, `alamehan-explainer`, `alamehan-readme`, `alamehan-repo-tidy`) | `MIT` | Governs development quality across all phases (first-principles ideation, anti-bloat elevation, canonical pipelines, bilingual documentation sync, and isolated `0%`-memory release sign-off). |
| **`portfolio-v5`** (+ `alamehan.github.io`) | Personal Portfolio V5 Hub, 12 offline single-HTML web tools (`Tools Factory`), Master CV Vault & `Ecosystem Pulse` | Proprietary Showcase (`All Rights Reserved`) | `mehan-studio` lives **outside** `portfolio-v5/tools/*` (because it requires a local `127.0.0.1` Vite server, Node CLI, ONNX/WASM audio, and disk-streamed WebCodecs). Showcased in Portfolio V5 **Section 5 (`#sec-work` Selected Case Studies)** + monitored in `Ecosystem Pulse` without exposing commercial engine source on `alamehan.github.io`. |
| **`mehan-studio`** *(this repo)* | Local 3D Short-Film Engine, Scalable `StylePack` Studio & RAGE-Inspired Physics Lab | Commercial Single-Seat Engine License *(100% permissive `MIT`/`Apache-2.0`/`MPL-2.0`/`OFL-1.1`/`CC0`/`CC-BY-4.0` dependencies — `0` `GPL`/`LGPL`/`AGPL`)* | `pnpm pack:release` compiles minified, sourcemap-free `dist/` tarballs (`0` proprietary `src/` leaked to public npm) installed & updated via `create-mehan-studio` / `mstudio upgrade` with `0` diff to user `episodes/`. Buyers hold full commercial monetization rights for YouTube/TikTok/Reels/client videos while redistribution of engine bundles/skill packs is prohibited. |

---

## 4. Reconciled Architectural Decisions (Initial Drafts vs. Locked Optimal Peak)

Every early assumption from exploratory chats has been stress-tested against live open-source packages, license texts, and official Google Antigravity documentation:

| # | Decision Area | Rejected Early Assumption | Final Locked Architecture (`Optimal Peak`) | Mechanical, Legal & Business Proof |
|---|---|---|---|---|
| **1** | **Target Audience & AI Trigger** | Locked strictly to Google AI Ultra ($99.99–$250/mo); browser button lacked an Antigravity trigger | **Antigravity-First (`ConversationService` HTTP+JSON + `mstudio mcp` + `.agents/skills/`) across AI Ultra & AI Pro**, plus **1-Click Web-Chat BYOAI Drawer** | Official Antigravity `ConversationService` (`CreateConversation` / `GetConversation`) lets clicking `Build my film` in Studio spawn & monitor a live Antigravity session automatically, while BYOAI opens the product to web-chat-only users (`>5x` TAM). |
| **2** | **Antigravity Rules Format** | Cursor-style `globs: [...]` YAML frontmatter in `.agents/rules/` | **Directory-scoped `AGENTS.md` + `episodes/AGENTS.md` (`<24 KB`/file, `<20k` token budget)** + `.agents/rules/*.md` (`trigger: model_decision`) + `.agents/skills/*/SKILL.md` | Matches official Google Antigravity customization discovery rules (`agy-customizations`) so workspace context stays `<1,500` tokens idle. |
| **3** | **3D Generation Paradigm** | Raw imperative Three.js codegen per video | **Hybrid `90/10` Engine:** `90%` Zod `scene.json` (semantic sockets + bone camera presets + relative `word[i]` anchors) + `10%` sandboxed `beats/*.ts` & `props/*.ts` | Cuts LLM token consumption `>80%`, eliminates blind `[x,y,z]` guessing, and enables bidirectional mouse gizmo co-directing (`userLockedPaths`). |
| **4** | **Style System Scalability** | Hardcoded `z.enum(["cinema-3d", "ink-storybook", "pixel-diorama"])` & raw `THREE.MeshStandardMaterial` in custom props | **Pluggable `defineStylePack()` Registry (`@mehan-studio/styles`) + Semantic Material Slots `ctx.material(role)`** | Both `90%` declarative props and `10%` custom code props/beats automatically adapt lighting, surface shaders, post-FX, and captions across `5` launch styles and `N` future Style Packs. |
| **5** | **Simulation vs. Animation** | Either mixing `WASD` game UI into film timelines OR maintaining two separate 3D engines (`Rapier` + `cannon-es`) | **1 Shared Engine (`Three.js >=0.179` + `jolt-physics` WASM `MIT`), 2 Clean Modes:** `v1.0` **Film Studio** (`renderAt(t)`) $\rightarrow$ `v1.5` **Sandbox Lab** (`step(dt)` + **`[V] Record Take`**) | Eliminates duplicate WASM physics engines while keeping each UX mode 5-second clear; live `v1.5` stunts record directly into `takes/*.f32.bin` to become editable `renderAt(t)` films. |
| **6** | **Physics & Take Storage** | Baking physics keyframes directly into `scene.json` arrays | **Binary Float32 Sidecars (`episodes/<slug>/takes/*.f32.bin`)** referenced by 1-line metadata in `scene.json` | Prevents `150,000+` floats from bloating `scene.json` to `~2.5 MB` (`~700,000` LLM tokens!), keeping `scene.json` `<5 KB` and `renderAt(t)` lookup `<1ms`. |
| **7** | **Character Base Rig, Motion Bank & 3-Mode Asset Assembly** | Bundling `Xbot.glb` from `thuann-vn/claude-3d-animated-shorts` or coding every 3D object & animation from scratch per prompt | **Stylized 3D Stickman Default (`rigStyle: "stickman"`, `~3.7 HH`) + `MehanRig` Mannequin (`64` presets, `0.22s` stateless crossfade, seated upper-body layering) + `16` Universal Object Motion Formulas + Local Asset Bank (`75` offline `.glb`s + `custom-library/asset-bank/` 1-Click `Sand3D` pinning) + 3-Mode `assetPolicy` (`local_only \| smart_hybrid \| custom_code`)** | `Xbot.glb` originates from Adobe Mixamo (prohibiting raw SDK/asset-pack redistribution). Stylized 3D Stickman + `64` character motions + `16` object formulas + `75+` local `.glb` assets let AI focus `100%` on staging and storytelling with zero build-from-scratch token waste. |
| **8** | **TTS Runtime & Word Alignment** | Assuming `kokoro-js` has JS word timings & calling `blixt/phonon` directly in Node CLI; using ARPABET-only aligner for Indonesian | **Browser WebGPU Worker `blixt/phonon` (`phonon-31m-en`, `Apache-2.0`)** + Node/WASM `Kokoro-82M` / commercial-verified `Piper` / `Sherpa-ONNX VITS` + same-origin `Voicebox` proxy (`Qwen3-TTS` / `Chatterbox`) + `MicDspProcessor`, aligned via **`pronunciation-scoring` (`en`) & `sherpa-onnx` WASM (`id`/multilingual)** + Zero-Block OS Draft TTS | Respects `blixt/phonon`'s WebGPU browser architecture, avoids C++ `node-gyp` failures on `sherpa-onnx-node`, verifies `id` voice licenses explicitly (`U-04`), and delivers accurate word timings across English and Bahasa Indonesia at `$0`. |
| **9** | **Music & Foley (`$0`)** | Paid cloud credits or thin pure-oscillator 8-bit background music | **Multi-Layer `CC0` Acoustic Stems (`.opus`: `bed`, `pulse`, `climax`) + Frame-Accurate `SoundKitSynth`, `AutoSoundDirector` & ~80 `CC0` Foley Cues** in `OfflineAudioContext` (`-14 LUFS`, `0.25s` Silence Drop, 3D motion stereo pan/whoosh) | Cinematic soundtrack depth with `100%` immunity to YouTube Content ID claims and `$0` recurring cost. |
| **10** | **WebCodecs Export & Audio Codec** | Assuming Playwright's bundled open-source Chromium encodes patented AAC (`mp4a.40.2`), appending chunks sequentially without seek offsets, or bundling `LGPL` FFmpeg WASM | **Prefer Installed OS Chrome/Edge (`channel: 'chrome' \| 'msedge'`) for Native Hardware H.264 + OS AAC MP4**, with **zero-`LGPL` native WebCodecs `Opus` (`MP4`/`WebM`) fallback** on bare Chromium, rational `frameIndex / fps` timing, `await canvasSource.add()` backpressure, and random-access `X-Write-Offset` `/__render/chunk` streaming (`RAM <600 MB`) | Eliminates `LGPL-2.1` relinking obligations completely, prevents corrupted `moov` headers on non-fragmented MP4s, eliminates `720ms` 3-minute A/V drift, and prevents `VideoFrame` VRAM exhaustion. |
| **11** | **Story Genre & Aspect Framing** | Hardcoding `sources.min(2)` in Zod and locking `9:16` pixel math | **`storyGenre: "factual" \| "fiction" \| "promo" \| "simulation_take"`** (`>=2` sources enforced when `"factual"`) + **`canvasFormat: "9:16" \| "16:9" \| "1:1"`** (default `"9:16"`, max `180s`) + **Language-Aware Pixel-Width Caption Fit** + **Typed `EN \| ID` Studio UI** | Supports promos, fiction, and `v1.5` simulation replays without Zod crashes, prevents long agglutinative Indonesian words from colliding with TikTok/Shorts UI buttons, and matches `@alamehan` bilingual parity. |

---

## 5. Pluggable Visual Style System & Launch Presets (`@mehan-studio/styles`)

Every `StylePack` implements `defineStylePack()` covering four synchronized layers—**(1) Lighting & Sky Rig**, **(2) Semantic Material Policy (`metal`, `glass`, `liquid`, `wood`, `fabric`, `stone`, `paper`, `skin`, `emissive`)**, **(3) Post-Processing Pipeline (`Draft 60fps` vs. `Cinema Ultra`)**, and **(4) Caption HUD Theme**—with auto-generated `.webp` preview cards (`mstudio preview-styles`):

1. **`cinema-3d` · *Tactical 3D Cinema* (Default Hero — *Segment Zero* Aesthetic):**
    Articulated 3D characters (`MehanRig` v2 with irregular 2-frame blinks, pupil tracking, visemes & 12-principles hierarchical overlap), 4-stop sky backdrop + motivated warm/cool/rim lighting, soft shadows + contact shadow discs, 3-octave procedural surface maps (`albedoMap`, `bumpMap`, `roughnessMap`), Bokeh Depth-of-Field, and anti-banding film grain.
2. **`illustrated-2d` · *Multi-Plane Illustrated 2D* (*Editorial Multi-Plane Cutout* Aesthetic):**
   Two-tone warm-sun / cool-shadow `CardShade` cel ramp, procedural cold-press watercolor paper variation, wobbly diagonal hand-drawn shadow pen hatching (`onBeforeCompile`), crisp indigo-umber pen contours, and multi-plane optical depth softness.
3. **`ink-storybook` · *Ink & Painted Storybook* (*Ricks Clips / Mr Omi* Aesthetic):**
   `MIT`-ported gouache surface blotches, dynamic Sobel sepia ink outlines, warm vellum sky haze, and editorial Fraunces serif kinetic captions.
4. **`pixel-diorama` · *Crisp Pixel-3D Diorama* (*Science in 8bit / Octopath* Aesthetic):**
   Cutaway tabletop diorama terrain paired with HD-2D tilt-shift miniature blur, crisp resolution-quantized pixel post-processing, and pixel-snapped HUD callouts.
5. **`whitebox-lab` · *Architectural Crash-Test Whitebox* (*RAGE Lab / Mirror's Edge* Aesthetic):**
   Precision `10m / 1m` matte architectural grid (`#f4f6f9`), high-contrast **International Orange (`#ff4d00`)** joint/action accents, refractive cyan glass, and glossy clearcoat vehicle/prop finishes—bridging `v1.0` technical explainers (and `clay_drop` openings) directly into `v1.5` **Sandbox Lab**.

---

## 6. Approved Open-Source Stack & Strict Legal Firewall

### 6.1 Approved Commercial-Safe Dependencies (`MIT` / `Apache-2.0` / `MPL-2.0` / `BSD` / `CC0` / `CC-BY-4.0`)

| System Layer | Selected Packages / Upstream Sources | License | Role in `Mehan Studio` |
|---|---|---|---|
| **UI Shell & Design System** | Vendored **Mehan Design System** (`v1.1` `Tactile Depth` CSS + SIL OFL WOFF2 fonts) + `React 19` + `Zustand` + `lucide-react` | `MIT` / `OFL-1.1` | Progressive-disclosure 2-workspace bilingual (`EN`/`ID`) Studio UI (`Studio \| Asset Library` + Topbar Project Switcher, `+ New Film` Factory Dialog & `(i)` `studio-info-dialog` Channel/System Status), Single-Context `60fps` paginated 12-domain `AssetsTab` 3D Preview Stage, `<Collapsible>`, `<Popover>`, `<ChoiceTiles>`, keyframe scrubber, and `20`-slot undo ring-buffer |
| **3D Stage & Post-FX** | `three` (`>=0.179.0` pinned once in workspace catalog) + `pmndrs/postprocessing` + `@dgreenheck/ez-tree` + `gkjohnson/three-bvh-csg` + `zeux/meshoptimizer` | `MIT` | Deterministic `renderAt(t)` stage, single-pass post-FX, seeded wind-animated LOD trees, fast boolean trench/room cutouts, and `.glb` mesh compression |
| **Physics & Destruction** | `jolt-physics` (`jolt-physics/wasm-compat`) | `MIT` | Unified C++/WASM physics engine powering `v1.0` `JoltBaker` (`takes/*.f32.bin` glass/debris/ragdoll baking) and `v1.5` `Sandbox Lab` vehicles & active ragdolls |
| **Stylized Shaders & Rigging** | Native TypeScript `MehanRig` + `MIT` shader ports adapted from `mromidev/claude-animated-shorts` & `thuann-vn/claude-3d-animated-shorts` (`stickrig` math only, `0` Mixamo `.glb`) | `MIT` | Procedural IK humanoid rig + modular wardrobe, `STYLE_BIBLE` pacing/camera constants, and `Ink & Painted Storybook` shader passes |
| **Local `$0` Voice & Alignment** | `blixt/phonon` (`gradium/phonon-31m-en`) + `kokoro-js` (`Kokoro-82M` q8) + `Piper` (`MIT`/`CC0` voices only) + optional HTTP proxy to `jamiepine/voicebox` + `JamesBelanger/pronunciation-scoring` (`en`) + `k2-fsa/sherpa-onnx` WASM (`id`/multi) | `Apache-2.0` / `MIT` | `44.3 MB` WebGPU TTS with native word timings (`73x–115x` realtime), multi-character local voices, paralinguistic acting bridge (`[whispering]`/`[gasp]`), podcast Mic DSP, and `10ms` forced word alignment |
| **Music, Foley & 3D Assets** | Internal `SoundKitSynth` + `AutoSoundDirector` DSP, bundled `Sandflow/sand3d` (`Apache-2.0`) + 100K HuggingFace `Sand3D` (`#usda 1.0 -> .glb`), `LocalAssetBank`, & curated `CC0` packs | `Apache-2.0` / `CC0-1.0` / `CC-BY-4.0` | Copyright-proof multi-layer acoustic stems (`bed`, `pulse`, `climax`), frame-accurate Foley & room tone, `75` offline `Sand3D` + everyday articulated `.glb` props, `64+16` zero-token motion presets, and permanent `custom-library/asset-bank/` pinning |
| **Streaming Export & QA** | `playwright` + `mediabunny` (`StreamTarget`, `CanvasSource`) + `VisualAudioScoreGate` | `Apache-2.0` / `MPL-2.0` | Hardware-accelerated `60fps` MP4 (`H.264 + OS AAC`) & royalty-free `Opus` fallback streaming sink (`RAM <600 MB`, `0` `LGPL`/`GPL` codecs), `3×3` `contact-sheet` review, 12-point 6-Cues `mstudio score`, and 6-check `Mp4Probe` |

### 6.2 Strict Legal & License Blacklist (Enforced Automatically by `pnpm check:licenses`)
- **Forbidden Code Packages:** `@theatre/studio` (`AGPL-3.0`), `OpenMontage` / `OpenChatCut` (`AGPL-3.0`), `echogarden` (`GPL-3.0`), bundled `FFmpeg` binaries or WASM codecs (`GPL-3.0` / `LGPL-2.1`, incl. `@mediabunny/aac-encoder`), `twick` (`SUL v1.0`), `Remotion` (commercial seat license), `HyperFrames` (slow render bottleneck), and `video-talkcraft` / `SeeCut` (`PolyForm-Noncommercial`).
- **Forbidden Model Weights & Proprietary Meshes:** `phonon-40m-*` (`CC BY-NC 4.0`), `OmniVoice` inside `Voicebox` (`CC-BY-NC`), `CC-BY-NC` community `Piper` voices, and raw Adobe Mixamo character/animation `.glb`/`.fbx` files (`Xbot.glb`).
- **Forbidden Reference Media:** Third-party channel frame captures (`references/frames/`, `references/sheets/`) must never enter Git or release bundles.

---

## 7. End-to-End User Experience, 4 Local QA Gates & Hard Scope Boundaries

### 7.1 5-Second Arrival & Dual Co-Directing Loop
1. **3-Second Interactive Boot (`0 MB` Blocker):** Running `mstudio dev` opens **Mehan Studio** (`127.0.0.1`) directly onto an interactive `60fps` **Gold Master Starter Film** (`lakeside-to-horizon`, a complete ~1-minute 6-scene `16:9` widescreen story pre-bundled with neural `.wav` voiceover audio and `word-map.json`) across 2 calm primary workspaces: **`Studio | Asset Library`** (with Channel Identity & System Status tucked inside the top-bar `(i)` dialog).
2. **Pre-Build Controls:** Duration pills (**`Quick test (8s)` | `Short (15s)` | `Standard`**), canvas framing (**`9:16` | `16:9` | `1:1`**), **Style Pack** selector, and a single **`Autopilot`** switch alongside **`Build my film`** (spawning Antigravity via `ConversationService` when connected, or opening the **1-Click BYOAI Drawer**).
3. **Live 3D Stage Build-Up & 6 Crew Roles:** Instead of wasting GPU on a toy mascot waiting room, the main 3D viewport assembles the actual film live as the 6-role progressive skill router runs (*1. Director & Fact-Checker $\rightarrow$ 2. Voice & Word-Index Mapper $\rightarrow$ 3. World & Kitbash Builder $\rightarrow$ 4. Custom Beat/Prop Coder $\rightarrow$ 5. Cinematographer & `-14 LUFS` Audio Mixer $\rightarrow$ 6. QA Inspector*).
4. **Conflict-Proof Co-Directing:** Dragging cameras, lights, or props with mouse gizmos writes atomically to `scene.json` (`userLockedPaths` + `.history/01..20.json` undo ring) without reloading WebGL; circling regions on screen writes revision notes to `selection.json` for targeted AI edits; editing script text recomputes downstream cues in `<2ms` (`0` AI tokens) via `{ beatId, wordIndex, offsetSec }`.

### 7.2 Four Automated Gates Before Export (`0` Token Gates 1–3 + `1x` Contact Sheet)
- **Gate 1 — *3D Math, Raycast & Pixel Safe-Zone Linter* (`<25ms`, `0` Tokens):** Verifies zero floating/intersecting props, unobstructed actor face visibility inside the active camera frustum, and `0 px` overlap between rendered caption pills (including long Indonesian words) and TikTok/Shorts/Reels UI overlays.
- **Gate 2 — *AST Determinism, Semantic Material & Dispose Gate* (`<15ms`, `0` Tokens):** Rejects `Math.random`, `Date.now`, `performance.now`, timers, network/DOM globals, raw unstyled Three.js materials, or untracked GPU allocations inside `beats/*.ts` and `props/*.ts`.
- **Gate 3 — *Retention & Genre Gate* (`<5ms`, `0` Tokens):** Enforces `>=2` verified citations when `storyGenre === "factual"`, flags static shots `>2.5s`, checks `3s` opening hook density, and trims post-climax tails `>1.5s`.
- **Gate 4 — *12-Point 6-Cues `VisualAudioScoreGate`, `3×3` Contact-Sheet & 6-Check `Mp4Probe`*:** Evaluates all 6 quality cues—(1) lighting tonal range (`>= 110/255`), (2) surface texture (`<= 35%` flat fill), (3) camera framing & shot variety, (4) motion continuity (`0` blank/flash/frozen runs), (5) `-14 ± 0.5 LUFS` loudness mastering, and (6) `<= 1.5`-frame hit-point audio sync (`mstudio score`, `>= 10/12` shipping bar)—renders a `3×3` keyframe sheet for single-pass multimodal review, streams `60fps` MP4 to `.part.mp4`, verifies `Mp4Probe`, and promotes `publish-pack/` (`short.mp4`, `thumbnail-01..03.png` with `Profile Grid` preview, description, and source citations).

### 7.3 Hard `v1.0` Anti-Bloat Boundaries (Permanently Rejected or Sequenced)
1. **No Multi-Track CapCut/Premiere NLE:** Sequence editing stays cleanly anchored to `BeatTimeline` + `scene.json`.
2. **No In-App 3D Mesh Modeler, Shader Node Graph, or Heavy CUDA Text-to-3D:** Handled cleanly by `KitbashCore`, `CC0` catalog, and `defineProp()`.
3. **No Cloud Rendering SaaS, Account Login, Trend Scrapers, or OAuth Auto-Upload:** `100%` private local tool outputting ready-to-post `publish-pack/`.
4. **Strict Phase Sequencing (`v1.0` Before `v1.5`):** Ship `v1.0` (**Core Engine + Scalable `StylePack`s + Film Studio**) to `100%` production completion first (Phases `0–7`), then mount **`v1.5` (`Sandbox Lab` + `[V] Record Take`)** in Phase `8` atop the already-proven `jolt-physics` + `takes/*.f32.bin` foundation.
