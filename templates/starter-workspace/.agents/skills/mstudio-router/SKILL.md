---
name: mstudio-router
description: Make or revise a 3D short film in Mehan Studio through the Film Intent v3 contract and the Film Compiler (one path for every film).
---

# mstudio-router

1. Inspect `channel-brand.json` and the films in `episodes/` (MCP `list_episodes`).
2. Get the story prompt with `mstudio intent prompt "<idea>" [--lang en|id] [--aspect 9:16|16:9] [--duration short15s|standard|full60s]` (or `--step story|world|cast_props` for three small prompts), answer it with one `mehan.film_intent/v3` JSON object, and save the answer.
3. Apply it with `mstudio intent apply <reply.json> [--slug <film>]`: the intake repairs small mistakes, the Film Compiler directs every location, shot, light and score, and writes `00-film-intent.json`, `00-film-ir.json`, `scene.json` and the history. Read `warnings` and `standIns` in the result and tell the Owner about each one.
4. To revise, edit the intent (lines, locations, cast, props, duration) and apply it again with the same `--slug`; never hand-write camera positions, timings or colours. Preserve every path in `scene.json` `userLockedPaths` unless the Owner asks to unlock it.
5. Run `mstudio lint <slug>` (or MCP `lint_episode`) before a contact sheet or an export.
