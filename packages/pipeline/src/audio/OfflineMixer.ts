import {
  type EpisodeWordMap,
  resolveTimeAnchor,
  type SceneDocumentV1,
} from "@mehan-studio/schema";
import { deriveEffectiveSoundPlan } from "./AutoSoundDirector.js";
import {
  applyBiquadFilter,
  type BiquadCoeffs,
  type EbuR128Report,
  normalizeToEbuR128,
} from "./EbuR128Loudness.js";
import { synthesizeSfxCue, synthesizeStemLayer } from "./RageAudioSynth.js";
import { synthesizeAmbientToneStereo, synthesizeSoundKitHit } from "./SoundKitSynth.js";
import type { StereoAudioBuffer } from "./WavCodec.js";

export interface BeatVoiceClip {
  beatId: string;
  startSec: number;
  audio: StereoAudioBuffer;
}

export interface OfflineMixOptions {
  scene: SceneDocumentV1;
  wordMap: EpisodeWordMap;
  voiceClips?: readonly BeatVoiceClip[];
  /**
   * Optional per-SFX stereo pan overrides `[-1, 1]` computed from 3D stage object coordinates.
   */
  sfxStereoPans?: ReadonlyMap<string, number>;
  sampleRate?: number;
  targetLufs?: number;
}

export interface OfflineMixResult {
  master: StereoAudioBuffer;
  /**
   * Exposed strictly for deterministic Silence-Drop verification tests (`<= -48 dBFS` pre-word window).
   */
  musicBusPreMaster: StereoAudioBuffer;
  loudness: EbuR128Report;
  silenceDropWindowsSec: Array<[number, number]>;
}

/**
 * Peaking EQ cut (`-4.8 dB @ 2,200 Hz, Q = 1.05`) applied to music stems so spoken consonants stay crisp.
 */
function computeVocalCarvePeakingEq(sampleRate: number): BiquadCoeffs {
  const f0 = 2200;
  const gainDb = -4.8;
  const Q = 1.05;
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * f0) / sampleRate;
  const alpha = Math.sin(w0) / (2 * Q);

  const b0 = 1 + alpha * A;
  const b1 = -2 * Math.cos(w0);
  const b2 = 1 - alpha * A;
  const a0 = 1 + alpha / A;
  const a1 = -2 * Math.cos(w0);
  const a2 = 1 - alpha / A;

  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: a1 / a0,
    a2: a2 / a0,
  };
}

function resampleChannelLinear(src: Float32Array, srcRate: number, dstRate: number): Float32Array {
  if (srcRate === dstRate) return src;
  const dstLen = Math.max(1, Math.round((src.length * dstRate) / srcRate));
  const out = new Float32Array(dstLen);
  const ratio = srcRate / dstRate;
  for (let i = 0; i < dstLen; i += 1) {
    const pos = i * ratio;
    const idx0 = Math.floor(pos);
    const idx1 = Math.min(src.length - 1, idx0 + 1);
    const frac = pos - idx0;
    out[i] = src[idx0]! + (src[idx1]! - src[idx0]!) * frac;
  }
  return out;
}

/**
 * 6-Line Stereo Schroeder / Moorer Studio Room Reverb:
 * - 4 parallel low-pass-damped feedback comb filters (`29.7, 37.1, 41.1, 43.7 ms`, `+0.58 ms` R spread)
 * - 2 series Schroeder allpass diffusers (`5.0 ms`, `1.7 ms`)
 * Applied to the music bus *before* Silence-Drop gating so music breathes in a warm acoustic room
 * while Silence Drops still cut cleanly below `-72 dBFS`.
 */
