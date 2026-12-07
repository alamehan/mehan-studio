import { createHash } from "node:crypto";
import { decodeTakeBuffer, PhysicsBakeSpecV1Schema, SceneDocumentV1Schema } from "@mehan-studio/schema";
import { describe, expect, it } from "vitest";
import {
  alignEpisodeBeats,
  assertVoiceboxModelCommercialSafe,
  bakeJoltPhysicsSpec,
  decodeWavToStereo,
  encodeWavStereo16,
  measureEbuR128,
  renderOfflineMix,
  resolveCommercialVoiceProfile,
  synthesizeDeterministicDraftSpeech,
} from "../src/index.js";

describe("@mehan-studio/pipeline — Phase 3 Falsifiable Audio, Silence-Drop & JoltBaker Gates", () => {
  it("normalizes a 30s voice + 3-stem + Foley mix to -14.0 ± 0.5 LUFS & <= -1.0 dBTP, and attenuates Silence Drop <= -48 dBFS without clicks", () => {
    const b1Text =
      "In [[1940|nineteen forty]] George de Hevesy faced an impossible choice as troops entered Copenhagen and searched every laboratory.";
    const b2Text =
      "Instead of burying the medals, he poured [[HCl : HNO3|hydrochloric and nitric acid]] and watched solid gold vanish into bright orange solution.";
    const b3Text =
      "Years later the jar still stood untouched on the high wooden shelf, and the Nobel Foundation recast every gram back into gleaming gold.";

    const scene = SceneDocumentV1Schema.parse({
      schemaVersion: 1,
      episodeSlug: "nobel-30s-mix",
      storyGenre: "fiction",
      seed: 42,
      environment: { builder: "interior_room", lightMood: "tense_lab" },
      cast: [
        { id: "hevesy", costumeId: "lab-coat-1940", initialPlacement: { mode: "ground", x: 0, z: 0 } },
      ],
      beats: [
        {
          id: "b01",
          speaker: "narrator",
          rawScript: b1Text,
          sfxCues: [{ at: { kind: "word", beatId: "b01", wordIndex: 1 }, sfxId: "footstep-wood", gainDb: -3 }],
        },
        {
          id: "b02",
          speaker: "actor:hevesy",
          rawScript: b2Text,
          silenceDropBeforeWordIndex: 8, // 0.25s silence drop right before "HCl : HNO3"
          sfxCues: [
            { at: { kind: "word", beatId: "b02", wordIndex: 8 }, sfxId: "acid-fizz", gainDb: -2 },
            { at: { kind: "word", beatId: "b02", wordIndex: 12 }, sfxId: "sub-drop", gainDb: 0 },
          ],
        },
        {
          id: "b03",
          speaker: "narrator",
          rawScript: b3Text,
          sfxCues: [{ at: { kind: "word", beatId: "b03", wordIndex: 4 }, sfxId: "glass-clink", gainDb: -4 }],
        },
      ],
      cameraTrack: [
        {
          id: "c1",
          at: { kind: "sec", sec: 0 },
          framing: { kind: "preset", shot: "low_angle_close_up", subjectId: "hevesy" },
        },
      ],
      music: {
        stemPackId: "acoustic-tension-01",
        climaxAt: { kind: "word", beatId: "b02", wordIndex: 8 },
      },
    });

    const clip1 = synthesizeDeterministicDraftSpeech({ rawScript: b1Text, voicePitchHz: 132 });
    const clip2 = synthesizeDeterministicDraftSpeech({ rawScript: b2Text, voicePitchHz: 156 });
    const clip3 = synthesizeDeterministicDraftSpeech({ rawScript: b3Text, voicePitchHz: 132 });
    const aligned = alignEpisodeBeats({
      scene,
      beatAudios: new Map([
        ["b01", clip1],
        ["b02", clip2],
        ["b03", clip3],
      ]),
      interBeatPauseSec: 5.5, // Yields ~31s total episode duration
    });

    expect(aligned.wordMap.totalDurationSec).toBeGreaterThanOrEqual(30);

    const mix = renderOfflineMix({
      scene,
      wordMap: aligned.wordMap,
      voiceClips: [
        { beatId: "b01", startSec: aligned.wordMap.beats[0]!.startSec, audio: clip1 },
        { beatId: "b02", startSec: aligned.wordMap.beats[1]!.startSec, audio: clip2 },
        { beatId: "b03", startSec: aligned.wordMap.beats[2]!.startSec, audio: clip3 },
      ],
      targetLufs: -14.0,
    });

    // Gate 1: -14.0 ± 0.5 LUFS integrated loudness and <= -1.0 dBTP true peak
    const reVerified = measureEbuR128(mix.master);
    expect(Math.abs(reVerified.integratedLufs - -14.0)).toBeLessThanOrEqual(0.5);
    expect(reVerified.truePeakDbtp).toBeLessThanOrEqual(-1.0);

    // WAV 16-bit encode/decode parity check
    const wavBytes = encodeWavStereo16(mix.master);
    const decodedWav = decodeWavToStereo(wavBytes);
    expect(decodedWav.sampleRate).toBe(48000);
    expect(decodedWav.left.length).toBe(mix.master.left.length);

    // Gate 2: Silence Drop attenuates music stems <= -48 dBFS across [-0.25s, 0.00s] with 0 click spikes
    expect(mix.silenceDropWindowsSec).toHaveLength(1);
    const [dropStartSec, dropEndSec] = mix.silenceDropWindowsSec[0]!;
    const sr = mix.musicBusPreMaster.sampleRate;
    const iStart = Math.ceil((dropStartSec + 0.002) * sr);
    const iEnd = Math.floor((dropEndSec - 0.002) * sr);

    let maxMusicAbsInWindow = 1e-12;
    for (let i = iStart; i <= iEnd; i += 1) {
      const m = Math.max(
        Math.abs(mix.musicBusPreMaster.left[i]!),
        Math.abs(mix.musicBusPreMaster.right[i]!),
      );
      if (m > maxMusicAbsInWindow) maxMusicAbsInWindow = m;
    }
    const maxMusicDbfsInDrop = 20 * Math.log10(maxMusicAbsInWindow);
    expect(maxMusicDbfsInDrop).toBeLessThanOrEqual(-48.0);

    // Verify smooth raised-cosine ramp around dropStartSec / dropEndSec (0 click discontinuities)
    const rampStart = Math.max(1, Math.floor((dropStartSec - 0.02) * sr));
    const rampEnd = Math.min(mix.musicBusPreMaster.left.length - 1, Math.ceil((dropEndSec + 0.02) * sr));
    let maxStepDelta = 0;
    for (let i = rampStart; i <= rampEnd; i += 1) {
      const step = Math.abs(mix.musicBusPreMaster.left[i]! - mix.musicBusPreMaster.left[i - 1]!);
      if (step > maxStepDelta) maxStepDelta = step;
    }
    expect(maxStepDelta).toBeLessThan(0.08);
  });

  it("emits byte-identical MSTK .f32.bin files across independent JoltBaker runs and enforces commercial voice guards", async () => {
    const spec = PhysicsBakeSpecV1Schema.parse({
      schemaVersion: 1,
      trackId: "lab-glass-shatter",
      seed: 2026,
      fps: 60,
      durationSec: 2.0,
      bodies: [
        {
          id: "pane-01",
          kind: "glass_pane",
          archetypeId: "display-glass",
          mass: 1.5,
          dimensions: [1.2, 1.2, 0.06],
          initialTransform: { position: [0, 1.0, 0], rotationDeg: [0, 0, 0] },
        },
        {
          id: "breaker",
          kind: "prop",
          archetypeId: "steel-sphere",
          mass: 8.0,
          dimensions: [0.3, 0.3, 0.3],
          initialTransform: { position: [0, 1.0, 2.5], rotationDeg: [0, 0, 0] },
        },
      ],
      impulses: [
        { atSec: 0.05, targetId: "breaker", impulseVec3: [0, 1.2, -16.0] },
      ],
    });

    const bin1 = await bakeJoltPhysicsSpec(spec);
    const bin2 = await bakeJoltPhysicsSpec(spec);

    const sha1 = createHash("sha256").update(bin1).digest("hex");
    const sha2 = createHash("sha256").update(bin2).digest("hex");
    expect(sha1).toBe(sha2);

    const decoded = decodeTakeBuffer(bin1);
    // 3x3 glass_pane shards (9) + 1 breaker prop = 10 dynamic entities
    expect(decoded.entityCount).toBe(10);
    expect(decoded.frameCount).toBe(120);

    // Commercial voice firewall checks
    expect(() => resolveCommercialVoiceProfile("gradium/phonon-40m-en")).toThrow(/CC-BY-NC/);
    expect(() => assertVoiceboxModelCommercialSafe("OmniVoice")).toThrow(/blocked in commercial mode/);
    expect(assertVoiceboxModelCommercialSafe("qwen3-tts").license).toBe("Apache-2.0");
  });
});
