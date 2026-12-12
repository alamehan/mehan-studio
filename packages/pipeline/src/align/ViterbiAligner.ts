import {
  type AlignedSpokenWord,
  type BeatWordMap,
  type EpisodeWordMap,
  formatWordDigest,
  mapSpokenToDisplaySegments,
  parseDualTokenScript,
  type SceneDocumentV1,
} from "@mehan-studio/schema";
import type { StereoAudioBuffer } from "../audio/WavCodec.js";
import { alignSpokenToEngineTimings, type EngineWordTiming } from "../tts/voiceCast.js";

interface VoicedIsland {
  startFrame: number;
  endFrame: number;
  startSec: number;
  endSec: number;
  energySum: number;
}

function estimateSpokenWordWeight(word: string, hasTrailingPause: boolean): number {
  const clean = word.toLowerCase().replace(/[^a-z0-9]/g, "");
  const vowelClusters = (clean.match(/[aeiouy]+/g) ?? []).length;
  const longConsonants = (clean.match(/[sfvzʃʒmnŋlr]/g) ?? []).length;
  const base = Math.max(0.85, vowelClusters * 1.1 + clean.length * 0.16 + longConsonants * 0.08);
  return hasTrailingPause ? base + 0.25 : base;
}

function extractPauseFlagsFromRawScript(rawScript: string, count: number): boolean[] {
  const expanded = rawScript.replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g, "$2");
  const matches = expanded.match(/[A-Za-z0-9À-ÿ']+[,.;:!?—]?/g) ?? [];
  const flags = new Array<boolean>(count).fill(false);
  for (let i = 0; i < Math.min(count, matches.length); i += 1) {
    if (/[,.;:!?—]$/.test(matches[i]!)) {
      flags[i] = true;
    }
  }
  return flags;
}

function alignWordsWithinFrameRange(
  words: readonly string[],
  weights: readonly number[],
  framePerceptualEnergy: Float32Array,
  startFrame: number,
  endFrame: number,
  hopSec: number,
  beatStartOffsetSec: number,
): AlignedSpokenWord[] {
  if (words.length === 0) return [];
  const clampedStart = Math.max(0, startFrame);
  const clampedEnd = Math.max(clampedStart + 1, Math.min(framePerceptualEnergy.length, endFrame));
  const spanFrames = clampedEnd - clampedStart;

  if (words.length === 1) {
    const s = clampedStart * hopSec;
    const e = Math.max(s + 0.04, clampedEnd * hopSec);
    return [
      {
        word: words[0]!,
        startSec: Number((beatStartOffsetSec + s).toFixed(4)),
        endSec: Number((beatStartOffsetSec + e).toFixed(4)),
      },
    ];
  }

  // Cumulative perceptual energy curve `E(t)^0.65` automatically skips any internal silence dips
  const cum = new Float64Array(spanFrames + 1);
  for (let i = 0; i < spanFrames; i += 1) {
    cum[i + 1] = cum[i]! + Math.max(1e-5, framePerceptualEnergy[clampedStart + i]!);
  }
  const totalEnergy = cum[spanFrames]! || 1;
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;

  const findSecForFraction = (frac01: number): number => {
    const target = Math.max(0, Math.min(1, frac01)) * totalEnergy;
    let lo = 0;
    let hi = spanFrames;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (cum[mid]! < target) lo = mid + 1;
      else hi = mid;
    }
    const fIdx = Math.min(spanFrames, Math.max(0, lo));
    if (fIdx === 0) return clampedStart * hopSec;
    const prevE = cum[fIdx - 1]!;
    const nextE = cum[fIdx]!;
    const sub = nextE > prevE ? (target - prevE) / (nextE - prevE) : 0;
    return (clampedStart + (fIdx - 1) + sub) * hopSec;
  };

  const out: AlignedSpokenWord[] = [];
  let accW = 0;
  let prevEndSec = clampedStart * hopSec;

  for (let i = 0; i < words.length; i += 1) {
    const startFrac = accW / totalWeight;
    accW += weights[i]!;
    const endFrac = i === words.length - 1 ? 1.0 : accW / totalWeight;

    const rawStart = i === 0 ? clampedStart * hopSec : Math.max(prevEndSec, findSecForFraction(startFrac));
    const rawEnd = Math.max(rawStart + 0.035, findSecForFraction(endFrac) - (i < words.length - 1 ? 0.008 : 0));
    prevEndSec = rawEnd;

    out.push({
      word: words[i]!,
      startSec: Number((beatStartOffsetSec + rawStart).toFixed(4)),
      endSec: Number((beatStartOffsetSec + rawEnd).toFixed(4)),
    });
  }

  return out;
}

