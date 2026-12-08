<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme-header-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/readme-header-light.svg" />
    <img alt="Mehan Studio" src="./assets/readme-header-light.svg" width="100%" />
  </picture>

  <p>
    <strong>English</strong> · <a href="./README.id.md">Bahasa Indonesia →</a>
    &nbsp;&nbsp;·&nbsp;&nbsp;
    <a href="./docs/MASTER-CHARTER.md"><strong>✨ Explore Master Charter</strong></a> ·
    <a href="./LICENSE">Commercial Single-Seat License</a>
  </p>
</div>

> ✨ Local-first 3D short-film & physics studio for AI coding agents with pluggable styles and zero-cost audio — crafted by @alamehan
>
> `threejs` `3d-animation` `short-video` `webcodecs` `jolt-physics` `ai-agents` `antigravity`

## Why Mehan Studio Exists

Creating standout animated 3D Shorts usually forces creators into an expensive corner: either spend days wrestling complex 3D timelines by hand, or chain together AI video tools that burn through coding quotas and demand separate monthly subscriptions for voiceovers, background music, and cloud rendering. Worse, first-generation code-driven video tools ask AI models to write hundreds of fragile 3D math lines from scratch for every single shot—leaving you unable to adjust a camera angle without breaking the whole scene.

**Mehan Studio** turns your existing AI coding assistant into a calm, local-first 3D film studio running privately on your own machine. Ninety percent of every episode is expressed as clear, compact staging—who stands where, how the camera frames the moment, and which spoken word triggers the cut—while bespoke 3D effects and physics simulations plug in cleanly without bloating your AI context. Switch your entire film across distinct 3D visual styles in one click, adjust cameras with live mouse controls that protect your manual edits, or paste replies from any free web AI chat when you want zero quota burn.

## Explore Right Now

| What you want to do | Where to go |
| :--- | :--- |
| Understand the product vision, market positioning, and federation design | [Master Product & Architecture Charter →](./docs/MASTER-CHARTER.md) |
| Review the phased technical architecture, schemas, and edge-case matrix | [Execution Blueprint & Risk Audit →](./docs/EXECUTION-BLUEPRINT.md) |
| Inspect pre-voiced showcase episodes (`16:9` Sand3D Cinema, `5`-scene story & `9:16` Shorts) | [Lakeside Sunset (`style-6-lakeside-sunset`) →](./templates/starter-workspace/episodes/style-6-lakeside-sunset/script.md) · [5-Scene Full Story (`story-morning-to-horizon`) →](./templates/starter-workspace/episodes/story-morning-to-horizon/script.md) · [15s Starter (`starter-nobel-jar`) →](./templates/starter-workspace/episodes/starter-nobel-jar/script.md) |
| Check commercial output rights and permissive third-party attributions | [License](./LICENSE) · [Third-Party Notices](./THIRD_PARTY_NOTICES.md) |

## Highlights

