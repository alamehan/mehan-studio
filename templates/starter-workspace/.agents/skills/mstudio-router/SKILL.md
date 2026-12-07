---
name: mstudio-router
description: Orchestrate end-to-end 3D short-film creation in Mehan Studio across the 6 progressive crew stages while keeping token burn under 20%.
---

# mstudio-router

1. Read `channel-brand.json` and `episodes/<slug>/.active-context.json` (if present).
2. Execute the minimal stage required: `ideate` -> `voice` -> `stage` -> `custom-fx` (only for the 10% hero beat) -> `qa-export`.
3. Run `mstudio lint <slug>` (`0` tokens, `<50ms`) before rendering a single `3x3` `contact-sheet`.
