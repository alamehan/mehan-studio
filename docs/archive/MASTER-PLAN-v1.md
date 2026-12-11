# Mehan Studio — Cinematic Quality Master Plan

> **Status:** Archived on 2026-12-11. Superseded by [MASTER-PLAN.md](../MASTER-PLAN.md) (v2). Kept as the P0–P7 delivery record.
> **Goal:** Every film created from an idea through the Pipeline (AI Agent, free API key, or BYOAI copy/paste) reaches the visual and motion quality of the SegmentZero reference shorts, for any kind of scene (indoor/outdoor, weather, time of day, small room to vast valley), in 16:9 by default and equally well in 9:16 / 1:1, on any device, for free, hosted as a static site on GitHub Pages.

---

## 1. Verified Diagnosis (evidence-based, 2026-12-10)

Measured against six reference shorts in `extras/gold-example-from-segmentzero/` and three of our renders (`alamehan-sand-locomotive`, `alamehan-midnight-spark`, `lakeside-to-horizon`):

| Layer | Reference | Ours |
|---|---|---|
| Set dressing | Every set is dense (shelves of bottles, layered forest, snow banks) with foreground / midground / background | A handful of props in empty space; repeated generic rooms; floating diorama islands |
| Cinematography | Continuous smooth camera motion; varied angles (POV, top-down, ground-level tracking, object inserts); pacing adapts per film (median shot 1.7 s to 15 s) | Static centred medium-wide framing; jerky motion (highest p90 frame-difference spikes); camera flies through walls between keyframes |
| Light | Motivated sources (window, candle, overcast sun), soft shadows, AO, atmospheric haze | Flat; dark crushed interiors (p95 crushed pixels 7.7 % vs 1.7 %); reds shift to salmon |
| Secondary motion / VFX | Volumetric steam, snow, sparks, leaves, true motion blur | Points / 1 px lines, opaque sphere steam, no motion blur |
| Render | AgX/Filmic-like grade, motion blur, clean AA, gentle DoF only on close-ups | 12-tap ghost DoF on every shot (median sharpness 479 vs 1559), X-shaped bloom, no AA, ineffective tone mapping |

**Root causes are systemic, not sample-specific:**
1. No compiler from Story Brief to Scene: the AI hand-writes the whole `SceneDocument` (raw camera coordinates, hex colours, spline points). Importing a scene overwrites the World Kit.
2. No auto-cinematographer: fixed metre camera distances, no geometry collision, 0.85 s lerp between keyframes.
3. Lighting is a 9-mood lookup with origin-fixed lights; weather/time do not drive light or fog; World Kit fog fields are never read.
4. Weak interiors (3 walls, no ceiling, outdoor sky dome inside, camera collision hardcoded to a 9×8 m room).
5. Train bias in prompts, schema defaults (`railway_pass`, `rail`, `train`) and agent docs; `chugBounce` on by default for every vehicle.
6. Quality gates check presence, not pixels, never block export, and never read the MP4.
7. Render defects listed in §1 plus missing AA and motion blur.
8. Static web mode stores projects in `localStorage` (a few MB, one browser, one device).

---

## 2. Final Architecture

```
GitHub Pages (static, free) — Mehan Studio web app
 ├─ AI paths (identical contract): BYOAI copy/paste | own free API key in-browser | local Agent (Turbo mode)
 ├─ Film Intent ──► Director Brain (deterministic TS compilers) ──► Film IR (baked timeline)
 ├─ Render: adaptive Preview + resumable WebGL Final (identical output on every device)
 ├─ Storage: OPFS / IndexedDB on device; `.mehan` single-file project; optional private GitHub repo sync
 └─ Turbo mode (optional): open the site on a PC running `mstudio node` (localhost) for Agent CLI, Sculta/bpy, faster renders
```

### Principles
1. **Functional floor in the weakest browser.** Every step from idea to MP4 completes on any device; weak devices take longer, never "cannot".
2. **AI writes intent, the system guarantees quality.** No raw numbers from the AI; raw overrides remain available for power users.
3. **Deterministic output.** `renderAt(t)` makes the final film identical across devices; only time differs. Renders are resumable.
4. **Dynamic, not uniform.** Choices derive from context (set type, scale, weather, mood, story energy) plus a seed, under variety rules.
5. **Free and simple.** No servers, no new accounts, no paid services. Non-permissive assets never enter the public Pages build; they live in the Owner's private repo / local vault.

### Division of responsibility
| AI decides (creative) | System decides (quality) |
|---|---|
| Story, beats, narration, tone | Set layout & density (Set Dresser) |
| Location, interior/exterior, scale class, era, weather, time, mood | Light rig, exposure, fog, sky, post (Look Resolver) |
| Cast, key props, visual function per beat (explain, reveal, insert, x-ray, react) | Shot list, lens, camera moves, cut points (Shot Planner) |
| Optional creative overrides | Collision-free, aspect-aware camera (Camera Solver v2); acting, vehicle dynamics, VFX/weather (Motion Director); HUD & caption layout |

