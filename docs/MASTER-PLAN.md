# Mehan Studio — Cinematic Quality Master Plan

> **Status:** Approved by the Owner on 2026-12-10. Supersedes the analysis in [HANDOFF.md](HANDOFF.md), which was incomplete.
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

---

## 4. Explicitly Out of Scope (and why)
- Paid cloud (Cloudflare hub, cloud GPU): violates "free and simple".
- Peer-to-peer multi-device rendering: needs a signalling server; resumable single-device rendering covers the need.
- Blender as the core renderer: requires a specific PC and doubles maintenance; kept as gated P8 on top of Film IR.
