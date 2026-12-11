# Mehan Studio Workspace Router

Use `mstudio` (or MCP server `mehan-studio`) to make and revise films inside `episodes/<slug>/`.
- Every film is made from a Film Intent v3 (`mstudio intent prompt` → your answer → `mstudio intent apply`); activate skill `mstudio-router` for the steps.
- Report every warning and stand-in the apply step returns; nothing is replaced silently.
- Respect `channel-brand.json` defaults (`styleId`, `canvasFormat`) unless overridden per episode.
- Never overwrite paths listed in an episode's `userLockedPaths`.
