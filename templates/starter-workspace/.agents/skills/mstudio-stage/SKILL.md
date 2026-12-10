---
name: mstudio-stage
description: Assemble `90%` declarative `scene.json` worlds, cast placements, camera splines, and deterministic `takes/*.f32.bin` Jolt bakes.
---

# mstudio-stage

1. Obey `scene.assetPolicy` (`'local_only' | 'smart_hybrid' | 'custom_code'`): under `'local_only'`, use ONLY the 75 built-in offline `.glb` props + pinned `custom-library/asset-bank/` entries (`0` external calls, `0` custom codegen); under `'smart_hybrid'` (recommended default), check the 75+ Local Asset Bank first via `mstudio catalog --query <tag>` (or MCP `query_catalog`), and only pull from the 100,000+ open-source Sand3D (`CC-BY-4.0`) Hub (`source: { "type": "sand3d", "query": "<english physical noun>" }`) when an object is not in the Local Bank; reserve `'custom_code'` (`defineProp`) strictly for bespoke 10% hero effects.
2. Default characters to the Alamehan 2.5D Inked Gouache character family (`rigStyle: "alamehan"` for Hero, `rigStyle: "alamehan_npc"` with `accentColor` & `accessory: "none" | "glasses" | "cap" | "tie" | "headband" | "hardhat"` for supporting NPCs) and select from the 64 built-in Character Motion Presets + 10 comic `expression` states. Author declarative worlds via `02-world-kit.json` (`environment.worldKit` with 3D S-curve climbing `gradeSplines`, painterly foliage, diegetic 3D `signboards[]`, `weather`, `godRays`), use `telephoto_chase` (`FOV 23deg`), coupled vehicles (`followOffsetM` + `alignPitch`), localized cyan `xrayBounds`, `decals[]`, and animated `hudTrack[]` (`elevation_race_map`, `hero_stage_pill`, `gauge_meter`, `versus_bar`, `floating_counter`).
3. When rigid-body impacts or glass shatters are needed, write `episodes/<slug>/physics-spec.json` (`PhysicsBakeSpecV1Schema`) and run `mstudio bake <slug>` (or MCP `bake_physics`) to emit aligned `MSTK` `takes/*.f32.bin` tracks.
