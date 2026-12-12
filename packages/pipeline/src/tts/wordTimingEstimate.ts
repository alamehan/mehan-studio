import type { EngineWordTiming } from "./voiceCast.js";

/**
 * Word times for a voice that gives none (Gemini TTS): read from the audio itself. The voiced
 * span is found from the signal's energy; the line's phrase breaks (commas, full stops) are
 * matched to its longest silences in order; inside a phrase, each word gets time by its
 * syllables. Good enough for captions that follow the voice; never used for lip-sync phonemes.
 */

const FRAME_SEC = 0.01;

/** Energy per 10 ms frame, and the threshold under which a frame is silence. */
function frameEnergy(pcm: Float32Array, sampleRate: number): { rms: Float32Array; silent: number } {
  const hop = Math.max(1, Math.round(sampleRate * FRAME_SEC));
  const n = Math.floor(pcm.length / hop);
  const rms = new Float32Array(n);
  let peak = 0;
  for (let f = 0; f < n; f += 1) {
    let s = 0;
    for (let i = f * hop; i < (f + 1) * hop; i += 1) s += pcm[i]! * pcm[i]!;
    rms[f] = Math.sqrt(s / hop);
    if (rms[f]! > peak) peak = rms[f]!;
  }
  return { rms, silent: Math.max(0.004, peak * 0.06) };
}

/** Where the voice starts and ends (seconds), ignoring silence at either end. */
export function voicedSpan(pcm: Float32Array, sampleRate: number): { startSec: number; endSec: number } {
  const { rms, silent } = frameEnergy(pcm, sampleRate);
  let a = 0;
  while (a < rms.length && rms[a]! < silent) a += 1;
  let b = rms.length - 1;
  while (b > a && rms[b]! < silent) b -= 1;
  if (a >= rms.length) return { startSec: 0, endSec: pcm.length / sampleRate };
  return { startSec: Math.max(0, (a - 2) * FRAME_SEC), endSec: Math.min(pcm.length / sampleRate, (b + 3) * FRAME_SEC) };
}

/** Silences inside the voiced span longer than `minSec`, as [start, end] seconds. */
function innerGaps(pcm: Float32Array, sampleRate: number, span: { startSec: number; endSec: number }, minSec = 0.12): Array<[number, number]> {
  const { rms, silent } = frameEnergy(pcm, sampleRate);
  const a = Math.ceil(span.startSec / FRAME_SEC) + 3;
  const b = Math.floor(span.endSec / FRAME_SEC) - 3;
  const gaps: Array<[number, number]> = [];
  let run = -1;
  for (let f = a; f <= b; f += 1) {
    if (rms[f]! < silent * 1.4) {
      if (run < 0) run = f;
    } else if (run >= 0) {
      if ((f - run) * FRAME_SEC >= minSec) gaps.push([run * FRAME_SEC, f * FRAME_SEC]);
      run = -1;
    }
  }
  return gaps;
}

/** Rough syllable count (vowel groups), at least one; digits read as about two each. */
export function syllables(word: string): number {
  const w = word.toLowerCase();
  const digits = (w.match(/\d/g) ?? []).length;
  const groups = (w.replace(/\d/g, "").match(/[aeiouyàáâäèéêëìíîïòóôöùúûü]+/g) ?? []).length;
  return Math.max(1, groups + digits * 2);
}

/** Word times for `text` spoken in `pcm`. */
export function estimateWordTimings(text: string, pcm: Float32Array, sampleRate: number): EngineWordTiming[] {
  const tokens = text.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const span = voicedSpan(pcm, sampleRate);
  // Phrases: a token ending in punctuation closes one.
  const phrases: string[][] = [[]];
  for (const t of tokens) {
    phrases[phrases.length - 1]!.push(t);
    if (/[,.;:!?…]["'”’)]?$/.test(t)) phrases.push([]);
  }
  if (phrases[phrases.length - 1]!.length === 0) phrases.pop();
  // The (phrases - 1) longest silences, in time order, are the phrase breaks.
  const gaps = innerGaps(pcm, sampleRate, span)
    .sort((x, y) => y[1] - y[0] - (x[1] - x[0]))
    .slice(0, phrases.length - 1)
    .sort((x, y) => x[0] - y[0]);
  const windows: Array<[number, number]> = [];
  if (gaps.length === phrases.length - 1) {
    let start = span.startSec;
    for (const g of gaps) {
      windows.push([start, g[0]]);
      start = g[1];
    }
    windows.push([start, span.endSec]);
  } else {
    // Not enough audible pauses: share the span by syllables, with a small pause per break.
    const total = phrases.reduce((s, p) => s + p.reduce((a, w) => a + syllables(w), 0), 0) + (phrases.length - 1) * 1.5;
    const unit = (span.endSec - span.startSec) / Math.max(1, total);
    let t = span.startSec;
    for (const p of phrases) {
      const d = p.reduce((a, w) => a + syllables(w), 0) * unit;
      windows.push([t, t + d]);
      t += d + 1.5 * unit;
    }
  }
  const out: EngineWordTiming[] = [];
  phrases.forEach((p, i) => {
    const [s, e] = windows[i]!;
    const weights = p.map(syllables);
    const sum = weights.reduce((a, b) => a + b, 0);
    let t = s;
    p.forEach((word, j) => {
      const d = ((e - s) * weights[j]!) / sum;
      out.push({ text: word, startSec: +t.toFixed(3), endSec: +(t + d).toFixed(3) });
      t += d;
    });
  });
  return out;
}
