---
trigger: model_decision
description: Enforce SceneDocumentV1Schema, relative word[i] anchors, and userLockedPaths whenever editing episodes/*/scene.json.
---

# scene-schema-guard

- Always patch `scene.json` via `mstudio patch-scene` or `mstudio mcp` (`patch_scene`) so `baseSha256` and `userLockedPaths` are respected.
- Prefer semantic sockets (`ground`, `surface`, `hold`) and bone-shot camera presets over manual `[x, y, z]` coordinates.
- Never inline physics keyframe arrays in `scene.json`; reference binary `takes/*.f32.bin` via `bakedTracks`.
