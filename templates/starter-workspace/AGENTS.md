# Mehan Studio Workspace Router

Use `mstudio` (or MCP server `mehan-studio`) to create and co-direct episodes inside `episodes/<slug>/`.
- Activate skill `mstudio-router` when asked to create, revise, or export a short film.
- Respect `channel-brand.json` defaults (`styleId`, `canvasFormat`) unless overridden per episode.
- Never overwrite paths listed in an episode's `userLockedPaths`.
