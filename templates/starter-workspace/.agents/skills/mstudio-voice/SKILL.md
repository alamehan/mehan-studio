---
name: mstudio-voice
description: Synthesize `$0` local multi-character voiceovers and generate `word-map.json` + compact `<400`-token `word-digest.txt`.
---

# mstudio-voice

1. Assign `speaker` per beat strictly as `narrator` or `actor:<castId>` so `MehanRig` Life-Rig lip motion animates only the active speaker.
2. Run `mstudio align <slug>` (or MCP `align_episode`) to synthesize local commercial-safe audio (`audio/*.wav` / `.opus`) and emit `word-map.json` + `word-digest.txt`.
3. Read `word-digest.txt` via MCP `read_word_digest` (never raw float arrays) to pick exact `wordIndex` integers for camera cuts, actor clips, SFX cues, and `silenceDropBeforeWordIndex`.
