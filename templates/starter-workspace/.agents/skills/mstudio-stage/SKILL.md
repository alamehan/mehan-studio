---
name: mstudio-stage
description: Assemble `90%` declarative `scene.json` worlds, cast placements, camera splines, and deterministic `takes/*.f32.bin` Jolt bakes.
---

# mstudio-stage

1. Query available rigs, props, acoustic stems, and Foley SFX via `mstudio catalog --query <tag>` (or MCP `query_catalog`).
2. Compose `environment`, `cast`, `props`, `cameraTrack`, and `music` in `episodes/<slug>/scene.json` using semantic placements (`ground`, `surface`, `hold`) and `<2.5s` shot spacing.
3. When rigid-body impacts or glass shatters are needed, write `episodes/<slug>/physics-spec.json` (`PhysicsBakeSpecV1Schema`) and run `mstudio bake <slug>` (or MCP `bake_physics`) to emit aligned `MSTK` `takes/*.f32.bin` tracks.
