---
name: mstudio-custom-fx
description: Author the `10%` bespoke `beats/*.ts` or `props/*.ts` modules using `defineBeat()`, `defineProp()`, and `ctx.material(role)`.
---

# mstudio-custom-fx

1. Create `episodes/<slug>/props/<id>.ts` (`defineProp`) or `episodes/<slug>/beats/<id>.ts` (`defineBeat`) importing only `@mehan-studio/sdk-sandbox` and pure `three` math/geometry classes.
2. Use `ctx.rand(salt)` for seeded variation and `ctx.material(role)` for all mesh surfaces so `cinema-3d`, `illustrated-2d`, `ink-storybook`, `pixel-diorama`, and `whitebox-lab` swap cleanly.
3. Run `mstudio lint <slug>` immediately to verify `AstGate` determinism and disposal safety.
