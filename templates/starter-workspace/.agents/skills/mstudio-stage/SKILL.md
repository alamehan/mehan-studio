---
name: mstudio-stage
description: Assemble `90%` declarative `scene.json` worlds, cast placements, camera splines, and deterministic `takes/*.f32.bin` Jolt bakes.
---

# mstudio-stage

1. Query built-in rigs, 26 sculpted cleanroom `.glb` props, acoustic stems, and Foley SFX via `mstudio catalog --query <tag>` (or MCP `query_catalog`), or reference ANY physical 3D object from the 100,000+ open-source Sand3D (`CC-BY-4.0`) library directly via `source: { "type": "sand3d", "query": "<english physical noun>" }` without building geometry from scratch.
2. Compose `environment` (`open_horizon`, `coastal_water`, `planet_surface`, `forest_clearing`, `editorial_cyclorama`, `interior_room`, `diorama_island`, `exterior_road`, `whitebox_arena`), `cast`, `props`, `cameraTrack`, and `music` in `episodes/<slug>/scene.json` using semantic placements (`ground`, `surface`, `hold`) and `<2.5s` shot spacing.
3. When rigid-body impacts or glass shatters are needed, write `episodes/<slug>/physics-spec.json` (`PhysicsBakeSpecV1Schema`) and run `mstudio bake <slug>` (or MCP `bake_physics`) to emit aligned `MSTK` `takes/*.f32.bin` tracks.
