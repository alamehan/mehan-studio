# AGENTS.md — Mehan Studio

> **Source of truth:** [docs/MASTER-PLAN.md](docs/MASTER-PLAN.md) (v2 plan, decisions and phase status). History lives in [docs/archive/](docs/archive/).

## 1. What this is
The Owner's personal 3D animated-film studio: a static web app on GitHub Pages (primary) plus an optional local node on the Owner's PC (`mstudio node`, Turbo mode). Personal use only.

## 2. Rules
- **Owner communication:** concise Bahasa Indonesia; code, comments, docs and commit messages in English. Commits carry only the Owner's git identity, never AI attribution.
- **Design system:** every UI uses `@mehan-studio/ui` (vendored Mehan DS; `pnpm sync:ds --check` verifies `packages/ui/vendor/ds-sync.lock.json`).
- **One substrate:** `three` and `jolt-physics` are pinned once in the `pnpm-workspace.yaml` catalog.
- **Licences (personal mode):** licences never block quality choices (GPL, non-commercial models and Sand3D are allowed). `pnpm check:licenses` is an inventory of packages, model weights and the runtime hosts of `dist-web/`; attribution is a user setting.
- **Privacy:** `extras/`, `session-logs/`, `_vendor-ref/`, `references/` and `custom-library/{sand3d-vault,asset-bank,motion-bank}/` stay git-ignored and are never committed; tracked files carry no machine paths.
- **No silent fallback:** a stand-in asset, a draft voice or a failed export is always visible to the user.

## 3. Generated outputs (never hand-edit)
- `templates/starter-workspace/**` ← `pnpm build:skills`
- `packages/schema/schemas/*.schema.json` ← `pnpm --filter @mehan-studio/schema build`
- `packages/assets-core/catalog-index.json`, `packages/assets-core/glb/*.glb`, `packages/engine/src/world/generatedGlbBundle.ts` ← `pnpm build:assets`
- `packages/styles/previews/*.webp` ← `pnpm mstudio preview-styles`
- `assets/readme-header-{light,dark}.svg` ← `pnpm build:banners`
- `dist-web/` ← `pnpm build:web`

## 4. Commands
- `pnpm build` / `pnpm build:web` — packages and the static web app.
- `pnpm sync:ds --check` · `pnpm check:licenses` · `pnpm typecheck` · `pnpm lint` · `pnpm test` — gates; `pnpm measure:web` and `pnpm inventory:code` report size and unused code.
- `pnpm test:e2e` — Playwright (the golden path runs against `dist-web/`).
- `pnpm sync:sand3d` — bake `Sandflow/sand3d-*` into the local vault.
- `pnpm bench:corpus` — film bench.