### AI paths (BYOAI is first-class)
- One contract for every path: the same prompt pack and the same Film Intent schema.
- Switch path at any stage (e.g., Agent quota exhausted → continue via BYOAI).
- Universal prompts: self-contained (schema, enums, one example, rules), under ~8k tokens, one fenced JSON block.
- Tolerant intake: JSON extraction from messy replies, fuzzy enum matching, defaults, visible auto-fixes, 1-click repair prompt only when meaning is ambiguous.
- Modes: **Express** (one prompt → whole Film Intent) and **Step-by-step** (per stage, for weaker or small-context AIs).
- API keys are stored only on the device and are never synced or committed.

### Render tiers (one engine)
- **Preview (adaptive):** Device Profiler picks resolution, shadows/AO and LOD; shot composition is identical on every device.
- **Final (WebGL):** sub-frame accumulation motion blur + SSAA, AgX, GTAO, soft shadows, auto-baked light-probe GI per set, depth-based light shafts and fog, noise-sprite soft-particle steam/smoke, physical materials. Resumable (frames persisted in OPFS, Wake Lock). Encoder fallback: alternate WebCodecs codec, else PNG image-sequence export (no ffmpeg binary/WASM, per the release ban).
- **Blender Master (optional, gated P8):** Film IR → EEVEE via Turbo mode only if the P7 benchmark still shows a gap.

---

## 3. Phases & Exit Gates

| Phase | Scope | Exit gate |
|---|---|---|
| **P0 Foundation** | 8-brief benchmark corpus; pixel-based quality gate reading real MP4s; OPFS/IndexedDB storage layer; `.mehan` project file; Device Profiler; remove train bias from defaults | Old renders fail with the correct reasons; profiles detected on desktop and mobile; large projects persist |
| **P1 Film Intent + AI paths** | Intent schema v2 (backward compatible), universal prompts, tolerant intake, Express / Step-by-step, in-browser API key path, path switching | Idea → valid intent through BYOAI, free API, and Agent, including from a phone |
| **P2 Director Brain** | Set Dresser, Look Resolver, Shot Planner, Camera Solver v2 (BVH, scale- and aspect-aware), Motion Director, HUD layout | All 8 briefs pass framing & lighting gates in 16:9 and 9:16 with zero manual numbers |
| **P3 Render** | Fix verified render defects; adaptive Preview; full WebGL Final; resumable render; encoder fallback | Weakest device finishes a Final MP4 identical to a PC render |
| **P4 Assets & motion** | Set-dressing library (lazy-loaded), Bring Your Own Asset normalisation, mocap retarget (bpy, once, Turbo mode), VFX & weather systems | Density and acting close to reference across the corpus |
| **P5 Anywhere** | Private GitHub repo sync (fine-grained token), Turbo mode (`mstudio node` on localhost), GitHub Pages deploy | Start a film on a phone, edit on a laptop, render anywhere |
| **P6 Director's Desk UX** | Pipeline redesign on Mehan DS v1.2.0 (4 human steps, Autopilot / Express, visual cards, one front door), upstream DS doctor rules & components | Playwright desktop + mobile, light/dark, EN/ID, axe AA, 0 overflow |
| **P7 Re-production** | Flagship + 8 briefs produced from idea through the Pipeline, side-by-side review vs reference | All pass gates; decide on P8 |
| **P8 Optional** | Blender Master via Turbo mode | Only if P7 shows a remaining gap |

### P0 status (2026-12-10): delivered

- **Film QA gate** (`@mehan-studio/pipeline/film-qa`, CLI `mstudio film-qa <mp4...>`). It decodes real MP4s in Chrome/Edge with WebCodecs.
  - Calibrated on six reference shorts: all six pass. The pre-P0 renders fail or warn for the reasons seen on screen. Data is in `benchmarks/gold-reference-metrics.json`.
  - Calibration changed the design. Pixel statistics catch technical defects but cannot measure gold-likeness. The gate is therefore two layers:
    1. Defects (fail): soft image, A-X-A glitch flicker, shake on slow shots. Whip transitions are merged and never count as defects.
    2. Reference band (warn): motion, flat fill, shot length, crushed shadows.
  - A camera inside geometry is undetectable from pixels because a blank wall looks the same. The Camera Solver (P2) must check it with a BVH raycast.
  - Staging, density and acting are judged side by side on the corpus at each gate.
- **Benchmark corpus**: `benchmarks/film-corpus-v1.json`.
  - 8 briefs covering 3 aspects, indoor, outdoor and abstract, 6 moods and 4 weathers.
  - A test guards both the diversity and the absence of trains.
- **Storage**: IndexedDB project store with a cache. It shares state across tabs, migrates from `localStorage`, reports quota errors (never swallowed), and requests persistent storage.
- **`.mehan` project file**: gzip JSON holding the scene with undo history, brief, world kit, the referenced custom assets and the motion libraries.
  - Every document is re-validated on import.
  - A film is never overwritten: a clashing slug becomes `name-2`.
- **Device Profiler**:
  - Runs a GPU fill-rate benchmark and probes WebGPU, encoders, memory, cores and quota, then picks the preview tier.
  - The encoder probe runs in parallel because the first `isConfigSupported` costs about 4 s.
  - Integrated GPUs stay on Medium.