/**
 * Aligns spoken tokens onto a beat's stereo audio waveform at `10 ms` frame resolution (`100 Hz`),
 * combining stop-closure-bridged voiced-island detection, Punctuation-Silence Clause Dynamic Programming,
 * and cumulative perceptual energy (`E(t)^0.65`) word boundary projection.
 * Works cleanly across English (`en`) and Bahasa Indonesia (`id`) without `node-gyp`.
 */
export function alignBeatAudioWords(
  rawScript: string,
  audio: StereoAudioBuffer,
  beatStartOffsetSec: number,
): {
  words: ReturnType<typeof mapSpokenToDisplaySegments>;
  durationSec: number;
} {
  const hopSec = 0.01;
  const durationSec = Math.max(0.25, audio.left.length / audio.sampleRate);
  const segments = parseDualTokenScript(rawScript);
  const spokenWords = segments.flatMap((s) => s.spokenTokens);

  if (spokenWords.length === 0) {
    return { words: [], durationSec };
  }

  const hopSamples = Math.max(1, Math.round(audio.sampleRate * hopSec));
  const frameCount = Math.max(1, Math.floor(audio.left.length / hopSamples));
  const frameRms = new Float32Array(frameCount);
  let maxRms = 1e-6;

  for (let f = 0; f < frameCount; f += 1) {
    let sumSq = 0;
    const base = f * hopSamples;
    for (let i = 0; i < hopSamples; i += 1) {
      const m = (audio.left[base + i]! + audio.right[base + i]!) * 0.5;
      sumSq += m * m;
    }
    const rms = Math.sqrt(sumSq / hopSamples);
    frameRms[f] = rms;
    if (rms > maxRms) maxRms = rms;
  }

  const threshold = maxRms * 0.075;
  const perceptualEnergy = new Float32Array(frameCount);
  for (let f = 0; f < frameCount; f += 1) {
    const above = Math.max(0, frameRms[f]! - threshold * 0.55);
    perceptualEnergy[f] = above > 0 ? Math.pow(above / maxRms, 0.65) : 0.00005;
  }

  // 1. Extract raw voiced islands (>= 30ms)
  const rawIslands: Array<{ startFrame: number; endFrame: number }> = [];
  let inIsland = false;
  let islandStartFrame = 0;

  for (let f = 0; f < frameCount; f += 1) {
    const active = frameRms[f]! >= threshold;
    if (active && !inIsland) {
      inIsland = true;
      islandStartFrame = f;
    } else if (!active && inIsland) {
      inIsland = false;
      if (f - islandStartFrame >= 3) {
        rawIslands.push({ startFrame: islandStartFrame, endFrame: f });
      }
    }
  }
  if (inIsland && frameCount - islandStartFrame >= 2) {
    rawIslands.push({ startFrame: islandStartFrame, endFrame: frameCount });
  }

  // If raw islands already match spoken word count 1:1 (e.g. crisp staccato words), preserve exact 1:1 lock!
  let islands: VoicedIsland[];
  if (rawIslands.length === spokenWords.length) {
    islands = rawIslands.map((ri) => ({
      startFrame: ri.startFrame,
      endFrame: ri.endFrame,
      startSec: ri.startFrame * hopSec,
      endSec: ri.endFrame * hopSec,
      energySum: 1,
    }));
  } else {
    // Merge micro stop-consonant closures (< 60ms = 6 frames) while keeping real breath/punctuation pauses (>= 60ms)
    const merged: Array<{ startFrame: number; endFrame: number }> = [];
    for (const ri of rawIslands) {
      const prev = merged[merged.length - 1];
      if (prev && ri.startFrame - prev.endFrame < 6) {
        prev.endFrame = ri.endFrame;
      } else {
        merged.push({ ...ri });
      }
    }
    islands = merged.map((mi) => {
      let eSum = 0;
      for (let f = mi.startFrame; f < mi.endFrame; f += 1) {
        eSum += perceptualEnergy[f]!;
      }
      return {
        startFrame: mi.startFrame,
        endFrame: mi.endFrame,
        startSec: mi.startFrame * hopSec,
        endSec: mi.endFrame * hopSec,
        energySum: Math.max(1e-4, eSum),
      };
    });
  }

  const pauseFlags = extractPauseFlagsFromRawScript(rawScript, spokenWords.length);
  const weights = spokenWords.map((w, idx) => estimateSpokenWordWeight(w, pauseFlags[idx]!));

  let alignedSpoken: AlignedSpokenWord[];

  if (islands.length === spokenWords.length) {
    // 1:1 voiced island lock (`<= 10ms` boundary accuracy)
    alignedSpoken = spokenWords.map((w, idx) => ({
      word: w,
      startSec: Number((beatStartOffsetSec + islands[idx]!.startSec).toFixed(4)),
      endSec: Number((beatStartOffsetSec + islands[idx]!.endSec).toFixed(4)),
    }));
  } else if (islands.length > 1 && islands.length < spokenWords.length) {
    // Clause-Island Dynamic Programming: partition `N` words across `K` breath islands
    // matching acoustic energy shares and punctuation boundaries so words never float in silence gaps!
    const K = islands.length;
    const N = spokenWords.length;
    const totalWordW = weights.reduce((a, b) => a + b, 0) || 1;
    const totalIslE = islands.reduce((a, b) => a + b.energySum, 0) || 1;

    const prefixW = new Float64Array(N + 1);
    for (let i = 0; i < N; i += 1) prefixW[i + 1] = prefixW[i]! + weights[i]!;

    const dp: number[][] = Array.from({ length: K + 1 }, () => new Array<number>(N + 1).fill(Infinity));
    const back: number[][] = Array.from({ length: K + 1 }, () => new Array<number>(N + 1).fill(0));
    dp[0]![0] = 0;

    for (let k = 1; k <= K; k += 1) {
      const islShare = islands[k - 1]!.energySum / totalIslE;
      for (let j = k; j <= N - (K - k); j += 1) {
        for (let prev = k - 1; prev < j; prev += 1) {
          const groupShare = (prefixW[j]! - prefixW[prev]!) / totalWordW;
          const diff = groupShare - islShare;
          // Reward splitting right after punctuation marks (`,`, `;`, `:`, `—`, `.`)
          const punctPenalty = k < K && !pauseFlags[j - 1] ? 0.012 : 0;
          const cost = dp[k - 1]![prev]! + diff * diff + punctPenalty;
          if (cost < dp[k]![j]!) {
            dp[k]![j] = cost;
            back[k]![j] = prev;
          }
        }
      }
    }

    const splits: Array<[number, number]> = [];
    let cur = N;
    for (let k = K; k >= 1; k -= 1) {
      const prev = back[k]![cur]!;
      splits.push([prev, cur]);
      cur = prev;
    }
    splits.reverse();

    alignedSpoken = [];
    for (let k = 0; k < K; k += 1) {
      const [wStart, wEnd] = splits[k]!;
      const isl = islands[k]!;
      const subAligned = alignWordsWithinFrameRange(
        spokenWords.slice(wStart, wEnd),
        weights.slice(wStart, wEnd),
        perceptualEnergy,
        isl.startFrame,
        isl.endFrame,
        hopSec,
        beatStartOffsetSec,
      );
      alignedSpoken.push(...subAligned);
    }
  } else {
    // Single continuous utterance or multi-burst: project along cumulative perceptual energy across active span
    const startFrame = islands.length > 0 ? islands[0]!.startFrame : Math.min(frameCount - 1, 4);
    const endFrame =
      islands.length > 0
        ? islands[islands.length - 1]!.endFrame
        : Math.max(startFrame + 1, frameCount - 5);
    alignedSpoken = alignWordsWithinFrameRange(
      spokenWords,
      weights,
      perceptualEnergy,
      startFrame,
      endFrame,
      hopSec,
      beatStartOffsetSec,
    );
  }

  const displayUnits = mapSpokenToDisplaySegments(rawScript, alignedSpoken, beatStartOffsetSec);
  return { words: displayUnits, durationSec };
}

