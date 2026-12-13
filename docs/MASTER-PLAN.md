# Mehan Studio v2 — Master Plan

> **Status:** Approved by the Owner on 2026-12-11. Replaces the v1 plan (P0–P7, archived in [archive/MASTER-PLAN-v1.md](archive/MASTER-PLAN-v1.md)).
> **Goal:** a personal 3D animated-film studio, online on GitHub Pages and usable any time, that turns one idea into a film in the style of the reference shorts (any weather, any scale, any era, many locations, many characters) at the highest quality it can reach. Simple on the surface, powerful on demand, light, fast, strictly on Mehan DS. When v2 is done the Owner just uses it.

---

## 1. Locked decisions

1. The web app (GitHub Pages) is primary. The Owner's PC (Turbo mode) is an optional accelerator.
2. Personal project: no licence limits on quality (Sculta GPL, non-commercial voices, Sand3D). `check:licenses` is an inventory, not a blocker. Attribution is an on/off switch.
3. **Core is locked** (main character, light formula, camera, materials, render). **Content is custom per film**, written by the Owner's AI.
4. AI contract: two steps by default (story, then only the missing assets); a one-shot mode for strong AIs. The AI gets full instructions, rules, references and examples.
5. Sculta is used fully, including its WASM build in the browser.
6. Indonesian voice: the winner of a listening bake-off chosen by the Owner.
7. Export defaults to 30 fps; 60 fps is selectable.
8. Blender is not the core renderer; it stays an optional P8 through Turbo mode, only if the bench proves a gap.
9. Preview equals final: the plan is approved and locked before production.
10. The repo is cleaned without breaking anything. Legacy ecosystem files (federation manifest, skill pack / `GEMINI.md`, `create-mehan-studio`, release tarball) are removed; the `mstudio` CLI stays for Turbo and the Agent path.

## 2. Diagnosis that drives v2 (audit of 2026-12-11)

- **Five ways to make a film**, only one of them through the Director Brain; the Director Brain itself is a layer over the old `UniversalPromptDirector` and silently falls back to it.
- **Content is template-driven:** the AI never sees the catalog; sets come from regex on free text (12 builders, 10 room recipes); props match by word overlap against 69 catalog items or become crates; every character is Alamehan in a hoodie. Two ideas on the same location type look almost the same.
- **Web is not the PC:** two hand-copied backends; on the web the voice is a draft buzz while captions and cuts are aligned, Kokoro is fetched lazily and fails silently, Sand3D is never used, Sculta is unavailable; the P7 bench ran on the PC path.
- **Heavy:** a 7–8 MB base64 GLB bundle at boot, Kokoro auto-download on the main thread, ~60 React renders per second during playback, "ultra" 1080p live preview, full rebuild per edit.
- **UX:** Studio as landing tab, global film switcher and "+ New film" on the Desk, Export marked done after failure, Desk state lost on tab switch, PC-only features shown on the web, jargon, dead code.
- **Engineering:** no PR gate, no E2E in CI, the licence gate skips `dist-web`, docs drifted, no Film IR, no scene migration.
- **Reference grammar the engine lacks:** 6–10 locations and 25–40 shots per minute, a cast of many roles, crowds, animals, faces on objects, in-world text, flags, moving mechanisms, cross-sections, POV shots, time transitions, extreme weather, HUD graphics, archival photo inserts, a saturated tilt-shift look.

## 3. Final system

```
             Owner's AI (chat AI · API key · Agent on PC) — one contract
             Story prompt · World prompt · Asset prompt · Revision prompt
                       (generated from the REGISTRIES below)
 ┌──────────────────────────── CORE (one, for web / PC / CLI) ───────────────────────────┐
 │ REGISTRIES (data): world modules · biomes · weather · eras · character kit · motions  │
 │   formations · shot recipes · transitions · VFX · HUD graphics · mechanisms · physics │
 │   events · caption presets · SFX · music · looks                                       │
 │ FilmIntent v3 ─► FILM COMPILER                                                         │
 │   Asset Resolver (6 layers) · World Composer · Cast (versioned characters) · Look      │
 │   Voice (real voice first) · Shot Planner + Camera Solver + gates · Overlays           │
 │   ─► FILM IR v2 (locations · cast · assets · shots → events · audio) ─► QA + score      │
 └────────────────────────────────────────────────────────────────────────────────────────┘
   thin adapters: Web (IndexedDB/OPFS + private-repo sync) | PC (disk, native Sculta, vault,
                  Edge TTS, fast render, Blender P8) | CLI / MCP
                                        ▼
 ENGINE: light preview (canvas-sized, on-demand, lazy GLB, workers, LOD, location preload)
         Final (adaptive motion blur, AgX, AO, reflections, per-shot DoF; WebGPU if proven)
         ─► WebCodecs ─► MP4 30/60 fps
```

## 4. User flow

```
 FIRST RUN ─ 3-screen wizard: Brand Kit (name, logo, watermark, captions) · Voice · AI  [Use recommended]
 HOME / COLLECTION ─ [+ New film] · continue · gallery (tags, search) · import
 ① SETUP        prefilled with recommended defaults (§6); everything else under "Advanced"
 ② STORY        idea → [Copy story prompt] → your AI → paste      (API key: automatic)
 ③ PRE-PRODUCTION  summary · scene board · animatic · missing assets → asset prompt
                   manual edits or AI revision (selected shots + notes)  [Approve & lock]
 ④ PRODUCTION   Final render of the locked plan · progress · cancel · resume
 ⑤ RESULT       MP4 · cover · SRT · quality score · bilingual version · title ideas → Collection
```

Four depths: surface (stepper + one primary action) → Advanced (collapsible) → Detail drawer (selected shot or object) → Full editor (timeline, keyframes, raw JSON). PC-only features carry one label: "Needs your PC".

## 5. Pillars