- **Train bias removed**:
  - World defaults are now open horizon, daylight, path splines and pin icons.
  - `chugBounce` is opt-in and is now a rigid millimetre hum with no squash and no roll.
  - Prompt examples and rules are neutral and story-driven.

### P1 status (2026-12-10): delivered

- **Film Intent v2** (`mehan.film_intent/v2`, `packages/schema/src/film-intent.schema.ts`).
  - The AI writes intent only: story beats, world (place, setting, scale, time, weather, mood), cast and props.
  - It writes no cameras, coordinates, colours or timings.
  - The intent upgrades to and from the v1 Story Brief and World Kit (`packages/pipeline/src/intent/FilmIntentCompat.ts`).
  - The world look (set builder, light, weather, time, key/fill) is derived by rules. A test checks the rules against the corpus expectations.
- **Tolerant intake** (`FilmIntentIntake.ts`) accepts what chat AIs actually return:
  - prose and fences, smart quotes, trailing commas and cut-off replies;
  - key aliases in EN and ID;
  - fuzzy enums (synonyms, Indonesian, typos);
  - bare beat lists and v1 briefs.
  - Every automatic fix is reported. A repair prompt is produced only when meaning is missing.
- **Universal prompts** (`FilmIntentPrompts.ts`): an Express prompt (about 1.3k tokens) and a 3-step Step-by-step set for small models, plus a repair prompt. Each prompt is self-contained and asks for one JSON block.
- **One contract, four paths**:
  - **BYOAI** (copy prompt, paste the answer);
  - **API key** in the browser: Gemini, OpenRouter or any OpenAI-compatible server. The key stays on the device, is scrubbed from errors and never goes into `.mehan`;
  - **CLI** `mstudio intent prompt|apply`;
  - **MCP** `film_intent_prompt` / `apply_film_intent`.
  - The static and local backends both serve `/__studio/api/intent/apply`.
- **Interim bridge** (`FilmIntentBridge.ts`) until the Director Brain (P2):
  - exactly one scene beat per intent beat, with the intent's own spoken line;
  - the world look comes from the intent;
  - speakers are mapped onto the staged cast.
  - Known limit: the current builder stages one actor, so extra characters are voiced by the narrator. P2 stages them.
- **UI**: an "Idea → Film" panel at the top of the Pipeline tab, built on Mehan DS. It was checked at 1440 px and 390 px.
- **Security fix**: the MCP `save_story_brief` and `save_world_kit` tools now validate the slug, which blocks path traversal.

### P2 status (2026-12-11): delivered, with known gaps

- **Director Brain** (`packages/pipeline/src/director/DirectorBrain.ts`, `directFilm`) replaces the interim bridge in the CLI, the Studio server and the static backend.
  - **Cast and props:** it stages the whole cast and every intent prop.
  - **Set dresser:** props resolve against the catalog, the user asset bank and Sand3D using head-noun relevance (`PropResolver.ts`, `Sand3dRelevance.ts`). Small props stand on a carrier's top surface. A new location opens a new act.
  - **Shot planner:** each beat gets a shot chosen by its function and subject. Every candidate shot is checked with the framing gate before it is accepted.
  - **Motion director and HUD:** the Director also assigns motion and lays out the HUD for the aspect.
- **Camera Solver v2** (`packages/engine/src/camera/FitCameraSolver.ts`, opt-in through `scene.cameraSolver: "fit"`).
  - **Fit:** it fits the subject to the frame for the shot class and aspect, using both the vertical and horizontal field of view. In portrait it pulls context in from half as far.
  - **Collision:**
    - the camera never sits inside props;
    - it never crosses a wall;
    - it keeps the subject in line of sight;
    - it avoids slicing a person at the frame edge;
    - it avoids a foreground object covering more than 10% of the frame;
    - it never shoots low-angle from below a table top.
  - **Cuts:** films using the fit solver cut between shots by default. Legacy films keep their glides.
- **Look Resolver** (`LookResolver.ts`) derives a `lightPlan` from the intent's world: time of day, weather, and indoor, outdoor or abstract setting. The plan sets:
  - **Sun:** its direction and colour.
  - **Light per role:** intensity for key, fill, sky bounce, rim and practicals.
  - **Exposure:** a uniform in the post shader that replaces the fixed ×0.76.
  - **Fog:** density by weather, with a colour that matches the horizon.
  - **Sky dome:** a palette for time and weather (warm dusk, blue-grey night, grey storm). Indoor sets get no dome.
  - **Ground:** snow cover when it snows.
  - **Camera eye light:** lifts close-ups only.
  - **Motivated practicals:** a light inside each prop that is a light source (candle, lamp, lantern, streetlight).
  - **Window sunbeam:** a world kit gets one only when there is a sun.
- **Root render fixes found on the way:**
  - A world kit without terrain no longer erases the set builder. Outdoor intent films used to have no ground, no beach and no road, only the sky dome.
  - Ground tint now reaches per-vertex terrain.
