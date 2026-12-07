---
name: mstudio-qa-export
description: Run `<50ms` math/AST/retention gates, inspect one `3x3` contact sheet, and stream `60fps` WebCodecs MP4 into `publish-pack/`.
---

# mstudio-qa-export

1. Fix all `mstudio lint <slug>` findings at `0` vision-token cost.
2. Run `mstudio contact-sheet <slug>` once for visual inspection, then `mstudio render <slug>` to emit verified `publish-pack/`.