1. **Film Compiler, Film IR v2, registries.** One deterministic compiler replaces the old builder and every parallel path. The IR holds many locations, 25–40 shots, many characters and word-accurate events; no beat cap; invalid output is an explicit error; versioned schema with migrations. Every capability is a data registry whose digest is injected into the prompts.
2. **AI contract.** Story prompt (schema, registry digest, catalog, script grammar: hook in the first second, "You see,", reveal, payoff, loop; visual function per beat; examples), World prompt, Asset prompt (only missing nouns; Sculta spec, style guide, reference recipes, polygon budget, real-world scale), Revision prompt (selected shots). Tolerant intake with per-item repair.
3. **Assets.** Noun (EN/ID + synonyms) → 1 your library → 2 private vault (private repo) → 3 Sand3D online → 4 AI recipe (Sculta WASM, Foundry fallback) → 5 AI 3D (HF Space, optional) → 6 flagged stand-in. Then real scale, grounding, material roles, film palette, formula light; saved to the library with thumbnail and provenance. Mechanism rigs (wheels + coupling rods, tank tracks, fans, doors, ramps, barriers), in-world text, waving flags.
4. **World & weather.** Modular World Recipe (terrain, biome, structures, rail/road/river paths, landmarks, era/region, modular interiors); every weather with volumetric particles; seven times of day; micro to planet scale, underwater, space, cross-sections.
5. **Cast & character library.** Selectable main character, default Alamehan "follow latest" (versioned; per-film pin); a standard rig contract keeps costumes, expressions and acting compatible. Character Kit in the same style (hair, moustache, glasses, hats, helmets, era/role outfits), emotes, props in hand (IK), motion library, crowds and formations, animals, faces on any object, physics events (Jolt).
6. **Cinematography, VFX, graphics, look.** 30+ shot recipes (binocular/keyhole POV, first-person hands, macro insert, aerial, wheel-height tracking, crash zoom, rack focus, dolly zoom); editing tempo 1.5–3 s; whip, flash, match and time transitions; VFX library; HUD graphics (badges, ✓/✗ stamps, mini charts, archival photos, calendar, clock, map); look pass (saturation, tilt-shift DoF, god rays, distance haze, real AO, wet reflections, light probes); WebGPU final path if the spike proves it.
7. **Voice & audio.** English: Kokoro. Indonesian: bake-off winner (Pocket TTS ID, MMS-ind, Piper id_ID). Premium: Gemini TTS with the Owner's key. PC: Edge neural, Wikidepia. Voices per character. Voice is made first (worker), then captions, cuts and lip-sync align to it and are stored. Tagged SFX and music libraries; mix to platform loudness. A failed voice is labelled with a retry, never a silent buzz.
8. **Brand Kit & release pack.** Caption presets (6) with a full editor and font upload (TTF/OTF/WOFF2); watermark as text or SVG/PNG, 9 positions (default bottom right), size, opacity, display mode, caption-aware. Cover with styled title, optional intro sting and end card, SRT/VTT, platform presets with loudness, bilingual EN/ID versions, title/description/hashtag ideas through the Owner's AI, batch export.
9. **Pre-production lock.** Summary, scene board, animatic with real voice, captions and watermark. Animatic and Final use the same locked IR (hash); only quality differs. A gate proves shot boundaries, visible objects and caption timing match. Any change after approval returns the plan to "not approved".
10. **Performance.** Lazy cached GLBs, code-split screens, live stage kept alive, playhead in a ref, canvas-sized preview with Draft = Final content, incremental edits, workers, instancing, LOD, culling, location preload, adaptive Final sub-frames.
11. **Data & security.** IndexedDB/OPFS with persistent storage; `.mehan` files; opt-in private-repo sync for films, vault, characters and Brand Kit; pinned and cached models; API keys and sync tokens stored only on opt-in and never synced or committed; installable PWA that works offline except for AI steps.

## 6. Recommended defaults (Setup)

| Setting | Default |
|---|---|
| Aspect / length | 9:16 · 60 s |
| Language | follows the idea (auto); bilingual optional |
| Voice | bake-off winner (ID) / Kokoro (EN) |
| Style | cinema-3d |
| Captions | Pop Pill · 1–3 words · safe lower-middle |
| Main character | Alamehan · follow latest |
| Watermark | bottom right · 70 % · on once the Brand Kit is filled |
| Quality | 1080p · 30 fps · Final |
| Shot tempo | auto (1.5–3 s) |
| AI contract | two steps |
| Attribution | off |

## 7. Repo & engineering

- **Cleanup protocol:** inventory (knip, madge, grep, git history) → classify (keep / merge / archive / delete) → delete in small batches, one commit each, every gate green after each batch or revert. Kept clean by knip and Biome in CI and a file-size warning.
- **Target layout:** `apps/web` (screens and features), `packages/{schema,core,engine,registries,assets,audio,ui,cli}`, `tests` (golden path E2E, bench), `scripts`, `docs` (GETTING-STARTED, ARCHITECTURE, MASTER-PLAN, archive).
- **CI:** every PR runs typecheck, tests, knip, Biome, `build:web`, the golden-path E2E on desktop and phone, and the licence inventory including `dist-web`; a daily run adds the bench subset.

## 8. Phases

| Phase | Scope | Gate |
|---|---|---|
| **F0 Safety net** | PR CI and golden-path E2E on the web build; baseline metrics; quick wins (Desk default, clean header, honest export with cancel, Desk state kept, PC-only features hidden on the web); personal licence mode; repo inventory; coverage matrix and 30 briefs | CI green, golden path passes |
| **F1 One core** | FilmIntent v3, Film IR v2, Film Compiler, registries, one backend, migrations; big cleanup of legacy paths; target repo layout | the 9 v1 briefs pass through the compiler; old films open |
| **F2 Light** | performance and scalability; Draft = Final content; WebGPU spike; PWA | §10 targets |
| **F3 Final UX** | wizard, Home/Collection, five steps, pre-production and lock, Brand Kit (captions, fonts, watermark), versioned character library, settings, export 30/60, i18n 100 %, opt-in key storage; Owner review point (non-blocking) | DS doctor, axe AA, 0 overflow, ≤6 interactions idea → MP4 |
| **F4 Voice & audio** | Indonesian bake-off (Owner listens), voice-first alignment, per-character voices, SFX and music libraries, mix | caption drift ≤40 ms |
| **F5 World** | World Recipe, all weather, scales, interiors, cross-sections | matrix cells: location, scale, weather, time |
| **F6 Cast** | Character Kit, emotes, motions, crowds, animals, faces on objects, physics events | matrix cells: cast |
| **F7 Assets** | 6-layer resolver, Sculta WASM, mechanisms, in-world text, flags | ≥90 % nouns without a stand-in |
| **F8 Cinematic** | shot recipes, editing, transitions, VFX, HUD graphics, look, WebGPU final if proven; Owner review point (non-blocking) | 6 reference-topic briefs side by side, ≥11/12 |
| **F9 v2 release** | release pack, hardening, final cleanup, 30-brief bench, docs, P8 decision, tag v2.0 | §11 |

