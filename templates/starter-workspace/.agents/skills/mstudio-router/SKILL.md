---
name: mstudio-router
description: Orchestrate end-to-end SegmentZero-grade 3D short-film creation in Mehan Studio across the unified 6-stage pipeline (BYOAI & AI Agent parity).
---

# mstudio-router

1. Inspect `channel-brand.json` plus `episodes/<slug>/.active-context.json` and `episodes/<slug>/selection.json` via MCP `list_episodes`.
2. Execute the unified 6-stage pipeline in isolated files: Stage 1 `01-story-brief.json` (`save_story_brief`) -> Stage 2 `02-world-kit.json` (`save_world_kit`) -> Stage 3 Asset Bank / Sculta (`compile_sculta_asset`) -> Stage 4 `scene.json` (`patch_scene`) -> Stage 5 `align_episode` (`1.18x`) -> Stage 6 `lint_episode` + 2s Shot Stills / `render_contact_sheet` -> `score_episode` -> `render_episode`.
3. Preserve every path listed in `scene.json` `userLockedPaths` unless the creator explicitly asks to unlock a manual camera or prop adjustment.
4. Run `mstudio lint <slug>` (or MCP `lint_episode`, `0` tokens, `<50ms`) before generating a single contact sheet or `60fps` MP4 export.
