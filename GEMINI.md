<!-- GENERATED FROM AGENTS.md BY `pnpm build:skills` — DO NOT HAND-EDIT -->

# AGENTS.md — Mehan Studio Monorepo Charter

> **Single Source of Truth:** Read [README.md](README.md), [docs/MASTER-CHARTER.md](docs/MASTER-CHARTER.md), and [docs/EXECUTION-BLUEPRINT.md](docs/EXECUTION-BLUEPRINT.md). `GEMINI.md` mirrors `AGENTS.md` via `pnpm build:skills` (never hand-edit `GEMINI.md`).

## 1. Canonical Pipelines (`Zero Raw Bypass`)
- **Brand Authority:** [brand.config.json](brand.config.json) (`brandId: "mehan-studio"`, `@mehan-studio/*`, CLI `mstudio` / `short`, port `4321`).
- **Design System Lock:** `@mehan-studio/ui` vendors Mehan DS tokens & WOFF2 fonts (`pnpm sync:ds --check` verifies `packages/ui/vendor/ds-sync.lock.json` standalone offline; `pnpm sync:ds` refreshes from optional sibling `../mehan-design-system`).
- **Generated Outputs (Never Hand-Edit):**
  - `GEMINI.md`, `federation.manifest.json` (ecosystem descriptor), `templates/starter-workspace/**` <- `pnpm build:skills`
  - `packages/schema/schemas/*.schema.json` <- `pnpm --filter @mehan-studio/schema build`
  - `packages/assets-core/catalog-index.json`, `packages/assets-core/glb/*.glb`, `packages/engine/src/world/generatedGlbBundle.ts` <- `pnpm build:assets` (local 12-domain Sand3D packs live in git-ignored `custom-library/sand3d-vault/` via `pnpm sync:sand3d`; pinned/custom assets live in `custom-library/asset-bank/`)
  - `packages/styles/previews/*.webp` <- `pnpm mstudio preview-styles`
  - `assets/readme-header-{light,dark}.svg` <- `pnpm build:banners`
  - `dist-web/` <- `pnpm build:web`
  - `release/mehan-studio-bundle-v*.tgz` <- `pnpm pack:release` (`0` `*.ts`, `sourcemap: false`)

## 2. Non-Negotiable Invariants
- **Single Substrate:** Pin `three` (`>=0.179.0`) and `jolt-physics` (`MIT`) once in `pnpm-workspace.yaml` `catalog:`.
- **Legal Firewall (`pnpm check:licenses`):** Permissive only (`MIT`, `Apache-2.0`, `MPL-2.0`, `BSD`, `ISC`, `OFL-1.1`, `CC0-1.0`, `CC-BY-4.0`). Zero `GPL`, `LGPL` (`@mediabunny/aac-encoder`), `AGPL` (`@theatre/studio`), `SUL`, `PolyForm-NC`, `CC-BY-NC` voices (`phonon-40m`, `OmniVoice`, `id_ID-news_tts`), or Mixamo `Xbot.glb`.
- **Privacy & Sequencing:** `/extras/`, `/session-logs/`, `/_vendor-ref/`, `/references/`, and `custom-library/sand3d-vault/` stay git-ignored and excluded from `release/*.tgz` (`0` machine paths in tracked files). Ship `v1.0` (`Phases 0-7`) before `v1.5` (`Phase 8`).

## 3. Verification & Release Commands
- `pnpm build` / `pnpm build:web` — Build all packages, skills, and static `dist-web/` bundle.
- `pnpm sync:sand3d` — Delta-sync `Sandflow/sand3d-*` into `custom-library/sand3d-vault/` (`--starter` / `--full`).
- `pnpm sync:ds --check` & `pnpm check:licenses` — Verify DS SHA-256 lock and commercial license gate.
- `pnpm typecheck` & `pnpm test` — Strict TS check and Vitest unit/schema/AST/audio/vault/release gates.
- `pnpm test:e2e` & `pnpm mstudio score <slug>` — Playwright Desktop/Mobile Light/Dark `EN`/`ID` E2E and 6-Cues QA scorecard.
- `pnpm pack:release` — Pack source-free commercial tarball in `release/`.
