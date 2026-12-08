---
name: mstudio-stage
description: Assemble `90%` declarative `scene.json` worlds, cast placements, camera splines, and deterministic `takes/*.f32.bin` Jolt bakes.
---

# mstudio-stage

1. Follow Asset-First staging: query the 50 bundled offline `Sand3D` + everyday articulated `.glb` props via `mstudio catalog --query <tag>` (or MCP `query_catalog`), or pull from the 100,000+ open-source Sand3D (`CC-BY-4.0`) Hub via `source: { "type": "sand3d", "query": "<english physical noun>" }`—only write custom `defineProp` code when an object genuinely does not exist.
2. Default characters to stylized 3D Stickman (`rigStyle: "stickman"`, `accessory: "none" | "glasses" | "cap" | "tie" | "headband" | "hardhat"`). For multi-scene full stories, populate `scenes[]` (`s01..sN`, each with its own `environment`, `transition`, `props`, and `castPlacements` incl. `walkTo` or seated `socket: "seat"`) and tag every beat with `sceneId`.
3. When rigid-body impacts or glass shatters are needed, write `episodes/<slug>/physics-spec.json` (`PhysicsBakeSpecV1Schema`) and run `mstudio bake <slug>` (or MCP `bake_physics`) to emit aligned `MSTK` `takes/*.f32.bin` tracks.
