<!-- GENERATED FROM AGENTS.md BY `pnpm build:skills` — DO NOT HAND-EDIT -->

# AGENTS.md — Mehan Studio Monorepo Charter

> **Single Source of Truth:** Read [docs/MASTER-CHARTER.md](docs/MASTER-CHARTER.md) and [docs/EXECUTION-BLUEPRINT.md](docs/EXECUTION-BLUEPRINT.md) before modifying packages or scripts. `GEMINI.md` is generated 1:1 from `AGENTS.md` via `pnpm build:skills` (never hand-edit `GEMINI.md`).

## 1. Architecture & Canonical Pipelines (`Zero Raw Bypass`)
- **Upstream Brand Authority:** [brand.config.json](brand.config.json) defines `brandId: "mehan-studio"`, scope `@mehan-studio/*`, CLI `mstudio` (alias `short`), and port `4321`.
- **Design System Sync:** `@mehan-studio/ui` vendors tokens and WOFF2 fonts from `../mehan-design-system` (fallback `../portfolio-v5/design-system`) via `pnpm sync:ds`. Run `pnpm sync:ds --check` for offline lock verification against `packages/ui/vendor/ds-sync.lock.json`.
- **Generated Artifacts (Never Hand-Edit):**
  - `GEMINI.md` and `templates/starter-workspace/{AGENTS.md,episodes/AGENTS.md,mcp_config.json,.agents/**}` <- `pnpm build:skills`
  - `packages/schema/schemas/*.schema.json` <- `pnpm --filter @mehan-studio/schema build`
  - `packages/assets-core/catalog-index.json` <- `pnpm build:assets`
  - `packages/styles/previews/*.webp` <- `mstudio preview-styles`
  - `release/mehan-studio-bundle-v*.tgz` <- `pnpm pack:release` (`dist/` only, `sourcemap: false`, `0` `src/`)

## 2. Non-Negotiable Invariants
- **Single Three.js & Jolt Substrate:** Pin `three` (`>=0.179.0`) and `jolt-physics` (`MIT`) once in `pnpm-workspace.yaml` `catalog:`.
- **Strict Legal Firewall (`pnpm check:licenses`):** `100%` permissive dependencies (`MIT`, `Apache-2.0`, `MPL-2.0`, `BSD`, `ISC`, `OFL-1.1`, `CC0-1.0`). Zero `GPL`, `LGPL` (including `@mediabunny/aac-encoder`), `AGPL` (`@theatre/studio`), `SUL`, `PolyForm-Noncommercial`, `CC-BY-NC` voice weights (`phonon-40m`, `OmniVoice`), or Adobe Mixamo `Xbot.glb` files.
- **Privacy & Vault Isolation:** `/session-logs/`, `/_vendor-ref/`, and `/references/` remain strictly git-ignored and excluded from release bundles. Zero machine-specific paths in tracked files.
- **Phase Sequencing:** Ship `v1.0` (`Film Studio`, Phases `0-7`) completely before mounting `v1.5` (`Sandbox Lab`, Phase `8`).

## 3. Verification Commands
- `pnpm sync:ds --check` — Verify vendored Mehan Design System SHA-256 lock offline.
- `pnpm check:licenses` — Enforce package, model-weight, and 3D-asset license firewall.
- `pnpm typecheck` — Strict TypeScript check across packages, scripts, and tests.
- `pnpm test` — Vitest unit, schema, AST, binary `MSTK`, and drift-lock gates.
- `pnpm spike:all` — Execute runtime verification spikes `U-01..U-06` -> `.ops/spike-report.json`.