- **Guided 6-Stage Animation Factory (`Simple on Surface, Power on Demand`):** Calm progressive-disclosure Studio UI built on **Mehan Design System** (`v1.1` Tactile Depth)—submit one plain prompt + optional `DirectorBrief` controls (`Stickman 3D` / `Mannequin` / `Object-Only Cinema`, `16:9` / `9:16` / `1:1`, voice language, light mood, and `Clean Cinema` vs. `Shorts Karaoke` subtitles) and watch the 6-stage pipeline (`Script & Scenes -> 3D Stage & Vault -> Neural Voice -> Foley & -14 LUFS -> Camera & Subtitles -> Safe-Zone QA`) assemble a ready-to-play film automatically.
- **Universal Multi-Scene & Cast-Free Object Cinema (`15s` Shorts to Multi-Minute Films):** Compose multi-location character stories (`scenes[]` with stylized 3D Stickman rigs, seated `"seat"` socket poses, `walkTo` locomotion, and `cut` / `whip_pan` / `crossfade` / `flash_cut` transitions) or pure cast-free `16:9` nature & product cinema (`cast: []`) with automatic 3-depth biome set-dressing, Rule-of-Thirds camera framing, and lateral parallax drift.
- **Sovereign Local 12-Domain `sand3d-vault` & 3-Level Custom Asset Foundry:** Ships with **`75` bundled `.glb` props** (`<2.5 MB` total, `0` internet needed) plus a sovereign git-ignored **`custom-library/sand3d-vault/`** organized across **12 semantic domains** (`01-articulated` .. `12-cad-mechanical`, Brotli `vault-index.s3didx`, Dual-LOD `glbProxyBytes`, parametric `dna-programs/*.s3dsrc`, cached `sand3d` wheel, and incremental delta-sync via `pnpm sync:sand3d` with `0` runtime HuggingFace calls once populated). Every asset supports **3-level animation** (Level-1 `s3d_joint` hinges/sliders, Level-2 `s3d_part` named sub-part transforms, and Level-3 Pure-TS Custom Asset Foundry + `promoteAssetPartToJoint`) alongside **`64` character motion presets** and **`16` universal object motion formulas**.
- **Featherweight Browser Preview + Cinema-3D HDR Rendering & Streamed `1080p60` Export:** Live editing defaults to featherweight `Draft 60fps` (`540p`, Dual-LOD proxy meshes, active-act shadow virtualization, and code-split lazy tabs/exporters), offers a 1-click **`HD Frame`** `1080p` PNG snapshot, and upgrades automatically to **`Ultra HD` (`1080p60`)** on `Export MP4`—streaming `2 MiB` chunks directly to disk on `127.0.0.1` (`0 MB` browser RAM accumulation) with mood-matched `Sky.js` `PMREM` IBL, planar reflective water, single-draw-call `InstancedMesh` 3D meadow grass, Screen-Space Contact AO, Vogel focal-plane optical bokeh, and `HalfFloatType` `ACESFilmic` HDR post-processing.
- **Zero Extra Monthly Subscriptions:** Neural `Kokoro-82M` voice synthesis, podcast-grade laptop microphone cleanup, word-level caption timing, copyright-safe acoustic scores, automatic frame-accurate hit-point sound effects & stereo room tone, and hardware-accelerated 60fps video export all run locally on your machine.
- **One Story, Five Scalable Visual Style Packs + Free Web-AI (BYOAI):** Swap an entire multi-scene film between *Tactical 3D Cinema*, *Multi-Plane Illustrated 2D*, *Ink & Painted Storybook*, *Crisp Pixel-3D Diorama*, and *Architectural Whitebox* in one click, or paste replies from any free web AI chat with automatic JSON & asset self-healing.
- **Broadcast-Checked Publish Packs & 6-Cues Scorecard:** Instant mathematical linters verify per-scene spatial grounding and caption safe zones across `9:16`, `16:9`, and `1:1` while `mstudio score` audits tonal lighting, surface texture, zero frozen frames, `-14 LUFS` loudness, and `<=1.5`-frame hit-point audio sync before streaming crisp `60fps` MP4 video.

---

## For Developers & Technical Details

<details>
<summary><strong>🛠️ Quickstart, Installation &amp; CLI Commands</strong></summary>

### Monorepo Setup & Verification

Requires **Node.js `>= 22.20.0`** and **pnpm `>= 11.0.0`**.

```bash
pnpm install
pnpm build

# Launch the local Studio immediately with pre-voiced multi-scene & single-scene showcase films (or double-click START-STUDIO.cmd on Windows)
pnpm dev

# Build a 100% static serverless web bundle (dist-web/) ready for GitHub Pages (e.g. /mehan-studio/) with in-browser MP4 export
pnpm build:web

# Full verification suite
pnpm sync:ds --check
pnpm check:licenses
pnpm typecheck
pnpm test
pnpm test:e2e
```

### Buyer Workspace Scaffolding & Upgrade

```bash
# Pack a source-free commercial release bundle (0 *.ts files, 0 sourcemaps)
pnpm pack:release

# Initialize a creator workspace from a local release bundle (or via `npx create-mehan-studio` once published)
node ./packages/create-mehan-studio/dist/bin.js my-films --bundle ./release/mehan-studio-bundle-v0.1.0.tgz
cd my-films

# Launch the local 127.0.0.1 Studio immediately (optional: run `pnpm install` before headless `bake` / `render`)
npx mstudio dev

# Upgrade engine & .agents skills while leaving episodes/, custom-library/, and channel-brand.json untouched
npx mstudio upgrade --bundle ../release/mehan-studio-bundle-v0.1.1.tgz
```

### `mstudio` (alias `short`) CLI Reference