Parallel spikes from F0: Indonesian TTS bake-off, Sculta WASM in the browser, HF Space 3D generation, WebGPU final path.

## 9. Coverage matrix (30 briefs + 6 reference-topic briefs)

```
 Location : interior · exterior · micro · underwater · space · cross-section
 Scale    : macro · room · street · village · valley · planet
 Weather  : clear · overcast · rain · storm · snow · blizzard · fog · wind/leaves · heat
 Time     : dawn · morning · noon · golden hour · dusk · night · interior practicals
 Era      : prehistoric · classical · 1800s · world wars · modern · future
 Subject  : mechanism · chemistry/physics · history/war · nature · everyday · transport · body
 Cast     : none · one · group · crowd · animals · faces on objects
```

Every cell is covered at least once, through the web path, in 9:16 and 16:9. Reference shorts stay private in the git-ignored `extras/`.

## 10. Measurable targets

| Metric | Target |
|---|---|
| Initial download | ≤1 MB gzip (models on demand) |
| Interactive stage | ≤3 s desktop · ≤6 s mid-range phone |
| Playback | ≥55 fps desktop · ≥30 fps phone; 10 locations + 200 crowd members ≥30 fps desktop |
| Edit → visible | ≤150 ms |
| Export 60 s @ 30 fps (PC) | ≤8 min |
| Caption vs voice | ≤40 ms |
| Nouns without a stand-in | ≥90 % |
| Idea → MP4 | ≤6 interactions besides the AI chat |
| Quality score | ≥11/12 on every brief |

## 11. Definition of done (v2.0)

1. One five-step flow with recommended defaults.
2. Preview equals final, proven by a gate.
3. The matrix and the reference-topic briefs pass through the web path.
4. §10 targets met.
5. No silent fallback anywhere.
6. CI, E2E, regression bench, pinned dependencies and models, backup and sync.
7. Grows without code: registries, versioned characters, presets, AI-grown asset library.
8. Tidy repo and a one-page GETTING-STARTED.

## 12. Risks and fallbacks

