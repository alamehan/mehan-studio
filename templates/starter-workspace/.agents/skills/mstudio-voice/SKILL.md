---
name: mstudio-voice
description: Synthesize `$0` local multi-character voiceovers and generate `word-map.json` + compact `<400`-token `word-digest.txt`.
---

# mstudio-voice

1. Assign `speaker` per beat strictly as `narrator` or `actor:<castId>` so `MehanRig` Life-Rig lip motion animates only the active speaker.
2. Run `mstudio align <slug>` (or MCP `align_episode`); local `Kokoro-82M` (`Apache-2.0`) neural voices (`audio/*.wav`) and `sound_kit` hit-point SFX + stereo ambient room tone (`music.autoSfx: true`, `music.ambientTone: 'auto'`) synthesize automatically while staying manually overridable.
3. Read `word-digest.txt` via MCP `read_word_digest` (never raw float arrays) to pick exact `wordIndex` integers for camera cuts, actor clips, manual `sfxCues` (`whoosh`, `impact`, `riser`, `shimmer`, `splash`, `tick`), and `silenceDropBeforeWordIndex`.
