# Repo inventory (F0 baseline, 2026-12-12)

Snapshot taken before F1's restructure. Regenerate the code part with `pnpm inventory:code` (knip) and `pnpm lint` (Biome).

## Size by area (tracked files)

| Area | Files | TS files | TS lines |
|---|---:|---:|---:|
| `packages/pipeline` | 79 | 76 | 26,692 |
| `apps/web` (was `packages/studio`) | 60 | 56 | 23,885 |
| `packages/engine` | 48 | 45 | 22,451 |
| `packages/cli` | 16 | 13 | 4,787 |
| `packages/ui` | 34 | 9 | 4,286 |
| `packages/assets-core` | 97 | 4 | 4,226 |
| `packages/schema` | 33 | 18 | 3,494 |
| `packages/styles` | 18 | 10 | 1,847 |
| `packages/sdk-sandbox` | 4 | 1 | 363 |
| `tools` | 20 | 5 | 6,540 |
| `tests` | 26 | 26 | 5,367 |
| `scripts` | 9 | 8 | 1,735 |
| `templates/starter-workspace` (generated) | 30 | 0 | 0 |

Total tracked files: 502.

## Removed in F0

Federation manifest, GEMINI mirror, release tarball packer, `create-mehan-studio`, old spikes, `ByoaiDrawer` and its copy, the `lakeside-to-horizon` showcase slug, "SegmentZero" naming. Docs v1 (plan, charter, blueprint) moved to `docs/archive/`.

## knip findings (for F1)

- **Unused file:** `apps/web/src/workers/phonon.worker.ts` (removed).
- **Unused dependencies:** assets-core `meshoptimizer`; cli `@mehan-studio/sdk-sandbox`, `zod`; engine `@dgreenheck/ez-tree`, `postprocessing`; studio `onnxruntime-web`, `zod`; root dev `@mehan-studio/sdk-sandbox`, `@mehan-studio/ui`, `jolt-physics`, `zod`; sdk-sandbox dev `vitest`.
- **Unlisted binary:** `sculta` (pipeline `ScultaCliBridge`; F3 moves Sculta to WASM).
- **Unused exports:** 20 values and 13 types, mostly in engine world kit, pipeline QA gates and studio storage/device helpers.

Each item is checked before removal in F1: a dependency may be loaded dynamically (for example `onnxruntime-web` by the voice models), so knip's list is a starting point, not a delete list.

## Biome

Lint only (formatter off, so no repo-wide reformat). Rules: unused imports (error), unused variables (warning), unreachable code, constant conditions, switch declarations, debugger, duplicate keys and cases, self-compare, switch fall-through. F0 state: 0 errors, 4 warnings.

## Known failing legacy E2E

`tests/e2e/wave4b-6cues-visual-parity.spec.ts` fails on the old lakeside film's bright-pixel fraction (0.0294 against > 0.03), the same before and after F0. The legacy wave specs are replaced by the F9 corpus bench.