function applySchroederRoomReverbInPlace(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  wetMix = 0.25,
): void {
  const len = Math.min(left.length, right.length);
  if (len === 0 || wetMix <= 0) return;

  const combMs = [29.7, 37.1, 41.1, 43.7] as const;
  const allpassMs = [5.0, 1.7] as const;
  const feedback = 0.74;
  const damp = 0.38;
  const dampInv = 1 - damp;

  const processChannel = (buf: Float32Array, stereoSpreadMs: number) => {
    const combDelays = combMs.map((ms) => Math.max(16, Math.round(((ms + stereoSpreadMs) / 1000) * sampleRate)));
    const combLines = combDelays.map((d) => new Float32Array(d));
    const combPtrs = [0, 0, 0, 0];
    const combLp = [0, 0, 0, 0];

    const apDelays = allpassMs.map((ms) => Math.max(8, Math.round(((ms + stereoSpreadMs * 0.35) / 1000) * sampleRate)));
    const apLines = apDelays.map((d) => new Float32Array(d));
    const apPtrs = [0, 0];
    const apGain = 0.5;
    const dryMix = 1 - wetMix * 0.35;

    for (let i = 0; i < len; i += 1) {
      const x = buf[i]!;
      const input = x * 0.25;
      let combSum = 0;

      for (let c = 0; c < 4; c += 1) {
        const line = combLines[c]!;
        const ptr = combPtrs[c]!;
        const delayed = line[ptr]!;
        const filtered = delayed * dampInv + combLp[c]! * damp;
        combLp[c] = filtered;
        line[ptr] = input + filtered * feedback;
        combPtrs[c] = ptr + 1 >= line.length ? 0 : ptr + 1;
        combSum += delayed;
      }

      let wet = combSum;
      for (let a = 0; a < 2; a += 1) {
        const line = apLines[a]!;
        const ptr = apPtrs[a]!;
        const bufOut = line[ptr]!;
        const nextVal = wet + bufOut * apGain;
        line[ptr] = nextVal;
        apPtrs[a] = ptr + 1 >= line.length ? 0 : ptr + 1;
        wet = bufOut - wet * apGain;
      }

      buf[i] = x * dryMix + wet * wetMix;
    }
  };

  processChannel(left, 0);
  processChannel(right, 0.58);
}

/**
 * Mixes multi-character human voiceovers, 3-layer acoustic stems (`bed`, `pulse`, `climax`), and modal Foley SFX:
 * 1. Warms music stems through a 6-line stereo Schroeder room reverb + 2.2 kHz vocal presence EQ carve.
 * 2. Applies `700ms` word-bridge sidechain hold (eliminating inter-word volume pumping) + click-free `0.25s` Silence Drop (`<= -72 dBFS`).
 * 3. Peak-aligns transition whooshes (`-160ms` lead offset) and adds subtle room air to Foley SFX.
 * 4. Normalizes master bus to `-14.0 ± 0.5 LUFS` and `<= -1.0 dBTP` EBU R128.
 */
