---
trigger: model_decision
description: Enforce SceneDocumentV1Schema, relative word[i] anchors, and userLockedPaths whenever editing episodes/*/scene.json.
---

# scene-schema-guard

- Always patch `scene.json` via `mstudio patch-scene` or MCP tool `patch_scene` so `baseSha256` optimistic concurrency and `userLockedPaths` are respected.
- Prefer semantic placements (`ground`, `surface` incl. `socket: 'seat'`, `hold`) and camera presets (`establishing_wide`, `medium_two_shot`, `over_shoulder`, `low_angle_close_up`, `macro_prop`, `isometric_telephoto`, `top_down`) over manual `[x, y, z]` coordinates.
- For multi-location stories (30s-3m), compose `scenes: [{ id: 's01', title, transition, environment, castPlacements, props }]` and link each beat via `beat.sceneId`.
- Never inline physics keyframe arrays in `scene.json`; reference binary `MSTK` `takes/*.f32.bin` tracks via `bakedTracks`.
