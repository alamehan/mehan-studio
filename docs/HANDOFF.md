# Mehan Studio: handoff (2026-12-13)

For whoever continues this work with no prior context. Read this file, then `AGENTS.md`, then `docs/MASTER-PLAN.md`. This is a snapshot: where the code and this file disagree, the code wins.

## 1. What Mehan Studio is

The Owner's personal 3D animated-film studio. A static web app on GitHub Pages (primary; `https://alamehan.github.io/mehan-studio/`) plus an optional local node on the Owner's PC (Turbo mode). The Owner brings their own AI (BYOAI: ChatGPT, Gemini, Claude... in a browser tab): the studio writes prompts, the Owner pastes replies back, the studio builds, directs, voices and renders the film in the browser (three.js). **BYOAI stays the main route.** The goal is the best possible film quality while staying practical for one person.

## 2. Owner rules (non-negotiable)

- Talk to the Owner in concise Bahasa Indonesia; end every report with the result and the next step. Code, comments, docs and commit messages in English.
- Commits carry only the Owner's git identity. **Never** any AI attribution anywhere on GitHub: no `Co-Authored-By`, no session links, no "Generated with".
- Never commit or modify `extras/`, `custom-library/`, `session-logs/` (git-ignored on purpose). Read inside `extras/` only where the Owner points you.
- Never push to `main` yourself, never force-push, never skip hooks. Work on a branch (the last one was `v2-f8`); the Owner runs `git push origin <branch>:main` when satisfied.
- The Owner's security policy applies (no reading `.env`/keys, no secrets in code or tests, no printing env vars, dummy data only).
- The Owner does not test for you. Judge results yourself against the plan (watch the frames, not just the tests), fix the whole class of a problem (not only the reported case), and list what is not verified before calling anything done.
- The Owner prefers that you act without asking permission for routine work; ask only for decisions that are truly theirs.

## 3. Repo map

pnpm monorepo. `apps/web` (React + Vite; `src/security/browserStaticBackend.ts` is the in-browser backend used on Pages, `server/studioRpcPlugin.ts` the node dev server), `packages/schema` (zod schemas: `scene.schema.ts`, `film-intent.schema.ts`, `pipeline-stages.schema.ts`), `packages/pipeline` (intent intake, Director, prompts, lint, voice), `packages/engine` (three.js runtime: `rig/`, `camera/`, `world/`, `lighting/`, `fx/`, `hud/`, `post/`, `export/`), `packages/assets-core` (catalog, motion bank), `packages/ui` (Mehan design system: only `mh-*` classes; `ds-adoption` test gate), `packages/cli`.

Key files:
- Intent path: `packages/pipeline/src/intent/` (`FilmIntentIntake.ts`, `FilmIntentPrompts.ts`, `BuildRounds.ts`, `ScultaGuide.ts`), `packages/pipeline/src/compiler/FilmService.ts`.
- Director: `packages/pipeline/src/director/DirectorBrain.ts` (intent → scene), `Cinematography.ts` (shots), `PropResolver.ts` (which model for each thing), `LookResolver.ts`.
- Stage files path: `packages/pipeline/src/pipeline/PipelineStageKit.ts` (six stage prompts), `LooseSceneReply.ts` (flat reply converter), `apps/web/src/handoff/byoaiSalvage.ts`, `apps/web/src/tabs/PipelineTab.tsx`.
- Desk UI: `apps/web/src/tabs/DirectorsDesk.tsx`, `IdeaToFilmPanel.tsx`, `BuildRoundsCard.tsx`.
- Voice: `apps/web/src/audio/BeatVoiceStore.ts` (Gemini with the Owner's key, PC voice, browser voice), `geminiVoice.ts`.
- Quality: `packages/pipeline/src/lint/`, `packages/pipeline/src/qa/FramingGate.ts`, `packages/pipeline/src/qa/CinematicScore.ts`, bench `pnpm bench:corpus`.

## 4. Commands and gotchas

- Build order after schema changes: `pnpm --filter @mehan-studio/schema build` (regenerates JSON schemas) → `pnpm --filter @mehan-studio/pipeline build` → `pnpm build:web` before any E2E. `pnpm build` also regenerates `templates/starter-workspace/**` (generated; never hand-edit; see `AGENTS.md` §3).
- Gates: `pnpm typecheck`, `pnpm lint` (4 old warnings + 1 info are known), `pnpm test` (~495 tests), `pnpm test:e2e` (Playwright against `dist-web/`; most specs run on `desktop-chromium` only).
- Windows + Git Bash. `gh` is not installed: check CI with `curl https://api.github.com/repos/alamehan/mehan-studio/actions/runs?head_sha=<sha>` and filter workflow name `CI` (the `Pages` workflow finishes first).
- `math-safe-zone-linter` test can fail once under full-suite load and pass on rerun.
- Sculta (`sculta-3d@0.4.6`): `rot` in degrees; shapes centred at the origin; no `pivot`/`vcolor`; thin revolve profiles self-intersect.
- No ffmpeg on PATH; to look at a video, play it in the browser (Playwright) and screenshot frames, or render contact sheets with the engine.

## 5. The two ways to make a film

1. **Desk / Wizard (recommended today):** Home → New film → copy the idea prompt → paste the AI's film intent (`mehan.film_intent/v3`: locations, cast, props, beats) → the Director builds the scene (camera solver, framing gate, quality lint) → Pre-production: "Ready to shoot?" card with build rounds (copy a round prompt, paste the AI's props/models, rebuild) → approve → Production renders → Result.
2. **Stage files (expert, six stages):** story brief → world kit → assets (Sculta/Foundry) → scene document (Stage 4) → voice (Stage 5) → checks. Stage 4 asks the AI for a full `SceneDocumentV1` with raw coordinates and timing, which skips most of the Director.

