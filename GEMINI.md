<!-- GENERATED FROM AGENTS.md BY `pnpm build:skills` — DO NOT HAND-EDIT -->

# AGENTS.md — Mehan Studio Monorepo Charter

> **Single Source of Truth:** Read [README.md](README.md), [docs/MASTER-CHARTER.md](docs/MASTER-CHARTER.md), and [docs/EXECUTION-BLUEPRINT.md](docs/EXECUTION-BLUEPRINT.md). `GEMINI.md` mirrors `AGENTS.md` via `pnpm build:skills` (never hand-edit `GEMINI.md`).

## 1. Canonical Pipelines (`Zero Raw Bypass`)
- **Brand Authority:** [brand.config.json](brand.config.json) (`brandId: "mehan-studio"`, `@mehan-studio/*`, CLI `mstudio` / `short`, port `4321`).
- **Design System Lock:** `@mehan-studio/ui` vendors Mehan DS tokens & WOFF2 fonts via `pnpm sync:ds` (`pnpm sync:ds --check` verifies `packages/ui/vendor/ds-sync.lock.json` offline).
- **Generated Outputs (Never Hand-Edit):**
  - `GEMINI.md`, `federation.manifest.json`, `templates/starter-workspace/**` <- `pnpm build:skills`
  - `packages/schema/schemas/*.schema.json` <- `pnpm --filter @mehan-studio/schema build`
  - `packages/assets-core/catalog-index.json`, `packages/assets-core/glb/*.glb` (`75` offline `.glb`s), `packages/engine/src/world/generatedGlbBundle.ts` <- `pnpm build:assets` (from `packages/assets-core` + `tools/asset-foundry/`; `external-glb/*.glb` ships offline, optionally refreshed from git-ignored `extras/_vendor-ref/sand3d-main/`; user-pinned Sand3D assets persist in `<workspace>/custom-library/asset-bank/`)
  - `packages/styles/previews/*.webp` <- `pnpm mstudio preview-styles`
  - `assets/readme-header-{light,dark}.svg` <- `pnpm build:banners`
  - `dist-web/` <- `pnpm build:web`
  - `release/mehan-studio-bundle-v*.tgz` <- `pnpm pack:release` (`0` `*.ts`, `sourcemap: false`)

## 2. Non-Negotiable Invariants
- **Single Substrate:** Pin `three` (`>=0.179.0`) and `jolt-physics` (`MIT`) once in `pnpm-workspace.yaml` `catalog:`.
- **Legal Firewall (`pnpm check:licenses`):** Permissive only (`MIT`, `Apache-2.0`, `MPL-2.0`, `BSD`, `ISC`, `OFL-1.1`, `CC0-1.0`, `CC-BY-4.0`). Zero `GPL`, `LGPL` (`@mediabunny/aac-encoder`), `AGPL` (`@theatre/studio`), `SUL`, `PolyForm-NC`, `CC-BY-NC` voices (`phonon-40m`, `OmniVoice`, `id_ID-news_tts`), or Mixamo `Xbot.glb`.
- **Privacy & Sequencing:** `/extras/`, `/session-logs/`, `/_vendor-ref/`, and `/references/` stay git-ignored (`0` machine paths in tracked files). Ship `v1.0` (`Phases 0-7`) before `v1.5` (`Phase 8`).

## 3. Verification & Release Commands
- `pnpm build` — Compile all workspace packages and sync `build:assets` + `build:skills`.
- `pnpm build:web` — Build pure static GitHub Pages Studio bundle in `dist-web/`.
- `pnpm sync:ds --check` — Verify offline Mehan DS SHA-256 lock.
- `pnpm check:licenses` — Audit lockfile, assets, and voice registries.
- `pnpm typecheck` — Strict TypeScript check across packages, scripts, and tests.
- `pnpm test` — Vitest unit, schema, AST, `MSTK`, SoundKit, Sand3D, 6-Cues, and release-hygiene gates.
- `pnpm test:e2e` — Playwright Desktop/Mobile Light/Dark `EN`/`ID` UI, WebGL determinism, `60fps` MP4, and lifecycle E2E.
- `pnpm mstudio score <slug>` — Run 12-point 6-Cues visual, motion, loudness, and hit-point audio QA scorecard.
- `pnpm pack:release` — Pack source-free commercial tarball in `release/`.