| Command | Purpose |
| :--- | :--- |
| `mstudio init [dir]` | Scaffold a buyer workspace with `.gitignore`, `.agents/skills/`, and `starter-nobel-jar` |
| `mstudio dev [--port 4321]` | Launch the local `127.0.0.1` bilingual 5-tab Visual Studio (`COOP/COEP` + closure CSRF) |
| `mstudio doctor` | Probe WebGL2 hardware GPU renderer, WebCodecs H.264/AAC/Opus support, and Antigravity bridge |
| `mstudio catalog [--query <q>]` | Search procedural & `CC0` rigs, props, semantic sockets, acoustic stems, and Foley SFX |
| `mstudio align <slug>` | Synthesize local voiceovers and emit `word-map.json` + compact `<400`-token `word-digest.txt` |
| `mstudio bake <slug>` | Step deterministic `jolt-physics` WASM (`physics-spec.json`) into aligned `MSTK` `takes/*.f32.bin` |
| `mstudio patch-scene <slug> --ops ...` | Apply `baseSha256`-verified patches to `scene.json` while honoring `userLockedPaths` |
| `mstudio lint <slug>` | Run `<50ms` zero-token `MathSafeZoneLinter`, `AstGate`, and `RetentionGate` |
| `mstudio score <slug>` | Run the 12-point 6-Cues visual, motion, `-14 LUFS` loudness, and `<=1.5f` hit-point sync scorecard |
| `mstudio contact-sheet <slug>` | Render a single `3×3` keyframe sheet for low-token multimodal visual review |
| `mstudio preview-styles` | Deterministically render `.webp` showcase preview cards for every registered `StylePack` |
| `mstudio render <slug>` | Stream `60fps` WebCodecs video (`X-Write-Offset`, `<600 MB` RAM), run `Mp4Probe`, and emit `publish-pack/` |
| `mstudio upgrade [--bundle <tgz>]` | Update `.mehan-studio/packages/` and `.agents/` with `0` diff to user episodes |
| `mstudio mcp` | Start the JSON-RPC 2.0 `stdio` MCP server registered in `mcp_config.json` |
| `pnpm sync:sand3d [--starter \| --full]` | Incrementally harvest & delta-sync `Sandflow/sand3d-*` (`CC-BY-4.0`) into `custom-library/sand3d-vault/` across 12 semantic domains (Dual-LOD `.s3dpack` + Brotli `vault-index.s3didx` + `dna-programs/*.s3dsrc`) |

</details>

<details>
<summary><strong>🏗️ Architecture, Specifications &amp; Repository Map</strong></summary>

Full architectural decisions and schemas live in **[docs/MASTER-CHARTER.md](./docs/MASTER-CHARTER.md)** and **[docs/EXECUTION-BLUEPRINT.md](./docs/EXECUTION-BLUEPRINT.md)**.

```mermaid
flowchart LR
  Idea["Story Idea / BYOAI Paste"] --> Scene["90% Declarative scene.json + Dual [[Display|Spoken]]"]
  Scene --> Align["Local Voice + ViterbiAligner (word-map.json)"]
  Scene --> Bake["JoltBaker WASM (MSTK takes/*.f32.bin)"]
  Align --> Lint["Zero-Token Gates (<50ms Math + AST + Retention)"]
  Bake --> Stage["Deterministic StageRuntime.renderAt(t) + StylePacks 1..N"]
  Lint --> Stage
  Stage --> Studio["Local 127.0.0.1 Bilingual 5-Tab Studio UI"]
  Stage --> Export["Random-Access WebCodecs 60fps Exporter + 6-Check Mp4Probe"]
  Export --> Pack["publish-pack/ (short.mp4 + 3 Thumbnails + description.md + sources.json)"]
```

### Workspace Packages