/**
 * Words of one line placed on the times its voice engine reported (voice first). Returns null when
 * the timings do not cover the script, so the caller falls back to reading the waveform.
 */
function alignBeatWithEngineTimings(
  rawScript: string,
  audio: StereoAudioBuffer,
  timings: readonly EngineWordTiming[],
  beatStartOffsetSec: number,
): { words: ReturnType<typeof mapSpokenToDisplaySegments>; durationSec: number } | null {
  const durationSec = Math.max(0.25, audio.left.length / audio.sampleRate);
  const spokenWords = parseDualTokenScript(rawScript).flatMap((s) => s.spokenTokens);
  if (spokenWords.length === 0 || timings.length === 0) return null;
  const aligned = alignSpokenToEngineTimings(spokenWords, timings, beatStartOffsetSec);
  if (aligned.length !== spokenWords.length) return null;
  return { words: mapSpokenToDisplaySegments(rawScript, aligned, beatStartOffsetSec), durationSec };
}

export function alignEpisodeBeats(options: {
  scene: SceneDocumentV1;
  beatAudios: ReadonlyMap<string, StereoAudioBuffer>;
  /** Per-word times from the voice engine, keyed by beat id; preferred over reading the waveform. */
  beatTimings?: ReadonlyMap<string, readonly EngineWordTiming[]>;
  interBeatPauseSec?: number;
}): { wordMap: EpisodeWordMap; wordDigestText: string } {
  const interBeatPauseSec = options.interBeatPauseSec ?? 0.2;
  const beats: BeatWordMap[] = [];
  let cursorSec = 0;

  for (const beat of options.scene.beats) {
    const audio = options.beatAudios.get(beat.id);
    if (!audio) {
      const fallbackDur = beat.fallbackDurationSec ?? 2.0;
      const words = mapSpokenToDisplaySegments(beat.rawScript, [], cursorSec);
      const endSec =
        words.length > 0
          ? Math.max(cursorSec + 0.5, words[words.length - 1]!.endSec + 0.1)
          : cursorSec + fallbackDur;
      beats.push({
        beatId: beat.id,
        speaker: beat.speaker,
        startSec: Number(cursorSec.toFixed(4)),
        endSec: Number(endSec.toFixed(4)),
        words,
      });
      cursorSec = endSec + interBeatPauseSec;
      continue;
    }

    const timings = options.beatTimings?.get(beat.id);
    const aligned =
      (timings ? alignBeatWithEngineTimings(beat.rawScript, audio, timings, cursorSec) : null) ??
      alignBeatAudioWords(beat.rawScript, audio, cursorSec);
    const endSec = cursorSec + aligned.durationSec;
    beats.push({
      beatId: beat.id,
      speaker: beat.speaker,
      startSec: Number(cursorSec.toFixed(4)),
      endSec: Number(endSec.toFixed(4)),
      words: aligned.words,
    });
    cursorSec = endSec + interBeatPauseSec;
  }

  const totalDurationSec =
    beats.length > 0
      ? beats[beats.length - 1]!.endSec + 0.25
      : Math.min(15, options.scene.maxDurationSec);

  const wordMap: EpisodeWordMap = {
    schemaVersion: 1,
    episodeSlug: options.scene.episodeSlug,
    totalDurationSec: Number(totalDurationSec.toFixed(4)),
    beats,
  };

  return {
    wordMap,
    wordDigestText: formatWordDigest(wordMap),
  };
}
