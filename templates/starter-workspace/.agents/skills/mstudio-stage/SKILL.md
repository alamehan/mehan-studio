---
name: mstudio-stage
description: Assemble `90%` declarative `scene.json` worlds, cast placements, camera splines, and deterministic `takes/*.f32.bin` Jolt bakes.
---

# mstudio-stage

1. Obey `scene.assetPolicy` (`'local_only' | 'smart_hybrid' | 'custom_code'`): under `'local_only'`, use ONLY the 75 built-in offline `.glb` props + pinned `custom-library/asset-bank/` entries (`0` external calls, `0` custom codegen); under `'smart_hybrid'` (recommended default), check the 75+ Local Asset Bank first via `mstudio catalog --query <tag>` (or MCP `query_catalog`), and only pull from the 100,000+ open-source Sand3D (`CC-BY-4.0`) Hub (`source: { "type": "sand3d", "query": "<english physical noun>" }`) when an object is not in the Local Bank; reserve `'custom_code'` (`defineProp`) strictly for bespoke 10% hero effects.
2. Default characters to stylized 3D Stickman (`rigStyle: "stickman"`, `accessory: "none" | "glasses" | "cap" | "tie" | "headband" | "hardhat"`) and select from the 64 built-in Character Motion Presets (`locomotion` [14], `daily` [18], `dialogue` [14], `emotion` [18] — with automatic `0.22s` crossfading and seated upper-body layering on `socket: "seat"`). Animate static or articulated props at `0` tokens using the 16 Universal Object Motion Formulas (`prop.idleMotion`: `'none' | 'float_hover' | 'gentle_bob' | 'spin_turntable' | 'pendulum_sway' | 'breathe_pulse'`; `beat.propActions[].motion`: `'pop_in' | 'drop_bounce' | 'slide_in' | 'wobble_alert' | 'shake_impact' | 'tilt_reveal' | 'hop_attention' | 'spin_once' | 'tip_over' | 'rise_up'`). For multi-scene stories, populate `scenes[]` (`s01..sN`) and tag every beat with `sceneId`.
3. When rigid-body impacts or glass shatters are needed, write `episodes/<slug>/physics-spec.json` (`PhysicsBakeSpecV1Schema`) and run `mstudio bake <slug>` (or MCP `bake_physics`) to emit aligned `MSTK` `takes/*.f32.bin` tracks.