- **Gates**:
  - **Framing gate** (geometric, `FramingGate.ts`): 16/16 on the corpus in 16:9 and 9:16 at three speaking paces, with no warnings, and 8/8 at 1:1.
  - **Lighting gate** (`LightingGate.ts`, pixel statistics per contact-sheet frame, with bands derived from the intent world).

    | Aspect | Before | After |
    |---|---|---|
    | 16:9 | 2/8 | 8/8 |
    | 9:16 | — | 8/8 |
- **Close-out (2026-12-11):**
  - **Stand-ins are never shot tight.** A prop planned with a stand-in (a fetched model, not yet seen) gets medium and wide shots only. A crate filling the frame for "dry asphalt" no longer happens.
  - **Shot variety:** the planner avoids repeating the previous beat's shot.
  - **Moving shots are judged over their real length.** Every beat gets a placeholder keyframe before planning, so a crane is checked up to the next cut and not to the end of the film.
  - **Timing-proof framing:** voice timing is unknown until narration exists, so every candidate shot must pass the gate at a brisk and a slow speaking pace (0.28 and 0.42 s per word). The gate used one fixed pace before, and the real narration landed moving shots at poses that had never been checked.
  - **Outdoor crane cap:** the crane stops while the horizon is still near the top of the frame (aspect-aware through the vertical field of view). A dusk crane no longer ends on a frame of water.
  - **Room bounds:** interior films keep the camera inside the kit room's walls (`getActWallBoxes`, `roomInteriorBounds`), in the solver and in the framing gate.
  - **Tall practicals reach the ground:** a street lamp or a lighthouse lights a pool below it, scaled with its height (inverse-square), as a desk lamp does on its desk.
  - **Sand3D size:** a fetched model is scaled uniformly to the stand-in the shots were planned with (`source.fitMaxDimM`, set by `PropResolver`).
- **Known gaps (carried into P3/P4):**
  - The catalog has no animal or abstract-concept models, so those props get neutral stand-ins with a warning.
  - The lighting gate still warns (no fails) about crushed shadows in night films and bright snow.

### P3 status (2026-12-11): delivered

- **Post chain rebuilt** (`packages/engine/src/post/StylePostProcessor.ts`). It now fixes every render defect listed in §1.
  - **Tone mapping:** AgX replaces the ineffective tone mapping. The look is tuned once: contrast 1.15 around mid grey, power 1.1, saturation 1.18 and base exposure 1.1, so scene mid grey still lands at display 0.49. Reds no longer shift to salmon.
  - **Bloom:** a mip-chain bloom (13-tap Karis prefilter with a soft threshold, tent upsampling) replaces the X-shaped bloom. Lamps glow round.
  - **Depth of field:** a physical thin-lens model (12 mm aperture, focal length in pixels) with a 32-tap rotated disc replaces the 12-tap ghost blur on every shot. Wide shots are in deep focus by optics, and only close-ups get a soft background.
  - **Anti-aliasing:** FXAA runs on the display-referred image, followed by grain and the HUD.
- **Final frames** (`StageRuntime.renderFinalFrame`).
  - **Motion blur and anti-aliasing:** each frame averages 8 sub-frames over a 180° shutter, with Halton sub-pixel jitter, accumulated in HDR. This gives true motion blur and supersampled edges.
  - **Cuts:** sub-frames never straddle a cut, so a cut never ghosts.
  - **Same pixels everywhere:** the exported film, the HD still and the gates' contact sheets all use Final frames.
- **Resumable Final render** (`packages/engine/src/export/FinalRenderSession.ts`).
  - **How it works:** frames are encoded with a key frame every 2 s. Each 2 s part is stored as soon as it is complete, and the MP4 is muxed from the stored parts at the end.
  - **Where parts are stored:**
    - Browser: IndexedDB, `IndexedDbRenderPacketStore`.
    - CLI: disk, under `.cache/renders/gops/<renderKey>`.
  - **Resume key:** the key hashes the film, its timing, the settings and the build. A re-run continues from the last complete part, and stale parts are never mixed in.
  - **Cancel:** Ctrl+C in `mstudio render`, or a second click on the Studio's Export button, stops at the next frame. Exporting again resumes.
- **Codec and output fallback.**
  - **Codec:** the first encodable of H.264, VP9, HEVC and AV1. If none is available, a ZIP of PNG frames plus a WAV (`StoreZipWriter`, ZIP64).
  - **Studio output:** written to disk by the local server; otherwise streamed into a private browser file (OPFS); otherwise kept in memory.
  - **Device independence:** Final settings do not depend on the device, so a phone makes the same film as a PC. It only takes longer.
- **Adaptive Preview** (`packages/studio/src/viewport/adaptivePreview.ts`). The Draft preview starts at the device profile's render scale. During playback it steps the resolution down (to 0.5×) when the frame rate drops below 24 fps, and back up when there is headroom, never above the profile's scale. Every device previews the same shots.
- **Haze and particles:**
  - Steam and dust are soft lit sprites instead of opaque spheres.
  - Interior window sunbeams are narrow shafts instead of room-wide haze.
  - Air motes and weather particles fade out near the lens, so a speck next to the camera no longer fills the frame as a blob.
