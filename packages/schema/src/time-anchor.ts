import { z } from "zod";
import type { EpisodeWordMap } from "./word-map.schema.js";

export const WordTimeAnchorSchema = z.object({
  kind: z.literal("word"),
  beatId: z.string().regex(/^b\d{2,3}$/),
  wordIndex: z.number().int().min(0),
  wordToken: z.string().min(1).optional(),
  offsetSec: z.number().min(-5).max(30).default(0),
});

export const SecTimeAnchorSchema = z.object({
  kind: z.literal("sec"),
  sec: z.number().min(0).max(180),
});

export const TimeAnchorSchema = z.discriminatedUnion("kind", [
  WordTimeAnchorSchema,
  SecTimeAnchorSchema,
]);

export type TimeAnchor = z.infer<typeof TimeAnchorSchema>;

export type AnchorResolutionWarning =
  | "EMPTY_BEAT_ANCHOR"
  | "TOKEN_SHIFT_HEALED"
  | "WORD_INDEX_CLAMPED"
  | "MISSING_BEAT_FALLBACK";

export interface ResolvedTimeAnchor {
  sec: number;
  healedWordIndex?: number;
  warning?: AnchorResolutionWarning;
}

function normalizeToken(token: string): string {
  return token
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

/**
 * Resolves either a word-relative `{ kind: "word" }` or exact `{ kind: "sec" }` anchor to seconds.
 * - Safe on 0-word silent beats (`EMPTY_BEAT_ANCHOR` -> `beat.startSec + offsetSec`, zero `NaN`s).
 * - Self-heals `±2` word index shifts when `wordToken` is supplied (`TOKEN_SHIFT_HEALED`).
 */
export function resolveTimeAnchor(
  anchor: TimeAnchor,
  wordMap: EpisodeWordMap,
): ResolvedTimeAnchor {
  if (anchor.kind === "sec") {
    return { sec: Math.max(0, Math.min(180, anchor.sec)) };
  }

  const beat = wordMap.beats.find((b) => b.beatId === anchor.beatId);
  if (!beat) {
    return {
      sec: Math.max(0, anchor.offsetSec),
      warning: "MISSING_BEAT_FALLBACK",
    };
  }

  if (beat.words.length === 0) {
    return {
      sec: Math.max(0, beat.startSec + anchor.offsetSec),
      warning: "EMPTY_BEAT_ANCHOR",
    };
  }

  let targetIdx = anchor.wordIndex;
  let warning: AnchorResolutionWarning | undefined;

  if (targetIdx >= beat.words.length) {
    targetIdx = beat.words.length - 1;
    warning = "WORD_INDEX_CLAMPED";
  }

  if (anchor.wordToken) {
    const wanted = normalizeToken(anchor.wordToken);
    const direct = beat.words[targetIdx];
    const directMatches =
      direct &&
      (normalizeToken(direct.display) === wanted || normalizeToken(direct.spoken) === wanted);

    if (!directMatches && wanted.length > 0) {
      for (const delta of [-1, 1, -2, 2]) {
        const candidateIdx = anchor.wordIndex + delta;
        if (candidateIdx < 0 || candidateIdx >= beat.words.length) continue;
        const candidate = beat.words[candidateIdx]!;
        if (
          normalizeToken(candidate.display) === wanted ||
          normalizeToken(candidate.spoken) === wanted
        ) {
          targetIdx = candidateIdx;
          warning = "TOKEN_SHIFT_HEALED";
          break;
        }
      }
    }
  }

  const chosen = beat.words[targetIdx]!;
  const sec = Math.max(0, chosen.startSec + anchor.offsetSec);

  return {
    sec,
    healedWordIndex: warning === "TOKEN_SHIFT_HEALED" ? targetIdx : undefined,
    warning,
  };
}
