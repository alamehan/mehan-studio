import { z } from "zod";

export const WordTimingUnitSchema = z.object({
  index: z.number().int().min(0),
  display: z.string().min(1),
  spoken: z.string().min(1),
  spokenWordCount: z.number().int().min(1),
  startSec: z.number().min(0),
  endSec: z.number().min(0),
});

export type WordTimingUnit = z.infer<typeof WordTimingUnitSchema>;

export const BeatWordMapSchema = z.object({
  beatId: z.string().regex(/^b\d{2,3}$/),
  speaker: z.string().regex(/^(narrator|actor:[a-z0-9-]+)$/),
  startSec: z.number().min(0),
  endSec: z.number().min(0),
  words: z.array(WordTimingUnitSchema),
});

export type BeatWordMap = z.infer<typeof BeatWordMapSchema>;

export const EpisodeWordMapSchema = z.object({
  schemaVersion: z.literal(1),
  episodeSlug: z.string().regex(/^[a-z0-9-]+$/),
  totalDurationSec: z.number().min(0),
  beats: z.array(BeatWordMapSchema),
});

export type EpisodeWordMap = z.infer<typeof EpisodeWordMapSchema>;

export interface DualTokenSegment {
  display: string;
  spoken: string;
  spokenTokens: string[];
  isDualOverride: boolean;
}

export interface AlignedSpokenWord {
  word: string;
  startSec: number;
  endSec: number;
}

const DUAL_TOKEN_REGEX = /\[\[([^[\]|]+)\|([^[\]]+)\]\]/g;
const PARALINGUISTIC_TAG_REGEX = /\[(?:whispering|sigh|gasp|laugh|chuckle|pause|breath)\]/gi;

function splitSpokenWords(text: string): string[] {
  return text
    .replace(PARALINGUISTIC_TAG_REGEX, " ")
    .trim()
    .split(/\s+/)
    .map((tok) => tok.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}']+$/gu, ""))
    .filter((tok) => tok.length > 0);
}

/**
 * Parses a script containing optional `[[Display|Spoken]]` dual tokens and paralinguistic cues
 * into logical caption/anchor units. Each `[[Display|Spoken]]` block becomes a single unit
 * regardless of how many spoken words it expands into.
 */
export function parseDualTokenScript(rawScript: string): DualTokenSegment[] {
  const cleanedScript = rawScript.replace(PARALINGUISTIC_TAG_REGEX, " ");
  const segments: DualTokenSegment[] = [];
  let cursor = 0;

  for (const match of cleanedScript.matchAll(DUAL_TOKEN_REGEX)) {
    const matchIndex = match.index ?? 0;
    if (matchIndex > cursor) {
      const plainChunk = cleanedScript.slice(cursor, matchIndex);
      for (const rawTok of plainChunk.trim().split(/\s+/)) {
        if (!rawTok) continue;
        const spokenTokens = splitSpokenWords(rawTok);
        if (spokenTokens.length === 0) continue;
        segments.push({
          display: rawTok,
          spoken: spokenTokens.join(" "),
          spokenTokens,
          isDualOverride: false,
        });
      }
    }

    const displayPart = (match[1] ?? "").trim();
    const spokenPart = (match[2] ?? "").trim();
    const spokenTokens = splitSpokenWords(spokenPart);
    if (displayPart.length > 0 && spokenTokens.length > 0) {
      segments.push({
        display: displayPart,
        spoken: spokenPart,
        spokenTokens,
        isDualOverride: true,
      });
    }
    cursor = matchIndex + match[0].length;
  }

  if (cursor < cleanedScript.length) {
    const tailChunk = cleanedScript.slice(cursor);
    for (const rawTok of tailChunk.trim().split(/\s+/)) {
      if (!rawTok) continue;
      const spokenTokens = splitSpokenWords(rawTok);
      if (spokenTokens.length === 0) continue;
      segments.push({
        display: rawTok,
        spoken: spokenTokens.join(" "),
        spokenTokens,
        isDualOverride: false,
      });
    }
  }

  return segments;
}

/**
 * Stitches word-level aligner timings back onto logical `DualTokenSegment`s so
 * `[[HCl : HNO3|hydrochloric and nitric acid]]` collapses 4 spoken words into 1 `WordTimingUnit[i]`
 * with zero downstream `wordIndex` drift.
 */
export function mapSpokenToDisplaySegments(
  rawScript: string,
  alignedSpokenTimings: readonly AlignedSpokenWord[],
  fallbackStartSec = 0,
): WordTimingUnit[] {
  const segments = parseDualTokenScript(rawScript);
  if (segments.length === 0) return [];

  const units: WordTimingUnit[] = [];
  let spokenCursor = 0;
  let lastEndSec = fallbackStartSec;

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i]!;
    const count = seg.spokenTokens.length;
    const slice = alignedSpokenTimings.slice(spokenCursor, spokenCursor + count);
    spokenCursor += count;

    let startSec: number;
    let endSec: number;
    if (slice.length > 0) {
      startSec = slice[0]!.startSec;
      endSec = Math.max(startSec, slice[slice.length - 1]!.endSec);
    } else {
      startSec = lastEndSec;
      endSec = Number((startSec + 0.18 * count).toFixed(4));
    }
    lastEndSec = endSec;

    units.push({
      index: i,
      display: seg.display,
      spoken: seg.spoken,
      spokenWordCount: count,
      startSec,
      endSec,
    });
  }

  return units;
}

/**
 * Formats an `EpisodeWordMap` into a compact `<400`-token plain-text digest for AI agents.
 */
export function formatWordDigest(wordMap: EpisodeWordMap): string {
  const lines: string[] = [
    `# word-digest (${wordMap.episodeSlug} | ${wordMap.totalDurationSec.toFixed(2)}s)`,
  ];
  for (const beat of wordMap.beats) {
    const header = `[${beat.beatId} | ${beat.speaker} | ${beat.startSec.toFixed(2)}s..${beat.endSec.toFixed(2)}s]`;
    if (beat.words.length === 0) {
      lines.push(`${header} (silent beat)`);
      continue;
    }
    const tokens = beat.words.map((w) => `${w.index}:${w.display}@${w.startSec.toFixed(2)}`).join(" ");
    lines.push(`${header} ${tokens}`);
  }
  return `${lines.join("\n")}\n`;
}
