---
name: mstudio-router
description: Orchestrate end-to-end 3D short-film creation in Mehan Studio across the 6 progressive crew stages while keeping token burn under 20%.
---

# mstudio-router

1. Inspect `channel-brand.json` plus `episodes/<slug>/.active-context.json` and `episodes/<slug>/selection.json` (when present) via MCP `list_episodes`.
2. Route through only the needed crew stages: `mstudio-ideate` -> `mstudio-voice` -> `mstudio-stage` -> `mstudio-custom-fx` (strictly for the 10% hero visual payoff) -> `mstudio-qa-export`.
3. Preserve every path listed in `scene.json` `userLockedPaths` unless the creator explicitly asks to unlock a manual camera or prop adjustment.
4. Run `mstudio lint <slug>` (or MCP `lint_episode`, `0` tokens, `<50ms`) before generating a single `3x3` contact sheet or `60fps` MP4 export.