- **Evidence:**
  - **Kitchen (16:9):** a 1029-frame 1080p60 Final MP4 rendered in 359 s with 8 sub-frames, on PC headless Chromium.
    - Film QA passes with median blur 0.374, 0 glitches and clip 0.3%.
    - Tracks: 17.152 s, H.264 + AAC, 9 key frames.
  - **Lab night:**
    - Resume: a render cancelled after 100 s resumed at frame 240 and produced a complete MP4 that passes the probe; the stored parts were removed after success.
    - Film QA passes, with a crushed-shadows warning (10.5%).
  - **Browser:** an E2E test pauses an export at 35% or more, resumes it and checks the MP4: full length, video + audio, and a key frame every 2 s (`tests/e2e/p3-final-render-resume.spec.ts`).
  - **Benches with Final frames:**
    - Lighting: 16/16 (8 films × 16:9 and 9:16).
    - Framing: 16/16.
- **Known gaps (carried into P4):**
  - Lighting warnings remain, but no film fails.
    - **Crushed shadows** in candle and lab night: these are mostly the black floor tiles, a material rather than tone.
    - **High-key white studio:** 0.72–0.74, against a cap of 0.72.
  - **Final render speed:** about 44 ms per sub-frame at 1080p on a PC, including encoding. A 60 s film takes about 20 minutes on a PC, and longer on a phone; resume makes that safe.
  - **Legacy E2E** `wave-c` Gate 2 asserts the pre-P1 BYOAI drawer. It is rewritten with the P6 Director's Desk UX (done in P6). The scene-list part was fixed to read the film's own acts.

### P4 status (2026-12-11): delivered, with known gaps

- **Camera that always moves** (`DirectorBrain`, `FitCameraSolver`, `CameraSolver`).
  - **Moves:** every shot gets a move plan (arc while explaining, push-in on reveals and reactions, pull-out to close, crane), with speed from the beat's energy.
  - **Validated across the whole shot:** a plan is chosen only if its framing holds at the start, middle and end of the shot, measured on the actors' positions at those three moments (`shotPlanLayouts`), so walk-ins never make the camera jump.
  - **Small rooms:** when no full move fits, the camera tries 60% and 35% of the move, then dollies 15% along the sight line. It never falls back to a still shot.
  - **Crane context:** the wider context set fades in over 1.5 m instead of popping.
  - **Guard:** `director-brain.test.ts` › camera paths samples four films at 16:9 and 9:16 at 15 fps. Each shot must have a step under 1.5 m, a turn under 12° and real travel when it has a move.
- **Set Dresser density** (`InteriorDresser.ts`, `WorldKitCompiler.ts`).
  - **Interiors:** wall furniture and clutter along the walls, a closed fourth wall in furnished rooms (the camera never sees the void), and floor and wall finishes with tonal variation. Pieces are obstacles for actors and camera.
  - **Exteriors:** trees, bushes and rocks from a pure plan (`planWorldKitFoliage`) that the renderer and the camera both read, so the lens never stands inside a tree.
- **Acting** (`DirectorBrain`, `MehanRig`).
  - **Gesture phrases:** narration is acted phrase by phrase (`narrationPhraseStarts`: after punctuation or every 7 words, 3 to 4 phrases), each with its own gesture.
  - **Body:** weight shifts while idle, and walk-ins: the actor starts about 1.9 m off their mark and walks on as the act opens, on a clear path.
  - **Look-at variety:** each phrase turns the gaze between the beat's subject, the other actor or the speaker, and straight ahead.
- **VFX cues:** `vfxForBeat` reads what the viewer sees, the sound cue and the prop name, and plays the matching effect (steam, sparks, impact dust and others) on that prop.
- **Bring Your Own Asset:** `normalizeExternalGlb` brings any `.glb` to metres, Y up, with the pivot at the bottom centre. It detects centimetre and millimetre exports and Z-up files, and copies the binary unchanged, so skins and animations survive.
- **Lazy GLB library** (`catalogGlbLibrary.ts`): the catalog GLBs load on first use (`ensureCatalogGlbLibrary`) instead of in the first bundle. The static site and the in-browser export wait for it.
- **Mocap:** `BvhMocapImporter.ts` parses BVH and retargets it to the humanoid rig in TypeScript. It needs no Blender, so it runs on any device. The bpy retarget in the plan is not needed for BVH; FBX mocap stays a P8 (Turbo + Blender) option.
- **Surface detail.**
  - **Albedo detail on style materials:** cinema-3d materials get detail in 3 octaves (0.6, 0.22 and 0.08 m), in each mesh's own metric space, so it stays on a moving costume. Each octave fades before it gets smaller than a few pixels.
  - **Large surfaces:** grounds, sweeps and walls tile the style's grain every 3.5 m instead of stretching it once (`applySurfaceDetail`).
