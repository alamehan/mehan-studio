---
name: mstudio-ideate
description: Draft high-retention scripts (`script.md`) with dual `[[Display|Spoken]]` tokens, `3s` hooks, and verified citations for factual episodes.
---

# mstudio-ideate

1. Choose `storyGenre`: `factual` (requires `>=2` verified entries in `sources[]`), `fiction`, `promo`, or `simulation_take`.
2. Open with a concrete visual contradiction or question inside the first `2.5s` (`<=10` spoken words before the first camera or action cue).
3. Wrap years, chemical formulas, equations, or acronyms in `[[Display|Spoken]]` (e.g. `[[1940|nineteen forty]]`, `[[HCl : HNO3|hydrochloric and nitric acid]]`) so kinetic captions stay crisp while TTS speaks naturally.
4. Save the human-readable outline to `episodes/<slug>/script.md` before hydrating `beats[]` in `scene.json`.
