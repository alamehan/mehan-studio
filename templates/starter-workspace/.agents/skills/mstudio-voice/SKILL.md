---
name: mstudio-voice
description: Synthesize `$0` local multi-character voiceovers and generate `word-map.json` + compact `<400`-token `word-digest.txt`.
---

# mstudio-voice

1. Run `mstudio align <slug>` to produce `word-map.json` and `word-digest.txt`.
2. Read `word-digest.txt` (never raw millisecond arrays) when anchoring camera cuts, actions, HUD callouts, and `silenceDropBeforeWordIndex`.
