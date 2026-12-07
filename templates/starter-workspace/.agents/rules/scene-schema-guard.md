---
trigger: model_decision
description: Enforce SceneDocumentV1Schema, relative word[i] anchors, and userLockedPaths whenever editing episodes/*/scene.json.
---

# scene-schema-guard

- Always patch `scene.json` via `mstudio patch-scene` or MCP tool `patch_scene` so `baseSha256` optimistic concurrency and `userLockedPaths` are respected.
- Prefer semantic placements (`ground`, `surface`, `hold`) and bone-shot camera presets (`establishing_wide`, `medium_two_shot`, `over_shoulder`, `low_angle_close_up`, `macro_prop`, `top_down`) over manual `[x, y, z]` coordinates.
- Never inline physics keyframe arrays in `scene.json`; reference binary `MSTK` `takes/*.f32.bin` tracks via `bakedTracks`.
