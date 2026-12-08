<!-- GENERATED FROM AGENTS.md BY `pnpm build:skills` — DO NOT HAND-EDIT -->

# AGENTS.md — Mehan Studio Monorepo Charter

> **Single Source of Truth:** Read [README.md](README.md), [docs/MASTER-CHARTER.md](docs/MASTER-CHARTER.md), and [docs/EXECUTION-BLUEPRINT.md](docs/EXECUTION-BLUEPRINT.md). `GEMINI.md` mirrors `AGENTS.md` via `pnpm build:skills` (never hand-edit `GEMINI.md`).

## 1. Canonical Pipelines (`Zero Raw Bypass`)
- **Brand Authority:** [brand.config.json](brand.config.json) (`brandId: "mehan-studio"`, `@mehan-studio/*`, CLI `mstudio` / `short`, port `4321`).
- **Design System Lock:** `@mehan-studio/ui` vendors Mehan DS tokens & WOFF2 fonts (`pnpm sync:ds --check` verifies `packages/ui/vendor/ds-sync.lock.json` offline; `pnpm sync:ds` refreshes from sibling `../mehan-design-system`).
- **Generated Outputs (Never Hand-Edit):**
  - `GEMINI.md`, `federation.manifest.json`, `templates/starter-workspace/**` <- `pnpm build:skills`
  - `packages/schema/schemas/*.schema.json` <- `pnpm --filter @mehan-studio/schema build`
  - `packages/assets-core/catalog-index.json`, `packages/assets-core/glb/*.glb`, `packages/engine/src/world/generatedGlbBundle.ts` <- `pnpm build:assets` (local 12-domain Sand3D `.s3ddna` + `dna-catalog.s3dcat` + Dual-LOD `.s3dpack` + `.venv` compiler live in git-ignored `custom-library/sand3d-vault/`; saved bank items live in `custom-library/asset-bank/`)
  - `packages/styles/previews/*.webp` <- `pnpm mstudio preview-styles`
  - `assets/readme-header-{light,dark}.svg` <- `pnpm build:banners`
  - `dist-web/` <- `pnpm build:web`
  - `release/mehan-studio-bundle-v*.tgz` <- `pnpm pack:release` (`0` `*.ts`, `sourcemap: false`)

## 2. Non-Negotiable Invariants
- **Single Substrate:** Pin `three` (`>=0.179.0`) and `jolt-physics` (`MIT`) once in `pnpm-workspace.yaml` `catalog:`.
- **Legal Firewall (`pnpm check:licenses`):** Shipped runtime & `release/*.tgz` are permissive only (`MIT`, `Apache-2.0`, `MPL-2.0`, `BSD`, `ISC`, `OFL-1.1`, `CC0-1.0`, `CC-BY-4.0`) with zero bundled `GPL`, `LGPL` (`@mediabunny/aac-encoder`), `AGPL` (`@theatre/studio`), `SUL`, `PolyForm-NC`, `CC-BY-NC` voices (`phonon-40m`, `OmniVoice`, `id_ID-news_tts`), or Mixamo `Xbot.glb` (optional local `.venv` in git-ignored `custom-library/sand3d-vault/toolchain/` runs strictly as an external `stdio` helper).
- **Privacy & Sequencing:** `/extras/`, `/session-logs/`, `/_vendor-ref/`, `/references/`, and `custom-library/sand3d-vault/` stay git-ignored and excluded from `release/*.tgz` (`0` machine paths in tracked files). Ship `v1.0` (`Phases 0-7`) before `v1.5` (`Phase 8`).

## 3. Verification & Release Commands
- `pnpm build` / `pnpm build:web` — Build packages, skills, and static `dist-web/`.
- `pnpm sync:sand3d` — Sync/bake `Sandflow/sand3d-*` into `custom-library/sand3d-vault/`.
- `pnpm sync:ds --check` & `pnpm check:licenses` — Verify DS lock and license gate.
- `pnpm typecheck` & `pnpm test` — Strict TS check and Vitest unit/schema/AST/vault/release gates.
- `pnpm test:e2e` & `pnpm mstudio score <slug>` — Playwright E2E and 6-Cues QA scorecard.
- `pnpm pack:release` — Pack source-free tarball in `release/`.