| Package | Responsibility |
| :--- | :--- |
| `@mehan-studio/schema` | Zod contracts (`SceneDocumentV1Schema` incl. multi-scene `scenes[]`, `captionStyle`, Level-2 `propActions[].part`, `StorySceneActSchema`, `AssetAssemblyPolicySchema`, `ObjectIdleMotionSchema`, `ObjectActionMotionSchema`, `CastRigStyleSchema`, `PhysicsBakeSpecV1Schema`), `[[Display\|Spoken]]` stitcher, `MSTK` binary `TakeBuffer`, `scene-patcher`, and generated JSON Schemas |
| `@mehan-studio/ui` | Offline-locked **Mehan Design System** (`v1.1` `design-system.css` + SIL OFL WOFF2 fonts) and progressive-disclosure primitives (`Collapsible`, `Popover`, `ChoiceTiles`, `SplitButton`, `Drawer`) |
| `@mehan-studio/sdk-sandbox` | Typed `defineProp()`, `defineBeat()`, and semantic `ctx.material(role)` sandbox API |
| `@mehan-studio/styles` | Pluggable `defineStylePack()` registry, 3-octave procedural surface/sky maps + 5 launch styles (`cinema-3d`, `illustrated-2d`, `ink-storybook`, `pixel-diorama`, `whitebox-lab`) |
| `@mehan-studio/assets-core` | Offline `Sand3D` (`Apache-2.0`) + articulated everyday `.glb` prop library (`75` offline `.glb`s + runtime `LocalAssetBank` catalog merger), **`64` character motion presets + `16` object motion formulas** (`motionBank.ts`), pre-voiced showcase audio, and `CC0` prop/costume/stem/SFX catalog (`catalog-index.json`, `0` Mixamo files) |
| `@mehan-studio/engine` | Deterministic Vanilla `Three.js` multi-scene `StageRuntime.renderAt(t)` (`Sky.js` `PMREM` IBL + active-act shadow virtualization), `HalfFloatType` `StylePostProcessor` (Screen-Space Contact AO, Vogel bokeh, HDR bloom & `ACESFilmic`), Dual-LOD 3-level `ArticulatedGlb` (authentic PBR, `COLOR_0`, `s3d_part` & `s3d_joint`), reflective water & `InstancedMesh` grass `KitbashCore`, stylized 3D Stickman & `MehanRig` v2, `CameraSolver` (Rule-of-Thirds + parallax drift), and `CaptionHudLayer` (`cinema_clean` & `karaoke_pill`) |
| `@mehan-studio/pipeline` | Local `Kokoro-82M` TTS/Voicebox bridge, `ViterbiAligner`, `SoundKitSynth` + `AutoSoundDirector`, `-14 LUFS` EBU R128 `OfflineMixer`, pure-TS `Sand3D` v2 (`#usda 1.0 -> Dual-LOD PBR .glb`) compiler, 12-domain `Sand3dPackCodec` / `Sand3dPackVault` (`custom-library/sand3d-vault/`), `CustomAssetFoundry` (`promoteAssetPartToJoint` & declarative foundry), `LocalAssetBank`, Guided `DirectorBrief` `UniversalPromptDirector`, `JoltBaker`, and `<50ms` gates |
| `@mehan-studio/studio` | Bilingual (`EN`/`ID`) code-split React 19 + Vite 5-tab Visual Studio (`Studio \| Films \| Assets \| Styles & Brand \| Settings`, Guided `+ New Film` 6-Stage Animation Factory, 1-click `HD Frame` snapshot, disk-streamed `1080p60` `BrowserMp4Exporter`, Single-Context `AssetsTab` with Sub-Parts & Rig Joint drawer, `Sand3dLibraryDrawer`, `MicDspProcessor`, self-healing `ByoaiDrawer`, `agyBridge`, and hardened `127.0.0.1` RPC server) |
| `@mehan-studio/cli` | `mstudio` / `short` CLI, `stdio` MCP server, `X-Write-Offset` `WebCodecsRunner`, `VisualAudioScoreGate`, and 6-check `Mp4Probe` |
| `create-mehan-studio` | Zero-dependency `MIT` workspace scaffolder and `.tgz` bundle installer |

</details>

<details>
<summary><strong>🧭 Design Boundaries, Licensing &amp; Verification Gates</strong></summary>

- **Hybrid `90/10` Determinism:** `90%` of scenes stay in `<5 KB` declarative `scene.json` + aligned binary `MSTK` `.f32.bin` sidecars so LLM token usage drops by `>80%`, while the `10%` custom TypeScript modules pass `AstGate` (banning `Math.random`, wall-clock timers, mutable module globals, and raw unstyled materials) so out-of-order `renderAt(t)` scrubbing is pixel-identical.
- **Zero-`GPL` / Zero-`LGPL` Commercial Firewall (`pnpm check:licenses`):** Automated lockfile, asset, and voice-model scanning blocks `AGPL` (`@theatre/studio`), `GPL`/`LGPL` (including FFmpeg WASM / `@mediabunny/aac-encoder`), `CC-BY-NC` voice weights (`phonon-40m`, `OmniVoice`, `id_ID-news_tts`), and Mixamo `Xbot.glb` meshes. WebCodecs prefers native OS `chrome`/`msedge` hardware H.264 + AAC and falls back cleanly to royalty-free WebCodecs `Opus`.
- **Localhost Isolation & Privacy:** The Studio server binds strictly to `127.0.0.1`, enforces `COOP/COEP` isolation, scrubs `<meta name="ms-csrf">` into a private module closure before episode scripts execute, and rejects stale `baseSha256` writes (`HTTP 409`).
- **Sequenced Simulation Roadmap (`v1.0` -> `v1.5`):** `v1.0` ships the complete declarative **Film Studio** and `JoltBaker` pipeline first; `v1.5` mounts interactive RAGE-style **Sandbox Lab** gameplay recording directly into the shared `MSTK` `takes/*.f32.bin` format.

</details>

---

Designed and built with care by **[M. Raihan Rafiiful Allaam (@alamehan)](https://alamehan.github.io)** — *Product Designer & Product Engineer*. Licensed under the [Mehan Studio Commercial Single-Seat License](./LICENSE) ([Third-Party Notices](./THIRD_PARTY_NOTICES.md)).