export function renderOfflineMix(options: OfflineMixOptions): OfflineMixResult {
  const sampleRate = options.sampleRate ?? 48000;
  const totalSec = Math.max(1.0, options.wordMap.totalDurationSec);
  const totalFrames = Math.ceil(totalSec * sampleRate);

  const voiceL = new Float32Array(totalFrames);
  const voiceR = new Float32Array(totalFrames);

  // 1. Place beat voice clips onto the voice bus
  for (const clip of options.voiceClips ?? []) {
    const lResampled = resampleChannelLinear(clip.audio.left, clip.audio.sampleRate, sampleRate);
    const rResampled = resampleChannelLinear(clip.audio.right, clip.audio.sampleRate, sampleRate);
    const startFrame = Math.max(0, Math.round(clip.startSec * sampleRate));
    const copyLen = Math.min(lResampled.length, totalFrames - startFrame);
    for (let i = 0; i < copyLen; i += 1) {
      voiceL[startFrame + i] = voiceL[startFrame + i]! + lResampled[i]!;
      voiceR[startFrame + i] = voiceR[startFrame + i]! + rResampled[i]!;
    }
  }

  // 2. Synthesize 3-layer acoustic/cinematic stems (`bed`, `pulse`, `climax`); "none" = no music
  // (the place tone and sound effects stay).
  const musicOn = options.scene.music.stemPackId !== "none";
  const silentStem = () => ({ left: new Float32Array(totalFrames), right: new Float32Array(totalFrames) });
  const bed = !musicOn ? silentStem() : synthesizeStemLayer({
    stemPackId: options.scene.music.stemPackId,
    layer: "bed",
    durationSec: totalSec,
    seed: options.scene.seed,
    sampleRate,
  });
  const pulse = !musicOn ? silentStem() : synthesizeStemLayer({
    stemPackId: options.scene.music.stemPackId,
    layer: "pulse",
    durationSec: totalSec,
    seed: options.scene.seed + 1,
    sampleRate,
  });
  const climax = !musicOn ? silentStem() : synthesizeStemLayer({
    stemPackId: options.scene.music.stemPackId,
    layer: "climax",
    durationSec: totalSec,
    seed: options.scene.seed + 2,
    sampleRate,
  });

  const climaxStartSec = options.scene.music.climaxAt
    ? resolveTimeAnchor(options.scene.music.climaxAt, options.wordMap).sec
    : totalSec * 0.65;

  let musicL = new Float32Array(totalFrames);
  let musicR = new Float32Array(totalFrames);

  for (let i = 0; i < totalFrames; i += 1) {
    const sec = i / sampleRate;
    const climaxEnv = sec >= climaxStartSec ? Math.min(1, (sec - climaxStartSec) / 0.8) : 0;
    musicL[i] = bed.left[i]! * 0.82 + pulse.left[i]! * 0.56 + climax.left[i]! * climaxEnv * 0.72;
    musicR[i] = bed.right[i]! * 0.82 + pulse.right[i]! * 0.56 + climax.right[i]! * climaxEnv * 0.72;
  }

  // Apply 2.2 kHz vocal presence EQ carve + 6-line Schroeder Room Reverb + quiet stereo place tone BEFORE Silence Drop!
  const soundPlan = deriveEffectiveSoundPlan(options.scene, options.wordMap);
  const ambientTone = synthesizeAmbientToneStereo({
    kind: soundPlan.ambientTone,
    durationSec: totalSec,
    seed: options.scene.seed,
    sampleRate,
  });

  const carveCoeffs = computeVocalCarvePeakingEq(sampleRate);
  musicL = applyBiquadFilter(musicL, carveCoeffs) as Float32Array<ArrayBuffer>;
  musicR = applyBiquadFilter(musicR, carveCoeffs) as Float32Array<ArrayBuffer>;
  applySchroederRoomReverbInPlace(musicL, musicR, sampleRate, 0.26);
  for (let i = 0; i < totalFrames; i += 1) {
    musicL[i] = musicL[i]! + (ambientTone.left[i] ?? 0);
    musicR[i] = musicR[i]! + (ambientTone.right[i] ?? 0);
  }

  // 3. Collect `0.25s` Silence Drop windows (`[wordStartSec - 0.25s, wordStartSec]`)
  const silenceDropWindowsSec: Array<[number, number]> = [];
  for (const beat of options.scene.beats) {
    if (beat.silenceDropBeforeWordIndex === undefined) continue;
    const beatMap = options.wordMap.beats.find((b) => b.beatId === beat.id);
    const targetWord = beatMap?.words[beat.silenceDropBeforeWordIndex];
    if (targetWord && targetWord.startSec >= 0.25) {
      silenceDropWindowsSec.push([targetWord.startSec - 0.25, targetWord.startSec]);
    }
  }

  // Smooth sidechain vocal ducking with `700ms` word-bridge hold + click-free `0.25s` Silence Drop (`<= -72 dBFS`!)
  const duckAttack = Math.exp(-1 / (sampleRate * 0.03));
  const duckRelease = Math.exp(-1 / (sampleRate * 0.28));
  const bridgeHoldFrames = Math.round(sampleRate * 0.7);
  let holdCountdown = 0;
  let duckGain = 1.0;
  const fadeRampSec = 0.014;

  for (let i = 0; i < totalFrames; i += 1) {
    const sec = i / sampleRate;
    const vAbs = Math.max(Math.abs(voiceL[i]!), Math.abs(voiceR[i]!));
    if (vAbs > 0.018) {
      holdCountdown = bridgeHoldFrames;
    } else if (holdCountdown > 0) {
      holdCountdown -= 1;
    }
    const targetDuck = holdCountdown > 0 ? 0.36 : 1.0; // ~ -8.8 dB steady tuck across full spoken sentences
    duckGain =
      targetDuck < duckGain
        ? duckAttack * duckGain + (1 - duckAttack) * targetDuck
        : duckRelease * duckGain + (1 - duckRelease) * targetDuck;

    let silenceDropGain = 1.0;
    for (const [wStart, wEnd] of silenceDropWindowsSec) {
      if (sec >= wStart && sec <= wEnd) {
        silenceDropGain = 0.0001; // -80 dBFS across the entire 0.25s pre-word window
        break;
      }
      if (sec >= wStart - fadeRampSec && sec < wStart) {
        const u = (sec - (wStart - fadeRampSec)) / fadeRampSec;
        silenceDropGain = Math.min(
          silenceDropGain,
          0.0001 + 0.9999 * 0.5 * (1 + Math.cos(Math.PI * u)),
        );
      } else if (sec > wEnd && sec <= wEnd + fadeRampSec) {
        const u = (sec - wEnd) / fadeRampSec;
        silenceDropGain = Math.min(
          silenceDropGain,
          0.0001 + 0.9999 * 0.5 * (1 - Math.cos(Math.PI * u)),
        );
      }
    }

    const g = duckGain * silenceDropGain;
    musicL[i] = musicL[i]! * g;
    musicR[i] = musicR[i]! * g;
  }

  // 4. Synthesize & place `sound_kit` + specialized Foley SFX cues with exact frame-accurate lead alignment
  const sfxL = new Float32Array(totalFrames);
  const sfxR = new Float32Array(totalFrames);
  let sfxCounter = 0;

  const SPECIALIZED_FOLEY_IDS = new Set([
    "tire-screech",
    "glass-shatter",
    "steam-chug",
    "wheel-screech",
    "sand-hiss",
    "lever-clank",
    "ui-pop",
    "rain-drizzle",
  ]);

  const effectiveCues = [...soundPlan.cues];
  for (const hud of options.scene.hudTrack ?? []) {
    if (hud.popSfx === false) continue;
    const atSec = resolveTimeAnchor(hud.at, options.wordMap).sec;
    effectiveCues.push({
      beatId: `hud:${hud.id}`,
      atSec,
      sfxId: "ui-pop",
      gainDb: -5,
      source: "auto",
    });
  }

  for (const cue of effectiveCues) {
    const panKey = `${cue.beatId}:${sfxCounter}`;
    const pan = options.sfxStereoPans?.get(panKey) ?? ((sfxCounter % 3) - 1) * 0.22;
    sfxCounter += 1;

    let sfxAudio: StereoAudioBuffer;
    let leadSec = 0;
    if (SPECIALIZED_FOLEY_IDS.has(cue.sfxId)) {
      sfxAudio = synthesizeSfxCue({
        sfxId: cue.sfxId,
        seed: options.scene.seed + sfxCounter * 17,
        pan,
        sampleRate,
      });
    } else {
      const hit = synthesizeSoundKitHit({
        kindOrName: cue.sfxId,
        seed: options.scene.seed + Math.round(cue.atSec * 60) * 31 + sfxCounter * 13,
        pan,
        sampleRate,
      });
      sfxAudio = hit.audio;
      leadSec = hit.leadSec;
    }

    const linearGain = Math.pow(10, cue.gainDb / 20);
    const rawStartFrame = Math.round((cue.atSec - leadSec) * sampleRate);
    const srcOffset = rawStartFrame < 0 ? -rawStartFrame : 0;
    const dstOffset = Math.max(0, rawStartFrame);
    if (srcOffset >= sfxAudio.left.length || dstOffset >= totalFrames) continue;

    const copyLen = Math.min(sfxAudio.left.length - srcOffset, totalFrames - dstOffset);
    const microFadeFrames = rawStartFrame < 0 ? Math.min(copyLen, Math.round(0.005 * sampleRate)) : 0;
    for (let i = 0; i < copyLen; i += 1) {
      const edgeRamp = microFadeFrames > 1 && i < microFadeFrames ? i / (microFadeFrames - 1) : 1;
      const g = linearGain * edgeRamp;
      sfxL[dstOffset + i] = sfxL[dstOffset + i]! + sfxAudio.left[srcOffset + i]! * g;
      sfxR[dstOffset + i] = sfxR[dstOffset + i]! + sfxAudio.right[srcOffset + i]! * g;
    }
  }
  applySchroederRoomReverbInPlace(sfxL, sfxR, sampleRate, 0.14);

  // 5. Sum Human Voice + Acoustic Room Music + Modal Foley and normalize to -14.0 LUFS / <= -1.0 dBTP
  const rawMasterL = new Float32Array(totalFrames);
  const rawMasterR = new Float32Array(totalFrames);
  for (let i = 0; i < totalFrames; i += 1) {
    rawMasterL[i] = voiceL[i]! + musicL[i]! + sfxL[i]!;
    rawMasterR[i] = voiceR[i]! + musicR[i]! + sfxR[i]!;
  }

  const normalized = normalizeToEbuR128(
    { sampleRate, left: rawMasterL, right: rawMasterR },
    options.targetLufs ?? -14.0,
    -1.0,
  );

  return {
    master: normalized.audio,
    musicBusPreMaster: { sampleRate, left: musicL, right: musicR },
    loudness: normalized.report,
    silenceDropWindowsSec,
  };
}