## 6. State at handoff (honest)

Branch `v2-f8` = `main` + the planning commits. CI green on the last code commit `eecd5a8`.

Works and is tested: the Wizard path end to end; build rounds and the readiness meter (on films made by the Wizard); Stage 3 Sculta/Foundry on web and PC; Stage 4 prompts carry exact shapes and the film's scene, and flat timeline-shaped replies are converted on paste; Stage 5 takes tightened lines.

Known broken or weak (Owner-reported, verified in code):
- **Scenes feel stiff, not like film (major, Owner's top quality concern):** "objects appear, then move; it does not feel like a film scene", even with the best AI. Not yet analysed in depth.
- **Stage files give very poor films:** the AI writes raw coordinates; the Director, camera solver and gates are mostly skipped; unknown catalog ids become stand-ins; a refused reply's repair round failed. Evidence: `extras/new_results/byoai_logs.md` and `extras/new_results/results.mp4` (a physics story on the starter film `alamehan-sand-locomotive`). The log export seems to drop lines starting with "-", so prompt lists look empty there; the prompts did contain them.
- **"Ready to shoot?" card hides itself** on films without a film intent (starter and stage-built films): `BuildRoundsCard` returns null.
- **Stage 5 voice button on the web** calls the in-browser Kokoro voice (`/__studio/api/episode/synthesize-voice` in `browserStaticBackend.ts`), not Gemini, and toasts success even when it fell back to a draft voice; the caption added under it wrongly says it uses the engine from Settings. The Desk's automatic voice (`BeatVoiceStore`) does use Gemini with the Owner's key.
- Every location is still a separate set; there is no connected world with areas.

## 7. The Owner's goals, in their order

1. Films that feel like real film scenes: acting, staging, motivated movement, camera language, rhythm; not props that pop in and slide.
2. BYOAI stays the main route, practical for one person, and every AI round must pay off in quality (no wasted quota).
3. Build before shooting: one world with areas, filled with relevant things in rounds, a clear "enough" signal, preview before rendering.
4. Honest UI: nothing hidden or silently faked (stand-ins, draft voices, failed steps are visible).
5. Later: a new gold reference film, animation polish, Indonesian Gemini voice check, packaging and release (F9).

## 8. Previous plan (a starting point, not a mandate)

`docs/MASTER-PLAN.md` §15 lists N0-N7 (trust fixes, stage path through the Director, scenes that feel like film (N1.5), study a new reference repo, connected world, gold film, animation, Gemini, release). Treat it as one opinion. Earlier hypotheses on stiffness, to check rather than trust: the Director emits one discrete action per beat per actor and props appear at their spot; little continuous performance (anticipation, follow-through, secondary motion, idle life, gaze and reactions between beats); cameras cut per beat with simple moves and little shot/reverse-shot or reaction coverage; staging rarely uses depth, entrances or motivated blocking between areas; sets lack ambient life. The relevant code: `DirectorBrain.ts`, `Cinematography.ts`, `packages/engine/src/rig/`, `packages/engine/src/camera/`, `packages/assets-core/src/motionBank.ts`.

New reference material from the Owner (read only): `extras/_vendor-ref_new/video-studio-main` (a Python video studio: skills, editor, automation, analytics, YouTube). Judge what is worth adopting.

## 9. How to verify quality

Tests prove shape, not film quality. For any change that affects the picture: render the film (or contact sheets), look at the frames yourself, compare against the previous render, and say what got better and what did not. The six reference films and `pnpm bench:corpus` give comparable scores.