- **Lighting:** the indoor night bounce went from 0.55 to 0.75 (`LookResolver`).
- **Evidence** (Draft renders of 8 films × 16:9 and 9:16 through the real CLI, Film QA against the reference band):
  - **Film QA:** 16/16 pass.
  - **Motion in band:** 15/16 (was 14/16). Candle 16:9 went from 2.2 to 9.2.
  - **Crush ≤ 5%:** 13/16.
  - **Flat fill in band:** 9/16. The other films improved by 0.02 to 0.06.
  - **Gates:** `pnpm test` 286 tests, typecheck, licenses, DS lock and `build:web` all pass; E2E `p3-final-render-resume` and `phase7` static web pass with the lazy library.
- **Known gaps (reviewed again in P7 side by side):**
  - **Flat fill above 0.5:**
    - **Films:** snow storm (0.69 and 0.78), macro (0.77 and 0.79), rainy street (0.55 and 0.72), coast 9:16 (0.52).
    - **Cause:** the flat-tile map shows these are mostly whiteout sky, a seamless macro backdrop and dark wet night, which the reference corpus does not contain, rather than missing materials.
    - **Metric:** the flat-time warning already exempts bright desaturated flat areas, but the median band does not.
  - **Coast 16:9 motion** is 5.9 (reference 7 to 18).
  - **Candle crush** is 9 to 11%. The cause is the black floor tiles noted in P3: a material, not tone.

### P5 status (2026-12-11): delivered (deploy verified locally and in a clean clone; it goes live on the first push to `main` of `alamehan/mehan-studio`)

