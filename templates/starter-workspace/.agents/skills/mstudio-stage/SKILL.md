---
name: mstudio-stage
description: Assemble `90%` declarative `scene.json` worlds, cast placements, camera splines, and deterministic `takes/*.f32.bin` Jolt bakes.
---

# mstudio-stage

1. Query `mstudio catalog --query <tag>` for asset IDs, bounding boxes, and semantic sockets.
2. Author `episodes/<slug>/scene.json` against `SceneDocumentV1Schema` and run `mstudio bake <slug>` when `physics-spec.json` is present.
