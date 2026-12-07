# Episode Authoring Rules (`episodes/*`)

1. Keep `90%` of staging declarative in `scene.json` (`<5 KB`) using semantic placements and `word[i]` / `sec` anchors.
2. Read `word-digest.txt` (not raw `word-map.json` float arrays) when timing cuts and SFX cues.
3. Keep custom `beats/*.ts` and `props/*.ts` deterministic (`renderAt(t)`) and style-portable via `ctx.material(role)`.
4. Run `mstudio lint <slug>` (`0` tokens) before generating a single `3x3` contact sheet.
