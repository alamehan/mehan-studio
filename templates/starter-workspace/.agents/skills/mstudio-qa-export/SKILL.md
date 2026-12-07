---
name: mstudio-qa-export
description: Run `<50ms` math/AST/retention gates, inspect one `3x3` contact sheet, and stream `60fps` WebCodecs MP4 into `publish-pack/`.
---

# mstudio-qa-export

1. Execute `mstudio lint <slug>` (or MCP `lint_episode`) and resolve any `MathSafeZoneLinter`, `AstGate`, or `RetentionGate` diagnostics at `0` vision-token cost.
2. Run `mstudio contact-sheet <slug>` once to verify framing, silhouette contrast, and caption balance across `9` keyframes.
3. Run `mstudio render <slug>` to stream `60fps` hardware WebCodecs video (`X-Write-Offset`, `<600 MB` RAM), pass all `6` `Mp4Probe` checks (`-14 LUFS`, `0` black flashes, `0` frozen spans), and emit `publish-pack/` (`short.mp4`, `thumbnail-01..03.png`, `description.md`, `sources.json`).