- **Private repo sync** (`packages/studio/src/storage/githubRepoSync.ts`, `projectSync.ts`). The browser talks straight to the GitHub REST API; there is no server in between.
  - **Token:** a fine-grained token scoped to one repo (Contents: read and write).
    - Only `github_pat_…` and `ghp_…` shapes are accepted, and `connect` refuses a public repository.
    - The token is kept only in this device's storage. It never goes into a `.mehan` file, a sync file or a log, and error messages are scrubbed of it.
  - **Writes:** each film is one `.mehan` file in the repo, written through the Git Data API (blob, tree, commit, fast-forward ref), so a push never clobbers a newer commit.
  - **Change tracking:** each film keeps a link to its repo file (blob SHA plus a fingerprint of the film's content), so sync knows which side changed.
  - **Conflicts are never silent:** when both sides changed, the Studio asks: keep both (pull as a copy), use mine (push over), or use theirs (replace). A film pulled again updates in place, keeping its slug.
- **Turbo mode** (`mstudio node`, `packages/studio/server/turboNode.ts`, `turboClient.ts`).
  - **The node:** the local Studio on `127.0.0.1` with Turbo routes: status, import a `.mehan`, render (one job at a time), job progress, cancel, and download the MP4.
  - **CORS:** only for exact allowed origins (the Pages site plus `--allow-origin`). `*` and origins with paths are refused, and Private Network Access preflights are answered.
  - **Scope:** a paired site may call the Turbo routes and nothing else (403). Every Turbo call, reads included, needs the per-boot pairing key in `X-Studio-Token`.
  - **Import checks:** the `.mehan` is checked for format, slug and scene schema. Assets must carry the GLB magic, and a clashing slug becomes `name-2`.
  - **Pairing:** `mstudio node` prints a link `<site>#turbo=<url>&key=<key>`. The key stays in the URL fragment (never sent to a server), moves into the tab's `sessionStorage`, and is wiped from the address bar at boot or when the link is opened in a tab that is already running.
  - **Rendering:** the Studio's Anywhere panel sends the open film, shows progress and downloads the result.
- **GitHub Pages** (`.github/workflows/pages.yml`).
  - **On push to `main`:** install with the frozen lockfile, build, run the gates (DS lock, licenses, typecheck, tests), run `build:web`, and deploy `dist-web`.
  - **Secrets:** none are used.
- **Evidence:**
  - **Unit tests:** `github-repo-sync`, `project-sync` and `turbo-node` (in-memory GitHub, real HTTP node), part of studio's 56 tests.
  - **E2E** `tests/e2e/p5-anywhere-sync-and-turbo.spec.ts` (3/3 repeated runs pass):
    1. A phone (Pixel 7, 375 px) pushes a film to the repo.
    2. A laptop pulls it, changes the style and pushes.
    3. The phone sees "newer in repo" and pulls, updating in place to the new style.
    4. The laptop pairs with a real `mstudio node` server through a pairing link, renders the film there and downloads the MP4.
- **Not verifiable here:** this checkout has no GitHub remote, so the live Pages deploy and the real GitHub API are exercised only through the workflow and the API stand-in. The first push to GitHub will run them for real.
- **Workflow replay:** the workflow's steps were run on a fresh clone without the git-ignored vaults: install with the frozen lockfile, build, DS lock, licenses, typecheck, tests (286) and `build:web`. All pass. The replay found that `build:web` broke under a path with a space (fixed in `24fe2f2`).


### P6 status (2026-12-11): delivered

- **Director's Desk** (the Pipeline tab, renamed "Director's Desk" / "Meja Sutradara"): one page that reads top to bottom on a phone and a desktop.
  - **Four human steps** on a step rail: Idea → Plan with AI → Review → Export. Each step is a card; the rail shows done steps and the current one (`aria-current="step"`).
  - **Idea and Plan** are the idea-to-film panel, split in two and rebuilt on DS classes. AI paths: any chat AI (copy, paste), my API key, AI agent. Modes: Express or step by step.
  - **Autopilot** (on by default): once a film is built, every shot's still renders and Review opens.
  - **Review:** the film line, the gate badge (lint), one still per shot with Jump (opens the Studio at that moment) and Repair (copies a targeted QA prompt).
  - **Export:** Final MP4 with progress, the `.mehan` project file, and a shortcut to Sync & Turbo.
  - **Stage files** (the six stage cards, prompts and pastes) stay one fold away for agents and power users. Their checks stage points to Review and Export.
- **One front door:** New Film opens with "Start on the Director's Desk", which lands on step 1 with the idea field focused. Templates stay below as the quick start. The Studio's JSON hand-over opens the Desk on the scene stage file.
- **Scene paste salvage restored:** since P1 a scene pasted in the stage files skipped the BYOAI salvage. It now runs again (fences and prose stripped, quotes and trailing commas repaired, unknown catalog assets auto-healed, locked paths kept) before the backend validates and saves, in local and static mode.
- **Mehan DS v1.2.0:** vendored bundle synced (`5e5a7702c028`). `sync:ds` now finds the sibling DS repo from a git worktree too, and checks the source exists before it clears `vendor/` (a failed sync used to leave it empty).
- **DS doctor** (`packages/studio/tests/ds-doctor.test.ts`): every CSS custom property the Studio reads is defined, and UI chrome sets no raw colours in inline styles. It found and fixed the last undefined `--ms-*` tokens in the Asset Library. Upstreaming these rules to the DS repo is a follow-up there.
- **Gate (`tests/e2e/p6-directors-desk.spec.ts`, static web app as Pages serves it), desktop 1366×900 and phone 375×812:**
  - **Flow:** New Film → Desk step 1 → idea + pasted plan → film built → Autopilot renders every still and opens Review → `.mehan` downloads → stage files fold → Studio. Passes on both.
  - **Audit:** the Desk (stage files open), the Studio and the Asset Library in light and dark, EN and ID: 0 axe WCAG 2.1 AA violations, 0 horizontal overflow, 0 choice controls with options hidden off their edge. Passes on both. It found and fixed a status-pill contrast failure and a Fit button whose name did not contain its visible text.
- **Legacy E2E repaired** (they failed before P6 too, confirmed on a checkout of the P5 commit):
  - Phase 5 Gates A and B and Wave C Gate 2 now follow the Desk flow instead of the retired BYOAI drawer, and select the starter film's own first actor.
  - The closing gate adds and removes a scene on whatever film is open instead of a fixed scene id.
  - Wave C Gate 1 renders the flagship with one sample per frame: since P3 an `ultra` render accumulates 8 sub-frames, about 8× the time. Motion blur has its own gate.
  - Phase 4 Gate 1 and the Phase 6 cold boot pass when run alone. Locally Playwright used two workers, which lose time to each other's renders. It now uses one, as CI already did.
- **Phone layout bug found and fixed:** a long one-line status badge (an unrecognised paste) made the page 428 px wide on a 375 px phone. Mobile Chrome then zoomed the layout out and the bottom of the Desk could not be scrolled into reach. `.ms-badge` now wraps inside its container when it does not fit. On the scene stage an unrecognised paste now reads "will be repaired and merged" instead of a red parse error. The P6 gate pastes one and checks the page width.
- **Fix from P5:** a comment in `scripts/build-web.ts` held an example drive path and broke the tracked-files hygiene test. Reworded.

### P7 status (2026-12-11): delivered; P8 not started (the gap is content, not the renderer)

- **Corpus bench** (`pnpm bench:corpus [--quality final|draft] [--fps 30] [--only id@aspect,...]`, `scripts/bench-corpus.ts`): the flagship and the 8 briefs, each in 16:9 and 9:16, built from the idea through the Studio server's `intent/apply` exactly as the Desk does. Then lint, render, Film QA, 6-Cues score and a contact sheet per film, written to `corpus-report.{json,md}`. A film passes on lint, Film QA defects, the render probe, a score of at least 10/12, 0 blank and 0 frozen frames.
- **Pipeline bugs the bench found, all fixed at the root:**
  - **Props inside each other:** floor footprints were circles, so an 8.7 m train could stand in a sand tower, and placement silently fell back to a colliding spot. Footprints are now yaw-aware boxes; placement searches the whole stage, and a prop that cannot stand clear is left out (or, if a beat needs it, kept with a warning).
  - **Sources contract:** the prompts asked for one source, while the retention lint needs two for a factual film, so every factual film from an AI failed lint. The express prompt and the story step now ask for at least two real sources, the intake asks the AI for more when short, and the corpus plans carry two.
  - **World zones:** the Director ignored zone rules the lint enforced (a ship on the pier, a street lamp in the lane). Both now read one module (`EnvironmentZoneRules.ts`).
  - **The set's own buildings and trees were invisible to the camera:** the railway depot cabin, and each set's builder trees, never reached the camera's obstacle list, and world-kit tree boxes were too narrow (1.05 instead of 1.9 × scale) and ignored the sculpted hill height. Shots were swallowed by a tree and one camera stood inside the depot roof, while every gate passed. Each set's buildings and tree layout are now one function, read by the builder, the camera, the Director and the lint; kit foliage boxes stand on the shared ground function. **FramingGate** now checks the set's scenery (camera inside it, sight line through it, foreground scenery covering over 25% of the frame warns and over 45% fails), and the Director, which picks among shot candidates by these issues, steers clear by itself. Flagship 16:9 motion went from 0.9 to 10.3.
- **Guard:** every corpus film and the flagship, in 16:9, 9:16 and 1:1, stage with no lint error and no framing fail (`director-brain.test.ts`).
- **Draft bench, all 18 films:** 18/18 pass.
- **Final bench (Ultra, motion blur, 30 fps):** 17 of 18 rendered and all 17 pass (scores 11–12/12). The run was stopped by the machine's memory pressure before `candle-interior@9:16`, which passed in Draft. Reference bands:

  | Film | 16:9 motion / flat / crush / shots | 9:16 motion / flat / crush / shots |
  |---|---|---|
  | flagship | 10.4 / 0.19 / 0.0 / 7 | 12.6 / 0.28 / 0.0 / 1 |
  | lab-night | 12.2 / 0.42 / 1.2 / 4 | 16.2 / 0.47 / 1.3 / 6 |
  | kitchen-day | 8.5 / 0.39 / 0.3 / 5 | 11.1 / 0.49 / 2.1 / 5 |
  | snow-storm | 11.2 / 0.69 / 0.0 / 2 | 7.8 / 0.76 / 0.0 / 4 |
  | rainy-street | 10.9 / 0.56 / 1.8 / 1 | 12.9 / 0.64 / 3.3 / 5 |
  | macro-abstract | 7.6 / 0.78 / 0.0 / 2 | 11.6 / 0.84 / 0.0 / 5 |
  | autumn-field | 9.2 / 0.21 / 2.8 / 4 | 10.6 / 0.39 / 2.9 / 6 |
  | coast-dusk | 6.3 / 0.45 / 5.7 / 4 | 7.7 / 0.57 / 4.3 / 6 |
  | candle-interior | 8.9 / 0.38 / 7.1 / 4 | (Draft) 11.4 / 0.48 / 9.1 / 5 |

  Motion is in band for 16 of 17. The misses are the known P4 gaps: flat fill on whiteout snow, the macro backdrop and wet night streets, and crushed shadows by candlelight and at dusk. "Shots" counts hard cuts seen in pixels: where consecutive shots share a vantage (flagship 9:16, rainy-street 16:9) it reads 1.
- **Side-by-side review vs the reference** (contact sheets; references private in `extras/`):
  - **Now on par:** clean, readable staging; nothing inside anything; no blocked or empty shots; real camera moves and variety; captions and HUD timing; both aspects compose properly.
  - **Still behind, and why:**
    1. **Story-specific assets:** the reference shows the exact object a line is about; we show a stand-in when the library has nothing that fits (a cardboard box for a bowl of dough, a crate filling two shots on the rainy street).
    2. **Location cutaways:** the reference cuts to a second place to make a point (a race stand, a roller coaster); a film of ours stays on one set.
    3. **Look:** the reference is saturated with a bright sky and strong depth of field; ours is hazier and flatter.
    4. **The film's own subject:** wet-road reflections do not read on the rainy street, the very thing that film explains.
    5. **Busy worlds:** crowds and signage are rare.
- **P8 decision: not started.** A Blender master renders the same sets, assets and shots with better light. None of the five gaps above is a renderer gap, so P8 would not close them. Next, in order:
  1. Story-relevant assets: Sand3D/BYOA lookup by the beat's own noun before any stand-in; a visible "stand-in" flag in Review.
  2. Location cutaways per beat (a second set per film).
  3. A look pass toward the reference (less haze, more saturation, depth of field by shot).
  4. Reflective wet surfaces.
  5. Crowd and signage dressing.

  Revisit P8 only if the corpus still lags after these.
- **Publishing:** the repo is ready for `alamehan.github.io/mehan-studio`. The Pages workflow now also runs `configure-pages`, `build:web` writes a 404 page that sends stray links back to the app, and `package.json` carries `homepage` and `repository`. A clean clone with no private vault and no sibling design system passes install, build, the DS lock check, licenses, typecheck, 316 tests and `build:web` (22 MB site). User-facing labels and AI prompts no longer use another creator's channel name.

---

## 4. Explicitly Out of Scope (and why)
- Paid cloud (Cloudflare hub, cloud GPU): violates "free and simple".
- Peer-to-peer multi-device rendering: needs a signalling server; resumable single-device rendering covers the need.
- Blender as the core renderer: requires a specific PC and doubles maintenance; kept as gated P8 on top of Film IR.
