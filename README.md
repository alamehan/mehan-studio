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
| Inspect a complete ~1-minute 5-scene multi-location story out of the box | [5-Scene Full Story (`story-morning-to-horizon`) →](./templates/starter-workspace/episodes/story-morning-to-horizon/script.md) · [15s Starter (`starter-nobel-jar`) →](./templates/starter-workspace/episodes/starter-nobel-jar/script.md) |
| Check commercial output rights and permissive third-party attributions | [License](./LICENSE) · [Third-Party Notices](./THIRD_PARTY_NOTICES.md) |

## Highlights

- **Simple on Surface, Power on Demand:** Calm progressive-disclosure Studio UI built on **Mehan Design System** (`v1.1` Tactile Depth)—start any story from one plain sentence at the top bar, switch scenes visually across the Multi-Scene Strip, and open detailed voice, socket/cutaway, or sound controls only when you want them.
- **Universal Multi-Scene Full Stories (`15s` Shorts to Multi-Minute Films):** Compose multi-location stories (`scenes[]`) traveling across bedrooms, city streets, cafes, parks, harbors, or outer worlds—complete with stylized 3D Stickman characters (`rigStyle: "stickman"`), seated `"seat"` socket poses, `walkTo` stage locomotion, and crisp scene transitions (`cut`, `whip_pan`, `crossfade`, `flash_cut`).
- **Local Asset & Motion Bank (`75+` Offline 3D Props, `64` Character Motions & `16` Object Motion Formulas):** Ships with **`75` offline `Sand3D` (`Apache-2.0`) & everyday `.glb` props** (`<2.5 MB` total, `0` internet needed), **1-Click `Pin / Save to Local Bank`** (`custom-library/asset-bank/` on Node or IndexedDB in static web mode) to permanently cache any of 100,000+ `Sand3D` (`CC-BY-4.0`) Hub models, **`64` categorized character motion presets** (with `0.22s` smoothstep crossfade & seated upper-body layering), **`16` universal object motion formulas** (`6` ambient loops + `10` beat-triggered physical motions even for static props), an interactive **`Assets` 3D Showcase Tab**, and a **3-Mode Asset Assembly Policy** (`Local Bank Only` · `Smart: Local First` · `Custom Code`).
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
| `pnpm harvest:sand3d [--shards N]` | Pack `1,000` `Sand3D` (`CC-BY-4.0`) `.glb` assets per single `.s3dpack` shard file into `custom-library/sand3d-packs/` (`<1ms` offline random access) |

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
| `@mehan-studio/schema` | Zod contracts (`SceneDocumentV1Schema` incl. multi-scene `scenes[]`, `StorySceneActSchema`, `AssetAssemblyPolicySchema`, `ObjectIdleMotionSchema`, `ObjectActionMotionSchema`, `CastRigStyleSchema`, `PhysicsBakeSpecV1Schema`), `[[Display\|Spoken]]` stitcher, `MSTK` binary `TakeBuffer`, `scene-patcher`, and generated JSON Schemas |
| `@mehan-studio/ui` | Offline-locked **Mehan Design System** (`v1.1` `design-system.css` + SIL OFL WOFF2 fonts) and progressive-disclosure primitives (`Collapsible`, `Popover`, `ChoiceTiles`, `SplitButton`, `Drawer`) |
| `@mehan-studio/sdk-sandbox` | Typed `defineProp()`, `defineBeat()`, and semantic `ctx.material(role)` sandbox API |
| `@mehan-studio/styles` | Pluggable `defineStylePack()` registry, 3-octave procedural surface/sky maps + 5 launch styles (`cinema-3d`, `illustrated-2d`, `ink-storybook`, `pixel-diorama`, `whitebox-lab`) |
| `@mehan-studio/assets-core` | Offline `Sand3D` (`Apache-2.0`) + articulated everyday `.glb` prop library (`75` offline `.glb`s + runtime `LocalAssetBank` catalog merger), **`64` character motion presets + `16` object motion formulas** (`motionBank.ts`), pre-voiced showcase audio, and `CC0` prop/costume/stem/SFX catalog (`catalog-index.json`, `0` Mixamo files) |
| `@mehan-studio/engine` | Deterministic Vanilla `Three.js` multi-scene `StageRuntime.renderAt(t)`, stylized 3D Stickman & `MehanRig` v2 (`64` presets, stateless `0.22s` crossfade, seated upper-body layering, `walkTo` locomotion, blinks, pupil tracking & visemes), `ObjectMotionEvaluator`, `StageAtmosphereFx`, `KitbashCore`, `CameraSolver`, `TakePlayer`, and `CaptionHudLayer` |
| `@mehan-studio/pipeline` | Local `Kokoro-82M` TTS/Voicebox bridge, `ViterbiAligner`, `SoundKitSynth` + `AutoSoundDirector`, `-14 LUFS` EBU R128 `OfflineMixer`, pure-TS `Sand3D` (`#usda 1.0 -> .glb`) compiler, `Sand3dPackCodec` / `Sand3dPackVault` (`1,000`-asset `.s3dpack` local shards), `LocalAssetBank` (`custom-library/asset-bank/`), 3-mode `assetPolicy` `UniversalPromptDirector`, `JoltBaker`, and `<50ms` gates |
| `@mehan-studio/studio` | Bilingual (`EN`/`ID`) progressive-disclosure React 19 + Vite 5-tab Visual Studio (`Studio \| Films \| Assets \| Styles & Brand \| Settings`, Single-Context `60fps` `AssetsTab` 3D Audition Stage, Multi-Scene Strip, `Sand3dLibraryDrawer`, `MicDspProcessor`, self-healing `ByoaiDrawer`, `agyBridge`, and hardened `127.0.0.1` RPC server) |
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
