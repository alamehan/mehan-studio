<!-- GENERATED FROM AGENTS.md BY `pnpm build:skills` — DO NOT HAND-EDIT -->

# AGENTS.md — Mehan Studio Monorepo Charter

> **Single Source of Truth:** Read [README.md](README.md), [docs/MASTER-CHARTER.md](docs/MASTER-CHARTER.md), and [docs/EXECUTION-BLUEPRINT.md](docs/EXECUTION-BLUEPRINT.md). `GEMINI.md` mirrors `AGENTS.md` via `pnpm build:skills` (never hand-edit `GEMINI.md`).

## 1. Canonical Pipelines (`Zero Raw Bypass`)
- **Brand Authority:** [brand.config.json](brand.config.json) (`brandId: "mehan-studio"`, `@mehan-studio/*`, CLI `mstudio` / `short`, port `4321`).
- **Design System Lock:** `@mehan-studio/ui` vendors Mehan DS tokens & WOFF2 fonts via `pnpm sync:ds` (`pnpm sync:ds --check` verifies `packages/ui/vendor/ds-sync.lock.json` offline).
- **Generated Outputs (Never Hand-Edit):**
  - `GEMINI.md`, `federation.manifest.json`, `templates/starter-workspace/**` <- `pnpm build:skills`
  - `packages/schema/schemas/*.schema.json` <- `pnpm --filter @mehan-studio/schema build`
  - `packages/assets-core/catalog-index.json` <- `pnpm build:assets`
  - `packages/styles/previews/*.webp` <- `mstudio preview-styles`
  - `assets/readme-header-{light,dark}.svg` <- `pnpm build:banners`
  - `release/mehan-studio-bundle-v*.tgz` <- `pnpm pack:release` (`0` `*.ts`, `sourcemap: false`)

## 2. Non-Negotiable Invariants
- **Single Substrate:** Pin `three` (`>=0.179.0`) and `jolt-physics` (`MIT`) once in `pnpm-workspace.yaml` `catalog:`.
- **Legal Firewall (`pnpm check:licenses`):** Permissive only (`MIT`, `Apache-2.0`, `MPL-2.0`, `BSD`, `ISC`, `OFL-1.1`, `CC0-1.0`). Zero `GPL`, `LGPL` (`@mediabunny/aac-encoder`), `AGPL` (`@theatre/studio`), `SUL`, `PolyForm-NC`, `CC-BY-NC` voices (`phonon-40m`, `OmniVoice`, `id_ID-news_tts`), or Mixamo `Xbot.glb`.
- **Privacy & Sequencing:** `/session-logs/`, `/_vendor-ref/`, and `/references/` stay git-ignored (`0` machine paths in tracked files). Ship `v1.0` (`Phases 0-7`) before `v1.5` (`Phase 8`).

## 3. Verification & Release Commands
- `pnpm build` — Compile all workspace packages and sync `build:assets` + `build:skills`.
- `pnpm sync:ds --check` — Verify offline Mehan DS SHA-256 lock.
- `pnpm check:licenses` — Audit lockfile, assets, and voice registries.
- `pnpm typecheck` — Strict TypeScript check across packages, scripts, and tests.
- `pnpm test` — Vitest unit, schema, AST, `MSTK`, BYOAI salvage, and release-hygiene gates.
- `pnpm test:e2e` — Playwright Desktop/Mobile Light/Dark `EN`/`ID` UI, WebGL determinism, `60fps` MP4, and lifecycle E2E.
- `pnpm pack:release` — Pack source-free commercial tarball in `release/`.
- `pnpm spike:all` — Run spikes `U-01..U-06` -> `.ops/spike-report.json`.