| Risk | Fallback |
|---|---|
| Sculta WASM slow or limited in the browser | extended Foundry on the web, native Sculta through the PC |
| Free Indonesian voices not natural enough | Gemini TTS (Owner's key) or Edge neural through the PC |
| HuggingFace slow or rate-limited | cache plus a mirror in the private repo |
| Weak phones and large worlds | device profile and LOD; longer renders, never a failure |
| Browser storage quota | persistent OPFS plus private-repo sync |
| Large scope (F4–F8) | every phase ships usable increments; the bench guards against regressions |

## 13. Execution

Phases run in order, each on its own branch; all gates pass, then a fast-forward merge to `main` updates the live site. Commits carry only the Owner's git identity, with no AI attribution. Work stops only for the Indonesian voice bake-off (F4) or a gate that needs an Owner decision. `extras/`, `custom-library/` and `session-logs/` are never touched or committed.

## 14. Status

- **F0 Safety net:** done (2026-12-12).
  - PR CI (`.github/workflows/ci.yml`): gates, web build, licence inventory on `dist-web/`, golden path and Desk E2E on desktop and phone. Pages runs the inventory after the web build.
  - Golden path (`tests/e2e/golden-path.spec.ts`) passes on desktop and phone: Desk → paste plan → build → stills → Studio and back (nothing lost) → Final MP4 at 30 fps → probe.
  - Quick wins: the app opens on the Desk; the film switcher and New film live in the Studio only; export reports done / cancelled / failed, has Cancel and a 30/60 fps choice; Desk progress and stills survive tab switches; local-only badges hidden on the web.
  - Personal licence mode, ecosystem removed, Biome (lint) and knip, [repo inventory](REPO-INVENTORY.md), coverage matrix data (`benchmarks/coverage-briefs-v2.json`, 30 + 6 briefs).
  - E2E: desktop 23/24 (the legacy `wave4b` visual gate fails as before F0), phone golden path and Desk 3/3.

- **F1 One core:** done (2026-12-12); CI green on `v2-f1`.
  - Film Intent v3 (`mehan.film_intent/v3`): several locations, a main character (`look: "main"`), optional music mood, larger limits; v1 briefs and v2 intents (older films, `.mehan` files) migrate on read.
  - Film Compiler and Film IR v2 (`compileFilm`): locations with their acts, set and light; cast with a character ref; assets with their source and a stand-in flag; shots with word-accurate events; audio; the length decision; a 64-bit hash for the pre-production lock. Every stand-in and warning is in the report.
  - Duration is honoured: the narration is fitted to the chosen length (speech up to 1.25×), otherwise a visible warning says how many words to cut.
  - One film service (`buildFilm`) for the local node, the static web app and the CLI: AI intents, plain ideas (a draft intent: places, clauses and the catalog models the idea names) and re-builds of a stored intent all go through the compiler. The legacy prompt builder (`UniversalPromptDirector`, 2,074 lines) is gone.
  - Gate: the 8 v1 intents (9:16 and 16:9) and the flagship as an intent compile to a valid scene and IR; old films open (stored v2 intents migrate, the hand-staged flagship scene is unchanged).
  - Cleanup: CLI `upgrade` command, unused worker and three unused dependencies removed; starter skills teach the intent contract.
  - Layout: `packages/studio` moved to `apps/web` in F3 (package name unchanged).
  - E2E: golden path and Desk pass on desktop and phone (CI settings, locally and on CI). The full desktop suite ran 20/24 before the draft fix; its three F1 regressions (multi-place ideas, named objects, a spec reading too early) are fixed and covered by unit tests, but the full suite was not re-run (stopped by low memory on this PC). `wave4b` still fails as before F0.

- **F2 Light:** done in code (2026-12-12); branch `v2-f2`.
  - Playback draws from its own loop (the store follows about 15 times a second); only the lights a style pack made shadow casters cast shadows (fill, rim and point lights cast too: up to nine extra shadow passes); sets and characters are batched into one mesh per material (between joints for characters); frustum culling stays on in Final; every act is pre-warmed once with its exact look.
  - Draft = Final content: real models, full foliage and dressing, practical lights; only resolution and samples differ.
  - Workers: Kokoro voices (cached in Cache Storage, made as soon as a film loads) and the audio mix.
  - Edits: the old scene graph is disposed after the new one has drawn (disposing first recompiled every shader); moving props or the camera re-solves the layout without a rebuild, and the full rebuild follows when edits settle (700 ms). The static backend keeps the workspace in memory and reuses the word map when the beats did not change.
  - PWA: manifest, icons and a service worker (`dist-web/sw.js`, written by `build:web`): app shell precached, page network-first, ONNX runtime cached; the app opens offline (`tests/e2e/pwa-offline.spec.ts`).
  - WebGPU spike: available on this PC (Chrome, Intel Gen12LP, f16 and timestamp queries). Final export is bound by GPU shading, not draw calls (172 per frame now), so WebGPU on the same GPU would not cut it much, while porting needs 9 GLSL shader materials, 3 `onBeforeCompile` patches and the whole post chain rewritten in TSL. Decision: stay on WebGL2; revisit in F8 only for a look feature that needs it.
  - Probe: `PERF=1 npx playwright test tests/e2e/perf-probe.spec.ts` (frame times, draw calls, profiles, edit latency, export curve; `PERF_CHANNEL=chrome` for installed Chrome).
  - E2E (`CI=1`, software GL, desktop): 19 passed, 6 failed: five on export or boot time under software GL, `wave4b` as before F0. All five pass with the GPU (P3 resume, Phase 6 cold boot, Phase 7 static MP4, Wave C Gate 2, closing gate), run one spec at a time; CI is green.

- **F3 Final UX:** done in code (2026-12-12); branch `v2-f3`.
  - Layout: the web app lives in `apps/web` (package name `@mehan-studio/studio` unchanged).
  - Home is the landing tab: the recommended setup on first run (use it or customise it), New film, import, and the collection (search, tags, approval and stand-in state per film). Settings is one gear away.
  - The Desk has five steps: Setup (one line, Change opens aspect, length, language, look, captions, main character and its version), Story (idea and the AI answer in one step; pasting a whole answer builds at once), Pre-production (stills, animatic, stand-ins with a ready asset prompt, Approve & lock), Production (renders only an approved plan: the lock is the scene hash, any change shows "changed since approval"), Result (MP4, quality score, cover PNG, SRT and WebVTT, title ideas, project file).
  - Brand Kit, drawn by the engine HUD so preview, stills, cover and MP4 match: six caption presets (pop pill, bold outline, clean box, minimal, karaoke, comic) with font, size, words per caption, position, case and colours; uploaded fonts (IndexedDB, `FontFace`); a text or image watermark with nine positions, size, opacity, when it shows (always, at the end, start and end) and dimming over captions. Each film may pick another preset or no captions.
  - Main character: Alamehan or any imported humanoid from the asset bank, latest or pinned version; it reaches the compiler, the director's cast (`look: "main"`) and the IR.
  - Settings: language, theme, film defaults (fps 30 default, 60 selectable), Brand Kit with a live preview, main character, AI key (masked, forget), storage. Stored in localStorage (validated on read); fonts, logo and per-film metadata in IndexedDB.
  - On a phone the language and theme toggles live in Settings only, so the top bar keeps room for the film's actions.
  - Gates: i18n coverage test (no English-only text or accessible names; both copy tables complete); DS doctor and craft gate; axe AA, no overflow and no clipped controls on Home, Desk, Studio, Assets and Settings in light and dark, EN and ID, desktop and phone; idea → MP4 in six interactions (`tests/e2e/f3-six-interactions.spec.ts`, which also saves the cover with the Comic preset and a watermark). Initial download 757 KB gz.
  - Left out on purpose, as nothing implements them yet: an attribution toggle and a shot-tempo control.

- **F4 Voice & audio:** done in code (2026-12-12); branch `v2-f4`.
  - Bake-off (Owner, blind, five Indonesian voices): Edge neural **Ardi** (male) and **Gadis** (female) tie first; Wikidepia FastSpeech2 was the least clear. The other samples (MMS, Piper, Coqui XTTS) were not ranked. Gemini TTS was not sampled (it needs the Owner's key).
  - Cast: Indonesian films speak with Ardi (narrator and male parts) and Gadis (female parts); English films keep Kokoro. The narrator is a setting (and a per-film choice); each character can be set in the Studio's cast panel or in the AI's intent (`voice: "perempuan"`).
  - Ardi and Gadis are made on the PC: browsers cannot open the Edge voice service (it accepts only Edge's own origin), so the local studio (`mstudio dev`) or a paired Turbo node (`mstudio node`) runs Python `edge-tts` and returns the voice with its word times. Setup once: `python -m pip install edge-tts` (or `MSTUDIO_PYTHON` pointing at a Python that has it). Voices are cached in the browser and written next to the film (`audio/<beat>.wav`, `audio/<beat>.words.json`).
  - Gemini on the web (added 2026-12-12, `apps/web/src/audio/geminiVoice.ts`): without a PC, an Indonesian line is made by Gemini TTS (`gemini-3.8-flash-tts`, then the Flash-Lite model when the first has no quota) with the Owner's own Gemini key, saved in Settings › Voice & AI (or the AI key when it is Gemini). Ardi maps to Gemini's Charon, Gadis to Aoede. The key stays on the device, travels only in a request header and is scrubbed from errors. Gemini gives no word times: they are read from the audio (phrase breaks matched to its pauses, words by syllables; `wordTimingEstimate.ts`). Voices are cached like the others. Gates: `apps/web/tests/gemini-voice.test.ts` and an E2E with a stand-in Gemini server. Not yet verified against the real Gemini service (needs the Owner's key), and the Owner has not listened to it.
  - Without a PC and without a Gemini key the film speaks with the Kokoro web voice and the Desk says so ("uses the web voice for now", with Retry); pairing a PC retries by itself. A failed voice is shown with its reason. Nothing is silent.
  - Voice-first alignment: captions, lip-sync and shot cuts sit on the engine's own word times (exact for matching words; a differing run shares its time by length). Measured: MP3 decoding shifts words by ≤30 ms; caption drift in the E2E 0 ms (budget 40 ms). New voices refresh the word map, so a film never keeps the timing of its stand-in voice.
  - A Final render on the PC receives the film's voices inside the `.mehan` file, so it speaks exactly as previewed; the CLI render aligns with the same word times and pause as the studio.
  - Music and sound effects: per film and as a default, follow the story's mood, pick one of four music packs, or no music; sound effects on cuts and actions can be turned off. The mix to −14 LUFS stays.
  - Gates: unit tests (cast, word times, narrator kept on a re-build, caption drift, music options); E2E `tests/e2e/f4-voices.spec.ts` (Ardi and Gadis made and stored, captions within 40 ms; runs where Python has `edge-tts`, skipped on CI) and the static site without a PC showing the web voice. Initial download 761 KB gz.
  - Not added: the npm Edge-TTS packages (installing them was refused by this session's permission guard); the Python route replaces them.

- **F5 World:** done in code (2026-12-12); branch `v2-f5`.
  - World Recipe registry (`packages/pipeline/src/registries/worlds.ts`): an ordered list of recipes picks the set from setting, scale, the cutaway flag and place words, and brings what the set needs (a village's cottages, fences, water tank and lamps; a space sky's planet, coloured by name: Earth, Mars, the Moon, gas giants). A new kind of place is a row.
  - Intent: settings `underwater`, `space`, `micro`; scales `village`, `valley`, `planet`; weathers `blizzard`, `heat`; `cutaway: true` for a place cut open. English and Indonesian words map to them; the AI's prompt lists them (and the cast's `voice`).
  - New sets: the sea floor (dunes, rocks, coral, sea fans, swaying kelp, light shafts, rippling caustics, rising bubbles); a rock adrift in space (craters, boulders, a black sky full of stars, a planet with a lit side and a bright rim, no air); an insect's-eye world (grass taller than a house, pebbles like boulders, dew drops, a fallen leaf); the ground cut open (the stage is a dig floor, behind it a cut face with turf, topsoil, subsoil, clay, rock with stones, groundwater, bedrock, roots and a pipe). A village is cottages around a green.
  - Weather: every matrix value has its own particles and light: storm (dense slanting rain, lightning that lights the set, the bolt far away), blizzard (snow driven sideways, a whiteout), fog (drifting banks), heat (rising dust, warm haze, sand-coloured ground), overcast (grey sky, fewer motes), plus rain, snow and wind-blown leaves. All particles are closed-form in time, so seeking backwards is exact.
  - Sky: stars on clear nights (fading in at dusk); under water no ridges and a water-coloured dome; in space a void dome with stars, a faint galaxy band and the planet. Kit buildings are now scenery the camera avoids.
  - Gates: `packages/pipeline/tests/f5-world-matrix.test.ts` (every location, scale, weather and time value the coverage briefs use compiles to a distinct world; several locations keep their own worlds), `packages/engine/tests/f5-worlds-and-weather.test.ts` (sets keep a clear stage and dispose cleanly; every weather is deterministic), and `tests/e2e/f5-world-matrix.spec.ts` (one film through twelve worlds on the static site: every still has detail and no two look alike; the contact sheet is saved for review). Initial download 769 KB gz.

- **F6 Cast:** done in code (2026-12-12); branch `v2-f6`.
  - Character Kit (`packages/engine/src/rig/AccessoryKit.ts`, `packages/pipeline/src/registries/crowds.ts`): new head pieces (moustache, beard, top hat, straw hat, crown, chef's hat, helmet, space helmet, scarf), described once in head units and worn the same by the hero rigs and the crowd figures. Hats sit on the measured top of the hair. A role dresses its character (a king gets a crown, a chef a chef's hat, a soldier a helmet, an astronaut a space helmet; English and Indonesian words); an asked-for accessory wins.
  - Crowds and animals (`packages/engine/src/fx/CrowdSystem.ts`, `CrowdSpecies.ts`): intent `crowds[]` (what, species, count up to 200, formation, activity, location) becomes instanced figures: a person and 22 animals (dog, cat, horse, cow, sheep, pig, deer, elephant, mammoth, camel, bear, rabbit, chicken, duck, penguin, bird, eagle, fish, shark, ant, bee, butterfly). One draw call per body part (plus its ink) for all figures. Formations: cluster, line, rows, ring, scatter, march, swarm. Activities: idle, walk, work, cheer, graze, fly, swim; soldiers march in rows, cows graze, fish school, bees swarm, insects are big in an insect's world. All closed-form in time. They stand behind the action; a crowd scene's place shots frame wide around the set's things.
  - Faces on objects (`packages/engine/src/fx/ObjectFaces.ts`): a character can BE a prop (`cast[].prop`): no body, the prop gets cartoon eyes, brows and a mouth that opens with its voice and takes its expressions; a prop with `face: true` gets a face without speaking. Emote bubbles (question, idea, surprise, sweat, anger, love, music, sleep) pop over heads (or objects) for questions, ideas and shocks.
  - Physics events: a beat's `event` (or the visual naming one on its subject) makes the prop fall (drops in from 2.6 m under gravity, bounces, dust where it lands), topple, bounce, or shatter (shards thrown out, bouncing to rest); closed-form gravity, so seeking is exact. The sound lands with the impact.
  - Staging: in multi-location films a character stands only in the acts where they speak, are the focus or are named, and a prop where it is the focus or named (a prop named nowhere dresses the first act).
  - Gates: `packages/pipeline/tests/f6-cast-matrix.test.ts` (every cast value of the coverage briefs compiles to its cast: none, one, a dressed group, a marching legion, herds/schools/swarms, a talking clock; Character Kit, emotes, events, intake in Indonesian, the prompt), `packages/engine/tests/f6-cast.test.ts` (every species builds as instanced parts and moves by its habit, seeks exactly; faces lip-sync; emotes; gravity; shards; hats on hair), `tests/e2e/f6-cast-matrix.spec.ts` (one film through ten locations and every cast cell on the static site; 200 marching soldiers play at 51 fps on the desktop GPU). Initial download 790 KB gz.

- **F7 Assets:** done in code (2026-12-12); branch `v2-f7`.
  - Resolver layers (`packages/pipeline/src/director/PropResolver.ts`): your library, then the catalog by meaning, then a **Noun Kit** recipe, then the AI's own **Sculta** model, then Sand3D (online), then a flagged stand-in. Every resolved prop reports its layer (`library`, `catalog`, `ai_recipe`, `sculta`, `sand3d`, `stand_in`) into the Film IR. The vault layer is unchanged; AI 3D (image-to-3D) is not wired.
  - Sculta (added 2026-12-12, `packages/pipeline/src/compiler/ScultaPrepare.ts`): `sculta-3d` 0.4.6 pinned (GPL, reviewed: the WASM has no imports, so a script can only make geometry). The prompt asks the AI for a `sculpt` (a short Sculta-Pipe script at real size) for unusual objects; the build compiles every sculpt on the device (browser: the 530 KB gz WASM is fetched only for a film that has one; PC and CLI: from the package), registers the GLB and directs the film again on the model's real size (a small thing goes on a table). A script that does not compile is named in the warnings and the stand-ins, and the next layer stands in. Gates: `packages/pipeline/tests/f7-sculta.test.ts` (five held-out misses modelled the way the prompt asks compile watertight; layer order; a broken script is visible), `tests/e2e/f7-sculta.spec.ts` (a piggy bank and an abacus compiled in the browser, on the table, no stand-in). Honest limit: the held-out rate without an AI stays 63 %; with Sculta every noun the AI sculpts gets a model, and its quality is as good as the AI's script.
  - Relevance first (2026-12-13, after the Owner's first Wizard test: things looked forced and careless): the prompts carry every ready-made item read from the registries when the prompt is made (catalog with names and sizes, Noun Kit in EN/ID, the Owner's bank), and ask for `catalogId` only when an item IS the thing; every other hero or support prop gets its own `sculpt`. The resolver lets the AI's model win over a look-alike (only an exact pick or an exact name beats it). One Sculta reference (`packages/pipeline/src/intent/ScultaGuide.ts`) serves the Wizard and Stage 3, with three examples the test compiles on the installed `sculta-3d`; the old Stage 3 text taught `pivot` and `vcolor`, which do not exist. Stage 3 fixed: on the web a pasted Sculta model now builds in the browser (it was refused), on the PC the CLI is found in the installed package (it looked only in `extras/`), and option B shows a complete `rootNodes` Foundry example that compiles as written (E2E: both pasted on the static site).
  - Build before shooting (2026-12-13, `packages/pipeline/src/intent/BuildRounds.ts`, `apps/web/src/tabs/BuildRoundsCard.tsx`): Pre-production reads how ready the world is (each thing: exact item, the AI's own model, look-alike, stand-in or a model that did not build; each area, i.e. location, against a target by its scale) as one meter, one line and "Enough: ready to shoot" or "Not enough yet". Each round copies a prompt for any AI with the film, the areas, the beats and every thing with its status as context and a task on the weakest parts only (or on one chosen area), at most 12 items; the reply is merged into the film's intent (replace by id, add things with `location`, a new prop field the Director honours) and the film is rebuilt with the same style, music, narrator and main character, then the preview stills render again. Rounds repeat until "Enough"; "Shoot anyway" is always there. Gates: `packages/pipeline/tests/build-rounds.test.ts`, `tests/e2e/build-rounds.spec.ts` (a hero without a model reads not enough; one pasted round gives it its model, adds a thing to the area, raises the score, re-renders the preview, then shooting opens Production). Stage files round-trip (2026-12-13): every stage that asks an AI for json now carries a shape the studio accepts. Stage 4 and 6 prompts give the exact SceneDocumentV1 shapes (anchored time, `source` + `placement`, `framing`, HUD fields) and the film's own scene.json to edit; a flat timeline-shaped reply (position, assetId, startSec, camera position/target) is converted on paste (`packages/pipeline/src/pipeline/LooseSceneReply.ts`) instead of failing; Stage 5 lists every line, takes tightened lines back through a paste box (`applyVoiceReply`, old takes dropped) and names its voice button for what it does. Gates: `packages/pipeline/tests/stage-prompts-roundtrip.test.ts` (Stage 1, 2, 4, 5, 6 prompts against the live schemas), `apps/web/tests/byoai-salvage.test.ts` (an Owner's real flat reply as a fixture), `tests/e2e/stage-files-roundtrip.spec.ts`. Not yet: one persistent world whose areas join up (each location is still its own set), a fly-through preview, and the quality of a model still rests on the AI's script.
  - Noun Kit (`packages/pipeline/src/registries/nounKit/`): about 400 recipes (home, kitchen, science, nature, animals, vehicles, street, tools, food, sports, music, space and more), each a small set of Foundry parts at real scale with material roles, compiled on demand to a GLB (`kit-<slug>`, `kit-<slug>--<colour|material|nation>`). A bilingual lexicon (English and Indonesian names, plurals, reduplication, "X of Y", colour and material words, flag nations) maps a phrase to a recipe or a catalog prop. The Foundry compiles the kit's recipes; Sculta compiles the AI's own models (below).
  - Mechanisms (`packages/engine/src/world/PropMechanisms.ts`): parts that move on their own, closed-form in time: spin (fans, windmill sails, propellers; wheels turn with the distance travelled), crank (a locomotive's coupling rods), tread (a tank's track links round the loop), wave (a flag's or banner's cloth, every stripe as one cloth), bob and swing. Hinges for doors, gates, a barrier arm, a ramp and lids; a beat that opens (or closes, lifts, lowers; English and Indonesian) a thing with hinges swings them.
  - In-world text and flags: a prop named with its words ("a sign saying 'Open'", "papan bertuliskan 'Selamat Datang'") gets them as a decal on its text panel (a signboard, a billboard, a TV screen); a sign whose model has no panel becomes a signboard; a thing that cannot carry words says so. Flags fly 19 designs (nations, pirate, chequered, plain).
  - Camera fixes found on the way: a flat or small subject (a puddle, a bowl on a table) is framed by its apparent size from the camera's angle, and the aim moves toward the subject when the lens is held close; a crane's reach scales with the shot's length; a repeated shot costs more than a composition flaw.
  - Coverage (`benchmarks/nouns-v1.json`, `packages/pipeline/tests/f7-assets.test.ts`): every noun of the 36 coverage briefs (397 EN) and 164 Indonesian nouns resolve without a stand-in (100 %, gate ≥ 90 %), and so does every film-corpus prop. A held-out set measured once and never tuned on reaches **63 %** (EN 70/111, ID 35/55): the Noun Kit covers the briefs, not yet any noun. Misses there include lunchbox, lawn mower, passport, parachute, abacus, forklift, escalator, microwave and piggy bank.
  - Gates: `packages/pipeline/tests/f7-noun-kit.test.ts` (every recipe compiles within 14,000 triangles at a real size; variants; lexicon in both languages), `f7-assets.test.ts` (coverage), `f7-director-kit.test.ts` (words on signs, opening and closing, joints and mechanisms reach the engine), `packages/engine/tests/f7-mechanisms.test.ts`, and `tests/e2e/f7-assets.spec.ts` (a film of kit nouns on the static site: no stand-in, every still has detail, contact sheet saved; sails turn and the flag waves in the real stage). Initial download 860 KB gz (the Noun Kit adds 70 KB).
  - Open: vehicles roll (and their wheels, rods and tracks turn) only along a path (`pathTravel`); the Director does not yet give a kit vehicle a path of its own.

- **F8 Cinematic:** done in code (2026-12-12); branch `v2-f8`. Owner review point: the contact sheets of the six reference films (non-blocking).
  - Shot recipes (`packages/pipeline/src/director/Cinematography.ts`): 33 recipes, among them binocular, keyhole and scope POV, first-person hands, macro insert, extreme close-up, aerial fly-over, bird's-eye, worm's-eye, wheel-height tracking, profile trucking, crash zoom, dolly zoom (vertigo), rack focus, Dutch angle, tilt-up reveal and pull-out reveal. A beat may ask for one (`shot`); otherwise the Director picks by the line's words, then the beat's function, least-used first. New shots, moves (`crash_zoom`, `dolly_zoom`, `tilt_up`, `truck`) and preset fields (`mask`, `fromId`, `rackFromId`, `dutchDeg`) live in the fitted solver; a POV lens sits outside the onlooker's head (or steps back over the shoulder when the subject is too big to take in), and every lens move rides on a pose the framing gate already accepts.
  - Editing tempo: a beat is cut into shots of about 2.1 s (1.8 s at high energy, 2.7 s when calm, at least 4 words): 25–30 shots a minute on the six reference films (the score reports `shotsPerMinute`; the gate wants 25–40), on phrase starts. Each extra shot must pass the framing gate over its own stretch (`wordWindow`); a cut no shot can fill is dropped and the shot before is checked over the longer stretch.
  - Transitions: per cut `whip` (the lens swings through the cut under motion blur), `flash`, `match` and `time` (a clock races over a darkened frame), asked for by a beat or read from it ("years later" → time, a high-energy climax → flash, "meanwhile" or a new place → whip, "just like" on a new place → match). Each has its sound (whoosh, impact, tick). An act that opens on one drops its crossfade.
  - VFX: fire flames, an explosion that rolls into smoke and sparkling glints join the library, read from the visual and the prop.
  - HUD graphics (`packages/engine/src/hud/GraphicWidgets.ts`, `CinematicHud.ts`): badge, ✓ and ✗ stamps (slammed down), mini bar chart (bars grow in turn), archival photo (frame, caption and a sepia grade), tear-off calendar (flips from a date to another), analog clock (hands sweep between hours), route map (dashed path drawn from A to B); POV masks (binoculars, keyhole, scope, camera viewfinder). A line that names a year, an hour, a route, a myth or a fact, or a record gets its graphic even when the intent asks for none (never two beats running).
  - Look (`resolveFilmLook`, `StylePostProcessor`): saturation and contrast from the mood, warmth from the time of day and era, distance haze over far landscapes, fog and the sea, tilt-shift for a village or a tabletop, vignette for tense and epic films. The existing pass already had real-depth DoF, contact AO and bloom. WebGPU final stays off: nothing in this look needs it.
  - Fixes found on the way: intake kept neither a HUD's bars and ends nor a beat's shot and transition (and read `shot` as the visual); a Story Brief refused the F6 accessories; a centre piece could stand in the set's own building (a train beside the railway depot).
  - Contact-sheet review (2026-12-13), fixed: a thing already on screen no longer "falls in" later (engine-xray's piston "drops" in its cylinder; it was hidden until then, so five shots framed an empty bench), and the framing gate now counts a thing waiting for its fall as off screen; snow or sand over a grass-painted ground takes the tint instead of darkening the grass (blizzard); out in space the bodies keep their order of size (Sun ≈ 7 m, Earth 1.6 m, Moon 0.55 m: a story scale, not 109:1); rain leaves the ground wet (dark and glossy); each act gets its own light probe (the set itself, baked once from the middle of the stage) so things pick up the colour of their room and wet ground mirrors the set.
  - Still open from that review: the Sun and planets still rest on a lunar ground instead of floating in open space; snow scenes at night read blue-grey (right for night, not a white-out); the wet look and light probes are checked in unit tests and by eye on the contact sheets only, not measured.
  - Cinematic score (`packages/pipeline/src/qa/CinematicScore.ts`): 12 points read from the scene: shot variety, editing tempo (median 1.5–3.2 s, none over 6.5 s), clean framing, camera motion, signature shots, wide and close, transitions, HUD graphics, graphic variety, film look, effects, music and sound.
  - Gate: the six reference-topic briefs as full intents (`benchmarks/reference-topic-intents-v1.json`) score **12/12 each** (median shot 2.3–2.5 s, 22–24 shots in 11 beats, 0 framing fails, 0 lint errors); the eight older corpus films score 7–10 (they ask for no graphics or sounds). Tests: `packages/pipeline/tests/f8-cinematic.test.ts`; `tests/e2e/f8-cinematic.spec.ts` builds the six films on the static site, renders every shot and saves their contact sheets and a side-by-side sheet to `test-results/f8-cinematic/`. Initial download 872 KB gz.

### F2 results (this PC, kitchen film unless noted)

| Metric | F0 | F2 | Target |
|---|---|---|---|
| Initial download | 740 KB gz | 734 KB gz | ≤1 MB |
| Studio playback, desktop | 33 fps | 58–59 fps (snow, autumn field, rainy street 58–59; coast at dusk 57) | ≥55 |
| Draw calls per frame | 1,512 | 172 | |
| Stage frame (CPU) | 16.6 ms | 5 ms | |
| Edit → visible (move a prop) | ~900 ms | 42–95 ms | ≤150 ms |
| Final export, 60 s @ 30 fps | ≈12.7 min | ≈6.8 min render (GPU-bound: ~230 ms a frame, 8 sub-frames) + voices | ≤8 min |

Phone targets (≥30 fps, ≤6 s) need a real phone; the phone viewport on this PC is not a measurement.

### Baseline (F0, this PC, headless Chromium)

| Metric | Desktop | Phone viewport | Target |
|---|---|---|---|
| Initial download (`pnpm measure:web`) | 740 KB gz, 9 files; GLB bundle 1.8 MB gz after | same | ≤1 MB |
| Desk visible after load | 0.85 s | 0.61 s | ≤3 s / ≤6 s |
| Build film from a pasted plan | 1.1 s | 3.4 s | |
| Build → all stills | 5.2 s | 4.4 s | |
| Studio playback | 33 fps | 46 fps | ≥55 / ≥30 |
| Final export, 17.6 s film @ 30 fps | 223 s (≈12.7 min per 60 s) | 199 s | ≤8 min per 60 s |
| A/V delta in the MP4 | 9 ms | 9 ms | ≤40 ms |

Found: a `test8s` plan still yields a 17.6 s film (duration is not honoured). Fixed in F1: the narration is fitted to the duration, or a warning says what to cut.

CI runners have no GPU (SwiftShader): the golden path there exports Draft 540p, about 1 s per frame (≈9 min for the 17.6 s film), and playback measures 1 fps. Final 1080p is checked on the PC run.

## 15. Next session plan (from 2026-12-13)

Handoff for a new agent: `docs/HANDOFF.md`.

Evidence: an Owner run of the six stage files on the starter film (`alamehan-sand-locomotive`, a physics story) gave a very poor film for a lot of AI quota. Causes found: the stage path lets the AI write raw coordinates and skips the Director (no camera solver, framing or quality gates); a Stage 4 reply was refused on shape and the repair round failed; unknown catalog ids became stand-ins; the "Ready to shoot?" card hides itself on films without a film intent, so the build rounds were never seen; the Stage 5 voice button on the web runs the in-browser Kokoro voice (not Gemini) and reports success even on a draft voice.

Working rules for every phase: fix the whole class, not the reported case; gate each phase with unit tests, an E2E that walks the Owner's own flow (copy, paste, apply, watch) and a contact-sheet look by the agent; commit to `v2-f8`, the Owner pushes to `main`; the report says what is verified and what is not.

| # | Phase | Work | Done when |
|---|---|---|---|
| N0 | Trust fixes | (1) "Ready to shoot?" on every film: a film without an intent gets one derived from its scene (locations from acts, things from props, beats from beats), so rounds work on starter and stage-built films; never a silent hide. (2) One voice path everywhere: Stage 5 and the Desk both use the beat voice store (Gemini with the Owner's key for Indonesian, the PC voice when paired, the browser voice otherwise); each line shows its engine; a draft voice reads as draft; the Stage 5 caption tells the truth. (3) Watch `results.mp4` (frames through the browser, no ffmpeg needed) and list every visible defect with its cause. | E2E: the card shows and a round applies on the starter film; voice E2E with a mocked Gemini shows "Gemini" per line and a forced failure shows "draft"; defect list written |
| N1 | Stage path through the Director | Stage 4 asks for direction, not coordinates: per beat who acts, where (area or thing id), the action clip, a camera recipe (shot + subject), the HUD (kind + numbers) and labels; Stages 1-3 write into the same film intent the Wizard uses, so both paths share the Director, the camera solver, the framing gate and the build rounds. The flat-reply converter stays as a safety net; a refused reply is repaired locally first and the repair prompt carries the exact shapes. | The Owner's physics story rebuilt through the new stages: lint 0 errors, cinematic score at least the Wizard baseline, contact sheet with no empty or mis-aimed shot; E2E of all six stages |
| N1.5 | Scenes that feel like film (major; Owner's top quality concern) | Today scenes read as "objects appear, then move". Analyse first (watch renders, find the causes in the Director, rig, motion bank and camera), then add what makes a scene: continuous acting (anticipation, follow-through, idle life, gaze, reactions), motivated blocking and entrances, coverage (establishing, shot/reverse-shot, reaction, insert), camera moves with a reason, cuts on action and on the beat of the line, ambient life in the set. | Side-by-side contact sheets before/after on the reference films read as film scenes; cinematic score up; the Owner agrees |
| N2 | Study `video-studio-main` | Read only (`extras/_vendor-ref_new/`): skills, editor, automation, analytics, YouTube upload; list the ideas worth adopting with the phase each lands in. | Short adopt / skip list in this plan |
| N3 | Connected world (assess, then World mode) | Assess first (read + small prototype: act sets, camera solver, indoor/outdoor light, transitions, phone performance). Then a new path behind a "World mode" switch, off by default: A1 World Plan (areas + links from the story, improvable by rounds) · A2 one-world scene in the engine · A3 Director places things and walks people between areas · A4 top map + fly-through preview · A5 gates. The per-location path stays as the baseline. | World mode beats the baseline on the six reference films (cinematic score, framing gate), phone performance holds, E2E green; only then it becomes the default |
| N4 | Gold film | A new film through the Wizard + build rounds (World mode if promoted); it becomes the regression baseline. | Owner approves it; bench locks its scores |
| N5 | Animation quality | Acting and camera from the gold film's contact sheets. | Cinematic score up; Owner approves |
| N6 | Gemini voice test | With the Owner's key, the Owner listens. | Owner says yes (any time) |
| N7 | F9 | Packaging and release. | Release ready |

Order: N0 → N1 → N1.5 → N2 → N3 → N4 → N5 → N7, N6 whenever the Owner has a moment. Until N1 lands, the recommended route is Home → New film (Wizard) → "Ready to shoot?" rounds, not the stage files.
